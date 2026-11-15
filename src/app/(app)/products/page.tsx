import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FilterSelect } from "@/components/shared/filter-select";
import { MoneyText, QtyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { AddProductButton, EditProductButton } from "@/features/products/components/product-dialogs";
import { listProducts, productFormOptions, type ProductRow } from "@/features/products/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { param, parseListParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("products") };
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const ctx = await requirePermission("product.view");
  const sp = await searchParams;
  const params = parseListParams(sp, { sort: "name", dir: "asc" });
  const status = (param(sp, "status") as "active" | "inactive" | "all" | undefined) ?? "active";
  const [data, options, t, fmt] = await Promise.all([
    listProducts(ctx, params, {
      categoryId: param(sp, "category"),
      brandId: param(sp, "brand"),
      status,
      lowOnly: param(sp, "low") === "1",
    }),
    productFormOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);
  const canManage = can(ctx.role, "product.manage");
  const showCost = can(ctx.role, "cost.view");

  const columns: Column<ProductRow>[] = [
    {
      key: "name",
      header: t("common.name"),
      sortable: true,
      cell: (p) => (
        <div className="min-w-40">
          <div className="font-medium">{fmt.name(p)}</div>
          <div className="text-xs text-muted-foreground">{[p.sku, p.brandName].filter(Boolean).join(" · ")}</div>
        </div>
      ),
    },
    { key: "category", header: t("products.category"), cell: (p) => p.categoryName ?? "—", hideOnMobile: true },
    ...(showCost
      ? [{ key: "avgCost", header: t("products.avgCost"), align: "right" as const, hideOnMobile: true, cell: (p: ProductRow) => <MoneyText value={p.avgCost ?? 0} /> }]
      : []),
    { key: "salePrice", header: t("products.salePrice"), align: "right", sortable: true, cell: (p) => <MoneyText value={p.salePrice} /> },
    {
      key: "stock",
      header: t("products.stock"),
      align: "right",
      sortable: true,
      cell: (p) => (
        <div className="flex items-center justify-end gap-2">
          {p.isLow && <Badge variant="destructive">{t("products.low")}</Badge>}
          <QtyText value={p.stock} unit={fmt.unit(p.unitShort, p.unitBn)} />
        </div>
      ),
    },
    ...(showCost
      ? [{ key: "value", header: t("products.stockValue"), align: "right" as const, hideOnMobile: true, cell: (p: ProductRow) => <MoneyText value={p.stockValue ?? 0} /> }]
      : []),
    ...(canManage
      ? [
          {
            key: "actions",
            header: "",
            align: "right" as const,
            cell: (p: ProductRow) => <EditProductButton product={p} options={options} showCost={showCost} />,
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title={t("nav.products")}
        description={t("products.description")}
        actions={canManage && <AddProductButton options={options} showCost={showCost} />}
      />
      <DataTable
        columns={columns}
        data={data}
        rowKey={(p) => p.id}
        rowMuted={(p) => !p.isActive}
        toolbar={
          <>
            <SearchInput placeholder={t("products.searchHint")} />
            <FilterSelect
              param="category"
              placeholder={t("products.category")}
              allLabel={t("products.allCategories")}
              options={options.categories.map((c) => ({ value: c.id, label: fmt.name(c) }))}
            />
            <FilterSelect
              param="brand"
              placeholder={t("products.brand")}
              allLabel={t("products.allBrands")}
              options={options.brands.map((b) => ({ value: b.id, label: fmt.name(b) }))}
            />
            <FilterSelect
              param="low"
              placeholder={t("products.stock")}
              allLabel={t("products.anyStock")}
              options={[{ value: "1", label: t("products.lowOnly") }]}
            />
            <FilterSelect
              param="status"
              placeholder={t("common.status")}
              allLabel={t("common.active")}
              options={[
                { value: "inactive", label: t("common.inactive") },
                { value: "all", label: t("common.all") },
              ]}
            />
          </>
        }
      />
    </>
  );
}
