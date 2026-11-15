"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import { makeFormatters, type Formatters } from "@/lib/format";
import type { Locale } from "@/lib/money";

export function useFormat(): Formatters {
  const locale = useLocale() as Locale;
  return useMemo(() => makeFormatters(locale), [locale]);
}
