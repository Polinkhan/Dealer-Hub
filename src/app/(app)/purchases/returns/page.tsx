import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { cancelPurchaseReturn } from "@/features/purchases/actions";
import { listPurchaseReturns, type PurchaseReturnRow } from "@/features/purchases/returns";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { parseListParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("purchaseReturns") };
}

export default async function PurchaseReturnsPage({ searchParams }: PageProps<"/purchases/returns">) {
  const ctx = await requirePermission("purchase.manage");
  const sp = await searchParams;
  const range = rangeFromParams(sp, "thisFiscalYear");
  const [data, t] = await Promise.all([listPurchaseReturns(ctx, parseListParams(sp), range), getTranslations()]);

  const columns: Column<PurchaseReturnRow>[] = [
    { key: "number", header: t("common.number"), cell: (r) => <span className="font-medium">{r.number}</span> },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "supplier",
      header: t("common.supplier"),
      cell: (r) => (
        <div>
          <div>{r.supplierName}</div>
          <div className="max-w-72 truncate text-xs text-muted-foreground">{r.itemsSummary}</div>
        </div>
      ),
    },
    {
      key: "purchase",
      header: t("returns.purchase"),
      hideOnMobile: true,
      cell: (r) =>
        r.purchaseId ? (
          <Link href={`/purchases/${r.purchaseId}`} className="text-primary hover:underline">
            {r.purchaseNumber}
          </Link>
        ) : (
          "—"
        ),
    },
    { key: "total", header: t("common.total"), align: "right", cell: (r) => <MoneyText value={r.total} /> },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (r) => (r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <CancelDocButton action={cancelPurchaseReturn} id={r.id} compact note={t("returns.cancelNote")} />),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.purchaseReturns")}
        actions={
          <Button asChild>
            <Link href="/purchases/returns/new">
              <PlusIcon data-icon="inline-start" />
              {t("returns.newPurchaseReturn")}
            </Link>
          </Button>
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
            <DateRangeFilter from={range.from} to={range.to} />
          </>
        }
      />
    </>
  );
}
