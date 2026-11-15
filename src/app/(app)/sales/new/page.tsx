import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { getPartyOption } from "@/features/parties/service";
import { SaleForm } from "@/features/sales/components/sale-form";
import { loadSaleFormOptions } from "@/features/sales/form-options";
import { requirePermission } from "@/lib/auth";
import { param } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("newSale") };
}

export default async function NewSalePage({ searchParams }: PageProps<"/sales/new">) {
  const ctx = await requirePermission("sale.create");
  const customerId = param(await searchParams, "customer");
  const [options, preset, t] = await Promise.all([
    loadSaleFormOptions(ctx),
    customerId ? getPartyOption(ctx, customerId) : Promise.resolve(null),
    getTranslations(),
  ]);
  return (
    <>
      <PageHeader backHref="/sales" title={t("nav.newSale")} description={t("sales.newHint")} />
      <SaleForm options={options} presetCustomer={preset} />
    </>
  );
}
