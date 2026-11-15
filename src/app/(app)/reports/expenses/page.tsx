import { getTranslations } from "next-intl/server";
import { DataTable } from "@/components/shared/data-table";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { ReportHeader } from "@/features/reports/components/report-header";
import { expensesReport } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";

export default async function ExpensesReportPage({ searchParams }: PageProps<"/reports/expenses">) {
  const ctx = await requirePermission("expense.manage");
  const range = rangeFromParams(await searchParams);
  const [r, t, fmt] = await Promise.all([expensesReport(ctx, range), getTranslations(), getFormat()]);
  type Cat = (typeof r.byCategory)[number];
  type Day = (typeof r.byDay)[number];

  return (
    <>
      <ReportHeader
        title={t("reports.list.expenses.title")}
        description={`${t("expenses.totalInRange")}: ${fmt.money(r.total)}`}
        range={range}
        csv={{ filename: `expenses-${range.from}-${range.to}`, headers: [t("expenses.category"), t("reports.count"), t("common.amount")], rows: r.byCategory.map((c) => [c.label, c.count, c.amount / 100]) }}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-2">
          <h2 className="font-semibold">{t("reports.by.category")}</h2>
          <DataTable<Cat>
            data={r.byCategory}
            rowKey={(c) => c.key}
            columns={[
              { key: "label", header: t("expenses.category"), cell: (c) => fmt.name({ name: c.label, nameBn: c.labelBn }) },
              { key: "count", header: t("reports.count"), align: "right", cell: (c) => c.count },
              { key: "amount", header: t("common.amount"), align: "right", cell: (c) => <MoneyText value={c.amount} />, footer: <MoneyText value={r.total} /> },
            ]}
          />
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">{t("reports.by.day")}</h2>
          <DataTable<Day>
            data={r.byDay}
            rowKey={(d) => d.day}
            columns={[
              { key: "day", header: t("common.date"), cell: (d) => <DateText value={d.day} /> },
              { key: "amount", header: t("common.amount"), align: "right", cell: (d) => <MoneyText value={d.amount} />, footer: <MoneyText value={r.total} /> },
            ]}
          />
        </section>
      </div>
    </>
  );
}
