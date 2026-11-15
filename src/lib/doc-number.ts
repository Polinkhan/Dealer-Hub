/**
 * Gapless document numbers: PREFIX-YYYY-00001, one sequence per business,
 * per document key, per year. Call inside the posting transaction so a
 * failed post does not consume a number.
 */
import type { Tx } from "./db";
import type { Ctx } from "./context";
import { toDateInput } from "./dates";

export const DOC_KEYS = [
  "SALE",
  "PURCHASE",
  "SALE_RETURN",
  "PURCHASE_RETURN",
  "PAYMENT_IN",
  "PAYMENT_OUT",
  "EXPENSE",
  "ACCOUNT_TRANSFER",
  "STOCK_TRANSFER",
  "STOCK_ADJUSTMENT",
] as const;

export type DocKey = (typeof DOC_KEYS)[number];

export const DEFAULT_PREFIXES: Record<DocKey, string> = {
  SALE: "INV",
  PURCHASE: "PUR",
  SALE_RETURN: "SR",
  PURCHASE_RETURN: "PR",
  PAYMENT_IN: "RCV",
  PAYMENT_OUT: "PAY",
  EXPENSE: "EXP",
  ACCOUNT_TRANSFER: "TRF",
  STOCK_TRANSFER: "STR",
  STOCK_ADJUSTMENT: "ADJ",
};

export function parsePrefixes(json: string | null | undefined): Record<DocKey, string> {
  let overrides: Partial<Record<DocKey, string>> = {};
  try {
    overrides = json ? JSON.parse(json) : {};
  } catch {
    overrides = {};
  }
  const result = { ...DEFAULT_PREFIXES };
  for (const key of DOC_KEYS) {
    const value = overrides[key];
    if (typeof value === "string" && value.trim()) result[key] = value.trim().toUpperCase();
  }
  return result;
}

async function increment(tx: Tx, businessId: string, key: string, year: number): Promise<number> {
  const counter = await tx.counter.upsert({
    where: { businessId_key_year: { businessId, key, year } },
    create: { businessId, key, year, value: 1 },
    update: { value: { increment: 1 } },
  });
  return counter.value;
}

export async function nextDocNumber(tx: Tx, ctx: Ctx, key: DocKey, date: Date): Promise<string> {
  const year = Number(toDateInput(date).slice(0, 4));
  const value = await increment(tx, ctx.businessId, key, year);
  const business = await tx.business.findUniqueOrThrow({
    where: { id: ctx.businessId },
    select: { docPrefixes: true },
  });
  const prefix = parsePrefixes(business.docPrefixes)[key];
  return `${prefix}-${year}-${String(value).padStart(5, "0")}`;
}

/** Party codes: C-0001 for customers, S-0001 for suppliers (one sequence, not per year). */
export async function nextPartyCode(tx: Tx, ctx: Ctx, kind: "CUSTOMER" | "SUPPLIER"): Promise<string> {
  const value = await increment(tx, ctx.businessId, `PARTY_${kind}`, 0);
  return `${kind === "CUSTOMER" ? "C" : "S"}-${String(value).padStart(4, "0")}`;
}
