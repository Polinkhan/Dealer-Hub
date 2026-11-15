import { getTranslations } from "next-intl/server";
import { FilterSelect } from "@/components/shared/filter-select";
import { GroupTable } from "@/features/reports/components/group-table";
import { ReportHeader } from "@/features/reports/components/report-header";
import { purchasesReport, type PurchaseGroup } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";

const GROUPS: PurchaseGroup[] = ["day", "supplier", "product"];

export default async function PurchasesReportPage({ searchParams }: PageProps<"/reports/purchases">) {
  const ctx = await requirePermission("purchase.manage");
  const sp = await searchParams;
  const range = rangeFromParams(sp);
  const group = (GROUPS.find((g) => g === param(sp, "by")) ?? "day") as PurchaseGroup;
  const [report, t, fmt] = await Promise.all([purchasesReport(ctx, range, group), getTranslations(), getFormat()]);
  const label = (r: { label: string; labelBn?: string | null; key: string }) => (group === "day" ? fmt.date(r.key) : fmt.name({ name: r.label, nameBn: r.labelBn }));

  return (
    <>
      <ReportHeader
        title={t("reports.list.purchases.title")}
        description={t("reports.purchasesSummary", {
          count: report.totals.count,
          total: fmt.money(report.totals.amount, { decimals: false }),
          extra: fmt.money(report.totals.extraCosts, { decimals: false }),
        })}
        range={range}
        filters={<FilterSelect param="by" allLabel={t("reports.by.day")} options={GROUPS.filter((g) => g !== "day").map((g) => ({ value: g, label: t(`reports.by.${g}`) }))} />}
        csv={{
          filename: `purchases-${group}-${range.from}-${range.to}`,
          headers: [t(`reports.by.${group}`), t("reports.count"), t("common.qty"), t("common.amount")],
          rows: report.rows.map((r) => [label(r), r.count, r.qty !== null ? r.qty / 1000 : "", r.amount / 100]),
        }}
      />
      <GroupTable rows={report.rows} labelHeader={t(`reports.by.${group}`)} labelOf={label} showQty={group === "product"} totals={report.totals} />
    </>
  );
}
