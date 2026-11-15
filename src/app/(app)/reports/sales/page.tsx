import { getTranslations } from "next-intl/server";
import { FilterSelect } from "@/components/shared/filter-select";
import { GroupTable } from "@/features/reports/components/group-table";
import { ReportHeader } from "@/features/reports/components/report-header";
import { salesReport, type SalesGroup } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";

const GROUPS: SalesGroup[] = ["day", "product", "customer", "salesman"];

export default async function SalesReportPage({ searchParams }: PageProps<"/reports/sales">) {
  const ctx = await requirePermission("report.ownSales");
  const sp = await searchParams;
  const range = rangeFromParams(sp);
  const group = (GROUPS.find((g) => g === param(sp, "by")) ?? "day") as SalesGroup;
  const [report, t, fmt] = await Promise.all([salesReport(ctx, range, group), getTranslations(), getFormat()]);
  const label = (r: { label: string; labelBn?: string | null; key: string }) =>
    group === "day" ? fmt.date(r.key) : r.key === "walk-in" ? t("sales.walkIn") : r.key === "none" ? t("reports.noSalesman") : fmt.name({ name: r.label, nameBn: r.labelBn });

  return (
    <>
      <ReportHeader
        title={t("reports.list.sales.title")}
        description={
          <span>
            {t("reports.salesSummary", { count: report.totals.count, total: fmt.money(report.totals.amount, { decimals: false }) })}
            {report.totals.charges > 0 && ` · ${t("reports.chargesCollected", { total: fmt.money(report.totals.charges, { decimals: false }) })}`}
            {report.ownOnly && ` · ${t("reports.ownOnly")}`}
          </span>
        }
        range={range}
        filters={
          <FilterSelect param="by" allLabel={t("reports.by.day")} options={GROUPS.filter((g) => g !== "day").map((g) => ({ value: g, label: t(`reports.by.${g}`) }))} />
        }
        csv={{
          filename: `sales-${group}-${range.from}-${range.to}`,
          headers: [t(`reports.by.${group}`), t("reports.count"), t("common.qty"), t("common.amount"), t("reports.cost"), t("reports.margin")],
          rows: report.rows.map((r) => [label(r), r.count, r.qty !== null ? r.qty / 1000 : "", r.amount / 100, r.cost !== null ? r.cost / 100 : "", r.margin !== null ? r.margin / 100 : ""]),
        }}
      />
      <GroupTable
        rows={report.rows}
        labelHeader={t(`reports.by.${group}`)}
        labelOf={label}
        showQty={group === "product"}
        showMargin={report.totals.margin !== null}
        totals={report.totals}
      />
    </>
  );
}
