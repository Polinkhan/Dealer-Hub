"use client";

import { useTranslations } from "next-intl";
import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";

/**
 * A party balance with a plain-language label.
 * Ledger convention: positive = the party owes us, negative = we owe them.
 *   customer +  → Due      (red)     customer − → Advance (green)
 *   supplier +  → Advance  (green)   supplier − → Payable (red)
 */
export function PartyBalance({
  value,
  side,
  className,
  showLabel = true,
}: {
  value: number;
  side: "CUSTOMER" | "SUPPLIER";
  className?: string;
  showLabel?: boolean;
}) {
  const t = useTranslations("common");
  const fmt = useFormat();
  if (value === 0) {
    return <span className={cn("text-muted-foreground tabular-nums", className)}>{fmt.money(0)}</span>;
  }
  const weAreOwed = value > 0;
  const label = side === "CUSTOMER" ? (weAreOwed ? t("due") : t("advance")) : weAreOwed ? t("advance") : t("payable");
  const bad = side === "CUSTOMER" ? weAreOwed : !weAreOwed;
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums", bad ? "text-destructive" : "text-success", className)}>
      {fmt.money(Math.abs(value))}
      {showLabel && <span className="text-[0.7rem] font-medium uppercase opacity-80">{label}</span>}
    </span>
  );
}
