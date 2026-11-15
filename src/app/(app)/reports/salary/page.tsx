import { getTranslations } from "next-intl/server";
import { DataTable } from "@/components/shared/data-table";
import { MoneyText } from "@/components/shared/money-text";
import { ReportHeader } from "@/features/reports/components/report-header";
import { salaryReport } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";

export default async function SalaryReportPage({ searchParams }: PageProps<"/reports/salary">) {
  const ctx = await requirePermission("salary.manage");
  const range = rangeFromParams(await searchParams, "thisFiscalYear");
  const [r, t, fmt] = await Promise.all([salaryReport(ctx, range), getTranslations(), getFormat()]);
  type Row = (typeof r.rows)[number];

  return (
    <>
      <ReportHeader
        title={t("reports.list.salary.title")}
        description={`${t("staff.paidThisMonth")}: ${fmt.money(r.total)}`}
        range={range}
        csv={{
          filename: `salary-${range.from}-${range.to}`,
          headers: [t("common.name"), ...r.months, t("common.total"), t("staff.advanceBalance")],
          rows: r.rows.map((x) => [x.name, ...r.months.map((m) => (x.months[m] ?? 0) / 100), x.total / 100, x.advance / 100]),
        }}
      />
      <DataTable<Row>
        data={r.rows}
        rowKey={(x) => x.id}
        rowHref={(x) => `/staff/${x.id}`}
        columns={[
          { key: "name", header: t("common.name"), cell: (x) => fmt.name(x) },
          ...r.months.map((m) => ({
            key: m,
            header: m,
            align: "right" as const,
            hideOnMobile: true,
            cell: (x: Row) => (x.months[m] ? <MoneyText value={x.months[m]} /> : "—"),
          })),
          { key: "total", header: t("common.total"), align: "right", cell: (x) => <MoneyText value={x.total} className="font-semibold" />, footer: <MoneyText value={r.total} /> },
          { key: "advance", header: t("staff.advanceBalance"), align: "right", cell: (x) => <MoneyText value={x.advance} /> },
        ]}
      />
    </>
  );
}
