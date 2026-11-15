import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { getPartyOption } from "@/features/parties/service";
import { SaleForm } from "@/features/sales/components/sale-form";
import { loadSaleFormOptions } from "@/features/sales/form-options";
import { canEditSale, getSale } from "@/features/sales/service";
import { requirePermission } from "@/lib/auth";

export default async function EditSalePage({ params }: PageProps<"/sales/[id]/edit">) {
  const ctx = await requirePermission("sale.create");
  const { id } = await params;
  const sale = await getSale(ctx, id);
  if (!canEditSale(ctx, sale)) redirect(`/sales/${id}`);
  const [options, customer, t] = await Promise.all([
    loadSaleFormOptions(ctx),
    sale.customer ? getPartyOption(ctx, sale.customer.id) : Promise.resolve(null),
    getTranslations(),
  ]);

  return (
    <>
      <PageHeader backHref={`/sales/${id}`} title={`${t("common.edit")} ${sale.number}`} description={t("sales.editHint")} />
      <SaleForm
        options={options}
        initial={{
          id,
          customer,
          values: {
            date: sale.date,
            customerId: sale.customer?.id ?? null,
            walkInName: sale.walkInName ?? "",
            walkInPhone: sale.walkInPhone ?? "",
            warehouseId: sale.warehouse.id,
            salesmanId: sale.salesman?.id ?? null,
            items: sale.items.map((i) => ({ productId: i.productId, qty: i.qty, unitPrice: i.unitPrice })),
            discount: sale.discount,
            transportCharge: sale.transportCharge,
            labourCharge: sale.labourCharge,
            deliveryAddress: sale.deliveryAddress ?? "",
            vehicleNo: sale.vehicleNo ?? "",
            driverName: sale.driverName ?? "",
            driverPhone: sale.driverPhone ?? "",
            note: sale.note ?? "",
            payment: null,
            overrideCreditLimit: false,
          },
        }}
      />
    </>
  );
}
