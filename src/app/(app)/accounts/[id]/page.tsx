import { getTranslations } from "next-intl/server";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { LedgerTable } from "@/components/shared/ledger-table";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { getAccountStatement } from "@/features/accounts/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";

export default async function AccountStatementPage({ params, searchParams }: PageProps<"/accounts/[id]">) {
  const ctx = await requirePermission("account.view");
  const { id } = await params;
  const range = rangeFromParams(await searchParams);
  const [statement, t, fmt] = await Promise.all([getAccountStatement(ctx, id, range), getTranslations(), getFormat()]);

  return (
    <>
      <PageHeader
        backHref="/accounts"
        title={fmt.name(statement.account)}
        description={
          <span>
            {t(`enums.accountType.${statement.account.type}`)} · {t("common.balance")}:{" "}
            <MoneyText value={statement.account.balance} tone="signed" className="font-medium text-foreground" />
          </span>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2">
        <DateRangeFilter from={range.from} to={range.to} />
      </div>
      <LedgerTable
        opening={statement.opening}
        debitLabel={t("accounts.in")}
        creditLabel={t("accounts.out")}
        balanceTone="signed"
        lines={statement.lines.map((l) => ({
          id: l.id,
          date: l.date,
          particulars: t(`enums.accountEntryType.${l.type}`),
          detail: [l.party, l.note].filter(Boolean).join(" · ") || null,
          refNumber: l.refNumber,
          refHref: l.refHref,
          debit: l.amountIn,
          credit: l.amountOut,
          balance: l.balance,
        }))}
      />
    </>
  );
}
