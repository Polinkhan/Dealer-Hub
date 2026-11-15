import { getTranslations } from "next-intl/server";
import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import { getPartyOption } from "@/features/parties/service";
import { ReturnForm } from "@/features/sales/components/return-form";
import { loadSaleFormOptions } from "@/features/sales/form-options";
import { returnableItemsByNumber } from "@/features/sales/returns";
import { requirePermission } from "@/lib/auth";
import { param } from "@/lib/list-params";

export default async function NewSaleReturnPage({ searchParams }: PageProps<"/sales/returns/new">) {
  const ctx = await requirePermission("return.manage");
  const saleNumber = param(await searchParams, "sale");
  const [options, returnable, t] = await Promise.all([
    loadSaleFormOptions(ctx),
    saleNumber ? returnableItemsByNumber(ctx, saleNumber) : Promise.resolve(null),
    getTranslations(),
  ]);
  const party = returnable?.customer ? await getPartyOption(ctx, returnable.customer.id) : null;

  return (
    <>
      <PageHeader backHref="/sales/returns" title={t("returns.newSaleReturn")} description={t("returns.saleHint")} />
      {/* A plain GET form: typing a memo number reloads the page with that memo's items. */}
      <Card className="mb-6 gap-0 py-0">
        <CardContent className="flex flex-wrap items-center gap-2 p-4">
          <form className="flex flex-1 flex-wrap items-center gap-2" method="get">
            <Input name="sale" defaultValue={saleNumber ?? ""} placeholder={t("returns.memoNumber")} className="max-w-xs uppercase" />
            <Button type="submit" variant="outline">
              <SearchIcon data-icon="inline-start" />
              {t("returns.loadMemo")}
            </Button>
          </form>
          {saleNumber && !returnable && <p className="text-sm text-destructive">{t("returns.memoNotFound")}</p>}
          {!saleNumber && <p className="text-sm text-muted-foreground">{t("returns.withoutMemo")}</p>}
        </CardContent>
      </Card>
      <ReturnForm
        key={returnable?.saleId ?? "free"}
        side="SALE"
        options={options}
        sourceParty={party}
        source={
          returnable
            ? { id: returnable.saleId, number: returnable.number, party: returnable.customer, warehouseId: returnable.warehouseId, items: returnable.items }
            : null
        }
      />
    </>
  );
}
