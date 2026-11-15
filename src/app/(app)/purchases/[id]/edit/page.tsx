import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { getPartyOption } from "@/features/parties/service";
import { PurchaseForm } from "@/features/purchases/components/purchase-form";
import { getPurchase } from "@/features/purchases/service";
import { loadSaleFormOptions } from "@/features/sales/form-options";
import { requirePermission } from "@/lib/auth";

export default async function EditPurchasePage({ params }: PageProps<"/purchases/[id]/edit">) {
  const ctx = await requirePermission("purchase.manage");
  const { id } = await params;
  const p = await getPurchase(ctx, id);
  if (p.status !== "ACTIVE" || p.isDirectDelivery) redirect(`/purchases/${id}`);
  const [options, supplier, t] = await Promise.all([loadSaleFormOptions(ctx), getPartyOption(ctx, p.supplier.id), getTranslations()]);
  return (
    <>
      <PageHeader backHref={`/purchases/${id}`} title={`${t("common.edit")} ${p.number}`} />
      <PurchaseForm
        options={options}
        initial={{
          id,
          supplier,
          values: {
            date: p.date,
            supplierId: p.supplier.id,
            warehouseId: p.warehouse.id,
            supplierInvoiceNo: p.supplierInvoiceNo ?? "",
            doNo: p.doNo ?? "",
            vehicleNo: p.vehicleNo ?? "",
            driverName: p.driverName ?? "",
            driverPhone: p.driverPhone ?? "",
            items: p.items.map((i) => ({ productId: i.productId, qty: i.qty, unitPrice: i.unitPrice })),
            discount: p.discount,
            transportCost: p.transportCost,
            labourCost: p.labourCost,
            costAccountId: p.costAccountId,
            note: p.note ?? "",
            payment: null,
          },
        }}
      />
    </>
  );
}
