import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { NewAdjustmentButton, NewTransferButton } from "@/features/stock/components/stock-forms";
import { StockNav } from "@/features/stock/components/stock-nav";
import { productOptions } from "@/features/products/service";
import { warehouseOptions } from "@/features/stock/service";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";

export default async function StockLayout({ children }: LayoutProps<"/stock">) {
  const ctx = await requirePermission("stock.view");
  const [products, warehouses, t] = await Promise.all([productOptions(ctx), warehouseOptions(ctx), getTranslations()]);
  return (
    <>
      <PageHeader
        title={t("nav.stock")}
        description={t("stock.description")}
        actions={
          <>
            {can(ctx.role, "stock.transfer") && warehouses.length > 1 && <NewTransferButton products={products} warehouses={warehouses} />}
            {can(ctx.role, "stock.adjust") && <NewAdjustmentButton products={products} warehouses={warehouses} showCost={can(ctx.role, "cost.view")} />}
          </>
        }
      />
      <StockNav />
      {children}
    </>
  );
}
