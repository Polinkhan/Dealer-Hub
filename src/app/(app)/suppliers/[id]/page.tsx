import { PartyProfile } from "@/features/parties/components/party-profile";
import { requirePermission } from "@/lib/auth";

export default async function SupplierPage({ params, searchParams }: PageProps<"/suppliers/[id]">) {
  const ctx = await requirePermission("supplier.manage");
  const { id } = await params;
  return <PartyProfile ctx={ctx} side="SUPPLIER" id={id} searchParams={await searchParams} />;
}
