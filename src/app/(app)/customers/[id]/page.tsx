import { PartyProfile } from "@/features/parties/components/party-profile";
import { requirePermission } from "@/lib/auth";

export default async function CustomerPage({ params, searchParams }: PageProps<"/customers/[id]">) {
  const ctx = await requirePermission("customer.view");
  const { id } = await params;
  return <PartyProfile ctx={ctx} side="CUSTOMER" id={id} searchParams={await searchParams} />;
}
