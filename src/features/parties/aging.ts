import "server-only";
import type { Ctx } from "@/lib/context";
import { daysBetween } from "@/lib/dates";
import type { Db } from "@/lib/db";
import { fromBig } from "@/lib/money";

export interface Aging {
  balance: number;
  /** Unpaid amounts by age in days: 0–30, 31–60, 61–90, 90+. */
  buckets: [number, number, number, number];
  /** Date of the oldest debit not yet covered by payments. */
  oldestUnpaid: Date | null;
}

const EMPTY: Aging = { balance: 0, buckets: [0, 0, 0, 0], oldestUnpaid: null };

/**
 * First-in-first-out due aging. All credits (payments, returns) settle the
 * oldest debits (sales, opening balance) first; whatever debit remains is
 * unpaid and bucketed by its age on `asOf`.
 */
export async function computeAging(db: Db, ctx: Ctx, partyIds: string[], asOf = new Date()): Promise<Map<string, Aging>> {
  const result = new Map<string, Aging>();
  if (partyIds.length === 0) return result;

  const entries = await db.partyLedgerEntry.findMany({
    where: { businessId: ctx.businessId, partyId: { in: partyIds }, date: { lte: asOf } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: { partyId: true, date: true, debit: true, credit: true },
  });

  const byParty = new Map<string, typeof entries>();
  for (const e of entries) {
    if (!byParty.has(e.partyId)) byParty.set(e.partyId, []);
    byParty.get(e.partyId)!.push(e);
  }

  for (const id of partyIds) {
    const rows = byParty.get(id) ?? [];
    let credits = rows.reduce((s, r) => s + fromBig(r.credit), 0);
    const debitTotal = rows.reduce((s, r) => s + fromBig(r.debit), 0);
    const aging: Aging = { balance: debitTotal - credits, buckets: [0, 0, 0, 0], oldestUnpaid: null };

    for (const r of rows) {
      const debit = fromBig(r.debit);
      if (debit <= 0) continue;
      const covered = Math.min(debit, credits);
      credits -= covered;
      const unpaid = debit - covered;
      if (unpaid <= 0) continue;
      aging.oldestUnpaid ??= r.date;
      const age = daysBetween(r.date, asOf);
      const bucket = age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3;
      aging.buckets[bucket] += unpaid;
    }
    result.set(id, aging.balance === 0 && !aging.oldestUnpaid ? { ...EMPTY } : aging);
  }
  return result;
}

/** Overdue when credit days are set, the party owes us, and the oldest unpaid debit is older than allowed. */
export function isOverdue(aging: Aging | undefined, creditDays: number, asOf = new Date()): boolean {
  if (!aging || creditDays <= 0 || aging.balance <= 0 || !aging.oldestUnpaid) return false;
  return daysBetween(aging.oldestUnpaid, asOf) > creditDays;
}
