import { getTranslations } from "next-intl/server";
import { PartyListPage } from "@/features/parties/components/party-list-page";
import { requirePermission } from "@/lib/auth";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("suppliers") };
}

export default async function SuppliersPage({ searchParams }: PageProps<"/suppliers">) {
  const ctx = await requirePermission("supplier.manage");
  return <PartyListPage ctx={ctx} side="SUPPLIER" searchParams={await searchParams} />;
}
