import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PlusIcon, TruckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FilterSelect } from "@/components/shared/filter-select";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { listPurchases, type PurchaseRow } from "@/features/purchases/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { param, parseListParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("purchases") };
}

export default async function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  const ctx = await requirePermission("purchase.manage");
  const sp = await searchParams;
  const range = rangeFromParams(sp);
  const status = param(sp, "status") === "CANCELLED" ? "CANCELLED" : param(sp, "status") === "ACTIVE" ? "ACTIVE" : undefined;
  const [data, t] = await Promise.all([listPurchases(ctx, parseListParams(sp), { ...range, status }), getTranslations()]);
  const pageTotal = data.rows.filter((r) => r.status === "ACTIVE").reduce((s, r) => s + r.total, 0);

  const columns: Column<PurchaseRow>[] = [
    {
      key: "number",
      header: t("common.number"),
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5">
          {r.number}
          {r.isDirectDelivery && <TruckIcon className="size-3.5 text-muted-foreground" />}
        </span>
      ),
    },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "supplier",
      header: t("common.supplier"),
      cell: (r) => (
        <div className="min-w-32">
          <div>{r.supplierName}</div>
          <div className="max-w-64 truncate text-xs text-muted-foreground">{r.itemsSummary}</div>
        </div>
      ),
    },
    { key: "do", header: t("purchases.doNo"), cell: (r) => r.doNo ?? "—", hideOnMobile: true },
    { key: "warehouse", header: t("common.warehouse"), cell: (r) => (r.isDirectDelivery ? t("nav.directDelivery") : r.warehouseName), hideOnMobile: true },
    { key: "total", header: t("common.total"), align: "right", cell: (r) => <MoneyText value={r.total} /> },
    { key: "paid", header: t("purchases.paid"), align: "right", hideOnMobile: true, cell: (r) => <MoneyText value={r.paid} /> },
    { key: "status", header: "", cell: (r) => (r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : null) },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.purchases")}
        description={
          <span>
            {t("sales.pageTotal")}: <MoneyText value={pageTotal} className="font-medium text-foreground" />
          </span>
        }
        actions={
          <Button asChild>
            <Link href="/purchases/new">
              <PlusIcon data-icon="inline-start" />
              {t("purchases.new")}
            </Link>
          </Button>
        }
      />
      <DataTable
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        rowHref={(r) => `/purchases/${r.id}`}
        rowMuted={(r) => r.status === "CANCELLED"}
        toolbar={
          <>
            <SearchInput placeholder={t("purchases.searchHint")} />
            <DateRangeFilter from={range.from} to={range.to} />
            <FilterSelect
              param="status"
              placeholder={t("common.status")}
              allLabel={t("common.all")}
              options={[
                { value: "ACTIVE", label: t("enums.docStatus.ACTIVE") },
                { value: "CANCELLED", label: t("enums.docStatus.CANCELLED") },
              ]}
            />
          </>
        }
      />
    </>
  );
}
