import { getTranslations } from "next-intl/server";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { cancelOwnerTxn } from "@/features/expenses/actions";
import { OwnerTxnButton } from "@/features/expenses/components/expense-forms";
import { listOwnerTxns, type OwnerTxnRow } from "@/features/expenses/service";
import { requirePermission } from "@/lib/auth";
import { parseListParams } from "@/lib/list-params";
import { cn } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("owner") };
}

export default async function OwnerPage({ searchParams }: PageProps<"/owner">) {
  const ctx = await requirePermission("owner.manage");
  const [data, accounts, t] = await Promise.all([listOwnerTxns(ctx, parseListParams(await searchParams)), accountOptions(ctx), getTranslations()]);

  const columns: Column<OwnerTxnRow>[] = [
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    { key: "type", header: t("common.type"), cell: (r) => t(`enums.ownerTxnType.${r.type}`) },
    { key: "account", header: t("common.account"), cell: (r) => r.accountName },
    { key: "note", header: t("common.note"), hideOnMobile: true, cell: (r) => r.note ?? "—" },
    {
      key: "amount",
      header: t("common.amount"),
      align: "right",
      cell: (r) => <MoneyText value={r.amount} className={cn("font-medium", r.type === "CAPITAL" ? "text-success" : "text-destructive")} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (r) => (r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <CancelDocButton action={cancelOwnerTxn} id={r.id} compact />),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.owner")}
        description={t("owner.description")}
        actions={
          <>
            <OwnerTxnButton accounts={accounts} type="DRAWING" />
            <OwnerTxnButton accounts={accounts} type="CAPITAL" />
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={t("owner.totalCapital")} value={data.capital} index={0} tone="positive" />
        <StatCard label={t("owner.totalDrawing")} value={data.drawing} index={1} tone="negative" />
        <StatCard label={t("owner.net")} value={data.capital - data.drawing} index={2} />
      </div>
      <DataTable columns={columns} data={data} rowKey={(r) => r.id} rowMuted={(r) => r.status === "CANCELLED"} />
    </>
  );
}
