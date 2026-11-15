/**
 * Low-level writers for the three ledgers: StockMovement, PartyLedgerEntry
 * and AccountEntry. Every row points back at the document that created it
 * through (refType, refId), so unposting a document is "delete by ref".
 *
 * Feature services call these from their post…/unpost… functions, always
 * inside one transaction with the document write.
 */
import type {
  AccountEntryType,
  LedgerEntryType,
  RefType,
  StockMovementType,
} from "@/generated/prisma/enums";
import type { Tx } from "./db";
import type { Ctx } from "./context";
import { toBig } from "./money";

export interface LedgerRef {
  refType: RefType;
  refId: string;
  /** Business date the rows are posted on. */
  date: Date;
}

export interface StockLine {
  productId: string;
  warehouseId: string;
  type: StockMovementType;
  /** signed milli-units: + in, − out */
  qty: number;
  /** paisa per unit */
  unitCost: number;
}

export async function addStockMovements(tx: Tx, ctx: Ctx, ref: LedgerRef, lines: StockLine[]): Promise<void> {
  const rows = lines.filter((l) => l.qty !== 0);
  if (rows.length === 0) return;
  await tx.stockMovement.createMany({
    data: rows.map((l) => ({
      businessId: ctx.businessId,
      productId: l.productId,
      warehouseId: l.warehouseId,
      date: ref.date,
      type: l.type,
      qty: l.qty,
      unitCost: toBig(l.unitCost),
      refType: ref.refType,
      refId: ref.refId,
    })),
  });
}

export interface PartyEntryInput {
  partyId: string;
  type: LedgerEntryType;
  /** paisa: the party owes us more */
  debit?: number;
  /** paisa: the party owes us less */
  credit?: number;
  note?: string | null;
}

export async function addPartyEntry(tx: Tx, ctx: Ctx, ref: LedgerRef, entry: PartyEntryInput): Promise<void> {
  const debit = entry.debit ?? 0;
  const credit = entry.credit ?? 0;
  if (debit === 0 && credit === 0) return;
  await tx.partyLedgerEntry.create({
    data: {
      businessId: ctx.businessId,
      partyId: entry.partyId,
      date: ref.date,
      type: entry.type,
      debit: toBig(debit),
      credit: toBig(credit),
      refType: ref.refType,
      refId: ref.refId,
      note: entry.note ?? null,
    },
  });
}

export interface AccountEntryInput {
  accountId: string;
  type: AccountEntryType;
  amountIn?: number;
  amountOut?: number;
  note?: string | null;
}

export async function addAccountEntry(tx: Tx, ctx: Ctx, ref: LedgerRef, entry: AccountEntryInput): Promise<void> {
  const amountIn = entry.amountIn ?? 0;
  const amountOut = entry.amountOut ?? 0;
  if (amountIn === 0 && amountOut === 0) return;
  await tx.accountEntry.create({
    data: {
      businessId: ctx.businessId,
      accountId: entry.accountId,
      date: ref.date,
      type: entry.type,
      amountIn: toBig(amountIn),
      amountOut: toBig(amountOut),
      refType: ref.refType,
      refId: ref.refId,
      note: entry.note ?? null,
    },
  });
}

/**
 * Delete every ledger row a document created. Returns the product ids whose
 * stock changed, so the caller can recompute their average cost.
 */
export async function removeLedgerRows(tx: Tx, ctx: Ctx, refType: RefType, refId: string): Promise<string[]> {
  const where = { businessId: ctx.businessId, refType, refId };
  const moved = await tx.stockMovement.findMany({ where, select: { productId: true }, distinct: ["productId"] });
  await tx.stockMovement.deleteMany({ where });
  await tx.partyLedgerEntry.deleteMany({ where });
  await tx.accountEntry.deleteMany({ where });
  return moved.map((m) => m.productId);
}

/**
 * Recompute Product.avgCost by replaying the product's stock movements in
 * date order (weighted average). Transfers are internal and skipped; the
 * virtual Direct Delivery warehouse is excluded because direct sales carry
 * the exact landed cost of their own purchase.
 */
export async function recomputeAvgCost(tx: Tx, ctx: Ctx, productIds: Iterable<string>): Promise<void> {
  for (const productId of new Set(productIds)) {
    const movements = await tx.stockMovement.findMany({
      where: {
        businessId: ctx.businessId,
        productId,
        warehouse: { isVirtual: false },
        type: { notIn: ["TRANSFER_IN", "TRANSFER_OUT"] },
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { qty: true, unitCost: true },
    });

    let onHand = 0;
    let avg = 0;
    for (const m of movements) {
      const cost = Number(m.unitCost);
      if (m.qty > 0) {
        avg = onHand <= 0 ? cost : Math.round((onHand * avg + m.qty * cost) / (onHand + m.qty));
      }
      onHand += m.qty;
    }

    if (movements.length > 0) {
      await tx.product.update({ where: { id: productId }, data: { avgCost: toBig(avg) } });
    }
  }
}
