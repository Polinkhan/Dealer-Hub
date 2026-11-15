import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { PaymentDirection, PaymentMethod } from "@/generated/prisma/enums";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FilterSelect } from "@/components/shared/filter-select";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { PaymentDialogButton } from "@/features/payments/components/payment-dialog";
import { PaymentRowActions } from "@/features/payments/components/payment-row-actions";
import { PAYMENT_METHODS } from "@/features/payments/schema";
import { listPayments, type PaymentRow } from "@/features/payments/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param, parseListParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("payments") };
}

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const ctx = await requirePermission("payment.receive");
  const sp = await searchParams;
  const range = rangeFromParams(sp);
  const canPay = can(ctx.role, "payment.pay");
  const direction = (param(sp, "direction") as PaymentDirection | undefined) ?? (canPay ? undefined : "IN");
  const [data, accounts, t, fmt] = await Promise.all([
    listPayments(ctx, parseListParams(sp), {
      ...range,
      direction,
      method: param(sp, "method") as PaymentMethod | undefined,
      accountId: param(sp, "account"),
    }),
    accountOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);
  const canManage = can(ctx.role, "payment.manage");
  const active = data.rows.filter((r) => r.status === "CLEARED");
  const inTotal = active.filter((r) => r.direction === "IN").reduce((s, r) => s + r.amount, 0);
  const outTotal = active.filter((r) => r.direction === "OUT").reduce((s, r) => s + r.amount, 0);

  const columns: Column<PaymentRow>[] = [
    { key: "number", header: t("common.number"), cell: (r) => <span className="font-medium">{r.number}</span> },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "party",
      header: t("payments.party"),
      cell: (r) => (
        <div>
          {r.partyId ? (
            <Link href={`/${r.partyKind === "SUPPLIER" ? "suppliers" : "customers"}/${r.partyId}`} className="hover:underline">
              {r.partyName}
            </Link>
          ) : (
            <span className="text-muted-foreground">{t("sales.walkIn")}</span>
          )}
          {(r.saleNumber || r.purchaseNumber || r.note) && (
            <div className="text-xs text-muted-foreground">
              {r.saleId && (
                <Link href={`/sales/${r.saleId}`} className="hover:underline">
                  {r.saleNumber}
                </Link>
              )}
              {r.purchaseId && (
                <Link href={`/purchases/${r.purchaseId}`} className="hover:underline">
                  {r.purchaseNumber}
                </Link>
              )}
              {r.note && ` ${r.note}`}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "method",
      header: t("payments.method"),
      hideOnMobile: true,
      cell: (r) => (
        <div>
          <div>
            {t(`enums.paymentMethod.${r.method}`)} · {r.accountName}
          </div>
          {(r.chequeNo || r.txnRef) && <div className="text-xs text-muted-foreground">{r.chequeNo ? `#${r.chequeNo} ${r.chequeBank ?? ""}` : r.txnRef}</div>}
        </div>
      ),
    },
    {
      key: "amount",
      header: t("common.amount"),
      align: "right",
      cell: (r) => (
        <MoneyText value={r.amount} className={cn("font-medium", r.direction === "IN" ? "text-success" : "text-destructive", r.status !== "CLEARED" && "opacity-60")} />
      ),
    },
    { key: "status", header: t("common.status"), cell: (r) => (r.status === "CLEARED" ? <StatusBadge kind="paymentDirection" value={r.direction} /> : <StatusBadge kind="paymentStatus" value={r.status} />) },
    { key: "actions", header: "", align: "right", cell: (r) => <PaymentRowActions row={r} accounts={accounts} canManage={canManage} /> },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.payments")}
        description={
          <span className="flex flex-wrap gap-x-4">
            <span>
              {t("payments.totalIn")}: <MoneyText value={inTotal} className="font-medium text-success" />
            </span>
            {canPay && (
              <span>
                {t("payments.totalOut")}: <MoneyText value={outTotal} className="font-medium text-destructive" />
              </span>
            )}
          </span>
        }
        actions={
          <>
            {canPay && <PaymentDialogButton direction="OUT" accounts={accounts} variant="outline" />}
            <PaymentDialogButton direction="IN" accounts={accounts} />
          </>
        }
      />
      <DataTable
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        rowMuted={(r) => r.status === "CANCELLED"}
        toolbar={
          <>
            <SearchInput placeholder={t("payments.searchHint")} />
            <DateRangeFilter from={range.from} to={range.to} />
            {canPay && (
              <FilterSelect
                param="direction"
                allLabel={t("payments.allDirections")}
                options={[
                  { value: "IN", label: t("enums.paymentDirection.IN") },
                  { value: "OUT", label: t("enums.paymentDirection.OUT") },
                ]}
              />
            )}
            <FilterSelect param="method" allLabel={t("payments.allMethods")} options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`enums.paymentMethod.${m}`) }))} />
            <FilterSelect param="account" allLabel={t("payments.allAccounts")} options={accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />
          </>
        }
      />
    </>
  );
}
