"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export function IncentivesNav() {
  const t = useTranslations("incentives");
  const pathname = usePathname();
  const tabs = [
    { href: "/incentives", label: t("received") },
    { href: "/incentives/targets", label: t("targets") },
  ];
  return (
    <nav className="mb-4 flex w-fit gap-1 rounded-lg bg-muted p-1">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm transition-colors",
            pathname === tab.href ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
