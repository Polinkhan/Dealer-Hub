"use client";

import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";

/** Formatted money. `tone="balance"` colours dues red and advances green. */
export function MoneyText({
  value,
  tone,
  className,
  decimals = true,
}: {
  value: number;
  tone?: "balance" | "signed";
  className?: string;
  decimals?: boolean;
}) {
  const fmt = useFormat();
  const color =
    tone === "balance"
      ? value > 0
        ? "text-destructive"
        : value < 0
          ? "text-success"
          : "text-muted-foreground"
      : tone === "signed"
        ? value < 0
          ? "text-destructive"
          : undefined
        : undefined;
  return <span className={cn("whitespace-nowrap tabular-nums", color, className)}>{fmt.money(value, { decimals })}</span>;
}

/** Formatted quantity with an optional unit label. */
export function QtyText({ value, unit, className }: { value: number; unit?: string | null; className?: string }) {
  const fmt = useFormat();
  return (
    <span className={cn("whitespace-nowrap tabular-nums", className)}>
      {fmt.qty(value)}
      {unit ? <span className="ml-1 text-xs text-muted-foreground">{unit}</span> : null}
    </span>
  );
}

export function DateText({ value, className }: { value: Date | string; className?: string }) {
  const fmt = useFormat();
  return <span className={cn("whitespace-nowrap", className)}>{fmt.date(value)}</span>;
}
