import { getTranslations } from "next-intl/server";
import { getPayment } from "@/features/payments/service";
import { PrintShell, Signatures } from "@/features/print/print-shell";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";

/** Money receipt (or payment voucher for money paid out). */
export default async function PrintPaymentPage({ params, searchParams }: PageProps<"/print/payment/[id]">) {
  const ctx = await requirePermission("payment.receive");
  const { id } = await params;
  const sp = await searchParams;
  const [p, t, tEnum, fmt] = await Promise.all([getPayment(ctx, id), getTranslations("print"), getTranslations("enums"), getFormat()]);
  const isIn = p.direction === "IN";

  return (
    <PrintShell
      ctx={ctx}
      title={isIn ? t("receipt") : t("voucher")}
      backHref="/payments"
      auto={param(sp, "auto") === "1"}
      showFooter={false}
      meta={
        <>
          <p>
            {t("no")}: <b>{p.number}</b>
          </p>
          <p>
            {t("date")}: {fmt.date(p.date)}
          </p>
          {p.status !== "CLEARED" && <p className="font-bold">{tEnum(`paymentStatus.${p.status}`)}</p>}
        </>
      }
    >
      <div className="space-y-4 text-[15px]">
        <p>
          {isIn ? t("receivedWithThanks") : t("paidTo")}: <b className="border-b border-dotted border-black px-2">{p.partyName ?? t("walkIn")}</b>
        </p>
        <p>
          {t("theSumOf")}: <b className="border-b border-dotted border-black px-2">{fmt.words(p.amount)}</b>
        </p>
        <p>
          {t("by")}: {tEnum(`paymentMethod.${p.method}`)} · {p.accountName}
          {p.chequeNo && ` · ${t("chequeNo")} ${p.chequeNo}${p.chequeBank ? `, ${p.chequeBank}` : ""}${p.chequeDate ? `, ${fmt.date(p.chequeDate)}` : ""}`}
          {p.txnRef && ` · ${t("txnRef")} ${p.txnRef}`}
        </p>
        {(p.saleNumber || p.purchaseNumber) && (
          <p>
            {t("against")}: {p.saleNumber ?? p.purchaseNumber}
          </p>
        )}
        {p.note && <p>{p.note}</p>}
        <div className="flex items-end justify-between pt-4">
          <p className="rounded border-2 border-black px-4 py-2 text-xl font-bold tabular-nums">{fmt.money(p.amount)}</p>
          {p.balanceAfter !== null && (
            <p className="text-sm">
              {t("balanceNow")}: <b>{fmt.money(Math.abs(p.balanceAfter))}</b> {p.balanceAfter > 0 ? t("dueSuffix") : p.balanceAfter < 0 ? t("advanceSuffix") : ""}
            </p>
          )}
        </div>
      </div>
      <Signatures left={isIn ? t("payerSignature") : t("receiverSignature")} right={t("authorised")} />
    </PrintShell>
  );
}
