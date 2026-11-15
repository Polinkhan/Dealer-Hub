import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { StatementPicker } from "@/features/reports/components/statement-picker";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";

/** Pick a customer or supplier, then open their printable statement. */
export default async function PartyStatementPage() {
  const ctx = await requirePermission("customer.view");
  const t = await getTranslations("reports");
  return (
    <>
      <PageHeader backHref="/reports" title={t("list.party-statement.title")} description={t("list.party-statement.hint")} />
      <Card className="max-w-xl">
        <CardContent>
          <StatementPicker allowSuppliers={can(ctx.role, "supplier.manage")} />
        </CardContent>
      </Card>
    </>
  );
}
