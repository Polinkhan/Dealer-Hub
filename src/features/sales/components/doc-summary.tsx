"use client";

import type { ReactNode } from "react";
import { Separator } from "@/components/ui/separator";
import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";

export interface SummaryRow {
  label: ReactNode;
  value: number;
  /** "minus" shows a leading −, "strong" makes the row bold. */
  kind?: "minus" | "strong" | "muted";
  separatorBefore?: boolean;
  tone?: "danger" | "success";
}

/** The totals column on memo and purchase forms. */
export function DocSummary({ rows }: { rows: SummaryRow[] }) {
  const fmt = useFormat();
  return (
    <dl className="space-y-2 text-sm">
      {rows.map((r, i) => (
        <div key={i}>
          {r.separatorBefore && <Separator className="my-2" />}
          <div className={cn("flex items-baseline justify-between gap-3", r.kind === "strong" && "text-base font-semibold", r.kind === "muted" && "text-muted-foreground")}>
            <dt>{r.label}</dt>
            <dd className={cn("tabular-nums", r.tone === "danger" && "text-destructive", r.tone === "success" && "text-success")}>
              {(r.kind === "minus" && r.value > 0) || (r.kind !== "minus" && r.value < 0) ? "− " : ""}
              {fmt.money(Math.abs(r.value))}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  );
}
