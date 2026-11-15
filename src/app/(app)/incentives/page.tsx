import { getTranslations } from "next-intl/server";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { cancelIncentive } from "@/features/incentives/actions";
import { AddIncentiveButton } from "@/features/incentives/components/incentive-forms";
import { IncentivesNav } from "@/features/incentives/components/incentives-nav";
import { loadIncentiveFormOptions } from "@/features/incentives/form-options";
import { listIncentives, type IncentiveRow } from "@/features/incentives/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { parseListParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("incentives") };
}

export default async function IncentivesPage({ searchParams }: PageProps<"/incentives">) {
  const ctx = await requirePermission("incentive.manage");
  const sp = await searchParams;
  const range = rangeFromParams(sp, "thisFiscalYear");
  const [data, options, t] = await Promise.all([listIncentives(ctx, parseListParams(sp), range), loadIncentiveFormOptions(ctx), getTranslations()]);

  const columns: Column<IncentiveRow>[] = [
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "supplier",
      header: t("common.supplier"),
      cell: (r) => (
        <div>
          <div>{r.supplierName}</div>
          <div className="text-xs text-muted-foreground">{[r.periodLabel, r.targetTitle, r.note].filter(Boolean).join(" · ")}</div>
        </div>
      ),
    },
    { key: "type", header: t("common.type"), cell: (r) => t(`enums.incentiveType.${r.type}`) },
    {
      key: "settlement",
      header: t("incentives.settlement"),
      hideOnMobile: true,
      cell: (r) => (r.settlement === "MONEY_RECEIVED" ? `${t("enums.incentiveSettlement.MONEY_RECEIVED")} · ${r.accountName}` : t("enums.incentiveSettlement.LEDGER_CREDIT")),
    },
    { key: "amount", header: t("common.amount"), align: "right", cell: (r) => <MoneyText value={r.amount} className="font-medium text-success" /> },
    {
      key: "x",
      header: "",
      align: "right",
      cell: (r) => (r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <CancelDocButton action={cancelIncentive} id={r.id} compact />),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.incentives")}
        description={
          <span>
            {t("incentives.totalInRange")}: <MoneyText value={data.sum} className="font-medium text-foreground" />
          </span>
        }
        actions={<AddIncentiveButton options={options} />}
      />
      <IncentivesNav />
      <DataTable columns={columns} data={data} rowKey={(r) => r.id} rowMuted={(r) => r.status === "CANCELLED"} toolbar={<DateRangeFilter from={range.from} to={range.to} />} />
    </>
  );
}
