import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { getPartyOption } from "@/features/parties/service";
import { purchaseReturnable } from "@/features/purchases/returns";
import { ReturnForm } from "@/features/sales/components/return-form";
import { loadSaleFormOptions } from "@/features/sales/form-options";
import { requirePermission } from "@/lib/auth";
import { param } from "@/lib/list-params";

export default async function NewPurchaseReturnPage({ searchParams }: PageProps<"/purchases/returns/new">) {
  const ctx = await requirePermission("purchase.manage");
  const purchaseId = param(await searchParams, "purchase");
  const [options, returnable, t] = await Promise.all([
    loadSaleFormOptions(ctx),
    purchaseId ? purchaseReturnable(ctx, purchaseId) : Promise.resolve(null),
    getTranslations(),
  ]);
  const party = returnable ? await getPartyOption(ctx, returnable.supplier.id) : null;

  return (
    <>
      <PageHeader backHref="/purchases/returns" title={t("returns.newPurchaseReturn")} description={t("returns.purchaseHint")} />
      <ReturnForm
        side="PURCHASE"
        options={options}
        sourceParty={party}
        source={
          returnable
            ? { id: returnable.purchaseId, number: returnable.number, party: returnable.supplier, warehouseId: returnable.warehouseId, items: returnable.items }
            : null
        }
      />
    </>
  );
}
