/**
 * Business dates.
 *
 * Every document has a user-chosen business `date` (a calendar day in
 * Bangladesh), separate from `createdAt`. It is stored as the instant of
 * local midnight in Asia/Dhaka. Bangladesh has no daylight saving, so the
 * offset is a fixed +06:00.
 *
 * In the UI and in URLs a business date is always the string "YYYY-MM-DD".
 */
import type { Locale } from "./money";

export const BUSINESS_TIMEZONE = "Asia/Dhaka";
const OFFSET = "+06:00";
const DAY_MS = 86_400_000;

/** "2026-11-15" → Date at 00:00 Dhaka time. */
export function fromDateInput(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid date: ${value}`);
  return new Date(`${value}T00:00:00${OFFSET}`);
}

export function isDateInput(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

const ymd = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Date → "YYYY-MM-DD" as seen in Dhaka. */
export function toDateInput(date: Date): string {
  return ymd.format(date);
}

export function todayInput(): string {
  return toDateInput(new Date());
}

export function addDays(value: string, days: number): string {
  return toDateInput(new Date(fromDateInput(value).getTime() + days * DAY_MS));
}

/** Prisma filter for business dates from `from` to `to`, both inclusive. */
export function dateRangeWhere(from: string, to: string): { gte: Date; lt: Date } {
  return { gte: fromDateInput(from), lt: fromDateInput(addDays(to, 1)) };
}

/** Whole days between two business dates (b − a). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((fromDateInput(toDateInput(b)).getTime() - fromDateInput(toDateInput(a)).getTime()) / DAY_MS);
}

/** "2026-11" for a business date. */
export function toMonthInput(date: Date): string {
  return toDateInput(date).slice(0, 7);
}

export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export type RangePreset =
  | "today"
  | "yesterday"
  | "thisWeek"
  | "thisMonth"
  | "lastMonth"
  | "thisFiscalYear";

export const RANGE_PRESETS: RangePreset[] = [
  "today",
  "yesterday",
  "thisWeek",
  "thisMonth",
  "lastMonth",
  "thisFiscalYear",
];

/** Date range for a preset. Weeks start on Saturday (Bangladesh work week). The fiscal year runs 1 July to 30 June. */
export function presetRange(preset: RangePreset, today = todayInput()): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const d = addDays(today, -1);
      return { from: d, to: d };
    }
    case "thisWeek": {
      const weekday = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
      const sinceSaturday = (weekday + 1) % 7;
      return { from: addDays(today, -sinceSaturday), to: today };
    }
    case "thisMonth":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "lastMonth": {
      const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
      return monthRange(prev);
    }
    case "thisFiscalYear": {
      const startYear = m >= 7 ? y : y - 1;
      return { from: `${startYear}-07-01`, to: today };
    }
  }
}

/** Read `from`/`to` from URL search params, defaulting to this month. */
export function rangeFromParams(
  params: { from?: string | string[]; to?: string | string[] },
  fallback: RangePreset = "thisMonth",
): { from: string; to: string } {
  const from = typeof params.from === "string" && isDateInput(params.from) ? params.from : null;
  const to = typeof params.to === "string" && isDateInput(params.to) ? params.to : null;
  if (from && to) return from <= to ? { from, to } : { from: to, to: from };
  const preset = presetRange(fallback);
  return { from: from ?? preset.from, to: to ?? preset.to };
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
function dateFormatter(locale: Locale, withTime: boolean) {
  const key = `${locale}:${withTime}`;
  let f = dateFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
      timeZone: BUSINESS_TIMEZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    });
    dateFormatters.set(key, f);
  }
  return f;
}

/** "15 Nov 2026" / "১৫ নভে, ২০২৬". Accepts a Date or "YYYY-MM-DD". */
export function formatDate(value: Date | string, locale: Locale = "en"): string {
  const date = typeof value === "string" ? fromDateInput(value.slice(0, 10)) : value;
  return dateFormatter(locale, false).format(date);
}

export function formatDateTime(value: Date, locale: Locale = "en"): string {
  return dateFormatter(locale, true).format(value);
}
