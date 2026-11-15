import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { LedgerTable } from "@/components/shared/ledger-table";
import { MoneyText } from "@/components/shared/money-text";
import { ReportHeader } from "@/features/reports/components/report-header";
import { dayBook } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";

export default async function DayBookPage({ searchParams }: PageProps<"/reports/day-book">) {
  const ctx = await requirePermission("report.operational");
  const range = rangeFromParams(await searchParams, "today");
  const [book, t, fmt] = await Promise.all([dayBook(ctx, range), getTranslations(), getFormat()]);

  return (
    <>
      <ReportHeader
        title={t("reports.list.day-book.title")}
        range={range}
        csv={{
          filename: `day-book-${range.from}-${range.to}`,
          headers: [t("common.account"), t("common.date"), t("common.description"), t("common.number"), t("accounts.in"), t("accounts.out"), t("common.balance")],
          rows: book.sections.flatMap((s) =>
            s.lines.map((l) => [s.account.name, l.date, t(`enums.accountEntryType.${l.type}`), l.refNumber, l.amountIn / 100, l.amountOut / 100, l.balance / 100]),
          ),
        }}
      />
      <Card className="mb-6 gap-0 py-0">
        <CardContent className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
          {(
            [
              ["reports.opening", book.totals.opening],
              ["reports.totalIn", book.totals.in],
              ["reports.totalOut", book.totals.out],
              ["reports.closing", book.totals.closing],
            ] as const
          ).map(([key, value]) => (
            <div key={key}>
              <p className="text-xs text-muted-foreground">{t(key)}</p>
              <MoneyText value={value} tone="signed" className="text-lg font-semibold" />
            </div>
          ))}
        </CardContent>
      </Card>
      <div className="space-y-6">
        {book.sections.map((s) => (
          <section key={s.account.id} className="space-y-2">
            <h2 className="font-semibold">
              {fmt.name(s.account)} <span className="text-sm font-normal text-muted-foreground">· {t(`enums.accountType.${s.account.type}`)}</span>
            </h2>
            <LedgerTable
              opening={s.opening}
              debitLabel={t("accounts.in")}
              creditLabel={t("accounts.out")}
              balanceTone="signed"
              lines={s.lines.map((l) => ({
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
          </section>
        ))}
      </div>
    </>
  );
}
