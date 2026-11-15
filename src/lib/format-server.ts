import "server-only";
import { getLocale } from "next-intl/server";
import { makeFormatters, type Formatters } from "./format";
import type { Locale } from "./money";

export async function getFormat(): Promise<Formatters> {
  return makeFormatters((await getLocale()) as Locale);
}
