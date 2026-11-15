import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FilterSelect } from "@/components/shared/filter-select";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { areaOptions } from "@/features/parties/service";
import { ReportHeader } from "@/features/reports/components/report-header";
import { dueList, type DueRow } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";

export default async function DuesPage({ searchParams }: PageProps<"/reports/dues">) {
  const ctx = await requirePermission("report.dues");
  const sp = await searchParams;
  const [data, areas, t, fmt] = await Promise.all([dueList(ctx, { areaId: param(sp, "area") }), areaOptions(ctx), getTranslations(), getFormat()]);
  const buckets = ["0-30", "31-60", "61-90", "90+"];

  const columns: Column<DueRow>[] = [
    {
      key: "name",
      header: t("common.customer"),
      cell: (r) => (
        <span className="inline-flex flex-col">
          <span>
            {fmt.name(r)} {r.overdue && <Badge variant="destructive">{t("parties.overdue")}</Badge>}
          </span>
          <span className="text-xs font-normal text-muted-foreground">{[r.code, r.phone, r.areaName].filter(Boolean).join(" · ")}</span>
        </span>
      ),
    },
    ...buckets.map((b, i) => ({
      key: `b${i}`,
      header: t("parties.days", { range: b }),
      align: "right" as const,
      hideOnMobile: true,
      cell: (r: DueRow) => (r.buckets[i] ? <MoneyText value={r.buckets[i]} className={i >= 2 ? "text-destructive" : undefined} /> : "—"),
      footer: <MoneyText value={data.totals.buckets[i]} />,
    })),
    { key: "lastPayment", header: t("reports.lastPayment"), hideOnMobile: true, cell: (r) => (r.lastPayment ? <DateText value={r.lastPayment} /> : "—") },
    { key: "balance", header: t("common.due"), align: "right", cell: (r) => <MoneyText value={r.balance} className="font-semibold text-destructive" />, footer: <MoneyText value={data.totals.balance} /> },
  ];

  return (
    <>
      <ReportHeader
        title={t("reports.list.dues.title")}
        description={t("reports.duesSummary", { count: data.rows.length, total: fmt.money(data.totals.balance, { decimals: false }) })}
        filters={<FilterSelect param="area" allLabel={t("parties.allAreas")} options={areas.map((a) => ({ value: a.id, label: fmt.name(a) }))} />}
        csv={{
          filename: "customer-dues",
          headers: [t("common.code"), t("common.customer"), t("common.phone"), t("parties.area"), ...buckets.map((b) => t("parties.days", { range: b })), t("reports.lastPayment"), t("common.due")],
          rows: data.rows.map((r) => [r.code, r.name, r.phone, r.areaName, ...r.buckets.map((v) => v / 100), r.lastPayment, r.balance / 100]),
        }}
      />
      <DataTable columns={columns} data={data.rows} rowKey={(r) => r.id} rowHref={(r) => `/customers/${r.id}`} />
    </>
  );
}
