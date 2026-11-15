import "server-only";
import type { DocStatus } from "@/generated/prisma/enums";
import { cancelLinkedPayments, createInlinePayment } from "@/features/payments/service";
import { audit } from "@/lib/audit";
import { assertNonNegativeStock } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { lineTotals } from "@/lib/costing";
import { dateRangeWhere, fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction } from "@/lib/db";
import { nextDocNumber } from "@/lib/doc-number";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import { addPartyEntry, addStockMovements, recomputeAvgCost, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwnedMany } from "@/lib/ownership";
import { formatQty } from "@/lib/qty";
import { nn } from "@/lib/zod";
import type { SaleReturnInput } from "./schema";

/**
 * Goods coming back from a customer: stock in at the cost they left with,
 * customer credited. A walk-in return must be refunded in full. Returns are
 * not edited; cancel and enter again.
 */
export async function createSaleReturn(ctx: Ctx, input: SaleReturnInput): Promise<{ id: string; number: string }> {
  return transaction(async (tx) => {
    await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));
    const warehouse = await tx.warehouse.findFirst({ where: { id: input.warehouseId, businessId: ctx.businessId } });
    if (!warehouse) throw new NotFoundError("warehouse");
    if (warehouse.isVirtual) throw new ValidationError("virtualWarehouse");

    let customerId = input.customerId;
    const costs = new Map<string, number>();

    if (input.saleId) {
      const sale = await tx.sale.findFirst({
        where: { id: input.saleId, businessId: ctx.businessId, status: "ACTIVE" },
        include: { items: true },
      });
      if (!sale) throw new NotFoundError("sale");
      customerId = sale.customerId;

      const returned = await tx.saleReturnItem.groupBy({
        by: ["productId"],
        where: { return: { saleId: sale.id, status: "ACTIVE" } },
        _sum: { qty: true },
      });
      const returnedMap = new Map(returned.map((r) => [r.productId, r._sum.qty ?? 0]));
      const wanted = new Map<string, number>();
      for (const l of input.items) wanted.set(l.productId, (wanted.get(l.productId) ?? 0) + l.qty);
      for (const [productId, qty] of wanted) {
        const lines = sale.items.filter((i) => i.productId === productId);
        const sold = lines.reduce((s, i) => s + i.qty, 0);
        const max = sold - (returnedMap.get(productId) ?? 0);
        if (qty > max) {
          const product = await tx.product.findUnique({ where: { id: productId }, select: { name: true } });
          throw new ValidationError("returnExceeds", { product: product?.name ?? "", max: formatQty(Math.max(0, max)) });
        }
        // Goods come back at the weighted cost they were sold at.
        const costValue = lines.reduce((s, i) => s + i.qty * fromBig(i.unitCost), 0);
        costs.set(productId, sold > 0 ? Math.round(costValue / sold) : 0);
      }
    } else {
      if (!customerId) throw new ValidationError("returnNeedsCustomer");
      const products = await tx.product.findMany({
        where: { id: { in: input.items.map((i) => i.productId) } },
        select: { id: true, avgCost: true, purchasePrice: true },
      });
      for (const p of products) costs.set(p.id, fromBig(p.avgCost) || fromBig(p.purchasePrice));
    }
    if (customerId) {
      const party = await tx.party.findFirst({ where: { id: customerId, businessId: ctx.businessId } });
      if (!party) throw new NotFoundError("customer");
    }

    const totals = lineTotals(input.items);
    const total = totals.reduce((s, v) => s + v, 0);
    if (!customerId && (!input.refund || input.refund.amount < total || input.refund.method === "CHEQUE")) {
      throw new ValidationError("walkInRefundFull");
    }

    const date = fromDateInput(input.date);
    const number = await nextDocNumber(tx, ctx, "SALE_RETURN", date);
    const ret = await tx.saleReturn.create({
      data: {
        businessId: ctx.businessId,
        number,
        date,
        customerId,
        warehouseId: input.warehouseId,
        saleId: input.saleId,
        total: toBig(total),
        note: nn(input.note),
        createdById: ctx.userId,
        items: {
          create: input.items.map((l, i) => ({
            productId: l.productId,
            qty: l.qty,
            unitPrice: toBig(l.unitPrice),
            lineTotal: toBig(totals[i]),
            unitCost: toBig(costs.get(l.productId) ?? 0),
          })),
        },
      },
    });

    const ref = { refType: "SALE_RETURN" as const, refId: ret.id, date };
    await addStockMovements(
      tx,
      ctx,
      ref,
      input.items.map((l) => ({ productId: l.productId, warehouseId: input.warehouseId, type: "SALE_RETURN", qty: l.qty, unitCost: costs.get(l.productId) ?? 0 })),
    );
    if (customerId) await addPartyEntry(tx, ctx, ref, { partyId: customerId, type: "SALE_RETURN", credit: total });
    await recomputeAvgCost(tx, ctx, input.items.map((i) => i.productId));
    await createInlinePayment(tx, ctx, input.refund, {
      date,
      direction: "OUT",
      partyId: customerId,
      links: { saleReturnId: ret.id },
    });
    await audit(tx, ctx, "CREATE", "SaleReturn", ret.id, `${number} total ${total}`);
    return { id: ret.id, number };
  });
}

export async function cancelSaleReturn(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const ret = await tx.saleReturn.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: true } });
    if (!ret) throw new NotFoundError("saleReturn");
    if (ret.status === "CANCELLED") throw new AppError("cancelledDoc");
    const productIds = await removeLedgerRows(tx, ctx, "SALE_RETURN", id);
    await recomputeAvgCost(tx, ctx, productIds);
    await tx.saleReturn.update({ where: { id }, data: { status: "CANCELLED" } });
    await cancelLinkedPayments(tx, ctx, { saleReturnId: id });
    // The returned goods may already have been sold again.
    await assertNonNegativeStock(tx, ctx, ret.warehouseId, ret.items.map((i) => i.productId));
    await audit(tx, ctx, "CANCEL", "SaleReturn", id, ret.number);
  });
}

export interface SaleReturnRow {
  id: string;
  number: string;
  date: string;
  customerName: string;
  saleNumber: string | null;
  saleId: string | null;
  warehouseName: string;
  itemsSummary: string;
  total: number;
  refunded: number;
  status: DocStatus;
}

export async function listSaleReturns(ctx: Ctx, params: ListParams, range: { from: string; to: string }): Promise<Paged<SaleReturnRow>> {
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(range.from, range.to),
    ...(params.q
      ? { OR: [{ number: { contains: params.q } }, { customer: { name: { contains: params.q } } }, { sale: { number: { contains: params.q } } }] }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.saleReturn.count({ where }),
    db.saleReturn.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        customer: { select: { name: true } },
        sale: { select: { number: true, walkInName: true } },
        warehouse: { select: { name: true } },
        items: { include: { product: { select: { name: true } } } },
        payments: { where: { status: "CLEARED" }, select: { amount: true } },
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
      customerName: r.customer?.name ?? r.sale?.walkInName ?? "",
      saleNumber: r.sale?.number ?? null,
      saleId: r.saleId,
      warehouseName: r.warehouse.name,
      itemsSummary: r.items.map((i) => `${i.product.name} × ${formatQty(i.qty)}`).join(", "),
      total: fromBig(r.total),
      refunded: r.payments.reduce((s, p) => s + fromBig(p.amount), 0),
      status: r.status,
    })),
  };
}

/** What can still be returned from a memo (for prefilling the return form). */
export async function returnableItems(ctx: Ctx, saleId: string) {
  const sale = await db.sale.findFirst({
    where: { id: saleId, businessId: ctx.businessId, status: "ACTIVE" },
    include: { items: true, customer: { select: { id: true, name: true } } },
  });
  if (!sale) throw new NotFoundError("sale");
  const returned = await db.saleReturnItem.groupBy({
    by: ["productId"],
    where: { return: { saleId, status: "ACTIVE" } },
    _sum: { qty: true },
  });
  const returnedMap = new Map(returned.map((r) => [r.productId, r._sum.qty ?? 0]));
  const byProduct = new Map<string, { productId: string; sold: number; unitPrice: number }>();
  for (const i of sale.items) {
    const prev = byProduct.get(i.productId);
    byProduct.set(i.productId, { productId: i.productId, sold: (prev?.sold ?? 0) + i.qty, unitPrice: fromBig(i.unitPrice) });
  }
  return {
    saleId: sale.id,
    number: sale.number,
    customer: sale.customer,
    warehouseId: sale.isDirectDelivery ? null : sale.warehouseId,
    items: [...byProduct.values()]
      .map((i) => ({ ...i, max: i.sold - (returnedMap.get(i.productId) ?? 0) }))
      .filter((i) => i.max > 0),
  };
}

/** Look a memo up by its number (as typed on the return form). */
export async function returnableItemsByNumber(ctx: Ctx, number: string) {
  const sale = await db.sale.findFirst({
    where: { businessId: ctx.businessId, number: number.trim().toUpperCase(), status: "ACTIVE" },
    select: { id: true },
  });
  return sale ? returnableItems(ctx, sale.id) : null;
}
export type Returnable = NonNullable<Awaited<ReturnType<typeof returnableItemsByNumber>>>;
