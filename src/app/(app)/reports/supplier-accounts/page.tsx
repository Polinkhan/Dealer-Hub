import { getTranslations } from "next-intl/server";
import { DataTable } from "@/components/shared/data-table";
import { MoneyText } from "@/components/shared/money-text";
import { ReportHeader } from "@/features/reports/components/report-header";
import { supplierAccounts } from "@/features/reports/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";

export default async function SupplierAccountsPage({ searchParams }: PageProps<"/reports/supplier-accounts">) {
  const ctx = await requirePermission("supplier.manage");
  const range = rangeFromParams(await searchParams, "thisFiscalYear");
  const [r, t, fmt] = await Promise.all([supplierAccounts(ctx, range), getTranslations(), getFormat()]);
  type Row = (typeof r.rows)[number];
  const sum = (key: keyof Omit<Row, "id" | "code" | "name" | "nameBn">) => r.rows.reduce((s, x) => s + x[key], 0);
  const money = (key: keyof Omit<Row, "id" | "code" | "name" | "nameBn">, label: string, strong = false) => ({
    key,
    header: label,
    align: "right" as const,
    cell: (row: Row) => <MoneyText value={row[key]} tone={strong ? ("signed" as const) : undefined} className={strong ? "font-semibold" : undefined} />,
    footer: <MoneyText value={sum(key)} />,
  });

  return (
    <>
      <ReportHeader
        title={t("reports.list.supplier-accounts.title")}
        description={t("reports.supplierHint")}
        range={range}
        csv={{
          filename: `supplier-accounts-${range.from}-${range.to}`,
          headers: [t("common.supplier"), t("reports.opening"), t("nav.purchases"), t("nav.purchaseReturns"), t("nav.payments"), t("nav.incentives"), t("reports.closing")],
          rows: r.rows.map((x) => [x.name, x.opening / 100, x.purchases / 100, x.returns / 100, x.payments / 100, x.incentives / 100, x.closing / 100]),
        }}
      />
      <DataTable<Row>
        data={r.rows}
        rowKey={(x) => x.id}
        rowHref={(x) => `/suppliers/${x.id}`}
        columns={[
          { key: "name", header: t("common.supplier"), cell: (x) => fmt.name(x) },
          money("opening", t("reports.opening")),
          money("purchases", t("nav.purchases")),
          money("returns", t("nav.purchaseReturns")),
          money("payments", t("nav.payments")),
          money("incentives", t("nav.incentives")),
          money("closing", t("reports.weOweClosing"), true),
        ]}
      />
    </>
  );
}
