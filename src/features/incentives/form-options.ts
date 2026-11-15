import "server-only";
import { accountOptions } from "@/features/accounts/service";
import { productFormOptions } from "@/features/products/service";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import type { IncentiveFormOptions } from "./components/incentive-forms";

export async function loadIncentiveFormOptions(ctx: Ctx): Promise<IncentiveFormOptions> {
  const [base, accounts, products, targets] = await Promise.all([
    productFormOptions(ctx),
    accountOptions(ctx),
    db.product.findMany({ where: { businessId: ctx.businessId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, nameBn: true } }),
    db.supplierTarget.findMany({ where: { businessId: ctx.businessId }, orderBy: { periodEnd: "desc" }, select: { id: true, title: true, supplierId: true } }),
  ]);
  return { suppliers: base.suppliers, categories: base.categories, products, accounts, targets };
}
