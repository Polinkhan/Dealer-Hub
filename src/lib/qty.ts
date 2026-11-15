/**
 * Quantity helpers. Quantity is an integer number of milli-units
 * (1 bag = 1000, 2.5 kg = 2500). This lets any unit carry up to 3 decimals
 * while all arithmetic stays integer.
 */
import { normalizeDigits, type Locale } from "./money";

export const MILLI = 1000;

export function unitsToMilli(units: number): number {
  return Math.round(units * MILLI);
}

export function milliToUnits(milli: number): number {
  return milli / MILLI;
}

/** Parse typed text into milli-units. When `allowDecimal` is false only whole numbers pass. */
export function parseQtyInput(text: string, allowDecimal = true): number | null {
  const normalized = normalizeDigits(text).replace(/[,\s]/g, "");
  if (normalized === "") return null;
  const pattern = allowDecimal ? /^-?\d*(\.\d{0,3})?$/ : /^-?\d+$/;
  if (!pattern.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? unitsToMilli(n) : null;
}

const formatters = new Map<Locale, Intl.NumberFormat>();

/** 2500 → "2.5" ; 100000 → "100" ; bn → Bangla digits. */
export function formatQty(milli: number, locale: Locale = "en"): string {
  let f = formatters.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-IN", {
      maximumFractionDigits: 3,
    });
    formatters.set(locale, f);
  }
  return f.format(milli / MILLI);
}

/** For inputs: 2500 → "2.5". */
export function milliToInputString(milli: number): string {
  return String(milli / MILLI);
}
