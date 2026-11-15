import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";

export default async function DashboardPage() {
  await requireSession();
  const t = await getTranslations("nav");
  return <h1 className="text-2xl font-semibold tracking-tight">{t("dashboard")}</h1>;
}
