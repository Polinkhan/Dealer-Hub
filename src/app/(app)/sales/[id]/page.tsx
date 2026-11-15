import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileTextIcon, PencilIcon, TruckIcon, Undo2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DocItemsTable } from "@/components/shared/doc-items-table";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { PrintLink } from "@/components/shared/print-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { getPartyOption } from "@/features/parties/service";
import { PaymentDialogButton } from "@/features/payments/components/payment-dialog";
import { cancelSale } from "@/features/sales/actions";
import { DocSummary } from "@/features/sales/components/doc-summary";
import { canEditSale, getSale } from "@/features/sales/service";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { can } from "@/lib/permissions";

export default async function SalePage({ params }: PageProps<"/sales/[id]">) {
  const ctx = await requirePermission("sale.view");
  const { id } = await params;
  const [sale, t, fmt] = await Promise.all([getSale(ctx, id), getTranslations(), getFormat()]);
  const [accounts, customer] = await Promise.all([
    accountOptions(ctx),
    sale.customer ? getPartyOption(ctx, sale.customer.id) : Promise.resolve(null),
  ]);
  const active = sale.status === "ACTIVE";

  return (
    <>
      <PageHeader
        backHref="/sales"
        title={
          <span className="flex flex-wrap items-center gap-2">
            {sale.number}
            {active ? <StatusBadge kind="memoStatus" value={sale.memoStatus} /> : <StatusBadge kind="docStatus" value="CANCELLED" />}
            {sale.isDirectDelivery && (
              <Badge variant="outline">
                <TruckIcon />
                {t("nav.directDelivery")}
              </Badge>
            )}
          </span>
        }
        description={
          <span>
            {fmt.date(sale.date)} · {t("common.createdBy")} {sale.createdBy}
          </span>
        }
        actions={
          <>
            <PrintLink href={`/print/sale/${id}`} label={t("sales.printMemo")} />
            <PrintLink href={`/print/sale/${id}?type=challan`} label={t("sales.printChallan")} />
            {active && customer && can(ctx.role, "payment.receive") && (
              <PaymentDialogButton direction="IN" accounts={accounts} party={customer} saleId={id} suggestedAmount={sale.due} variant="outline" />
            )}
            {active && can(ctx.role, "return.manage") && (
              <Button asChild variant="outline">
                <Link href={`/sales/returns/new?sale=${encodeURIComponent(sale.number)}`}>
                  <Undo2Icon data-icon="inline-start" />
                  {t("sales.return")}
                </Link>
              </Button>
            )}
            {canEditSale(ctx, sale) && (
              <Button asChild variant="outline">
                <Link href={`/sales/${id}/edit`}>
                  <PencilIcon data-icon="inline-start" />
                  {t("common.edit")}
                </Link>
              </Button>
            )}
            {active && can(ctx.role, "sale.cancel") && (
              <CancelDocButton
                action={cancelSale}
                id={id}
                note={sale.isDirectDelivery ? t("sales.cancelDirectNote") : t("sales.cancelNote")}
              />
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <Card className="gap-0 py-0">
            <CardContent className="grid gap-4 p-4 sm:grid-cols-3">
              <Info label={t("common.customer")}>
                {sale.customer ? (
                  <Link href={`/customers/${sale.customer.id}`} className="font-medium text-primary hover:underline">
                    {fmt.name(sale.customer)}
                  </Link>
                ) : (
                  <span className="font-medium">
                    {sale.walkInName || t("sales.walkIn")} {sale.walkInPhone && <span className="text-muted-foreground">· {sale.walkInPhone}</span>}
                  </span>
                )}
                {sale.customer?.phone && <p className="text-xs text-muted-foreground">{sale.customer.phone}</p>}
              </Info>
              <Info label={t("common.warehouse")}>{sale.isDirectDelivery ? t("nav.directDelivery") : fmt.name(sale.warehouse)}</Info>
              <Info label={t("sales.salesman")}>{sale.salesman ? fmt.name(sale.salesman) : "—"}</Info>
              {(sale.deliveryAddress || sale.vehicleNo || sale.driverName) && (
                <Info label={t("sales.delivery")} className="sm:col-span-3">
                  {[sale.deliveryAddress, sale.vehicleNo, [sale.driverName, sale.driverPhone].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}
                </Info>
              )}
              {sale.linkedPurchase && (
                <Info label={t("sales.linkedPurchase")} className="sm:col-span-3">
                  <Link href={`/purchases/${sale.linkedPurchase.id}`} className="text-primary hover:underline">
                    {sale.linkedPurchase.number}
                  </Link>{" "}
                  · {sale.linkedPurchase.supplier.name}
                </Info>
              )}
              {sale.note && (
                <Info label={t("common.note")} className="sm:col-span-3">
                  {sale.note}
                </Info>
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden py-0">
            <DocItemsTable
              items={sale.items.map((i) => ({
                id: i.id,
                name: fmt.name({ name: i.productName, nameBn: i.productNameBn }),
                qty: i.qty,
                unit: fmt.unit(i.unit, i.unitBn),
                unitPrice: i.unitPrice,
                lineTotal: i.lineTotal,
                extra: i.unitCost !== null ? <MoneyText value={i.unitCost} className="text-muted-foreground" /> : undefined,
              }))}
              extraHeader={sale.profit !== null ? t("sales.unitCost") : undefined}
            />
          </Card>

          {sale.payments.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t("nav.payments")}</CardTitle>
              </CardHeader>
              <CardContent className="divide-y">
                {sale.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      <Link href={`/print/payment/${p.id}`} className="font-medium text-primary hover:underline">
                        {p.number}
                      </Link>
                      <span className="ml-2 text-muted-foreground">
                        <DateText value={p.date} /> · {t(`enums.paymentMethod.${p.method}`)} · {p.accountName}
                        {p.chequeNo && ` · #${p.chequeNo}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge kind="paymentStatus" value={p.status} />
                      <MoneyText value={p.amount} className="font-medium" />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {sale.returns.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t("nav.saleReturns")}</CardTitle>
              </CardHeader>
              <CardContent className="divide-y">
                {sale.returns.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/sales/returns?q=${encodeURIComponent(r.number)}`} className="text-primary hover:underline">
                      {r.number}
                    </Link>
                    <span className="flex items-center gap-2">
                      {r.status === "CANCELLED" && <StatusBadge kind="docStatus" value="CANCELLED" />}
                      <MoneyText value={r.total} />
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="lg:self-start">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileTextIcon className="size-4" />
              {t("sales.summary")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DocSummary
              rows={[
                { label: t("common.subtotal"), value: sale.subTotal },
                ...(sale.discount ? [{ label: t("sales.discount"), value: sale.discount, kind: "minus" as const }] : []),
                ...(sale.transportCharge ? [{ label: t("sales.transportCharge"), value: sale.transportCharge }] : []),
                ...(sale.labourCharge ? [{ label: t("sales.labourCharge"), value: sale.labourCharge }] : []),
                { label: t("common.total"), value: sale.total, kind: "strong", separatorBefore: true },
                { label: t("sales.received"), value: sale.received, kind: "minus" },
                { label: t("sales.dueOnMemo"), value: sale.due, kind: "strong", tone: sale.due > 0 ? "danger" : undefined },
                ...(sale.profit !== null
                  ? [{ label: t("sales.grossProfit"), value: sale.profit, kind: "muted" as const, separatorBefore: true, tone: sale.profit < 0 ? ("danger" as const) : ("success" as const) }]
                  : []),
              ]}
            />
            <p className="mt-3 text-xs text-muted-foreground">{fmt.words(sale.total)}</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Info({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm">{children}</div>
    </div>
  );
}
