import { getTranslations } from "next-intl/server";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { cancelSalary } from "@/features/staff/actions";
import { MonthPicker } from "@/features/staff/components/month-picker";
import { PaySalaryButton } from "@/features/staff/components/staff-forms";
import { salarySheet, type SalarySheetRow } from "@/features/staff/service";
import { requirePermission } from "@/lib/auth";
import { todayInput } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";

export default async function SalarySheetPage({ searchParams }: PageProps<"/staff/salary">) {
  const ctx = await requirePermission("salary.manage");
  const requested = param(await searchParams, "month");
  const month = requested && /^\d{4}-\d{2}$/.test(requested) ? requested : todayInput().slice(0, 7);
  const [rows, accounts, t, fmt] = await Promise.all([salarySheet(ctx, month), accountOptions(ctx), getTranslations(), getFormat()]);
  const totalPaid = rows.reduce((s, r) => s + (r.paid?.netPaid ?? 0), 0);
  const totalDue = rows.filter((r) => !r.paid).reduce((s, r) => s + r.monthlySalary, 0);

  const columns: Column<SalarySheetRow>[] = [
    {
      key: "name",
      header: t("common.name"),
      cell: (r) => (
        <div>
          <div className="font-medium">{fmt.name(r)}</div>
          {r.designation && <div className="text-xs text-muted-foreground">{r.designation}</div>}
        </div>
      ),
    },
    { key: "salary", header: t("staff.monthlySalary"), align: "right", cell: (r) => <MoneyText value={r.monthlySalary} />, footer: <MoneyText value={rows.reduce((s, r) => s + r.monthlySalary, 0)} /> },
    { key: "advance", header: t("staff.advanceBalance"), align: "right", hideOnMobile: true, cell: (r) => <MoneyText value={r.advanceBalance} /> },
    {
      key: "paid",
      header: t("staff.netPay"),
      align: "right",
      cell: (r) => (r.paid ? <MoneyText value={r.paid.netPaid} className="font-medium" /> : "—"),
      footer: <MoneyText value={totalPaid} />,
    },
    {
      key: "status",
      header: "",
      align: "right",
      cell: (r) =>
        r.paid ? (
          <div className="flex items-center justify-end gap-2">
            <StatusBadge kind="memoStatus" value="PAID" />
            <CancelDocButton action={cancelSalary} id={r.paid.id} compact />
          </div>
        ) : (
          <PaySalaryButton row={r} month={month} accounts={accounts} />
        ),
    },
  ];

  return (
    <>
      <PageHeader
        backHref="/staff"
        title={t("staff.salarySheet")}
        description={
          <span className="flex flex-wrap gap-x-4">
            <span>
              {t("staff.paidThisMonth")}: <MoneyText value={totalPaid} className="font-medium text-foreground" />
            </span>
            <span>
              {t("staff.stillToPay")}: <MoneyText value={totalDue} className="font-medium text-foreground" />
            </span>
          </span>
        }
        actions={<MonthPicker value={month} />}
      />
      <DataTable columns={columns} data={rows} rowKey={(r) => r.employeeId} />
    </>
  );
}
