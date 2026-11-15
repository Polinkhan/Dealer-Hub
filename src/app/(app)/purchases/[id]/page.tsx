import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeftRightIcon, PencilIcon, TruckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CancelDocButton } from "@/components/shared/cancel-doc-button";
import { DocItemsTable } from "@/components/shared/doc-items-table";
import { DateText, MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { getPartyOption } from "@/features/parties/service";
import { PaymentDialogButton } from "@/features/payments/components/payment-dialog";
import { cancelPurchase } from "@/features/purchases/actions";
import { getPurchase } from "@/features/purchases/service";
import { DocSummary } from "@/features/sales/components/doc-summary";
import { requirePermission } from "@/lib/auth";
import { getFormat } from "@/lib/format-server";
import { can } from "@/lib/permissions";

export default async function PurchasePage({ params }: PageProps<"/purchases/[id]">) {
  const ctx = await requirePermission("purchase.manage");
  const { id } = await params;
  const [p, t, fmt] = await Promise.all([getPurchase(ctx, id), getTranslations(), getFormat()]);
  const [accounts, supplier] = await Promise.all([accountOptions(ctx), getPartyOption(ctx, p.supplier.id)]);
  const active = p.status === "ACTIVE";
  const paid = p.payments.filter((x) => x.status === "CLEARED").reduce((s, x) => s + x.amount, 0);
  const showCost = can(ctx.role, "cost.view");

  return (
    <>
      <PageHeader
        backHref="/purchases"
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.number}
            {!active && <StatusBadge kind="docStatus" value="CANCELLED" />}
            {p.isDirectDelivery && (
              <Badge variant="outline">
                <TruckIcon />
                {t("nav.directDelivery")}
              </Badge>
            )}
          </span>
        }
        description={`${fmt.date(p.date)} · ${t("common.createdBy")} ${p.createdBy}`}
        actions={
          <>
            {active && supplier && can(ctx.role, "payment.pay") && (
              <PaymentDialogButton direction="OUT" accounts={accounts} party={supplier} purchaseId={id} suggestedAmount={Math.max(0, p.total - paid)} variant="outline" />
            )}
            {active && !p.isDirectDelivery && (
              <>
                <Button asChild variant="outline">
                  <Link href={`/purchases/returns/new?purchase=${id}`}>
                    <ArrowLeftRightIcon data-icon="inline-start" />
                    {t("purchases.returnGoods")}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={`/purchases/${id}/edit`}>
                    <PencilIcon data-icon="inline-start" />
                    {t("common.edit")}
                  </Link>
                </Button>
              </>
            )}
            {active && <CancelDocButton action={cancelPurchase} id={id} note={p.isDirectDelivery ? t("sales.cancelDirectNote") : t("purchases.cancelNote")} />}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <Card className="gap-0 py-0">
            <CardContent className="grid gap-4 p-4 sm:grid-cols-3">
              <Info label={t("common.supplier")}>
                <Link href={`/suppliers/${p.supplier.id}`} className="font-medium text-primary hover:underline">
                  {fmt.name(p.supplier)}
                </Link>
              </Info>
              <Info label={t("purchases.receivedAt")}>{p.isDirectDelivery ? t("nav.directDelivery") : fmt.name(p.warehouse)}</Info>
              <Info label={t("purchases.doNo")}>{[p.doNo, p.supplierInvoiceNo].filter(Boolean).join(" · ") || "—"}</Info>
              {(p.vehicleNo || p.driverName) && <Info label={t("sales.vehicleNo")}>{[p.vehicleNo, p.driverName, p.driverPhone].filter(Boolean).join(" · ")}</Info>}
              {p.directSale && (
                <Info label={t("purchases.deliveredOn")}>
                  <Link href={`/sales/${p.directSale.id}`} className="text-primary hover:underline">
                    {p.directSale.number}
                  </Link>
                </Info>
              )}
              {p.note && (
                <Info label={t("common.note")} className="sm:col-span-3">
                  {p.note}
                </Info>
              )}
            </CardContent>
          </Card>
          <Card className="gap-0 overflow-hidden py-0">
            <DocItemsTable
              extraHeader={showCost ? t("purchases.landedCost") : undefined}
              items={p.items.map((i) => ({
                id: i.id,
                name: fmt.name({ name: i.productName, nameBn: i.productNameBn }),
                qty: i.qty,
                unit: fmt.unit(i.unit, i.unitBn),
                unitPrice: i.unitPrice,
                lineTotal: i.lineTotal,
                extra: <MoneyText value={i.landedUnitCost} className="text-muted-foreground" />,
              }))}
            />
          </Card>
          {p.payments.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t("nav.payments")}</CardTitle>
              </CardHeader>
              <CardContent className="divide-y">
                {p.payments.map((x) => (
                  <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      <span className="font-medium">{x.number}</span>
                      <span className="ml-2 text-muted-foreground">
                        <DateText value={x.date} /> · {t(`enums.paymentMethod.${x.method}`)} · {x.accountName}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusBadge kind="paymentStatus" value={x.status} />
                      <MoneyText value={x.amount} className="font-medium" />
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          {p.returns.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t("nav.purchaseReturns")}</CardTitle>
              </CardHeader>
              <CardContent className="divide-y">
                {p.returns.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/purchases/returns?q=${encodeURIComponent(r.number)}`} className="text-primary hover:underline">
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
            <CardTitle>{t("sales.summary")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DocSummary
              rows={[
                { label: t("common.subtotal"), value: p.subTotal },
                ...(p.discount ? [{ label: t("sales.discount"), value: p.discount, kind: "minus" as const }] : []),
                { label: t("purchases.payableTotal"), value: p.total, kind: "strong", separatorBefore: true },
                { label: t("purchases.paid"), value: paid, kind: "minus" },
                ...(p.transportCost || p.labourCost
                  ? [
                      { label: t("purchases.transportCost"), value: p.transportCost, kind: "muted" as const, separatorBefore: true },
                      { label: t("purchases.labourCost"), value: p.labourCost, kind: "muted" as const },
                    ]
                  : []),
              ]}
            />
            {p.costAccountName && <p className="mt-2 text-xs text-muted-foreground">{t("purchases.costPaidFrom")}: {p.costAccountName}</p>}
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
