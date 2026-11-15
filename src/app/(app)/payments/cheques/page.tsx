import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { PaymentStatus } from "@/generated/prisma/enums";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FilterSelect } from "@/components/shared/filter-select";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { ChequeActions } from "@/features/payments/components/payment-row-actions";
import { listPayments, type PaymentRow } from "@/features/payments/service";
import { requirePermission } from "@/lib/auth";
import { todayInput } from "@/lib/dates";
import { param, parseListParams } from "@/lib/list-params";
import { cn } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("cheques") };
}

export default async function ChequesPage({ searchParams }: PageProps<"/payments/cheques">) {
  const ctx = await requirePermission("cheque.manage");
  const sp = await searchParams;
  const status = (param(sp, "status") ?? "PENDING") as PaymentStatus | "ALL";
  const [data, t] = await Promise.all([
    listPayments(ctx, parseListParams(sp, { pageSize: 50 }), { method: "CHEQUE", status: status === "ALL" ? undefined : status }),
    getTranslations(),
  ]);
  const today = todayInput();
  const pendingTotal = data.rows.filter((r) => r.status === "PENDING").reduce((s, r) => s + (r.direction === "IN" ? r.amount : -r.amount), 0);

  const columns: Column<PaymentRow>[] = [
    {
      key: "cheque",
      header: t("payments.chequeNo"),
      cell: (r) => (
        <div>
          <div className="font-medium">{r.chequeNo ?? "—"}</div>
          <div className="text-xs text-muted-foreground">{r.chequeBank}</div>
        </div>
      ),
    },
    {
      key: "chequeDate",
      header: t("payments.chequeDate"),
      cell: (r) =>
        r.chequeDate ? (
          <DateText value={r.chequeDate} className={cn(r.status === "PENDING" && r.chequeDate <= today && "font-medium text-warning")} />
        ) : (
          "—"
        ),
    },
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
            "—"
          )}
          <div className="text-xs text-muted-foreground">
            {r.number} · {t(`enums.paymentDirection.${r.direction}`)} · {r.accountName}
          </div>
        </div>
      ),
    },
    { key: "amount", header: t("common.amount"), align: "right", cell: (r) => <MoneyText value={r.amount} className="font-medium" /> },
    { key: "status", header: t("common.status"), cell: (r) => <StatusBadge kind="paymentStatus" value={r.status} /> },
    { key: "actions", header: "", align: "right", cell: (r) => <ChequeActions row={r} /> },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.cheques")}
        description={
          <span>
            {t("cheques.pendingNet")}: <MoneyText value={pendingTotal} tone="signed" className="font-medium text-foreground" />
          </span>
        }
      />
      <DataTable
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        rowMuted={(r) => r.status === "CANCELLED"}
        toolbar={
          <>
            <SearchInput />
            <FilterSelect
              param="status"
              allLabel={t("enums.paymentStatus.PENDING")}
              options={[
                { value: "CLEARED", label: t("enums.paymentStatus.CLEARED") },
                { value: "BOUNCED", label: t("enums.paymentStatus.BOUNCED") },
                { value: "ALL", label: t("common.all") },
              ]}
            />
          </>
        }
      />
    </>
  );
}
