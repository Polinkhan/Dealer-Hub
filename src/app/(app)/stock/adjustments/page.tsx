import { getTranslations } from "next-intl/server";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { cancelStockAdjustment } from "@/features/stock/actions";
import { listStockAdjustments, type StockAdjustmentRow } from "@/features/stock/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { parseListParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";

export default async function StockAdjustmentsPage({ searchParams }: PageProps<"/stock/adjustments">) {
  const ctx = await requirePermission("stock.view");
  const sp = await searchParams;
  const range = rangeFromParams(sp, "thisFiscalYear");
  const [data, t] = await Promise.all([listStockAdjustments(ctx, parseListParams(sp), range), getTranslations()]);
  const canCancel = can(ctx.role, "stock.adjust");

  const columns: Column<StockAdjustmentRow>[] = [
    { key: "number", header: t("common.number"), cell: (r) => <span className="font-medium">{r.number}</span> },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    { key: "type", header: t("common.type"), cell: (r) => t(`enums.adjustmentType.${r.type}`) },
    { key: "warehouse", header: t("common.warehouse"), hideOnMobile: true, cell: (r) => r.warehouse },
    {
      key: "items",
      header: t("sales.items"),
      cell: (r) => (
        <div>
          <div className="text-sm">{r.itemsSummary}</div>
          {r.reason && <div className="text-xs text-muted-foreground">{r.reason}</div>}
        </div>
      ),
    },
    ...(can(ctx.role, "cost.view")
      ? [{ key: "value", header: t("products.stockValue"), align: "right" as const, cell: (r: StockAdjustmentRow) => <MoneyText value={r.value ?? 0} tone="signed" /> }]
      : []),
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (r) =>
        r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : canCancel ? <CancelDocButton action={cancelStockAdjustment} id={r.id} compact /> : null,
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
