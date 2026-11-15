"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { animate, motion, useReducedMotion } from "motion/react";
import { Card, CardContent } from "@/components/ui/card";
import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: ReactNode;
  /** paisa for "money", milli-units for "qty", plain number for "count". */
  value: number;
  format?: "money" | "qty" | "count";
  icon?: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "positive" | "negative";
  href?: string;
  /** Position in a grid, for the stagger-in delay. */
  index?: number;
}

/** Dashboard number tile with a short count-up and a staggered entrance. */
export function StatCard({ label, value, format = "money", icon, hint, tone = "default", href, index = 0 }: StatCardProps) {
  const fmt = useFormat();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const render = (v: number) =>
    format === "money" ? fmt.money(Math.round(v), { decimals: false }) : format === "qty" ? fmt.qty(Math.round(v)) : fmt.qty(Math.round(v) * 1000);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce) {
      node.textContent = render(value);
      return;
    }
    const controls = animate(0, value, {
      duration: 0.7,
      ease: "easeOut",
      onUpdate: (v) => {
        node.textContent = render(v);
      },
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- render depends only on locale + format
  }, [value, reduce, fmt.locale, format]);

  const body = (
    <Card className={cn("hover-lift h-full gap-0 py-0", href && "cursor-pointer")}>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <p className="truncate text-sm text-muted-foreground">{label}</p>
          <p
            className={cn(
              "text-xl font-semibold tracking-tight tabular-nums sm:text-2xl",
              tone === "positive" && "text-success",
              tone === "negative" && "text-destructive",
            )}
          >
            <span ref={ref}>{render(value)}</span>
          </p>
          {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
        </div>
        {icon && (
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-4.5">
            {icon}
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: index * 0.05 }}
    >
      {href ? <Link href={href}>{body}</Link> : body}
    </motion.div>
  );
}
