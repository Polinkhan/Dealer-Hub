"use client";

import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";

const ALL = "__all__";

/** A select bound to one URL param. The "All" option removes the param. */
export function FilterSelect({
  param,
  options,
  placeholder,
  allLabel,
  className,
}: {
  param: string;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  allLabel?: string;
  className?: string;
}) {
  const t = useTranslations("common");
  const { get, set } = useUrlState();
  const value = get(param) || ALL;

  return (
    <Select value={value} onValueChange={(v) => set({ [param]: v === ALL ? null : v })}>
      <SelectTrigger className={cn("w-full sm:w-44", className)} aria-label={placeholder}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel ?? placeholder ?? t("all")}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
