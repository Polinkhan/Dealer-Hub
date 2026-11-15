import { getTranslations } from "next-intl/server";
import type { CustomerType } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FilterSelect } from "@/components/shared/filter-select";
import { PartyBalance } from "@/components/shared/party-balance";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import type { Ctx } from "@/lib/context";
import { getFormat } from "@/lib/format-server";
import { param, parseListParams, type SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { areaOptions, listParties, type PartyRow, type PartySide } from "../service";
import { AddPartyButton } from "./party-dialogs";

const CUSTOMER_TYPES: CustomerType[] = ["RETAILER", "CONTRACTOR", "END_USER", "SUB_DEALER", "OTHER"];

/** The customers and suppliers list pages are the same screen with a different `side`. */
export async function PartyListPage({ ctx, side, searchParams }: { ctx: Ctx; side: PartySide; searchParams: SearchParams }) {
  const params = parseListParams(searchParams, { sort: "name", dir: "asc" });
  const [data, areas, t, fmt] = await Promise.all([
    listParties(ctx, side, params, {
      areaId: param(searchParams, "area"),
      customerType: param(searchParams, "type") as CustomerType | undefined,
      hasDue: param(searchParams, "due") === "1",
      status: (param(searchParams, "status") as "inactive" | "all" | undefined) ?? "active",
    }),
    areaOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);
  const isCustomer = side === "CUSTOMER";
  const base = isCustomer ? "/customers" : "/suppliers";
  const canAdd = isCustomer ? can(ctx.role, "customer.create") : can(ctx.role, "supplier.manage");
  const trusted = can(ctx.role, "customer.edit");
  const total = data.rows.reduce((s, r) => s + r.balance, 0);

  const columns: Column<PartyRow>[] = [
    {
      key: "name",
      header: t("common.name"),
      sortable: true,
      cell: (p) => (
        <span className="inline-flex flex-col">
          <span>{fmt.name(p)}</span>
          <span className="text-xs font-normal text-muted-foreground">{p.code}</span>
        </span>
      ),
    },
    { key: "phone", header: t("common.phone"), cell: (p) => p.phone ?? "—" },
    { key: "area", header: t("parties.area"), cell: (p) => p.areaName ?? "—", hideOnMobile: true },
    ...(isCustomer
      ? [
          {
            key: "type",
            header: t("parties.customerType"),
            hideOnMobile: true,
            cell: (p: PartyRow) => (p.customerType ? t(`enums.customerType.${p.customerType}`) : "—"),
          },
        ]
      : []),
    {
      key: "balance",
      header: isCustomer ? t("parties.due") : t("parties.supplierBalance"),
      align: "right",
      sortable: true,
      cell: (p) => (
        <div className="flex items-center justify-end gap-2">
          {p.overdue && <Badge variant="destructive">{t("parties.overdue")}</Badge>}
          <PartyBalance value={p.balance} side={side} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={isCustomer ? t("nav.customers") : t("nav.suppliers")}
        description={
          <span>
            {isCustomer ? t("parties.totalDueOnPage") : t("parties.totalBalanceOnPage")}:{" "}
            <PartyBalance value={total} side={side} className="font-medium" />
          </span>
        }
        actions={canAdd && <AddPartyButton side={side} areas={areas} trusted={trusted} />}
      />
      <DataTable
        columns={columns}
        data={data}
        rowKey={(p) => p.id}
        rowHref={(p) => `${base}/${p.id}`}
        rowMuted={(p) => !p.isActive}
        toolbar={
          <>
            <SearchInput placeholder={t("parties.searchHint")} />
            <FilterSelect
              param="area"
              placeholder={t("parties.area")}
              allLabel={t("parties.allAreas")}
              options={areas.map((a) => ({ value: a.id, label: fmt.name(a) }))}
            />
            {isCustomer && (
              <FilterSelect
                param="type"
                placeholder={t("parties.customerType")}
                allLabel={t("parties.allTypes")}
                options={CUSTOMER_TYPES.map((c) => ({ value: c, label: t(`enums.customerType.${c}`) }))}
              />
            )}
            <FilterSelect
              param="due"
              placeholder={t("parties.due")}
              allLabel={t("parties.anyBalance")}
              options={[{ value: "1", label: isCustomer ? t("parties.withDue") : t("parties.weOwe") }]}
            />
            <FilterSelect
              param="status"
              placeholder={t("common.status")}
              allLabel={t("common.active")}
              options={[
                { value: "inactive", label: t("common.inactive") },
                { value: "all", label: t("common.all") },
              ]}
            />
          </>
        }
      />
    </>
  );
}
