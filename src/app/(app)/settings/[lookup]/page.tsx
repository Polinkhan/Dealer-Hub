import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LookupTable } from "@/features/settings/components/lookup-table";
import { lookupKindFromSlug } from "@/features/settings/lookups";
import { listLookup } from "@/features/settings/service";
import { requirePermission } from "@/lib/auth";

const TITLE_KEYS = {
  area: "areas",
  unit: "units",
  category: "categories",
  brand: "brands",
  warehouse: "warehouses",
  expenseCategory: "expenseCategories",
} as const;

/** /settings/areas, /settings/units, … all render the same lookup table. */
export default async function LookupPage({ params }: PageProps<"/settings/[lookup]">) {
  const { lookup } = await params;
  const kind = lookupKindFromSlug(lookup);
  if (!kind) notFound();
  const ctx = await requirePermission("settings.manage");
  const t = await getTranslations("settings.tabs");
  const rows = await listLookup(ctx, kind);
  return <LookupTable kind={kind} rows={rows} title={t(TITLE_KEYS[kind])} />;
}
