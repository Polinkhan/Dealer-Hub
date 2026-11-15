import { getTranslations } from "next-intl/server";
import { PrintShell, Signatures } from "@/features/print/print-shell";
import { getSale } from "@/features/sales/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";

/** Cash memo (default) or delivery challan (?type=challan, no prices). */
export default async function PrintSalePage({ params, searchParams }: PageProps<"/print/sale/[id]">) {
  const ctx = await requirePermission("sale.view");
  const { id } = await params;
  const sp = await searchParams;
  const challan = param(sp, "type") === "challan";
  const [sale, t, fmt] = await Promise.all([getSale(ctx, id), getTranslations("print"), getFormat()]);
  const customerName = sale.customer ? fmt.name(sale.customer) : sale.walkInName || t("walkIn");
  const phone = sale.customer?.phone ?? sale.walkInPhone;
  const unitLabel = (i: (typeof sale.items)[number]) => (fmt.locale === "bn" && i.unitBn) || i.unit;

  return (
    <PrintShell
      ctx={ctx}
      title={challan ? t("challan") : t("memo")}
      backHref={`/sales/${id}`}
      auto={param(sp, "auto") === "1"}
      meta={
        <>
          <p>
            {t("no")}: <b>{sale.number}</b>
          </p>
          <p>
            {t("date")}: {fmt.date(sale.date)}
          </p>
          {sale.status === "CANCELLED" && <p className="font-bold text-red-700">{t("cancelled")}</p>}
        </>
      }
    >
      <section className="mb-4 grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs text-neutral-600">{challan ? t("deliverTo") : t("billTo")}</p>
          <p className="text-base font-semibold">
            {customerName}
            {sale.customer?.code && <span className="ml-2 text-xs font-normal">({sale.customer.code})</span>}
          </p>
          {sale.customer?.address && <p>{sale.customer.address}</p>}
          {phone && <p>{phone}</p>}
        </div>
        <div className="text-right">
          {sale.deliveryAddress && (
            <p>
              <span className="text-neutral-600">{t("deliveryAddress")}:</span> {sale.deliveryAddress}
            </p>
          )}
          {(sale.vehicleNo || sale.driverName) && (
            <p>
              <span className="text-neutral-600">{t("vehicle")}:</span> {[sale.vehicleNo, sale.driverName, sale.driverPhone].filter(Boolean).join(" · ")}
            </p>
          )}
          {sale.salesman && (
            <p>
              <span className="text-neutral-600">{t("salesman")}:</span> {fmt.name(sale.salesman)}
            </p>
          )}
        </div>
      </section>

      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-y-2 border-black">
            <th className="w-10 py-1.5 text-left">{t("sl")}</th>
            <th className="py-1.5 text-left">{t("description")}</th>
            <th className="py-1.5 text-right">{t("qty")}</th>
            <th className="py-1.5 pl-2 text-left">{t("unit")}</th>
            {!challan && <th className="py-1.5 text-right">{t("rate")}</th>}
            {!challan && <th className="py-1.5 text-right">{t("amount")}</th>}
          </tr>
        </thead>
        <tbody>
          {sale.items.map((i, index) => (
            <tr key={i.id} className="border-b border-neutral-300">
              <td className="py-1.5">{fmt.number(index + 1)}</td>
              <td className="py-1.5">{fmt.name({ name: i.productName, nameBn: i.productNameBn })}</td>
              <td className="py-1.5 text-right tabular-nums">{fmt.qty(i.qty)}</td>
              <td className="py-1.5 pl-2">{unitLabel(i)}</td>
              {!challan && <td className="py-1.5 text-right tabular-nums">{fmt.money(i.unitPrice, { symbol: false })}</td>}
              {!challan && <td className="py-1.5 text-right tabular-nums">{fmt.money(i.lineTotal, { symbol: false })}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {challan ? (
        <>
          <p className="mt-4">
            {t("totalQty")}: <b>{fmt.qty(sale.items.reduce((s, i) => s + i.qty, 0))}</b>
          </p>
          <p className="mt-2 text-xs text-neutral-600">{t("challanNote")}</p>
          <Signatures left={t("receivedBy")} right={t("authorised")} />
        </>
      ) : (
        <>
          <div className="mt-3 flex justify-end">
            <table className="w-72 text-[13px]">
              <tbody>
                <Row label={t("subtotal")} value={fmt.money(sale.subTotal)} />
                {sale.discount > 0 && <Row label={t("discount")} value={`− ${fmt.money(sale.discount)}`} />}
                {sale.transportCharge > 0 && <Row label={t("transport")} value={fmt.money(sale.transportCharge)} />}
                {sale.labourCharge > 0 && <Row label={t("labour")} value={fmt.money(sale.labourCharge)} />}
                <Row label={t("total")} value={fmt.money(sale.total)} strong />
                <Row label={t("paid")} value={fmt.money(sale.received)} />
                <Row label={t("dueOnMemo")} value={fmt.money(sale.due)} strong />
                {sale.customer && (
                  <>
                    <Row label={t("previousDue")} value={fmt.money(sale.previousBalance)} />
                    <Row label={t("totalDue")} value={fmt.money(sale.balanceAfter)} strong />
                  </>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 border-y py-1.5">
            <span className="text-neutral-600">{t("inWords")}:</span> <b>{fmt.words(sale.total)}</b>
          </p>
          {sale.note && <p className="mt-2 text-xs">{sale.note}</p>}
          <Signatures left={t("customerSignature")} right={t("authorised")} />
        </>
      )}
    </PrintShell>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr className={strong ? "border-t border-black font-bold" : undefined}>
      <td className="py-0.5">{label}</td>
      <td className="py-0.5 text-right tabular-nums">{value}</td>
    </tr>
  );
}
