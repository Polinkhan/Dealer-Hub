"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Tone = "success" | "warning" | "danger" | "neutral" | "info";

const TONES: Record<string, Tone> = {
  PAID: "success",
  CLEARED: "success",
  ACTIVE: "success",
  PARTIAL: "warning",
  PENDING: "warning",
  DUE: "danger",
  BOUNCED: "danger",
  CANCELLED: "neutral",
  IN: "success",
  OUT: "info",
};

const TONE_CLASS: Record<Tone, string> = {
  success: "bg-success/12 text-success",
  warning: "bg-warning/15 text-warning",
  danger: "bg-destructive/10 text-destructive",
  neutral: "bg-muted text-muted-foreground",
  info: "bg-chart-3/12 text-chart-3",
};

/**
 * Coloured status label. `kind` is the enum namespace in messages
 * (enums.<kind>.<value>), e.g. <StatusBadge kind="memoStatus" value="DUE" />.
 */
export function StatusBadge({ kind, value, className }: { kind: string; value: string; className?: string }) {
  const t = useTranslations("enums");
  const tone = TONES[value] ?? "neutral";
  return (
    <Badge variant="secondary" className={cn("border-0 font-medium", TONE_CLASS[tone], className)}>
      {t(`${kind}.${value}`)}
    </Badge>
  );
}

/** Plain translated enum label without colour. */
export function EnumLabel({ kind, value }: { kind: string; value: string }) {
  const t = useTranslations("enums");
  return <>{t(`${kind}.${value}`)}</>;
}
