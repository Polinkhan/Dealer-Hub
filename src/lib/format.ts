/**
 * Locale-bound formatters. Server components use `getFormat()` from
 * "@/lib/format-server"; client components use `useFormat()` from
 * "@/hooks/use-format". Both return this same shape.
 */
import { amountInWords } from "./amount-in-words";
import { formatDate, formatDateTime } from "./dates";
import { formatMoney, type FormatMoneyOptions, type Locale } from "./money";
import { formatQty } from "./qty";

export interface Formatters {
  locale: Locale;
  money: (paisa: number, options?: FormatMoneyOptions) => string;
  qty: (milli: number) => string;
  /** Plain whole number in the locale's digits (serial numbers, counts). */
  number: (n: number) => string;
  date: (value: Date | string) => string;
  dateTime: (value: Date) => string;
  words: (paisa: number) => string;
  /** Unit label: the Bangla unit name in Bangla when set, else the short code. */
  unit: (shortName: string | null | undefined, nameBn?: string | null) => string;
  /** Picks nameBn in Bangla when it is set. */
  name: (record: { name: string; nameBn?: string | null } | null | undefined) => string;
}

export function localizedName(
  record: { name: string; nameBn?: string | null } | null | undefined,
  locale: Locale,
): string {
  if (!record) return "";
  return locale === "bn" && record.nameBn ? record.nameBn : record.name;
}

export function makeFormatters(locale: Locale): Formatters {
  return {
    locale,
    money: (paisa, options) => formatMoney(paisa, locale, options),
    qty: (milli) => formatQty(milli, locale),
    number: (n) => new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-IN", { maximumFractionDigits: 0 }).format(n),
    date: (value) => formatDate(value, locale),
    dateTime: (value) => formatDateTime(value, locale),
    words: (paisa) => amountInWords(paisa, locale),
    name: (record) => localizedName(record, locale),
    unit: (shortName, nameBn) => (locale === "bn" && nameBn ? nameBn : (shortName ?? "")),
  };
}
