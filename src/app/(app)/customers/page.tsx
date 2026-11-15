import { getTranslations } from "next-intl/server";
import { PartyListPage } from "@/features/parties/components/party-list-page";
import { requirePermission } from "@/lib/auth";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("customers") };
}

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const ctx = await requirePermission("customer.view");
  return <PartyListPage ctx={ctx} side="CUSTOMER" searchParams={await searchParams} />;
}
