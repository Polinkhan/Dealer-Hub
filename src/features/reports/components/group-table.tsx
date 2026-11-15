import { useTranslations } from "next-intl";
import { useFormat } from "@/hooks/use-format";
import { DataTable, type Column } from "@/components/shared/data-table";
import { MoneyText, QtyText } from "@/components/shared/money-text";
import type { GroupRow } from "../service";

/** Table for grouped sales/purchase/expense summaries. */
export function GroupTable({
  rows,
  labelHeader,
  labelOf,
  showQty,
  showMargin,
  totals,
}: {
  rows: GroupRow[];
  labelHeader: string;
  labelOf: (row: GroupRow) => string;
  showQty?: boolean;
  showMargin?: boolean;
  totals: { amount: number; cost?: number | null; margin?: number | null };
}) {
  const t = useTranslations();
  const fmt = useFormat();
  const columns: Column<GroupRow>[] = [
    { key: "label", header: labelHeader, cell: (r) => <span className="font-medium">{labelOf(r)}</span> },
    { key: "count", header: t("reports.count"), align: "right", hideOnMobile: true, cell: (r) => r.count },
    ...(showQty ? [{ key: "qty", header: t("common.qty"), align: "right" as const, cell: (r: GroupRow) => (r.qty !== null ? <QtyText value={r.qty} unit={fmt.unit(r.unit, r.unitBn)} /> : "—") }] : []),
    { key: "amount", header: t("common.amount"), align: "right", cell: (r) => <MoneyText value={r.amount} />, footer: <MoneyText value={totals.amount} /> },
    ...(showMargin
      ? [
          { key: "cost", header: t("reports.cost"), align: "right" as const, hideOnMobile: true, cell: (r: GroupRow) => <MoneyText value={r.cost ?? 0} />, footer: <MoneyText value={totals.cost ?? 0} /> },
          {
            key: "margin",
            header: t("reports.margin"),
            align: "right" as const,
            cell: (r: GroupRow) => <MoneyText value={r.margin ?? 0} tone="signed" />,
            footer: <MoneyText value={totals.margin ?? 0} tone="signed" />,
          },
        ]
      : []),
  ];
  return <DataTable columns={columns} data={rows} rowKey={(r) => r.key} />;
}
