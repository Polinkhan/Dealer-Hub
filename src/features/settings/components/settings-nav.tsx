"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const ITEMS = [
  "business",
  "users",
  "areas",
  "units",
  "categories",
  "brands",
  "warehouses",
  "expense-categories",
  "audit-log",
] as const;

const LABEL_KEYS: Record<(typeof ITEMS)[number], string> = {
  business: "business",
  users: "users",
  areas: "areas",
  units: "units",
  categories: "categories",
  brands: "brands",
  warehouses: "warehouses",
  "expense-categories": "expenseCategories",
  "audit-log": "auditLog",
};

export function SettingsNav() {
  const t = useTranslations("settings.tabs");
  const pathname = usePathname();
  return (
    <nav className="no-print -mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:flex-col lg:overflow-visible">
      {ITEMS.map((item) => {
        const href = `/settings/${item}`;
        const active = pathname === href;
        return (
          <Link
            key={item}
            href={href}
            className={cn(
              "shrink-0 rounded-md px-3 py-2 text-sm transition-colors hover:bg-muted",
              active ? "bg-muted font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {t(LABEL_KEYS[item])}
          </Link>
        );
      })}
    </nav>
  );
}
