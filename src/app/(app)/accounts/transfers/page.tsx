import { getTranslations } from "next-intl/server";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { cancelTransfer } from "@/features/accounts/actions";
import { listTransfers, type TransferRow } from "@/features/accounts/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { parseListParams } from "@/lib/list-params";

export default async function TransfersPage({ searchParams }: PageProps<"/accounts/transfers">) {
  const ctx = await requirePermission("account.transfer");
  const sp = await searchParams;
  const range = rangeFromParams(sp, "thisFiscalYear");
  const [data, t] = await Promise.all([listTransfers(ctx, { ...parseListParams(sp), ...range }), getTranslations()]);

  const columns: Column<TransferRow>[] = [
    { key: "number", header: t("common.number"), cell: (r) => <span className="font-medium">{r.number}</span> },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    { key: "from", header: t("accounts.fromAccount"), cell: (r) => r.fromAccount },
    { key: "to", header: t("accounts.toAccount"), cell: (r) => r.toAccount },
    { key: "note", header: t("common.note"), cell: (r) => r.note ?? "—", hideOnMobile: true },
    { key: "amount", header: t("common.amount"), align: "right", cell: (r) => <MoneyText value={r.amount} /> },
    {
      key: "status",
      header: "",
      align: "right",
      cell: (r) => (r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <CancelDocButton action={cancelTransfer} id={r.id} compact />),
    },
  ];

  return (
    <>
      <PageHeader backHref="/accounts" title={t("accounts.transfers")} description={t("accounts.newTransferHint")} />
      <DataTable
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        rowMuted={(r) => r.status === "CANCELLED"}
        toolbar={
          <>
            <SearchInput />
            <DateRangeFilter from={range.from} to={range.to} />
          </>
        }
      />
    </>
  );
}
