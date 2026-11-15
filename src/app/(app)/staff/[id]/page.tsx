import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable } from "@/components/shared/data-table";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { cancelAdvance, cancelSalary } from "@/features/staff/actions";
import { AdvanceButton, EmployeeDialogButton } from "@/features/staff/components/staff-forms";
import { getEmployee, userOptions, type EmployeeDetail } from "@/features/staff/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";

type Salary = EmployeeDetail["salaries"][number];
type Advance = EmployeeDetail["advances"][number];

export default async function EmployeePage({ params }: PageProps<"/staff/[id]">) {
  const ctx = await requirePermission("staff.manage");
  const { id } = await params;
  const [detail, users, accounts, t, fmt] = await Promise.all([getEmployee(ctx, id), userOptions(ctx), accountOptions(ctx), getTranslations(), getFormat()]);
  const e = detail.employee;

  return (
    <>
      <PageHeader
        backHref="/staff"
        title={fmt.name(e)}
        description={[e.designation, e.phone, e.joinDate && `${t("staff.joinDate")}: ${fmt.date(e.joinDate)}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <AdvanceButton employeeId={id} accounts={accounts} />
            <EmployeeDialogButton employee={e} users={users} />
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Card className="gap-0 py-0">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">{t("staff.monthlySalary")}</p>
            <MoneyText value={e.monthlySalary} className="text-2xl font-semibold" />
          </CardContent>
        </Card>
        <Card className="gap-0 py-0">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">{t("staff.advanceBalance")}</p>
            <MoneyText value={e.advanceBalance} className="text-2xl font-semibold" />
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t("staff.salaryHistory")}</h2>
            <DataTable<Salary>
              data={detail.salaries}
              rowKey={(s) => s.id}
              rowMuted={(s) => s.status === "CANCELLED"}
              columns={[
                { key: "month", header: t("staff.month"), cell: (s) => s.month },
                { key: "net", header: t("staff.netPay"), align: "right", cell: (s) => <MoneyText value={s.netPaid} /> },
                { key: "adv", header: t("staff.advanceDeducted"), align: "right", hideOnMobile: true, cell: (s) => <MoneyText value={s.advanceDeducted} /> },
                {
                  key: "x",
                  header: "",
                  align: "right",
                  cell: (s) => (s.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <CancelDocButton action={cancelSalary} id={s.id} compact />),
                },
              ]}
            />
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t("staff.advances")}</h2>
            <DataTable<Advance>
              data={detail.advances}
              rowKey={(a) => a.id}
              rowMuted={(a) => a.status === "CANCELLED"}
              columns={[
                { key: "date", header: t("common.date"), cell: (a) => <DateText value={a.date} /> },
                { key: "note", header: t("common.note"), hideOnMobile: true, cell: (a) => a.note ?? "—" },
                { key: "amount", header: t("common.amount"), align: "right", cell: (a) => <MoneyText value={a.amount} /> },
                {
                  key: "x",
                  header: "",
                  align: "right",
                  cell: (a) => (a.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <CancelDocButton action={cancelAdvance} id={a.id} compact />),
                },
              ]}
            />
        </section>
      </div>
    </>
  );
}
