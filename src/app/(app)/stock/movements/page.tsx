import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSelect } from "@/components/shared/filter-select";
import { DateText, MoneyText, QtyText } from "@/components/shared/money-text";
import { productOptions } from "@/features/products/service";
import { getMovements, warehouseOptions, type MovementRow } from "@/features/stock/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export default async function MovementsPage({ searchParams }: PageProps<"/stock/movements">) {
  const ctx = await requirePermission("stock.view");
  const sp = await searchParams;
  const range = rangeFromParams(sp);
  const [products, warehouses, t, fmt] = await Promise.all([productOptions(ctx), warehouseOptions(ctx), getTranslations(), getFormat()]);
  const productId = param(sp, "product") ?? products[0]?.id;
  const warehouseId = param(sp, "warehouse");
  const result = productId ? await getMovements(ctx, productId, { warehouseId, ...range }) : null;

  const columns: Column<MovementRow>[] = [
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "type",
      header: t("common.type"),
      cell: (r) => (
        <div>
          <div>{t(`enums.stockMovementType.${r.type}`)}</div>
          {r.party && <div className="text-xs text-muted-foreground">{r.party}</div>}
        </div>
      ),
    },
    {
      key: "ref",
      header: t("common.number"),
      cell: (r) =>
        r.refHref ? (
          <Link href={r.refHref} className="text-primary hover:underline">
            {r.refNumber}
          </Link>
        ) : (
          r.refNumber
        ),
    },
    { key: "warehouse", header: t("common.warehouse"), hideOnMobile: true, cell: (r) => r.warehouse },
    {
      key: "qty",
      header: t("common.qty"),
      align: "right",
      cell: (r) => <QtyText value={r.qty} className={cn(r.qty > 0 ? "text-success" : "text-destructive")} />,
    },
    ...(can(ctx.role, "cost.view")
      ? [{ key: "cost", header: t("stock.unitCost"), align: "right" as const, hideOnMobile: true, cell: (r: MovementRow) => <MoneyText value={r.unitCost ?? 0} /> }]
      : []),
    { key: "balance", header: t("common.balance"), align: "right", cell: (r) => <QtyText value={r.balance} className="font-medium" /> },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <FilterSelect
          param="product"
          className="sm:w-72"
          allLabel={t("common.select")}
          options={products.map((p) => ({ value: p.id, label: fmt.name(p) }))}
        />
        <FilterSelect param="warehouse" allLabel={t("stock.allWarehouses")} options={warehouses.map((w) => ({ value: w.id, label: fmt.name(w) }))} />
        <DateRangeFilter from={range.from} to={range.to} />
      </div>
      {result ? (
        <>
          <p className="text-sm text-muted-foreground">
            {t("common.openingBalance")}: <QtyText value={result.opening} unit={fmt.unit(result.product.unitShort, result.product.unitBn)} className="font-medium text-foreground" />
          </p>
          <DataTable columns={columns} data={result.rows} rowKey={(r) => r.id} />
        </>
      ) : (
        <EmptyState title={t("common.noResults")} />
      )}
    </div>
  );
}
