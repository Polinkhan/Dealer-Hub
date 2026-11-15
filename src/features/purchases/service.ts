import "server-only";
import type { DocStatus } from "@/generated/prisma/enums";
import type { Purchase, PurchaseItem } from "@/generated/prisma/client";
import { cancelLinkedPayments, createInlinePayment } from "@/features/payments/service";
// Sales and purchases reference each other only for direct deliveries; the
// cycle is safe because both modules export functions called at runtime.
import { cancelSaleTx } from "@/features/sales/service";
import { audit } from "@/lib/audit";
import { assertNonNegativeStock } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { landedUnitCosts, lineTotals } from "@/lib/costing";
import { dateRangeWhere, fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction, type Tx } from "@/lib/db";
import { nextDocNumber } from "@/lib/doc-number";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import { addAccountEntry, addPartyEntry, addStockMovements, recomputeAvgCost, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwned, assertOwnedMany } from "@/lib/ownership";
import { nn } from "@/lib/zod";
import type { PurchaseInput } from "./schema";

// ─────────────────────────── Validation helpers ───────────────────────────

export async function assertSupplier(tx: Tx, ctx: Ctx, supplierId: string): Promise<void> {
  const party = await tx.party.findFirst({
    where: { id: supplierId, businessId: ctx.businessId, kind: { in: ["SUPPLIER", "BOTH"] } },
    select: { id: true },
  });
  if (!party) throw new NotFoundError("supplier");
}

/** A real (non-virtual) godown of this business. */
export async function assertRealWarehouse(tx: Tx, ctx: Ctx, warehouseId: string): Promise<void> {
  const w = await tx.warehouse.findFirst({ where: { id: warehouseId, businessId: ctx.businessId }, select: { isVirtual: true } });
  if (!w) throw new NotFoundError("warehouse");
  if (w.isVirtual) throw new ValidationError("virtualWarehouse");
}

export async function virtualWarehouseId(tx: Tx, ctx: Ctx): Promise<string> {
  const existing = await tx.warehouse.findFirst({ where: { businessId: ctx.businessId, isVirtual: true }, select: { id: true } });
  if (existing) return existing.id;
  const created = await tx.warehouse.create({
    data: { businessId: ctx.businessId, name: "Direct Delivery", nameBn: "সরাসরি ডেলিভারি", isVirtual: true },
  });
  return created.id;
}

// ─────────────────────────── Posting ───────────────────────────

type PurchaseWithItems = Purchase & { items: PurchaseItem[] };

async function postPurchase(tx: Tx, ctx: Ctx, p: PurchaseWithItems): Promise<void> {
  const ref = { refType: "PURCHASE" as const, refId: p.id, date: p.date };
  await addStockMovements(
    tx,
    ctx,
    ref,
    p.items.map((i) => ({ productId: i.productId, warehouseId: p.warehouseId, type: "PURCHASE", qty: i.qty, unitCost: fromBig(i.landedUnitCost) })),
  );
  await addPartyEntry(tx, ctx, ref, { partyId: p.supplierId, type: "PURCHASE", credit: fromBig(p.total) });
  const extra = fromBig(p.transportCost) + fromBig(p.labourCost);
  if (extra > 0 && p.costAccountId) {
    await addAccountEntry(tx, ctx, ref, { accountId: p.costAccountId, type: "PURCHASE_COST", amountOut: extra, note: p.number });
  }
  await recomputeAvgCost(tx, ctx, p.items.map((i) => i.productId));
}

async function unpostPurchase(tx: Tx, ctx: Ctx, p: PurchaseWithItems): Promise<void> {
  const productIds = await removeLedgerRows(tx, ctx, "PURCHASE", p.id);
  await recomputeAvgCost(tx, ctx, productIds);
}

function buildItems(input: Pick<PurchaseInput, "items" | "discount" | "transportCost" | "labourCost">) {
  const totals = lineTotals(input.items);
  const subTotal = totals.reduce((s, v) => s + v, 0);
  if (input.discount > subTotal) throw new ValidationError("discountTooHigh");
  const landed = landedUnitCosts(input.items, input.discount, input.transportCost + input.labourCost);
  return {
    subTotal,
    total: subTotal - input.discount,
    items: input.items.map((l, i) => ({
      productId: l.productId,
      qty: l.qty,
      unitPrice: toBig(l.unitPrice),
      lineTotal: toBig(totals[i]),
      landedUnitCost: toBig(landed[i]),
    })),
  };
}

// ─────────────────────────── Create / update / cancel ───────────────────────────

/** Create and post a purchase inside a transaction. Used directly by direct delivery. */
export async function createPurchaseTx(
  tx: Tx,
  ctx: Ctx,
  input: PurchaseInput,
  opts: { isDirectDelivery?: boolean } = {},
): Promise<PurchaseWithItems> {
  await assertSupplier(tx, ctx, input.supplierId);
  if (!opts.isDirectDelivery) await assertRealWarehouse(tx, ctx, input.warehouseId);
  await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));
  if (input.transportCost + input.labourCost > 0) {
    if (!input.costAccountId) throw new ValidationError("accountRequired");
    await assertOwned(tx, ctx, "account", input.costAccountId);
  }

  const date = fromDateInput(input.date);
  const built = buildItems(input);
  const number = await nextDocNumber(tx, ctx, "PURCHASE", date);
  const purchase = await tx.purchase.create({
    data: {
      businessId: ctx.businessId,
      number,
      date,
      supplierId: input.supplierId,
      warehouseId: input.warehouseId,
      supplierInvoiceNo: nn(input.supplierInvoiceNo),
      doNo: nn(input.doNo),
      vehicleNo: nn(input.vehicleNo),
      driverName: nn(input.driverName),
      driverPhone: nn(input.driverPhone),
      subTotal: toBig(built.subTotal),
      discount: toBig(input.discount),
      total: toBig(built.total),
      transportCost: toBig(input.transportCost),
      labourCost: toBig(input.labourCost),
      costAccountId: input.transportCost + input.labourCost > 0 ? input.costAccountId : null,
      isDirectDelivery: opts.isDirectDelivery ?? false,
      note: nn(input.note),
      createdById: ctx.userId,
      items: { create: built.items },
    },
    include: { items: true },
  });
  await postPurchase(tx, ctx, purchase);
  await createInlinePayment(tx, ctx, input.payment, {
    date,
    direction: "OUT",
    partyId: input.supplierId,
    links: { purchaseId: purchase.id },
  });
  await audit(tx, ctx, "CREATE", "Purchase", purchase.id, `${number} total ${built.total}`);
  return purchase;
}

export async function createPurchase(ctx: Ctx, input: PurchaseInput): Promise<{ id: string; number: string }> {
  return transaction(async (tx) => {
    const p = await createPurchaseTx(tx, ctx, input);
    return { id: p.id, number: p.number };
  });
}

export async function updatePurchase(ctx: Ctx, input: PurchaseInput & { id: string }): Promise<void> {
  await transaction(async (tx) => {
    const existing = await tx.purchase.findFirst({ where: { id: input.id, businessId: ctx.businessId }, include: { items: true } });
    if (!existing) throw new NotFoundError("purchase");
    if (existing.status === "CANCELLED") throw new AppError("cancelledDoc");
    if (existing.isDirectDelivery) throw new AppError("editDirect");
    await assertSupplier(tx, ctx, input.supplierId);
    await assertRealWarehouse(tx, ctx, input.warehouseId);
    await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));
    if (input.transportCost + input.labourCost > 0) {
      if (!input.costAccountId) throw new ValidationError("accountRequired");
      await assertOwned(tx, ctx, "account", input.costAccountId);
    }

    await unpostPurchase(tx, ctx, existing);
    const built = buildItems(input);
    await tx.purchaseItem.deleteMany({ where: { purchaseId: existing.id } });
    const updated = await tx.purchase.update({
      where: { id: existing.id },
      data: {
        date: fromDateInput(input.date),
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        supplierInvoiceNo: nn(input.supplierInvoiceNo),
        doNo: nn(input.doNo),
        vehicleNo: nn(input.vehicleNo),
        driverName: nn(input.driverName),
        driverPhone: nn(input.driverPhone),
        subTotal: toBig(built.subTotal),
        discount: toBig(input.discount),
        total: toBig(built.total),
        transportCost: toBig(input.transportCost),
        labourCost: toBig(input.labourCost),
        costAccountId: input.transportCost + input.labourCost > 0 ? input.costAccountId : null,
        note: nn(input.note),
        items: { create: built.items },
      },
      include: { items: true },
    });
    await postPurchase(tx, ctx, updated);
    // Fewer goods than before may leave a godown short if some were already sold.
    await assertNonNegativeStock(tx, ctx, existing.warehouseId, existing.items.map((i) => i.productId));
    await audit(tx, ctx, "UPDATE", "Purchase", existing.id, `${existing.number} total ${built.total}`);
  });
}

/** Cancel a purchase (and, for a direct delivery, its linked sale). Linked payments are cancelled too. */
export async function cancelPurchaseTx(tx: Tx, ctx: Ctx, id: string, opts: { fromLinkedSale?: boolean } = {}): Promise<void> {
  const p = await tx.purchase.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: true, directSale: { select: { id: true, status: true } } } });
  if (!p) throw new NotFoundError("purchase");
  if (p.status === "CANCELLED") {
    if (opts.fromLinkedSale) return;
    throw new AppError("cancelledDoc");
  }
  const activeReturns = await tx.purchaseReturn.count({ where: { purchaseId: id, status: "ACTIVE" } });
  if (activeReturns > 0) throw new ValidationError("hasReturns");

  if (p.directSale && p.directSale.status === "ACTIVE" && !opts.fromLinkedSale) {
    // The sale side must go first so the virtual godown never goes negative.
    await cancelSaleTx(tx, ctx, p.directSale.id, { fromLinkedPurchase: true });
  }
  await unpostPurchase(tx, ctx, p);
  await tx.purchase.update({ where: { id }, data: { status: "CANCELLED" } });
  await cancelLinkedPayments(tx, ctx, { purchaseId: id });
  await assertNonNegativeStock(tx, ctx, p.warehouseId, p.items.map((i) => i.productId));
  await audit(tx, ctx, "CANCEL", "Purchase", id, p.number);
}

export async function cancelPurchase(ctx: Ctx, id: string): Promise<void> {
  await transaction((tx) => cancelPurchaseTx(tx, ctx, id));
}

// ─────────────────────────── Queries ───────────────────────────

export interface PurchaseRow {
  id: string;
  number: string;
  date: string;
  supplierId: string;
  supplierName: string;
  doNo: string | null;
  supplierInvoiceNo: string | null;
  warehouseName: string;
  total: number;
  paid: number;
  itemsSummary: string;
  status: DocStatus;
  isDirectDelivery: boolean;
}

export interface PurchaseFilters {
  from: string;
  to: string;
  supplierId?: string;
  warehouseId?: string;
  status?: DocStatus;
}

export async function listPurchases(ctx: Ctx, params: ListParams, filters: PurchaseFilters): Promise<Paged<PurchaseRow>> {
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(filters.from, filters.to),
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    ...(filters.warehouseId ? { warehouseId: filters.warehouseId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(params.q
      ? {
          OR: [
            { number: { contains: params.q } },
            { doNo: { contains: params.q } },
            { supplierInvoiceNo: { contains: params.q } },
            { vehicleNo: { contains: params.q } },
            { supplier: { name: { contains: params.q } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.purchase.count({ where }),
    db.purchase.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        supplier: { select: { name: true } },
        warehouse: { select: { name: true } },
        items: { include: { product: { select: { name: true } } } },
        payments: { where: { status: "CLEARED", direction: "OUT" }, select: { amount: true } },
      },
    }),
  ]);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    rows: rows.map((p) => ({
      id: p.id,
      number: p.number,
      date: toDateInput(p.date),
      supplierId: p.supplierId,
      supplierName: p.supplier.name,
      doNo: p.doNo,
      supplierInvoiceNo: p.supplierInvoiceNo,
      warehouseName: p.warehouse.name,
      total: fromBig(p.total),
      paid: p.payments.reduce((s, x) => s + fromBig(x.amount), 0),
      itemsSummary: p.items.map((i) => i.product.name).join(", "),
      status: p.status,
      isDirectDelivery: p.isDirectDelivery,
    })),
  };
}

export async function getPurchase(ctx: Ctx, id: string) {
  const p = await db.purchase.findFirst({
    where: { id, businessId: ctx.businessId },
    include: {
      supplier: { select: { id: true, name: true, nameBn: true, phone: true, address: true } },
      warehouse: { select: { id: true, name: true, nameBn: true } },
      costAccount: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      items: { include: { product: { select: { name: true, nameBn: true, unit: { select: { shortName: true, nameBn: true } } } } } },
      payments: { include: { account: { select: { name: true } } }, orderBy: { date: "asc" } },
      returns: { select: { id: true, number: true, date: true, total: true, status: true } },
      directSale: { select: { id: true, number: true } },
    },
  });
  if (!p) throw new NotFoundError("purchase");
  return {
    id: p.id,
    number: p.number,
    date: toDateInput(p.date),
    status: p.status,
    supplier: p.supplier,
    warehouse: p.warehouse,
    supplierInvoiceNo: p.supplierInvoiceNo,
    doNo: p.doNo,
    vehicleNo: p.vehicleNo,
    driverName: p.driverName,
    driverPhone: p.driverPhone,
    subTotal: fromBig(p.subTotal),
    discount: fromBig(p.discount),
    total: fromBig(p.total),
    transportCost: fromBig(p.transportCost),
    labourCost: fromBig(p.labourCost),
    costAccountId: p.costAccountId,
    costAccountName: p.costAccount?.name ?? null,
    isDirectDelivery: p.isDirectDelivery,
    directSale: p.directSale,
    note: p.note,
    createdBy: p.createdBy.name,
    createdAt: p.createdAt.toISOString(),
    items: p.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      productName: i.product.name,
      productNameBn: i.product.nameBn,
      unit: i.product.unit.shortName,
      unitBn: i.product.unit.nameBn,
      qty: i.qty,
      unitPrice: fromBig(i.unitPrice),
      lineTotal: fromBig(i.lineTotal),
      landedUnitCost: fromBig(i.landedUnitCost),
    })),
    payments: p.payments.map((x) => ({
      id: x.id,
      number: x.number,
      date: toDateInput(x.date),
      amount: fromBig(x.amount),
      method: x.method,
      status: x.status,
      accountName: x.account.name,
    })),
    returns: p.returns.map((r) => ({ id: r.id, number: r.number, date: toDateInput(r.date), total: fromBig(r.total), status: r.status })),
  };
}
export type PurchaseDetail = Awaited<ReturnType<typeof getPurchase>>;
