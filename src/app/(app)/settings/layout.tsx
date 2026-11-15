import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { SettingsNav } from "@/features/settings/components/settings-nav";
import { requirePermission } from "@/lib/auth";

export default async function SettingsLayout({ children }: LayoutProps<"/settings">) {
  await requirePermission("settings.manage");
  const t = await getTranslations("settings");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
        <SettingsNav />
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
