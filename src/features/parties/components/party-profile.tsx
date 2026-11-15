import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MapPinIcon, PhoneIcon, UserIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { LedgerTable } from "@/components/shared/ledger-table";
import { MoneyText } from "@/components/shared/money-text";
import { PartyBalance } from "@/components/shared/party-balance";
import { PageHeader } from "@/components/shared/page-header";
import { PrintLink } from "@/components/shared/print-button";
import type { Ctx } from "@/lib/context";
import { rangeFromParams } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { param, type SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { areaOptions, getParty, getPartyLedger, type PartySide } from "../service";
import { EditPartyButton } from "./party-dialogs";

export interface ProfileTab {
  key: string;
  label: string;
  content: ReactNode;
}

interface PartyProfileProps {
  ctx: Ctx;
  side: PartySide;
  id: string;
  searchParams: SearchParams;
  /** Extra tabs (memos, purchases, payments…) supplied by the page. */
  extraTabs?: (range: { from: string; to: string }) => Promise<ProfileTab[]>;
  /** Buttons shown in the header (e.g. receive payment). */
  actions?: ReactNode;
}

/** Shared customer/supplier profile: header, balance, aging and a tabbed area with the ledger first. */
export async function PartyProfile({ ctx, side, id, searchParams, extraTabs, actions }: PartyProfileProps) {
  const range = rangeFromParams(searchParams, "thisFiscalYear");
  const tab = param(searchParams, "tab") ?? "ledger";
  const [party, ledger, areas, t, fmt] = await Promise.all([
    getParty(ctx, id),
    getPartyLedger(ctx, id, range),
    areaOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);
  const tabs = extraTabs ? await extraTabs(range) : [];
  const isCustomer = side === "CUSTOMER";
  const base = isCustomer ? "/customers" : "/suppliers";
  const canEdit = isCustomer ? can(ctx.role, "customer.edit") : can(ctx.role, "supplier.manage");
  const usage = party.creditLimit > 0 ? Math.min(100, Math.max(0, (party.balance / party.creditLimit) * 100)) : 0;
  const tabHref = (key: string) => {
    const sp = new URLSearchParams({ tab: key, from: range.from, to: range.to });
    return `${base}/${id}?${sp}`;
  };

  return (
    <>
      <PageHeader
        backHref={base}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {fmt.name(party)}
            {party.code && <Badge variant="outline">{party.code}</Badge>}
            {!party.isActive && <Badge variant="secondary">{t("common.inactive")}</Badge>}
            {party.overdue && <Badge variant="destructive">{t("parties.overdue")}</Badge>}
          </span>
        }
        description={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            {party.phone && (
              <a href={`tel:${party.phone}`} className="inline-flex items-center gap-1 hover:underline">
                <PhoneIcon className="size-3.5" />
                {party.phone}
              </a>
            )}
            {(party.address || party.areaName) && (
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-3.5" />
                {[party.address, party.areaName].filter(Boolean).join(", ")}
              </span>
            )}
            {party.contactPerson && (
              <span className="inline-flex items-center gap-1">
                <UserIcon className="size-3.5" />
                {party.contactPerson}
              </span>
            )}
            {party.customerType && <span>{t(`enums.customerType.${party.customerType}`)}</span>}
          </span>
        }
        actions={
          <>
            {actions}
            {canEdit && <EditPartyButton side={side} party={party} areas={areas} trusted={can(ctx.role, "customer.edit")} />}
          </>
        }
      />

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card className="gap-0 py-0">
          <CardContent className="space-y-2 p-4">
            <p className="text-sm text-muted-foreground">{t("common.balance")}</p>
            <PartyBalance value={party.balance} side={side} className="text-2xl font-semibold" />
            {isCustomer && party.creditLimit > 0 && (
              <div className="space-y-1 pt-1">
                <Progress value={usage} className={cn(usage >= 90 && "[&>div]:bg-destructive")} />
                <p className="text-xs text-muted-foreground">
                  {t("parties.creditLimit")}: {fmt.money(party.creditLimit, { decimals: false })}
                  {party.creditDays > 0 && ` · ${t("parties.daysCredit", { days: party.creditDays })}`}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
        {isCustomer ? (
          <Card className="gap-0 py-0 md:col-span-2">
            <CardContent className="p-4">
              <p className="mb-3 text-sm text-muted-foreground">{t("parties.aging")}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(["0-30", "31-60", "61-90", "90+"] as const).map((label, i) => (
                  <div key={label} className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">{t("parties.days", { range: label })}</p>
                    <MoneyText value={party.aging.buckets[i]} className={cn("font-semibold", i >= 2 && party.aging.buckets[i] > 0 && "text-destructive")} />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="gap-0 py-0 md:col-span-2">
            <CardContent className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
              <Info label={t("parties.dealerCode")} value={party.dealerCode} />
              <Info label={t("parties.securityDeposit")} value={party.securityDeposit ? fmt.money(party.securityDeposit, { decimals: false }) : null} />
              <Info label={t("parties.officerName")} value={party.officerName} />
              <Info label={t("parties.officerPhone")} value={party.officerPhone} />
            </CardContent>
          </Card>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <nav className="flex gap-1 overflow-x-auto rounded-lg bg-muted p-1">
          {[{ key: "ledger", label: t("parties.ledger") }, ...tabs].map((tb) => (
            <Link
              key={tb.key}
              href={tabHref(tb.key)}
              scroll={false}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors",
                tab === tb.key ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tb.label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap gap-2">
          <DateRangeFilter from={range.from} to={range.to} />
          {tab === "ledger" && <PrintLink href={`/print/statement/${id}?from=${range.from}&to=${range.to}`} label={t("parties.printStatement")} />}
        </div>
      </div>

      {tab === "ledger" ? (
        <LedgerTable
          opening={ledger.opening}
          debitLabel={t("parties.debit")}
          creditLabel={t("parties.credit")}
          lines={ledger.lines.map((l) => ({
            id: l.id,
            date: l.date,
            particulars: t(`enums.ledgerEntryType.${l.type}`),
            detail: l.note,
            refNumber: l.refNumber,
            refHref: l.refHref,
            debit: l.debit,
            credit: l.credit,
            balance: l.balance,
          }))}
        />
      ) : (
        tabs.find((tb) => tb.key === tab)?.content
      )}
    </>
  );
}

function Info({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="truncate font-medium">{value ?? "—"}</p>
    </div>
  );
}
