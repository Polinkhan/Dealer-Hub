/**
 * Small master lists that share one shape (name, Bangla name, active) plus a
 * few extra fields. One service and one table component handle all of them;
 * to add a new lookup, add it here and to the Prisma schema.
 */
export const LOOKUP_KINDS = ["area", "unit", "category", "brand", "warehouse", "expenseCategory"] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

export type LookupExtraField = "shortName" | "allowDecimal" | "address" | "isDefault";

export const LOOKUP_CONFIG: Record<LookupKind, { slug: string; extra: LookupExtraField[] }> = {
  area: { slug: "areas", extra: [] },
  unit: { slug: "units", extra: ["shortName", "allowDecimal"] },
  category: { slug: "categories", extra: [] },
  brand: { slug: "brands", extra: [] },
  warehouse: { slug: "warehouses", extra: ["address", "isDefault"] },
  expenseCategory: { slug: "expense-categories", extra: [] },
};

export function lookupKindFromSlug(slug: string): LookupKind | null {
  return (LOOKUP_KINDS.find((k) => LOOKUP_CONFIG[k].slug === slug) as LookupKind | undefined) ?? null;
}

export interface LookupRow {
  id: string;
  name: string;
  nameBn: string | null;
  isActive: boolean;
  shortName?: string;
  allowDecimal?: boolean;
  address?: string | null;
  isDefault?: boolean;
  isVirtual?: boolean;
  /** How many records use it (shown so people know why it can't be removed). */
  usage?: number;
}
