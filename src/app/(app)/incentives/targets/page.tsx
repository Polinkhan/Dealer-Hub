import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { TargetDialogButton } from "@/features/incentives/components/incentive-forms";
import { IncentivesNav } from "@/features/incentives/components/incentives-nav";
import { loadIncentiveFormOptions } from "@/features/incentives/form-options";
import { listTargets } from "@/features/incentives/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { cn } from "@/lib/utils";

export default async function TargetsPage() {
  const ctx = await requirePermission("incentive.manage");
  const [targets, options, t, fmt] = await Promise.all([listTargets(ctx), loadIncentiveFormOptions(ctx), getTranslations(), getFormat()]);
  const show = (metric: "QUANTITY" | "AMOUNT", value: number, unit: string) =>
    metric === "QUANTITY" ? `${fmt.qty(value)}${unit ? ` ${unit}` : ""}` : fmt.money(value, { decimals: false });

  return (
    <>
      <PageHeader title={t("nav.incentives")} description={t("incentives.targetsHint")} actions={<TargetDialogButton options={options} />} />
      <IncentivesNav />
      {targets.length === 0 ? (
        <Card>
          <EmptyState title={t("common.noResults")} description={t("incentives.targetsHint")} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {targets.map((tg) => {
            const done = tg.percent >= 100;
            return (
              <Card key={tg.id} className="hover-lift gap-0 py-0">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{tg.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {tg.supplierName} · {fmt.date(tg.periodStart)} – {fmt.date(tg.periodEnd)}
                        {(tg.productName || tg.categoryName) && ` · ${tg.productName ?? tg.categoryName}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {done ? (
                        <Badge className="bg-success/12 text-success" variant="secondary">
                          {t("incentives.achieved")}
                        </Badge>
                      ) : (
                        <Badge variant="outline">{t("incentives.daysLeft", { days: tg.daysLeft })}</Badge>
                      )}
                      <TargetDialogButton options={options} target={tg} />
                    </div>
                  </div>
                  <Progress value={Math.min(100, tg.percent)} className={cn(done && "[&>div]:bg-success")} />
                  <div className="flex justify-between text-sm">
                    <span>
                      <span className="font-semibold">{show(tg.metric, tg.achieved, fmt.unit(tg.unitShort, tg.unitBn))}</span>
                      <span className="text-muted-foreground"> / {show(tg.metric, tg.targetValue, fmt.unit(tg.unitShort, tg.unitBn))}</span>
                    </span>
                    <span className="font-medium tabular-nums">{tg.percent}%</span>
                  </div>
                  {tg.rewardNote && <p className="text-xs text-muted-foreground">{tg.rewardNote}</p>}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
