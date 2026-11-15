import {
  ArrowLeftRightIcon,
  BanknoteIcon,
  BarChart3Icon,
  BoxesIcon,
  BriefcaseIcon,
  CrownIcon,
  FactoryIcon,
  GiftIcon,
  LayoutDashboardIcon,
  PackageIcon,
  ReceiptIcon,
  ReceiptTextIcon,
  SettingsIcon,
  ShoppingCartIcon,
  TruckIcon,
  Undo2Icon,
  UsersIcon,
  WalletIcon,
  WalletCardsIcon,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "./permissions";

export interface NavItem {
  /** Translation key under `nav`. */
  key: string;
  href: string;
  icon: LucideIcon;
  /** Hidden when the role lacks this permission. */
  permission?: Permission;
}

export interface NavGroup {
  key: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    key: "overview",
    items: [{ key: "dashboard", href: "/dashboard", icon: LayoutDashboardIcon }],
  },
  {
    key: "trade",
    items: [
      { key: "sales", href: "/sales", icon: ReceiptTextIcon, permission: "sale.view" },
      { key: "directDelivery", href: "/sales/direct/new", icon: TruckIcon, permission: "purchase.manage" },
      { key: "saleReturns", href: "/sales/returns", icon: Undo2Icon, permission: "return.manage" },
      { key: "purchases", href: "/purchases", icon: ShoppingCartIcon, permission: "purchase.manage" },
      { key: "purchaseReturns", href: "/purchases/returns", icon: ArrowLeftRightIcon, permission: "purchase.manage" },
    ],
  },
  {
    key: "people",
    items: [
      { key: "customers", href: "/customers", icon: UsersIcon, permission: "customer.view" },
      { key: "suppliers", href: "/suppliers", icon: FactoryIcon, permission: "supplier.manage" },
      { key: "staff", href: "/staff", icon: BriefcaseIcon, permission: "staff.manage" },
    ],
  },
  {
    key: "inventory",
    items: [
      { key: "products", href: "/products", icon: PackageIcon, permission: "product.view" },
      { key: "stock", href: "/stock", icon: BoxesIcon, permission: "stock.view" },
    ],
  },
  {
    key: "money",
    items: [
      { key: "payments", href: "/payments", icon: BanknoteIcon, permission: "payment.receive" },
      { key: "cheques", href: "/payments/cheques", icon: ReceiptIcon, permission: "cheque.manage" },
      { key: "accounts", href: "/accounts", icon: WalletIcon, permission: "account.view" },
      { key: "expenses", href: "/expenses", icon: WalletCardsIcon, permission: "expense.manage" },
      { key: "incentives", href: "/incentives", icon: GiftIcon, permission: "incentive.manage" },
      { key: "owner", href: "/owner", icon: CrownIcon, permission: "owner.manage" },
    ],
  },
  {
    key: "insights",
    items: [
      { key: "reports", href: "/reports", icon: BarChart3Icon, permission: "report.dues" },
      { key: "settings", href: "/settings", icon: SettingsIcon, permission: "settings.manage" },
    ],
  },
];

/** The nav item whose href is the longest prefix of `pathname`. */
export function activeHref(pathname: string, items: NavItem[]): string | undefined {
  return items
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}
