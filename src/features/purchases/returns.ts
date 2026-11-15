import "server-only";
import type { DocStatus } from "@/generated/prisma/enums";
import { cancelLinkedPayments, createInlinePayment } from "@/features/payments/service";
import { audit } from "@/lib/audit";
import { assertStockAvailable } from "@/lib/balances";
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
import type { PurchaseReturnInput } from "./schema";
import { assertRealWarehouse, assertSupplier } from "./service";

/**
 * Goods sent back to a supplier: stock out, supplier debited (we owe less).
 * Returns are not edited; cancel and enter again.
 */
export async function createPurchaseReturn(ctx: Ctx, input: PurchaseReturnInput): Promise<{ id: string; number: string }> {
  return transaction(async (tx) => {
    await assertSupplier(tx, ctx, input.supplierId);
    await assertRealWarehouse(tx, ctx, input.warehouseId);
    await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));

    if (input.purchaseId) {
      const purchase = await tx.purchase.findFirst({
        where: { id: input.purchaseId, businessId: ctx.businessId, supplierId: input.supplierId, status: "ACTIVE" },
        include: { items: true },
      });
      if (!purchase) throw new NotFoundError("purchase");
      const returned = await tx.purchaseReturnItem.groupBy({
        by: ["productId"],
        where: { return: { purchaseId: purchase.id, status: "ACTIVE" } },
        _sum: { qty: true },
      });
      const returnedMap = new Map(returned.map((r) => [r.productId, r._sum.qty ?? 0]));
      const wanted = new Map<string, number>();
      for (const l of input.items) wanted.set(l.productId, (wanted.get(l.productId) ?? 0) + l.qty);
      for (const [productId, qty] of wanted) {
        const bought = purchase.items.filter((i) => i.productId === productId).reduce((s, i) => s + i.qty, 0);
        const max = bought - (returnedMap.get(productId) ?? 0);
        if (qty > max) {
          const product = await tx.product.findUnique({ where: { id: productId }, select: { name: true } });
          throw new ValidationError("returnExceeds", { product: product?.name ?? "", max: formatQty(Math.max(0, max)) });
        }
      }
    }

    await assertStockAvailable(tx, ctx, input.warehouseId, input.items);
    const date = fromDateInput(input.date);
    const totals = lineTotals(input.items);
    const total = totals.reduce((s, v) => s + v, 0);
    const products = await tx.product.findMany({
      where: { id: { in: input.items.map((i) => i.productId) } },
      select: { id: true, avgCost: true, purchasePrice: true },
    });
    const cost = new Map(products.map((p) => [p.id, fromBig(p.avgCost) || fromBig(p.purchasePrice)]));

    const number = await nextDocNumber(tx, ctx, "PURCHASE_RETURN", date);
    const ret = await tx.purchaseReturn.create({
      data: {
        businessId: ctx.businessId,
        number,
        date,
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        purchaseId: input.purchaseId,
        total: toBig(total),
        note: nn(input.note),
        createdById: ctx.userId,
        items: {
          create: input.items.map((l, i) => ({
            productId: l.productId,
            qty: l.qty,
            unitPrice: toBig(l.unitPrice),
            lineTotal: toBig(totals[i]),
          })),
        },
      },
    });

    const ref = { refType: "PURCHASE_RETURN" as const, refId: ret.id, date };
    await addStockMovements(
      tx,
      ctx,
      ref,
      input.items.map((l) => ({ productId: l.productId, warehouseId: input.warehouseId, type: "PURCHASE_RETURN", qty: -l.qty, unitCost: cost.get(l.productId) ?? 0 })),
    );
    await addPartyEntry(tx, ctx, ref, { partyId: input.supplierId, type: "PURCHASE_RETURN", debit: total });
    await recomputeAvgCost(tx, ctx, input.items.map((i) => i.productId));
    await createInlinePayment(tx, ctx, input.refund, {
      date,
      direction: "IN",
      partyId: input.supplierId,
      links: { purchaseReturnId: ret.id },
    });
    await audit(tx, ctx, "CREATE", "PurchaseReturn", ret.id, `${number} total ${total}`);
    return { id: ret.id, number };
  });
}

export async function cancelPurchaseReturn(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const ret = await tx.purchaseReturn.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!ret) throw new NotFoundError("purchaseReturn");
    if (ret.status === "CANCELLED") throw new AppError("cancelledDoc");
    const productIds = await removeLedgerRows(tx, ctx, "PURCHASE_RETURN", id);
    await recomputeAvgCost(tx, ctx, productIds);
    await tx.purchaseReturn.update({ where: { id }, data: { status: "CANCELLED" } });
    await cancelLinkedPayments(tx, ctx, { purchaseReturnId: id });
    await audit(tx, ctx, "CANCEL", "PurchaseReturn", id, ret.number);
  });
}

export interface PurchaseReturnRow {
  id: string;
  number: string;
  date: string;
  supplierName: string;
  purchaseNumber: string | null;
  purchaseId: string | null;
  warehouseName: string;
  itemsSummary: string;
  total: number;
  refunded: number;
  status: DocStatus;
}

export async function listPurchaseReturns(ctx: Ctx, params: ListParams, range: { from: string; to: string }): Promise<Paged<PurchaseReturnRow>> {
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(range.from, range.to),
    ...(params.q ? { OR: [{ number: { contains: params.q } }, { supplier: { name: { contains: params.q } } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.purchaseReturn.count({ where }),
    db.purchaseReturn.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        supplier: { select: { name: true } },
        purchase: { select: { number: true } },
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
      supplierName: r.supplier.name,
      purchaseNumber: r.purchase?.number ?? null,
      purchaseId: r.purchaseId,
      warehouseName: r.warehouse.name,
      itemsSummary: r.items.map((i) => `${i.product.name} × ${formatQty(i.qty)}`).join(", "),
      total: fromBig(r.total),
      refunded: r.payments.reduce((s, p) => s + fromBig(p.amount), 0),
      status: r.status,
    })),
  };
}

/** What can still be returned from a purchase (for prefilling the return form). */
export async function purchaseReturnable(ctx: Ctx, purchaseId: string) {
  const p = await db.purchase.findFirst({
    where: { id: purchaseId, businessId: ctx.businessId, status: "ACTIVE", isDirectDelivery: false },
    include: { items: true, supplier: { select: { id: true, name: true } } },
  });
  if (!p) return null;
  const returned = await db.purchaseReturnItem.groupBy({
    by: ["productId"],
    where: { return: { purchaseId, status: "ACTIVE" } },
    _sum: { qty: true },
  });
  const returnedMap = new Map(returned.map((r) => [r.productId, r._sum.qty ?? 0]));
  const byProduct = new Map<string, { productId: string; bought: number; unitPrice: number }>();
  for (const i of p.items) {
    const prev = byProduct.get(i.productId);
    byProduct.set(i.productId, { productId: i.productId, bought: (prev?.bought ?? 0) + i.qty, unitPrice: fromBig(i.unitPrice) });
  }
  return {
    purchaseId: p.id,
    number: p.number,
    supplier: p.supplier,
    warehouseId: p.warehouseId,
    items: [...byProduct.values()]
      .map((i) => ({ productId: i.productId, unitPrice: i.unitPrice, max: i.bought - (returnedMap.get(i.productId) ?? 0) }))
      .filter((i) => i.max > 0),
  };
}
