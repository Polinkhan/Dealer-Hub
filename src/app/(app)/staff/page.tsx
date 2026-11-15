import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalendarCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FilterSelect } from "@/components/shared/filter-select";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { EmployeeDialogButton } from "@/features/staff/components/staff-forms";
import { listEmployees, userOptions, type EmployeeRow } from "@/features/staff/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { param } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("staff") };
}

export default async function StaffPage({ searchParams }: PageProps<"/staff">) {
  const ctx = await requirePermission("staff.manage");
  const showAll = param(await searchParams, "show") === "all";
  const [employees, users, t, fmt] = await Promise.all([listEmployees(ctx, { includeInactive: showAll }), userOptions(ctx), getTranslations(), getFormat()]);
  const payroll = employees.filter((e) => e.isActive).reduce((s, e) => s + e.monthlySalary, 0);

  const columns: Column<EmployeeRow>[] = [
    {
      key: "name",
      header: t("common.name"),
      cell: (e) => (
        <span className="inline-flex flex-col">
          <span>{fmt.name(e)}</span>
          {e.designation && <span className="text-xs font-normal text-muted-foreground">{e.designation}</span>}
        </span>
      ),
    },
    { key: "phone", header: t("common.phone"), cell: (e) => e.phone ?? "—" },
    { key: "salary", header: t("staff.monthlySalary"), align: "right", cell: (e) => <MoneyText value={e.monthlySalary} /> },
    {
      key: "advance",
      header: t("staff.advanceBalance"),
      align: "right",
      cell: (e) => <MoneyText value={e.advanceBalance} className={e.advanceBalance > 0 ? "text-warning" : "text-muted-foreground"} />,
    },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.staff")}
        description={
          <span>
            {t("staff.monthlyPayroll")}: <MoneyText value={payroll} className="font-medium text-foreground" />
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/staff/salary">
                <CalendarCheckIcon data-icon="inline-start" />
                {t("staff.salarySheet")}
              </Link>
            </Button>
            <EmployeeDialogButton users={users} />
          </>
        }
      />
      <DataTable
        columns={columns}
        data={employees}
        rowKey={(e) => e.id}
        rowHref={(e) => `/staff/${e.id}`}
        rowMuted={(e) => !e.isActive}
        toolbar={<FilterSelect param="show" allLabel={t("common.active")} options={[{ value: "all", label: t("common.showInactive") }]} />}
      />
    </>
  );
}
