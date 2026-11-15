import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { DirectDeliveryForm } from "@/features/sales/components/direct-delivery-form";
import { loadSaleFormOptions } from "@/features/sales/form-options";
import { requirePermission } from "@/lib/auth";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("directDelivery") };
}

export default async function DirectDeliveryPage() {
  const ctx = await requirePermission("purchase.manage");
  const [options, t] = await Promise.all([loadSaleFormOptions(ctx), getTranslations()]);
  return (
    <>
      <PageHeader backHref="/sales" title={t("nav.directDelivery")} description={t("direct.description")} />
      <DirectDeliveryForm options={options} />
    </>
  );
}
