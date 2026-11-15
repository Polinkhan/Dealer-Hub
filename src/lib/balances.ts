/**
 * Balance queries. Balances are always aggregated from the ledgers, never
 * stored on a document or master record.
 *
 * - stock on hand  = Σ StockMovement.qty
 * - party balance  = Σ debit − Σ credit   (positive: the party owes us)
 * - account balance = Σ amountIn − Σ amountOut
 */
import type { Db } from "./db";
import type { Ctx } from "./context";
import { AppError, InsufficientStockError } from "./errors";
import { formatQty } from "./qty";

// ─────────────────────────── Stock ───────────────────────────

export const stockKey = (productId: string, warehouseId: string) => `${productId}:${warehouseId}`;

/** On-hand per (product, warehouse). Key: `${productId}:${warehouseId}`. */
export async function getStockLevels(
  db: Db,
  ctx: Ctx,
  filter: { productIds?: string[]; warehouseId?: string } = {},
): Promise<Map<string, number>> {
  const rows = await db.stockMovement.groupBy({
    by: ["productId", "warehouseId"],
    where: {
      businessId: ctx.businessId,
      ...(filter.productIds ? { productId: { in: filter.productIds } } : {}),
      ...(filter.warehouseId ? { warehouseId: filter.warehouseId } : {}),
    },
    _sum: { qty: true },
  });
  return new Map(rows.map((r) => [stockKey(r.productId, r.warehouseId), r._sum.qty ?? 0]));
}

/** On-hand per product, summed over real (non-virtual) warehouses, or one warehouse. */
export async function getStockByProduct(
  db: Db,
  ctx: Ctx,
  opts: { warehouseId?: string; productIds?: string[] } = {},
): Promise<Map<string, number>> {
  const rows = await db.stockMovement.groupBy({
    by: ["productId"],
    where: {
      businessId: ctx.businessId,
      ...(opts.warehouseId ? { warehouseId: opts.warehouseId } : { warehouse: { isVirtual: false } }),
      ...(opts.productIds ? { productId: { in: opts.productIds } } : {}),
    },
    _sum: { qty: true },
  });
  return new Map(rows.map((r) => [r.productId, r._sum.qty ?? 0]));
}

export async function getOnHand(db: Db, ctx: Ctx, productId: string, warehouseId: string): Promise<number> {
  const agg = await db.stockMovement.aggregate({
    where: { businessId: ctx.businessId, productId, warehouseId },
    _sum: { qty: true },
  });
  return agg._sum.qty ?? 0;
}

/**
 * Throw InsufficientStockError when any line needs more than is on hand in
 * `warehouseId`, unless the business allows negative stock. `lines` may
 * repeat a product; quantities are summed first.
 */
export async function assertStockAvailable(
  db: Db,
  ctx: Ctx,
  warehouseId: string,
  lines: Array<{ productId: string; qty: number }>,
): Promise<void> {
  const business = await db.business.findUniqueOrThrow({
    where: { id: ctx.businessId },
    select: { allowNegativeStock: true },
  });
  if (business.allowNegativeStock) return;

  const required = new Map<string, number>();
  for (const l of lines) required.set(l.productId, (required.get(l.productId) ?? 0) + l.qty);
  const productIds = [...required.keys()];
  if (productIds.length === 0) return;

  const levels = await getStockByProduct(db, ctx, { warehouseId, productIds });
  for (const [productId, qty] of required) {
    const available = levels.get(productId) ?? 0;
    if (available < qty) {
      const product = await db.product.findUnique({ where: { id: productId }, select: { name: true } });
      throw new InsufficientStockError(product?.name ?? productId, formatQty(available), formatQty(qty));
    }
  }
}

/**
 * After an edit or cancel, make sure no product went below zero in
 * `warehouseId` (e.g. cancelling a purchase whose goods were already sold).
 */
export async function assertNonNegativeStock(db: Db, ctx: Ctx, warehouseId: string, productIds: string[]): Promise<void> {
  if (productIds.length === 0) return;
  const business = await db.business.findUniqueOrThrow({
    where: { id: ctx.businessId },
    select: { allowNegativeStock: true },
  });
  if (business.allowNegativeStock) return;
  const levels = await getStockByProduct(db, ctx, { warehouseId, productIds: [...new Set(productIds)] });
  for (const [productId, qty] of levels) {
    if (qty < 0) {
      const product = await db.product.findUnique({ where: { id: productId }, select: { name: true } });
      throw new AppError("stockWouldGoNegative", { product: product?.name ?? productId, short: formatQty(-qty) });
    }
  }
}

// ─────────────────────────── Parties ───────────────────────────

export async function getPartyBalance(
  db: Db,
  ctx: Ctx,
  partyId: string,
  opts: { before?: Date; until?: Date } = {},
): Promise<number> {
  const agg = await db.partyLedgerEntry.aggregate({
    where: {
      businessId: ctx.businessId,
      partyId,
      ...(opts.before || opts.until
        ? { date: { ...(opts.before ? { lt: opts.before } : {}), ...(opts.until ? { lte: opts.until } : {}) } }
        : {}),
    },
    _sum: { debit: true, credit: true },
  });
  return Number(agg._sum.debit ?? 0n) - Number(agg._sum.credit ?? 0n);
}

/** Balance per party id. Parties with no ledger rows are absent (balance 0). */
export async function getPartyBalances(db: Db, ctx: Ctx, partyIds?: string[]): Promise<Map<string, number>> {
  const rows = await db.partyLedgerEntry.groupBy({
    by: ["partyId"],
    where: { businessId: ctx.businessId, ...(partyIds ? { partyId: { in: partyIds } } : {}) },
    _sum: { debit: true, credit: true },
  });
  return new Map(rows.map((r) => [r.partyId, Number(r._sum.debit ?? 0n) - Number(r._sum.credit ?? 0n)]));
}

// ─────────────────────────── Accounts ───────────────────────────

export async function getAccountBalance(
  db: Db,
  ctx: Ctx,
  accountId: string,
  opts: { before?: Date } = {},
): Promise<number> {
  const agg = await db.accountEntry.aggregate({
    where: { businessId: ctx.businessId, accountId, ...(opts.before ? { date: { lt: opts.before } } : {}) },
    _sum: { amountIn: true, amountOut: true },
  });
  return Number(agg._sum.amountIn ?? 0n) - Number(agg._sum.amountOut ?? 0n);
}

export async function getAccountBalances(db: Db, ctx: Ctx, opts: { before?: Date } = {}): Promise<Map<string, number>> {
  const rows = await db.accountEntry.groupBy({
    by: ["accountId"],
    where: { businessId: ctx.businessId, ...(opts.before ? { date: { lt: opts.before } } : {}) },
    _sum: { amountIn: true, amountOut: true },
  });
  return new Map(rows.map((r) => [r.accountId, Number(r._sum.amountIn ?? 0n) - Number(r._sum.amountOut ?? 0n)]));
}
