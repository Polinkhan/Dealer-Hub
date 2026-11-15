import "server-only";
import type { AdjustmentType, DocStatus, StockMovementType } from "@/generated/prisma/enums";
import { audit } from "@/lib/audit";
import { assertNonNegativeStock, assertStockAvailable, getStockLevels, stockKey } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { dateRangeWhere, fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction, type Tx } from "@/lib/db";
import { nextDocNumber } from "@/lib/doc-number";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import { addStockMovements, recomputeAvgCost, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwnedMany } from "@/lib/ownership";
import { can } from "@/lib/permissions";
import { formatQty } from "@/lib/qty";
import { refKey, resolveRefs } from "@/lib/refs";
import { nn } from "@/lib/zod";
import type { StockAdjustmentInput, StockTransferInput } from "./schema";

async function realWarehouse(tx: Tx, ctx: Ctx, id: string) {
  const w = await tx.warehouse.findFirst({ where: { id, businessId: ctx.businessId } });
  if (!w) throw new NotFoundError("warehouse");
  if (w.isVirtual) throw new ValidationError("virtualWarehouse");
  return w;
}

async function avgCosts(tx: Tx, productIds: string[]): Promise<Map<string, number>> {
  const products = await tx.product.findMany({ where: { id: { in: productIds } }, select: { id: true, avgCost: true, purchasePrice: true } });
  return new Map(products.map((p) => [p.id, fromBig(p.avgCost) || fromBig(p.purchasePrice)]));
}

// ─────────────────────────── Transfers ───────────────────────────

export async function createStockTransfer(ctx: Ctx, input: StockTransferInput): Promise<{ id: string; number: string }> {
  if (input.fromWarehouseId === input.toWarehouseId) throw new ValidationError("sameWarehouse");
  return transaction(async (tx) => {
    await realWarehouse(tx, ctx, input.fromWarehouseId);
    await realWarehouse(tx, ctx, input.toWarehouseId);
    await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));
    await assertStockAvailable(tx, ctx, input.fromWarehouseId, input.items);

    const date = fromDateInput(input.date);
    const number = await nextDocNumber(tx, ctx, "STOCK_TRANSFER", date);
    const transfer = await tx.stockTransfer.create({
      data: {
        businessId: ctx.businessId,
        number,
        date,
        fromWarehouseId: input.fromWarehouseId,
        toWarehouseId: input.toWarehouseId,
        note: nn(input.note),
        createdById: ctx.userId,
        items: { create: input.items.map((i) => ({ productId: i.productId, qty: i.qty })) },
      },
    });
    const costs = await avgCosts(tx, input.items.map((i) => i.productId));
    await addStockMovements(
      tx,
      ctx,
      { refType: "STOCK_TRANSFER", refId: transfer.id, date },
      input.items.flatMap((i) => [
        { productId: i.productId, warehouseId: input.fromWarehouseId, type: "TRANSFER_OUT" as const, qty: -i.qty, unitCost: costs.get(i.productId) ?? 0 },
        { productId: i.productId, warehouseId: input.toWarehouseId, type: "TRANSFER_IN" as const, qty: i.qty, unitCost: costs.get(i.productId) ?? 0 },
      ]),
    );
    await audit(tx, ctx, "CREATE", "StockTransfer", transfer.id, number);
    return { id: transfer.id, number };
  });
}

export async function cancelStockTransfer(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const t = await tx.stockTransfer.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: true } });
    if (!t) throw new NotFoundError("transfer");
    if (t.status === "CANCELLED") throw new AppError("cancelledDoc");
    await removeLedgerRows(tx, ctx, "STOCK_TRANSFER", id);
    await tx.stockTransfer.update({ where: { id }, data: { status: "CANCELLED" } });
    await assertNonNegativeStock(tx, ctx, t.toWarehouseId, t.items.map((i) => i.productId));
    await audit(tx, ctx, "CANCEL", "StockTransfer", id, t.number);
  });
}

export interface StockTransferRow {
  id: string;
  number: string;
  date: string;
  from: string;
  to: string;
  itemsSummary: string;
  note: string | null;
  status: DocStatus;
}

export async function listStockTransfers(ctx: Ctx, params: ListParams, range: { from: string; to: string }): Promise<Paged<StockTransferRow>> {
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(range.from, range.to),
    ...(params.q ? { OR: [{ number: { contains: params.q } }, { note: { contains: params.q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.stockTransfer.count({ where }),
    db.stockTransfer.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        fromWarehouse: { select: { name: true } },
        toWarehouse: { select: { name: true } },
        items: { include: { product: { select: { name: true, unit: { select: { shortName: true } } } } } },
      },
    }),
  ]);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    rows: rows.map((r) => ({
      id: r.id,
      number: r.number,
      date: toDateInput(r.date),
      from: r.fromWarehouse.name,
      to: r.toWarehouse.name,
      itemsSummary: r.items.map((i) => `${i.product.name} × ${formatQty(i.qty)} ${i.product.unit.shortName}`).join(", "),
      note: r.note,
      status: r.status,
    })),
  };
}

// ─────────────────────────── Adjustments ───────────────────────────

const MOVEMENT_FOR: Record<AdjustmentType, StockMovementType> = {
  OPENING: "OPENING",
  DAMAGE: "DAMAGE",
  ADJUSTMENT: "ADJUSTMENT",
};

export async function createStockAdjustment(ctx: Ctx, input: StockAdjustmentInput): Promise<{ id: string; number: string }> {
  return transaction(async (tx) => {
    await realWarehouse(tx, ctx, input.warehouseId);
    await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));
    const costs = await avgCosts(tx, input.items.map((i) => i.productId));

    // Opening and damage are entered as positive numbers; damage goes out.
    const lines = input.items.map((i) => {
      const qty = input.type === "DAMAGE" ? -Math.abs(i.qty) : input.type === "OPENING" ? Math.abs(i.qty) : i.qty;
      const unitCost = input.type === "OPENING" ? i.unitCost : (costs.get(i.productId) ?? 0);
      return { productId: i.productId, qty, unitCost };
    });
    const outgoing = lines.filter((l) => l.qty < 0).map((l) => ({ productId: l.productId, qty: -l.qty }));
    await assertStockAvailable(tx, ctx, input.warehouseId, outgoing);

    const date = fromDateInput(input.date);
    const number = await nextDocNumber(tx, ctx, "STOCK_ADJUSTMENT", date);
    const adj = await tx.stockAdjustment.create({
      data: {
        businessId: ctx.businessId,
        number,
        date,
        warehouseId: input.warehouseId,
        type: input.type,
        reason: nn(input.reason),
        createdById: ctx.userId,
        items: { create: lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCost: toBig(l.unitCost) })) },
      },
    });
    await addStockMovements(
      tx,
      ctx,
      { refType: "STOCK_ADJUSTMENT", refId: adj.id, date },
      lines.map((l) => ({ productId: l.productId, warehouseId: input.warehouseId, type: MOVEMENT_FOR[input.type], qty: l.qty, unitCost: l.unitCost })),
    );
    await recomputeAvgCost(tx, ctx, lines.map((l) => l.productId));
    await audit(tx, ctx, "CREATE", "StockAdjustment", adj.id, `${number} ${input.type}`);
    return { id: adj.id, number };
  });
}

export async function cancelStockAdjustment(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const adj = await tx.stockAdjustment.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: true } });
    if (!adj) throw new NotFoundError("adjustment");
    if (adj.status === "CANCELLED") throw new AppError("cancelledDoc");
    const productIds = await removeLedgerRows(tx, ctx, "STOCK_ADJUSTMENT", id);
    await recomputeAvgCost(tx, ctx, productIds);
    await tx.stockAdjustment.update({ where: { id }, data: { status: "CANCELLED" } });
    await assertNonNegativeStock(tx, ctx, adj.warehouseId, adj.items.map((i) => i.productId));
    await audit(tx, ctx, "CANCEL", "StockAdjustment", id, adj.number);
  });
}

export interface StockAdjustmentRow {
  id: string;
  number: string;
  date: string;
  warehouse: string;
  type: AdjustmentType;
  reason: string | null;
  itemsSummary: string;
  value: number | null;
  status: DocStatus;
}

export async function listStockAdjustments(ctx: Ctx, params: ListParams, range: { from: string; to: string }): Promise<Paged<StockAdjustmentRow>> {
  const showCost = can(ctx.role, "cost.view");
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(range.from, range.to),
    ...(params.q ? { OR: [{ number: { contains: params.q } }, { reason: { contains: params.q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.stockAdjustment.count({ where }),
    db.stockAdjustment.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        warehouse: { select: { name: true } },
        items: { include: { product: { select: { name: true, unit: { select: { shortName: true } } } } } },
      },
    }),
  ]);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    rows: rows.map((r) => ({
      id: r.id,
      number: r.number,
      date: toDateInput(r.date),
      warehouse: r.warehouse.name,
      type: r.type,
      reason: r.reason,
      itemsSummary: r.items.map((i) => `${i.product.name} ${i.qty > 0 ? "+" : "−"}${formatQty(Math.abs(i.qty))} ${i.product.unit.shortName}`).join(", "),
      value: showCost ? r.items.reduce((s, i) => s + Math.round((i.qty * fromBig(i.unitCost)) / 1000), 0) : null,
      status: r.status,
    })),
  };
}

// ─────────────────────────── Levels and movements ───────────────────────────

export interface StockLevelRow {
  productId: string;
  name: string;
  nameBn: string | null;
  sku: string | null;
  categoryName: string | null;
  unitShort: string;
  unitBn: string | null;
  /** milli-units per warehouse id */
  byWarehouse: Record<string, number>;
  total: number;
  avgCost: number | null;
  value: number | null;
  lowStockLevel: number;
  isLow: boolean;
}

/** Product × godown matrix (real godowns only). */
export async function getStockMatrix(
  ctx: Ctx,
  filters: { q?: string; categoryId?: string; brandId?: string; warehouseId?: string; lowOnly?: boolean } = {},
) {
  const showCost = can(ctx.role, "cost.view");
  const [warehouses, products, levels] = await Promise.all([
    db.warehouse.findMany({
      where: { businessId: ctx.businessId, isVirtual: false, isActive: true, ...(filters.warehouseId ? { id: filters.warehouseId } : {}) },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: { id: true, name: true, nameBn: true },
    }),
    db.product.findMany({
      where: {
        businessId: ctx.businessId,
        isActive: true,
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        ...(filters.brandId ? { brandId: filters.brandId } : {}),
        ...(filters.q ? { OR: [{ name: { contains: filters.q } }, { nameBn: { contains: filters.q } }, { sku: { contains: filters.q } }] } : {}),
      },
      orderBy: { name: "asc" },
      include: { category: { select: { name: true } }, unit: { select: { shortName: true, nameBn: true } } },
    }),
    getStockLevels(db, ctx),
  ]);

  let rows: StockLevelRow[] = products.map((p) => {
    const byWarehouse = Object.fromEntries(warehouses.map((w) => [w.id, levels.get(stockKey(p.id, w.id)) ?? 0]));
    const total = Object.values(byWarehouse).reduce((s, v) => s + v, 0);
    const avg = fromBig(p.avgCost) || fromBig(p.purchasePrice);
    return {
      productId: p.id,
      name: p.name,
      nameBn: p.nameBn,
      sku: p.sku,
      categoryName: p.category?.name ?? null,
      unitShort: p.unit.shortName,
      unitBn: p.unit.nameBn,
      byWarehouse,
      total,
      avgCost: showCost ? avg : null,
      value: showCost ? Math.round((total * avg) / 1000) : null,
      lowStockLevel: p.lowStockLevel,
      isLow: p.lowStockLevel > 0 && total <= p.lowStockLevel,
    };
  });
  if (filters.lowOnly) rows = rows.filter((r) => r.isLow);
  const totalValue = showCost ? rows.reduce((s, r) => s + (r.value ?? 0), 0) : null;
  return { warehouses, rows, totalValue };
}

export interface MovementRow {
  id: string;
  date: string;
  type: StockMovementType;
  warehouse: string;
  qty: number;
  balance: number;
  unitCost: number | null;
  refNumber: string;
  refHref?: string;
  party?: string | null;
}

/** Stock ledger for one product (optionally one godown) with running quantity. */
export async function getMovements(
  ctx: Ctx,
  productId: string,
  opts: { warehouseId?: string; from: string; to: string },
): Promise<{ opening: number; rows: MovementRow[]; product: { name: string; nameBn: string | null; unitShort: string; unitBn: string | null } }> {
  const product = await db.product.findFirst({
    where: { id: productId, businessId: ctx.businessId },
    select: { name: true, nameBn: true, unit: { select: { shortName: true, nameBn: true } } },
  });
  if (!product) throw new NotFoundError("product");
  const showCost = can(ctx.role, "cost.view");
  const range = dateRangeWhere(opts.from, opts.to);
  const scope = {
    businessId: ctx.businessId,
    productId,
    ...(opts.warehouseId ? { warehouseId: opts.warehouseId } : { warehouse: { isVirtual: false } }),
  };
  const [openingAgg, movements] = await Promise.all([
    db.stockMovement.aggregate({ where: { ...scope, date: { lt: range.gte } }, _sum: { qty: true } }),
    db.stockMovement.findMany({
      where: { ...scope, date: range },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      include: { warehouse: { select: { name: true } } },
    }),
  ]);
  const refs = await resolveRefs(db, ctx, movements);
  let balance = openingAgg._sum.qty ?? 0;
  const opening = balance;
  return {
    opening,
    product: { name: product.name, nameBn: product.nameBn, unitShort: product.unit.shortName, unitBn: product.unit.nameBn },
    rows: movements.map((m) => {
      balance += m.qty;
      const ref = refs.get(refKey(m.refType, m.refId));
      return {
        id: m.id,
        date: toDateInput(m.date),
        type: m.type,
        warehouse: m.warehouse.name,
        qty: m.qty,
        balance,
        unitCost: showCost ? fromBig(m.unitCost) : null,
        refNumber: ref?.number ?? "",
        refHref: ref?.href,
        party: ref?.party,
      };
    }),
  };
}

export async function warehouseOptions(ctx: Ctx, opts: { includeVirtual?: boolean } = {}) {
  return db.warehouse.findMany({
    where: { businessId: ctx.businessId, isActive: true, ...(opts.includeVirtual ? {} : { isVirtual: false }) },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    select: { id: true, name: true, nameBn: true, isDefault: true },
  });
}
export type WarehouseOption = Awaited<ReturnType<typeof warehouseOptions>>[number];
