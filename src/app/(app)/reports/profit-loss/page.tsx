import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { MoneyText } from "@/components/shared/money-text";
import { ReportHeader } from "@/features/reports/components/report-header";
import { profitAndLoss } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { cn } from "@/lib/utils";

export default async function ProfitLossPage({ searchParams }: PageProps<"/reports/profit-loss">) {
  const ctx = await requirePermission("report.profit");
  const range = rangeFromParams(await searchParams);
  const [p, t, fmt] = await Promise.all([profitAndLoss(ctx, range), getTranslations("reports.pnl"), getFormat()]);

  type Line = { label: string; value: number; kind?: "sub" | "total" | "minus" | "grand"; indent?: boolean };
  const lines: Line[] = [
    { label: t("grossSales"), value: p.grossSales },
    { label: t("salesReturns"), value: p.salesReturns, kind: "minus", indent: true },
    { label: t("revenue"), value: p.revenue, kind: "sub" },
    { label: t("cogs"), value: p.cogs, kind: "minus" },
    { label: t("grossProfit"), value: p.grossProfit, kind: "total" },
    { label: t("chargesIncome"), value: p.charges, indent: true },
    { label: t("incentiveIncome"), value: p.incentiveIncome, indent: true },
    { label: t("otherIncome"), value: p.otherIncome, kind: "sub" },
    ...p.expenseLines.map((e) => ({ label: fmt.name(e), value: e.amount, indent: true, kind: "minus" as const })),
    { label: t("salary"), value: p.salary, indent: true, kind: "minus" },
    { label: t("operatingExpenses"), value: p.operatingExpenses, kind: "sub" },
    { label: t("stockLoss"), value: p.stockLoss, kind: "minus" },
    { label: t("netProfit"), value: p.netProfit, kind: "grand" },
  ];

  return (
    <>
      <ReportHeader
        title={t("title")}
        range={range}
        csv={{ filename: `profit-loss-${range.from}-${range.to}`, headers: [t("item"), t("amount")], rows: lines.map((l) => [l.label, (l.kind === "minus" ? -l.value : l.value) / 100]) }}
      />
      <Card className="max-w-2xl gap-0 py-0">
        <CardContent className="p-0">
          {lines.map((l, i) => (
            <div
              key={i}
              className={cn(
                "flex items-baseline justify-between gap-4 border-b px-4 py-2 text-sm last:border-b-0",
                l.indent && "pl-8 text-muted-foreground",
                l.kind === "sub" && "bg-muted/30 font-medium",
                l.kind === "total" && "bg-muted/50 font-semibold",
                l.kind === "grand" && "bg-primary/5 py-3 text-base font-bold",
              )}
            >
              <span>{l.label}</span>
              <MoneyText
                value={l.kind === "minus" ? -l.value : l.value}
                tone={l.kind === "grand" || l.kind === "total" ? "signed" : undefined}
                className={cn(l.kind === "grand" && (l.value >= 0 ? "text-success" : "text-destructive"))}
              />
            </div>
          ))}
        </CardContent>
      </Card>
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{t("margin", { percent: fmt.number(p.margin) })}</p>
      <p className="mt-1 max-w-2xl text-xs text-muted-foreground">{t("note")}</p>
    </>
  );
}
