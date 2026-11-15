import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PlusIcon, TruckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FilterSelect } from "@/components/shared/filter-select";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { listSales, type SaleRow } from "@/features/sales/service";
import { employeeOptions } from "@/features/staff/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param, parseListParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("sales") };
}

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const ctx = await requirePermission("sale.view");
  const sp = await searchParams;
  const range = rangeFromParams(sp);
  const memoStatus = param(sp, "status") as SaleRow["memoStatus"] | "CANCELLED" | undefined;
  const [data, employees, t, fmt] = await Promise.all([
    listSales(ctx, parseListParams(sp), {
      ...range,
      salesmanId: param(sp, "salesman"),
      memoStatus: memoStatus && memoStatus !== "CANCELLED" ? memoStatus : undefined,
      status: memoStatus === "CANCELLED" ? "CANCELLED" : undefined,
    }),
    employeeOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);
  const pageTotal = data.rows.filter((r) => r.status === "ACTIVE").reduce((s, r) => s + r.total, 0);

  const columns: Column<SaleRow>[] = [
    {
      key: "number",
      header: t("common.number"),
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5">
          {r.number}
          {r.isDirectDelivery && <TruckIcon className="size-3.5 text-muted-foreground" aria-label={t("nav.directDelivery")} />}
        </span>
      ),
    },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "customer",
      header: t("common.customer"),
      cell: (r) => (
        <div className="min-w-32">
          <div className="flex items-center gap-1.5">
            {r.customerName || "—"}
            {r.isWalkIn && <Badge variant="outline">{t("sales.walkInShort")}</Badge>}
          </div>
          <div className="max-w-64 truncate text-xs text-muted-foreground">{r.itemsSummary}</div>
        </div>
      ),
    },
    { key: "salesman", header: t("sales.salesman"), cell: (r) => r.salesmanName ?? "—", hideOnMobile: true },
    { key: "total", header: t("common.total"), align: "right", cell: (r) => <MoneyText value={r.total} /> },
    { key: "received", header: t("sales.received"), align: "right", hideOnMobile: true, cell: (r) => <MoneyText value={r.received} /> },
    {
      key: "status",
      header: t("common.status"),
      cell: (r) => (r.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <StatusBadge kind="memoStatus" value={r.memoStatus} />),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.sales")}
        description={
          <span>
            {t("sales.pageTotal")}: <MoneyText value={pageTotal} className="font-medium text-foreground" />
          </span>
        }
        actions={
          <>
            {can(ctx.role, "purchase.manage") && (
              <Button asChild variant="outline">
                <Link href="/sales/direct/new">
                  <TruckIcon data-icon="inline-start" />
                  {t("nav.directDelivery")}
                </Link>
              </Button>
            )}
            <Button asChild>
              <Link href="/sales/new">
                <PlusIcon data-icon="inline-start" />
                {t("nav.newSale")}
              </Link>
            </Button>
          </>
        }
      />
      <DataTable
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        rowHref={(r) => `/sales/${r.id}`}
        rowMuted={(r) => r.status === "CANCELLED"}
        toolbar={
          <>
            <SearchInput placeholder={t("sales.searchHint")} />
            <DateRangeFilter from={range.from} to={range.to} />
            <FilterSelect
              param="status"
              placeholder={t("common.status")}
              allLabel={t("sales.allMemos")}
              options={[
                { value: "DUE", label: t("enums.memoStatus.DUE") },
                { value: "PARTIAL", label: t("enums.memoStatus.PARTIAL") },
                { value: "PAID", label: t("enums.memoStatus.PAID") },
                { value: "CANCELLED", label: t("enums.docStatus.CANCELLED") },
              ]}
            />
            {employees.length > 0 && (
              <FilterSelect
                param="salesman"
                placeholder={t("sales.salesman")}
                allLabel={t("sales.allSalesmen")}
                options={employees.map((e) => ({ value: e.id, label: fmt.name(e) }))}
              />
            )}
          </>
        }
      />
    </>
  );
}
