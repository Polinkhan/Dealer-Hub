import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  BookOpenIcon,
  BoxesIcon,
  CalendarCheckIcon,
  FactoryIcon,
  FileTextIcon,
  ReceiptTextIcon,
  ShoppingCartIcon,
  TrendingUpIcon,
  UsersIcon,
  WalletCardsIcon,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { requirePermission } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";

const REPORTS: Array<{ slug: string; icon: LucideIcon; permission: Permission }> = [
  { slug: "day-book", icon: BookOpenIcon, permission: "report.operational" },
  { slug: "dues", icon: UsersIcon, permission: "report.dues" },
  { slug: "party-statement", icon: FileTextIcon, permission: "customer.view" },
  { slug: "sales", icon: ReceiptTextIcon, permission: "report.ownSales" },
  { slug: "purchases", icon: ShoppingCartIcon, permission: "purchase.manage" },
  { slug: "stock", icon: BoxesIcon, permission: "stock.view" },
  { slug: "profit-loss", icon: TrendingUpIcon, permission: "report.profit" },
  { slug: "expenses", icon: WalletCardsIcon, permission: "expense.manage" },
  { slug: "supplier-accounts", icon: FactoryIcon, permission: "supplier.manage" },
  { slug: "salary", icon: CalendarCheckIcon, permission: "salary.manage" },
];

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("reports") };
}

export default async function ReportsPage() {
  const ctx = await requirePermission("report.dues");
  const t = await getTranslations("reports");
  const visible = REPORTS.filter((r) => can(ctx.role, r.permission));
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((r) => (
          <Link key={r.slug} href={r.slug === "stock" ? "/stock" : `/reports/${r.slug}`}>
            <Card className="hover-lift h-full gap-0 py-0">
              <CardContent className="flex gap-3 p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <r.icon className="size-5" />
                </div>
                <div>
                  <p className="font-medium">{t(`list.${r.slug}.title`)}</p>
                  <p className="text-sm text-muted-foreground">{t(`list.${r.slug}.hint`)}</p>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
