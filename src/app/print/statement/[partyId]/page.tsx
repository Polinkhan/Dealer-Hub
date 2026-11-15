import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getParty, getPartyLedger } from "@/features/parties/service";
import { PrintShell } from "@/features/print/print-shell";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";
import { can } from "@/lib/permissions";

/** Party statement (customer or supplier) for a date range. */
export default async function PrintStatementPage({ params, searchParams }: PageProps<"/print/statement/[partyId]">) {
  const ctx = await requirePermission("customer.view");
  const { partyId } = await params;
  const sp = await searchParams;
  const range = rangeFromParams(sp, "thisFiscalYear");
  const [party, ledger, t, tEnum, fmt] = await Promise.all([
    getParty(ctx, partyId),
    getPartyLedger(ctx, partyId, range),
    getTranslations("print"),
    getTranslations("enums"),
    getFormat(),
  ]);
  // Supplier statements are for owner/manager only.
  if (party.kind === "SUPPLIER" && !can(ctx.role, "supplier.manage")) redirect("/forbidden");
  const closing = ledger.lines.at(-1)?.balance ?? ledger.opening;
  const side = party.kind === "SUPPLIER" ? "suppliers" : "customers";

  return (
    <PrintShell
      ctx={ctx}
      title={t("statement")}
      backHref={`/${side}/${partyId}`}
      auto={param(sp, "auto") === "1"}
      showFooter={false}
      meta={
        <p>
          {fmt.date(range.from)} – {fmt.date(range.to)}
        </p>
      }
    >
      <div className="mb-4">
        <p className="text-base font-semibold">
          {fmt.name(party)} {party.code && <span className="text-xs font-normal">({party.code})</span>}
        </p>
        {party.address && <p>{party.address}</p>}
        {party.phone && <p>{party.phone}</p>}
      </div>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-y-2 border-black">
            <th className="py-1 text-left">{t("date")}</th>
            <th className="py-1 text-left">{t("description")}</th>
            <th className="py-1 text-left">{t("no")}</th>
            <th className="py-1 text-right">{t("debit")}</th>
            <th className="py-1 text-right">{t("credit")}</th>
            <th className="py-1 text-right">{t("balance")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-neutral-300">
            <td />
            <td className="py-1 font-medium">{t("opening")}</td>
            <td />
            <td />
            <td />
            <td className="py-1 text-right tabular-nums">{fmt.money(ledger.opening, { symbol: false })}</td>
          </tr>
          {ledger.lines.map((l) => (
            <tr key={l.id} className="border-b border-neutral-300">
              <td className="py-1 whitespace-nowrap">{fmt.date(l.date)}</td>
              <td className="py-1">{tEnum(`ledgerEntryType.${l.type}`)}</td>
              <td className="py-1">{l.refNumber}</td>
              <td className="py-1 text-right tabular-nums">{l.debit ? fmt.money(l.debit, { symbol: false }) : ""}</td>
              <td className="py-1 text-right tabular-nums">{l.credit ? fmt.money(l.credit, { symbol: false }) : ""}</td>
              <td className="py-1 text-right tabular-nums">{fmt.money(l.balance, { symbol: false })}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-y-2 border-black font-bold">
            <td />
            <td className="py-1">{t("closing")}</td>
            <td />
            <td className="py-1 text-right tabular-nums">{fmt.money(ledger.lines.reduce((s, l) => s + l.debit, 0), { symbol: false })}</td>
            <td className="py-1 text-right tabular-nums">{fmt.money(ledger.lines.reduce((s, l) => s + l.credit, 0), { symbol: false })}</td>
            <td className="py-1 text-right tabular-nums">{fmt.money(closing, { symbol: false })}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-4 text-sm">
        {closing > 0 ? t("partyOwes", { amount: fmt.money(closing) }) : closing < 0 ? t("weOwe", { amount: fmt.money(-closing) }) : t("settled")}
      </p>
    </PrintShell>
  );
}
