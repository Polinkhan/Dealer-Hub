/**
 * Money helpers. Money is always an integer number of paisa (৳1 = 100 paisa).
 *
 * - The database stores BigInt; services convert with `toPaisa()` / `fromBig()`.
 * - The UI only ever handles `number` paisa and formats with `formatMoney()`.
 */

export type Locale = "en" | "bn";

export const PAISA_PER_TAKA = 100;

/** BigInt (from Prisma) → number paisa. Safe up to ~9e15 paisa. */
export function fromBig(value: bigint | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === "bigint" ? Number(value) : value;
}

/** number paisa → BigInt for Prisma. Rounds to a whole paisa. */
export function toBig(paisa: number): bigint {
  return BigInt(Math.round(paisa));
}

/** Taka (may have decimals) → integer paisa. */
export function takaToPaisa(taka: number): number {
  return Math.round(taka * PAISA_PER_TAKA);
}

/** Integer paisa → taka as a number (for inputs). */
export function paisaToTaka(paisa: number): number {
  return paisa / PAISA_PER_TAKA;
}

/** Parse what a person typed ("1,25,000.50", "১২৫০") into paisa. Returns null if not a number. */
export function parseMoneyInput(text: string): number | null {
  const normalized = normalizeDigits(text).replace(/[,\s৳]/g, "");
  if (normalized === "" || normalized === "-") return null;
  if (!/^-?\d*(\.\d{0,2})?$/.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? takaToPaisa(n) : null;
}

/** Bangla digits → ASCII digits. */
export function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
}

const formatters = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: Locale, fractionDigits: number) {
  const key = `${locale}:${fractionDigits}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-IN", {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    formatters.set(key, f);
  }
  return f;
}

export interface FormatMoneyOptions {
  /** Prefix with ৳ (default true). */
  symbol?: boolean;
  /** Show paisa decimals (default true). */
  decimals?: boolean;
}

/** 12500050 → "৳ 1,25,000.50" (en) or "৳ ১,২৫,০০০.৫০" (bn). */
export function formatMoney(
  paisa: number,
  locale: Locale = "en",
  { symbol = true, decimals = true }: FormatMoneyOptions = {},
): string {
  const taka = paisa / PAISA_PER_TAKA;
  const text = numberFormat(locale, decimals ? 2 : 0).format(Math.abs(taka));
  const sign = paisa < 0 ? "-" : "";
  return symbol ? `${sign}৳ ${text}` : `${sign}${text}`;
}

/** Plain number for inputs and CSV: 12500050 → "125000.50". */
export function paisaToInputString(paisa: number): string {
  return (paisa / PAISA_PER_TAKA).toFixed(2).replace(/\.00$/, "");
}

/** round(qtyMilli × unitPricePaisa / 1000), the one line-total formula used everywhere. */
export function lineTotal(qtyMilli: number, unitPricePaisa: number): number {
  return Math.round((qtyMilli * unitPricePaisa) / 1000);
}

/** Sum of a list of paisa amounts. */
export function sumPaisa(values: Array<number | bigint | null | undefined>): number {
  return values.reduce<number>((acc, v) => acc + fromBig(v), 0);
}
