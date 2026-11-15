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
import { cancelSaleReturn } from "@/features/sales/actions";
import { listSaleReturns, type SaleReturnRow } from "@/features/sales/returns";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { parseListParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("saleReturns") };
}

export default async function SaleReturnsPage({ searchParams }: PageProps<"/sales/returns">) {
  const ctx = await requirePermission("return.manage");
  const sp = await searchParams;
  const range = rangeFromParams(sp, "thisFiscalYear");
  const [data, t] = await Promise.all([listSaleReturns(ctx, parseListParams(sp), range), getTranslations()]);

  const columns: Column<SaleReturnRow>[] = [
    { key: "number", header: t("common.number"), cell: (r) => <span className="font-medium">{r.number}</span> },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "customer",
      header: t("common.customer"),
      cell: (r) => (
        <div>
          <div>{r.customerName || "—"}</div>
          <div className="max-w-72 truncate text-xs text-muted-foreground">{r.itemsSummary}</div>
        </div>
      ),
    },
    {
      key: "memo",
      header: t("returns.memo"),
      hideOnMobile: true,
      cell: (r) =>
        r.saleId ? (
          <Link href={`/sales/${r.saleId}`} className="text-primary hover:underline">
            {r.saleNumber}
          </Link>
        ) : (
          "—"
        ),
    },
    { key: "total", header: t("common.total"), align: "right", cell: (r) => <MoneyText value={r.total} /> },
    { key: "refunded", header: t("returns.refunded"), align: "right", hideOnMobile: true, cell: (r) => <MoneyText value={r.refunded} /> },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (r) => (r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <CancelDocButton action={cancelSaleReturn} id={r.id} compact note={t("returns.cancelNote")} />),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.saleReturns")}
        actions={
          <Button asChild>
            <Link href="/sales/returns/new">
              <PlusIcon data-icon="inline-start" />
              {t("returns.newSaleReturn")}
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
