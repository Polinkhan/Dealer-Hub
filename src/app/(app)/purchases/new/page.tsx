import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { getPartyOption } from "@/features/parties/service";
import { PurchaseForm } from "@/features/purchases/components/purchase-form";
import { loadSaleFormOptions } from "@/features/sales/form-options";
import { requirePermission } from "@/lib/auth";
import { param } from "@/lib/list-params";

export default async function NewPurchasePage({ searchParams }: PageProps<"/purchases/new">) {
  const ctx = await requirePermission("purchase.manage");
  const supplierId = param(await searchParams, "supplier");
  const [options, preset, t] = await Promise.all([
    loadSaleFormOptions(ctx),
    supplierId ? getPartyOption(ctx, supplierId) : Promise.resolve(null),
    getTranslations(),
  ]);
  return (
    <>
      <PageHeader backHref="/purchases" title={t("purchases.new")} description={t("purchases.newHint")} />
      <PurchaseForm options={options} presetSupplier={preset} />
    </>
  );
}
