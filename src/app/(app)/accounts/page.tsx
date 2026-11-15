import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { MoneyText } from "@/components/shared/money-text";
import { AccountCards, AccountsToolbar } from "@/features/accounts/components/account-cards";
import { accountOptions, listAccounts } from "@/features/accounts/service";
import { requirePermission } from "@/lib/auth";
import { param } from "@/lib/list-params";
import { FilterSelect } from "@/components/shared/filter-select";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("accounts") };
}

export default async function AccountsPage({ searchParams }: PageProps<"/accounts">) {
  const ctx = await requirePermission("account.view");
  const sp = await searchParams;
  const showInactive = param(sp, "show") === "all";
  const [accounts, options, t] = await Promise.all([
    listAccounts(ctx, { includeInactive: showInactive }),
    accountOptions(ctx),
    getTranslations(),
  ]);
  const total = accounts.filter((a) => a.isActive).reduce((s, a) => s + a.balance, 0);

  return (
    <>
      <PageHeader
        title={t("nav.accounts")}
        description={
          <span>
            {t("accounts.totalBalance")}: <MoneyText value={total} className="font-medium text-foreground" />
          </span>
        }
        actions={<AccountsToolbar accounts={options} />}
      />
      <div className="mb-4 flex justify-end">
        <FilterSelect param="show" options={[{ value: "all", label: t("common.showInactive") }]} allLabel={t("common.active")} />
      </div>
      <AccountCards accounts={accounts} />
    </>
  );
}
