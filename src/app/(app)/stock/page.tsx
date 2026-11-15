import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/shared/data-table";
import { ExportCsvButton } from "@/components/shared/export-csv-button";
import { FilterSelect } from "@/components/shared/filter-select";
import { MoneyText, QtyText } from "@/components/shared/money-text";
import { SearchInput } from "@/components/shared/search-input";
import { productFormOptions } from "@/features/products/service";
import { getStockMatrix, type StockLevelRow } from "@/features/stock/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";
import { formatQty } from "@/lib/qty";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("stock") };
}

export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  const ctx = await requirePermission("stock.view");
  const sp = await searchParams;
  const [matrix, options, t, fmt] = await Promise.all([
    getStockMatrix(ctx, {
      q: param(sp, "q"),
      categoryId: param(sp, "category"),
      brandId: param(sp, "brand"),
      lowOnly: param(sp, "low") === "1",
    }),
    productFormOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);
  const showCost = matrix.totalValue !== null;

  const columns: Column<StockLevelRow>[] = [
    {
      key: "name",
      header: t("common.product"),
      cell: (r) => (
        <Link href={`/stock/movements?product=${r.productId}`} className="font-medium text-primary hover:underline">
          {fmt.name(r)}
          {r.sku && <span className="ml-2 text-xs font-normal text-muted-foreground">{r.sku}</span>}
        </Link>
      ),
    },
    ...matrix.warehouses.map((w) => ({
      key: w.id,
      header: fmt.name(w),
      align: "right" as const,
      cell: (r: StockLevelRow) => <QtyText value={r.byWarehouse[w.id] ?? 0} />,
    })),
    {
      key: "total",
      header: t("common.total"),
      align: "right",
      cell: (r) => (
        <div className="flex items-center justify-end gap-2">
          {r.isLow && <Badge variant="destructive">{t("products.low")}</Badge>}
          <QtyText value={r.total} unit={fmt.unit(r.unitShort, r.unitBn)} className="font-semibold" />
        </div>
      ),
    },
    ...(showCost
      ? [
          { key: "avg", header: t("products.avgCost"), align: "right" as const, hideOnMobile: true, cell: (r: StockLevelRow) => <MoneyText value={r.avgCost ?? 0} /> },
          {
            key: "value",
            header: t("products.stockValue"),
            align: "right" as const,
            cell: (r: StockLevelRow) => <MoneyText value={r.value ?? 0} />,
            footer: <MoneyText value={matrix.totalValue ?? 0} />,
          },
        ]
      : []),
  ];

  return (
    <DataTable
      columns={columns}
      data={matrix.rows}
      rowKey={(r) => r.productId}
      toolbar={
        <>
          <SearchInput />
          <FilterSelect param="category" allLabel={t("products.allCategories")} options={options.categories.map((c) => ({ value: c.id, label: fmt.name(c) }))} />
          <FilterSelect param="brand" allLabel={t("products.allBrands")} options={options.brands.map((b) => ({ value: b.id, label: fmt.name(b) }))} />
          <FilterSelect param="low" allLabel={t("products.anyStock")} options={[{ value: "1", label: t("products.lowOnly") }]} />
          <ExportCsvButton
            table={{
              filename: "stock",
              headers: [t("common.product"), ...matrix.warehouses.map((w) => w.name), t("common.total"), t("common.unit"), ...(showCost ? [t("products.avgCost"), t("products.stockValue")] : [])],
              rows: matrix.rows.map((r) => [
                r.name,
                ...matrix.warehouses.map((w) => formatQty(r.byWarehouse[w.id] ?? 0)),
                formatQty(r.total),
                r.unitShort,
                ...(showCost ? [((r.avgCost ?? 0) / 100).toFixed(2), ((r.value ?? 0) / 100).toFixed(2)] : []),
              ]),
            }}
          />
        </>
      }
    />
  );
}
