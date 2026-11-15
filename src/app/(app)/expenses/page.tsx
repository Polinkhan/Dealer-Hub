import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FilterSelect } from "@/components/shared/filter-select";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { cancelExpense } from "@/features/expenses/actions";
import { AddExpenseButton, EditExpenseButton } from "@/features/expenses/components/expense-forms";
import { expenseCategoryOptions, listExpenses, type ExpenseRow } from "@/features/expenses/service";
import { requirePermission } from "@/lib/auth";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param, parseListParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("expenses") };
}

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const ctx = await requirePermission("expense.manage");
  const sp = await searchParams;
  const range = rangeFromParams(sp);
  const [data, categories, accounts, t, fmt] = await Promise.all([
    listExpenses(ctx, parseListParams(sp), { ...range, categoryId: param(sp, "category"), accountId: param(sp, "account") }),
    expenseCategoryOptions(ctx),
    accountOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);

  const columns: Column<ExpenseRow>[] = [
    { key: "number", header: t("common.number"), cell: (r) => <span className="font-medium">{r.number}</span> },
    { key: "date", header: t("common.date"), cell: (r) => <DateText value={r.date} /> },
    {
      key: "category",
      header: t("expenses.category"),
      cell: (r) => (
        <div>
          <div>{fmt.name({ name: r.categoryName, nameBn: r.categoryNameBn })}</div>
          {(r.paidTo || r.note) && <div className="text-xs text-muted-foreground">{[r.paidTo, r.note].filter(Boolean).join(" · ")}</div>}
        </div>
      ),
    },
    { key: "account", header: t("expenses.paidFrom"), hideOnMobile: true, cell: (r) => r.accountName },
    { key: "amount", header: t("common.amount"), align: "right", cell: (r) => <MoneyText value={r.amount} className="font-medium" /> },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (r) =>
        r.status === "CANCELLED" ? (
          <StatusBadge kind="docStatus" value="CANCELLED" />
        ) : (
          <div className="flex justify-end gap-1">
            <EditExpenseButton categories={categories} accounts={accounts} expense={r} />
            <CancelDocButton action={cancelExpense} id={r.id} compact />
          </div>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("nav.expenses")}
        description={
          <span>
            {t("expenses.totalInRange")}: <MoneyText value={data.sum} className="font-medium text-foreground" />
          </span>
        }
        actions={<AddExpenseButton categories={categories} accounts={accounts} />}
      />
      {data.byCategory.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {data.byCategory.slice(0, 6).map((c) => (
            <Card key={c.name} className="gap-0 py-0">
              <CardContent className="p-3">
                <p className="truncate text-xs text-muted-foreground">{fmt.name(c)}</p>
                <MoneyText value={c.amount} decimals={false} className="font-semibold" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <DataTable
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        rowMuted={(r) => r.status === "CANCELLED"}
        toolbar={
          <>
            <SearchInput />
            <DateRangeFilter from={range.from} to={range.to} />
            <FilterSelect param="category" allLabel={t("expenses.allCategories")} options={categories.map((c) => ({ value: c.id, label: fmt.name(c) }))} />
            <FilterSelect param="account" allLabel={t("payments.allAccounts")} options={accounts.map((a) => ({ value: a.id, label: fmt.name(a) }))} />
          </>
        }
      />
    </>
  );
}
