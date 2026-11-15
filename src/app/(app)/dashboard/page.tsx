import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangleIcon,
  BanknoteIcon,
  BoxesIcon,
  FactoryIcon,
  HandCoinsIcon,
  LandmarkIcon,
  PlusIcon,
  ReceiptTextIcon,
  ShoppingCartIcon,
  TrendingUpIcon,
  UsersIcon,
  WalletCardsIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { DateText, MoneyText, QtyText } from "@/components/shared/money-text";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { accountOptions } from "@/features/accounts/service";
import { PaymentDialogButton } from "@/features/payments/components/payment-dialog";
import { pendingCheques } from "@/features/payments/service";
import { SalesChart } from "@/features/reports/components/sales-chart";
import { dashboard, dueList, profitAndLoss, totalSupplierPayable } from "@/features/reports/service";
import { getStockMatrix } from "@/features/stock/service";
import { getCurrentUser, requireSession } from "@/lib/auth";
import { todayInput } from "@/lib/dates";
import { getFormat } from "@/lib/format-server";
import { can } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("dashboard") };
}

export default async function DashboardPage() {
  const ctx = await requireSession();
  const today = todayInput();
  const canCost = can(ctx.role, "cost.view");
  const canCheques = can(ctx.role, "cheque.manage");
  const [user, data, dues, stock, cheques, supplierPayable, accounts, t, fmt] = await Promise.all([
    getCurrentUser(),
    dashboard(ctx, today),
    dueList(ctx),
    getStockMatrix(ctx, { lowOnly: true }),
    canCheques ? pendingCheques(ctx, 6) : Promise.resolve([]),
    can(ctx.role, "supplier.manage") ? totalSupplierPayable(ctx) : Promise.resolve(null),
    accountOptions(ctx),
    getTranslations(),
    getFormat(),
  ]);
  const pnl = data.showProfit ? await profitAndLoss(ctx, data.monthRange) : null;
  const allStock = canCost ? await getStockMatrix(ctx) : null;

  const cards = [
    { label: t("dashboard.todaySales"), value: data.todaySales, icon: <ReceiptTextIcon />, hint: t("dashboard.memos", { count: data.todayMemos }), href: "/sales" },
    { label: t("dashboard.todayCollection"), value: data.todayCollection, icon: <HandCoinsIcon />, href: "/payments" },
    ...(data.showMoney
      ? [
          { label: t("dashboard.cashInHand"), value: data.cash, icon: <BanknoteIcon />, href: "/accounts" },
          { label: t("dashboard.bankAndMobile"), value: data.bank, icon: <LandmarkIcon />, href: "/accounts" },
        ]
      : []),
    { label: t("dashboard.customerDue"), value: dues.totals.balance, icon: <UsersIcon />, hint: t("dashboard.customersOwing", { count: dues.rows.length }), href: "/reports/dues", tone: "negative" as const },
    ...(supplierPayable !== null
      ? [{ label: supplierPayable >= 0 ? t("dashboard.supplierPayable") : t("dashboard.supplierAdvance"), value: Math.abs(supplierPayable), icon: <FactoryIcon />, href: "/suppliers" }]
      : []),
    ...(allStock?.totalValue != null ? [{ label: t("dashboard.stockValue"), value: allStock.totalValue, icon: <BoxesIcon />, href: "/stock" }] : []),
    ...(pnl
      ? [{ label: t("dashboard.monthProfit"), value: pnl.netProfit, icon: <TrendingUpIcon />, href: "/reports/profit-loss", tone: pnl.netProfit >= 0 ? ("positive" as const) : ("negative" as const) }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("dashboard.greeting", { name: user?.name ?? "" })}</h1>
          <p className="text-sm text-muted-foreground">{fmt.date(today)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/sales/new">
              <PlusIcon data-icon="inline-start" />
              {t("nav.newSale")}
            </Link>
          </Button>
          <PaymentDialogButton direction="IN" accounts={accounts} variant="outline" />
          {can(ctx.role, "purchase.manage") && (
            <Button asChild variant="outline">
              <Link href="/purchases/new">
                <ShoppingCartIcon data-icon="inline-start" />
                {t("purchases.new")}
              </Link>
            </Button>
          )}
          {can(ctx.role, "expense.manage") && (
            <Button asChild variant="outline">
              <Link href="/expenses">
                <WalletCardsIcon data-icon="inline-start" />
                {t("expenses.add")}
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c, i) => (
          <StatCard key={c.label} index={i} label={c.label} value={c.value} icon={c.icon} hint={c.hint} href={c.href} tone={c.tone} />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("dashboard.last30")}</CardTitle>
          </CardHeader>
          <CardContent>
            <SalesChart data={data.series} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.topProducts")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.topProducts.length === 0 && <EmptyState title={t("common.noResults")} className="py-6" />}
            {data.topProducts.map((p, i) => {
              const max = data.topProducts[0]?.qty || 1;
              return (
                <div key={p.id} className="space-y-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{fmt.name(p)}</span>
                    <QtyText value={p.qty} unit={fmt.unit(p.unit, p.unitBn)} className="font-medium" />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-700"
                      style={{ width: `${Math.max(4, (p.qty / max) * 100)}%`, transitionDelay: `${i * 80}ms` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.topDues")}</CardTitle>
            <CardAction>
              <Button asChild variant="link" size="sm">
                <Link href="/reports/dues">{t("dashboard.viewAll")}</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="divide-y">
            {dues.rows.length === 0 && <EmptyState title={t("dashboard.noDues")} className="py-6" />}
            {dues.rows.slice(0, 8).map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <Link href={`/customers/${d.id}`} className="min-w-0 truncate hover:underline">
                  {fmt.name(d)}
                  {d.phone && <span className="ml-2 text-xs text-muted-foreground">{d.phone}</span>}
                </Link>
                <span className="flex items-center gap-2">
                  {d.overdue && <Badge variant="destructive">{t("parties.overdue")}</Badge>}
                  <MoneyText value={d.balance} className="font-medium text-destructive" />
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.recentMemos")}</CardTitle>
            <CardAction>
              <Button asChild variant="link" size="sm">
                <Link href="/sales">{t("dashboard.viewAll")}</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="divide-y">
            {data.recent.length === 0 && <EmptyState title={t("common.noResults")} className="py-6" />}
            {data.recent.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <Link href={`/sales/${s.id}`} className="min-w-0 truncate hover:underline">
                  <span className="font-medium">{s.number}</span>
                  <span className="ml-2 text-muted-foreground">{s.customer}</span>
                </Link>
                <span className="flex items-center gap-2">
                  {s.status === "CANCELLED" ? <StatusBadge kind="docStatus" value="CANCELLED" /> : <StatusBadge kind="memoStatus" value={s.memoStatus} />}
                  <MoneyText value={s.total} />
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 text-warning" />
              {t("dashboard.lowStock")}
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {stock.rows.length === 0 && <EmptyState title={t("dashboard.stockOk")} className="py-6" />}
            {stock.rows.slice(0, 8).map((r) => (
              <div key={r.productId} className="flex items-center justify-between gap-2 py-2 text-sm">
                <Link href={`/stock/movements?product=${r.productId}`} className="truncate hover:underline">
                  {fmt.name(r)}
                </Link>
                <QtyText value={r.total} unit={fmt.unit(r.unitShort, r.unitBn)} className="font-medium text-destructive" />
              </div>
            ))}
          </CardContent>
        </Card>

        {canCheques && (
          <Card>
            <CardHeader>
              <CardTitle>{t("dashboard.pendingCheques")}</CardTitle>
              <CardAction>
                <Button asChild variant="link" size="sm">
                  <Link href="/payments/cheques">{t("dashboard.viewAll")}</Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="divide-y">
              {cheques.length === 0 && <EmptyState title={t("dashboard.noCheques")} className="py-6" />}
              {cheques.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    {c.partyName} <span className="text-xs text-muted-foreground">#{c.chequeNo}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {c.chequeDate && <DateText value={c.chequeDate} className="text-xs text-muted-foreground" />}
                    <MoneyText value={c.amount} className={c.direction === "IN" ? "font-medium text-success" : "font-medium text-destructive"} />
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
