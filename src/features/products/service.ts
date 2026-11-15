import "server-only";
import { audit } from "@/lib/audit";
import { getStockByProduct, getStockLevels, stockKey } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { db, transaction } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { paginateArray, type ListParams, type Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwned } from "@/lib/ownership";
import { can } from "@/lib/permissions";
import { nn } from "@/lib/zod";
import type { ProductInput } from "./schema";

export interface ProductRow {
  id: string;
  name: string;
  nameBn: string | null;
  sku: string | null;
  categoryId: string | null;
  categoryName: string | null;
  brandId: string | null;
  brandName: string | null;
  supplierId: string | null;
  supplierName: string | null;
  unitId: string;
  unitName: string;
  unitShort: string;
  unitBn: string | null;
  allowDecimal: boolean;
  salePrice: number;
  /** null when the viewer may not see costs */
  purchasePrice: number | null;
  avgCost: number | null;
  lowStockLevel: number;
  isActive: boolean;
  /** milli-units across real godowns */
  stock: number;
  stockValue: number | null;
  isLow: boolean;
}

export interface ProductFilters {
  categoryId?: string;
  brandId?: string;
  status?: "active" | "inactive" | "all";
  lowOnly?: boolean;
}

export async function listProducts(ctx: Ctx, params: ListParams, filters: ProductFilters = {}): Promise<Paged<ProductRow>> {
  const showCost = can(ctx.role, "cost.view");
  const status = filters.status ?? "active";
  const products = await db.product.findMany({
    where: {
      businessId: ctx.businessId,
      ...(status === "all" ? {} : { isActive: status === "active" }),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.brandId ? { brandId: filters.brandId } : {}),
      ...(params.q ? { OR: [{ name: { contains: params.q } }, { nameBn: { contains: params.q } }, { sku: { contains: params.q } }] } : {}),
    },
    include: {
      category: { select: { name: true } },
      brand: { select: { name: true } },
      supplier: { select: { name: true } },
      unit: { select: { name: true, nameBn: true, shortName: true, allowDecimal: true } },
    },
  });
  const stock = await getStockByProduct(db, ctx, { productIds: products.map((p) => p.id) });

  let rows: ProductRow[] = products.map((p) => {
    const onHand = stock.get(p.id) ?? 0;
    const avgCost = fromBig(p.avgCost) || fromBig(p.purchasePrice);
    return {
      id: p.id,
      name: p.name,
      nameBn: p.nameBn,
      sku: p.sku,
      categoryId: p.categoryId,
      categoryName: p.category?.name ?? null,
      brandId: p.brandId,
      brandName: p.brand?.name ?? null,
      supplierId: p.supplierId,
      supplierName: p.supplier?.name ?? null,
      unitId: p.unitId,
      unitName: p.unit.name,
      unitShort: p.unit.shortName,
      unitBn: p.unit.nameBn,
      allowDecimal: p.unit.allowDecimal,
      salePrice: fromBig(p.salePrice),
      purchasePrice: showCost ? fromBig(p.purchasePrice) : null,
      avgCost: showCost ? avgCost : null,
      lowStockLevel: p.lowStockLevel,
      isActive: p.isActive,
      stock: onHand,
      stockValue: showCost ? Math.round((onHand * avgCost) / 1000) : null,
      isLow: p.lowStockLevel > 0 && onHand <= p.lowStockLevel,
    };
  });
  if (filters.lowOnly) rows = rows.filter((r) => r.isLow);

  const dir = params.dir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    switch (params.sort) {
      case "stock":
        return (a.stock - b.stock) * dir;
      case "salePrice":
        return (a.salePrice - b.salePrice) * dir;
      default:
        return a.name.localeCompare(b.name) * (params.sort === "name" ? dir : 1);
    }
  });
  return paginateArray(rows, params);
}

export interface ProductOption {
  id: string;
  name: string;
  nameBn: string | null;
  sku: string | null;
  unitShort: string;
  unitBn: string | null;
  allowDecimal: boolean;
  salePrice: number;
  /** Default buy price; 0 when the viewer may not see costs. */
  purchasePrice: number;
  /** Stock per warehouse id (milli-units). */
  stock: Record<string, number>;
}

/** Everything a line-item editor needs, for every active product. */
export async function productOptions(ctx: Ctx): Promise<ProductOption[]> {
  const showCost = can(ctx.role, "cost.view") || can(ctx.role, "purchase.manage");
  const products = await db.product.findMany({
    where: { businessId: ctx.businessId, isActive: true },
    orderBy: { name: "asc" },
    include: { unit: { select: { shortName: true, nameBn: true, allowDecimal: true } } },
  });
  const levels = await getStockLevels(db, ctx);
  const warehouses = await db.warehouse.findMany({ where: { businessId: ctx.businessId }, select: { id: true } });
  return products.map((p) => ({
    id: p.id,
    name: p.name,
    nameBn: p.nameBn,
    sku: p.sku,
    unitShort: p.unit.shortName,
    unitBn: p.unit.nameBn,
    allowDecimal: p.unit.allowDecimal,
    salePrice: fromBig(p.salePrice),
    purchasePrice: showCost ? fromBig(p.purchasePrice) : 0,
    stock: Object.fromEntries(warehouses.map((w) => [w.id, levels.get(stockKey(p.id, w.id)) ?? 0])),
  }));
}

export async function saveProduct(ctx: Ctx, input: ProductInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    await assertOwned(tx, ctx, "party", input.supplierId);
    const unit = await tx.unit.findFirst({ where: { id: input.unitId, businessId: ctx.businessId } });
    if (!unit) throw new NotFoundError("unit");
    if (input.categoryId && !(await tx.category.findFirst({ where: { id: input.categoryId, businessId: ctx.businessId } }))) {
      throw new NotFoundError("category");
    }
    if (input.brandId && !(await tx.brand.findFirst({ where: { id: input.brandId, businessId: ctx.businessId } }))) {
      throw new NotFoundError("brand");
    }

    const data = {
      name: input.name,
      nameBn: nn(input.nameBn),
      sku: nn(input.sku)?.toUpperCase() ?? null,
      categoryId: input.categoryId,
      brandId: input.brandId,
      supplierId: input.supplierId,
      unitId: input.unitId,
      purchasePrice: toBig(input.purchasePrice),
      salePrice: toBig(input.salePrice),
      lowStockLevel: input.lowStockLevel,
      isActive: input.isActive,
    };

    if (input.id) {
      const existing = await tx.product.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
      if (!existing) throw new NotFoundError("product");
      // Without cost.view the form never saw the real buy price; keep it.
      const update = can(ctx.role, "cost.view") ? data : { ...data, purchasePrice: existing.purchasePrice };
      await tx.product.update({ where: { id: input.id }, data: update });
      await audit(tx, ctx, "UPDATE", "Product", input.id, input.name);
      return { id: input.id };
    }
    const created = await tx.product.create({ data: { ...data, businessId: ctx.businessId } });
    await audit(tx, ctx, "CREATE", "Product", created.id, input.name);
    return { id: created.id };
  });
}

/** Category/brand/unit/supplier choices for the product form. */
export async function productFormOptions(ctx: Ctx) {
  const where = { businessId: ctx.businessId, isActive: true };
  const [categories, brands, units, suppliers] = await Promise.all([
    db.category.findMany({ where, orderBy: { name: "asc" }, select: { id: true, name: true, nameBn: true } }),
    db.brand.findMany({ where, orderBy: { name: "asc" }, select: { id: true, name: true, nameBn: true } }),
    db.unit.findMany({ where, orderBy: { name: "asc" }, select: { id: true, name: true, nameBn: true, allowDecimal: true } }),
    db.party.findMany({
      where: { ...where, kind: { in: ["SUPPLIER", "BOTH"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, nameBn: true },
    }),
  ]);
  return { categories, brands, units, suppliers };
}
export type ProductFormOptions = Awaited<ReturnType<typeof productFormOptions>>;
