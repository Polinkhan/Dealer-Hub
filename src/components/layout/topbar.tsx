import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PlusIcon } from "lucide-react";
import type { Role } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { can } from "@/lib/permissions";
import { LocaleSwitcher } from "./locale-switcher";
import { UserMenu } from "./user-menu";

export async function Topbar({ name, role }: { name: string; role: Role }) {
  const t = await getTranslations("nav");
  return (
    <header className="no-print sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-4">
      <SidebarTrigger aria-label={t("toggleSidebar")} />
      <Separator orientation="vertical" className="mr-1 h-5!" />
      <div className="flex-1" />
      {can(role, "sale.create") && (
        <Button asChild size="sm">
          <Link href="/sales/new">
            <PlusIcon data-icon="inline-start" />
            <span className="hidden sm:inline">{t("newSale")}</span>
          </Link>
        </Button>
      )}
      <LocaleSwitcher />
      <UserMenu name={name} role={role} />
    </header>
  );
}
