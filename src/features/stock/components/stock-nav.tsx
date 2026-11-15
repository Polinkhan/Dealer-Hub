"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/stock", key: "levels" },
  { href: "/stock/movements", key: "movements" },
  { href: "/stock/transfers", key: "transfers" },
  { href: "/stock/adjustments", key: "adjustments" },
] as const;

export function StockNav() {
  const t = useTranslations("stock.tabs");
  const pathname = usePathname();
  return (
    <nav className="no-print mb-4 flex w-fit gap-1 overflow-x-auto rounded-lg bg-muted p-1">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors",
            pathname === tab.href ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t(tab.key)}
        </Link>
      ))}
    </nav>
  );
}
