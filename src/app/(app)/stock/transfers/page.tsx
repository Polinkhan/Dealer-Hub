import { getTranslations } from "next-intl/server";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { DateText } from "@/components/shared/money-text";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { cancelStockTransfer } from "@/features/stock/actions";
import { listStockTransfers, type StockTransferRow } from "@/features/stock/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { parseListParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";

export default async function StockTransfersPage({ searchParams }: PageProps<"/stock/transfers">) {
  const ctx = await requirePermission("stock.view");
  const sp = await searchParams;
  const range = rangeFromParams(sp, "thisFiscalYear");
  const [data, t] = await Promise.all([listStockTransfers(ctx, parseListParams(sp), range), getTranslations()]);
  const canCancel = can(ctx.role, "stock.transfer");

  const columns: Column<StockTransferRow>[] = [
    { key: "number", header: t("common.number"), cell: (r) => <span className="font-medium">{r.number}</span> },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    { key: "route", header: t("stock.route"), cell: (r) => `${r.from} → ${r.to}` },
    { key: "items", header: t("sales.items"), cell: (r) => <span className="text-sm">{r.itemsSummary}</span> },
    { key: "note", header: t("common.note"), hideOnMobile: true, cell: (r) => r.note ?? "—" },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (r) =>
        r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : canCancel ? <CancelDocButton action={cancelStockTransfer} id={r.id} compact /> : null,
    },
  ];

  return (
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
  );
}
