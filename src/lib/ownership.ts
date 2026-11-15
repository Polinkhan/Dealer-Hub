/**
 * Tenant guards for ids that arrive from client input. Before a service uses
 * a party, product, warehouse or account id, it checks the record belongs to
 * ctx.businessId. This is what keeps one tenant from touching another's data.
 */
import type { Db } from "./db";
import type { Ctx } from "./context";
import { NotFoundError } from "./errors";

type Model = "party" | "product" | "warehouse" | "account" | "employee" | "expenseCategory";

export async function assertOwned(db: Db, ctx: Ctx, model: Model, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const where = { id, businessId: ctx.businessId };
  let found: { id: string } | null;
  switch (model) {
    case "party":
      found = await db.party.findFirst({ where, select: { id: true } });
      break;
    case "product":
      found = await db.product.findFirst({ where, select: { id: true } });
      break;
    case "warehouse":
      found = await db.warehouse.findFirst({ where, select: { id: true } });
      break;
    case "account":
      found = await db.account.findFirst({ where, select: { id: true } });
      break;
    case "employee":
      found = await db.employee.findFirst({ where, select: { id: true } });
      break;
    case "expenseCategory":
      found = await db.expenseCategory.findFirst({ where, select: { id: true } });
      break;
  }
  if (!found) throw new NotFoundError(model);
}

export async function assertOwnedMany(db: Db, ctx: Ctx, model: "product", ids: string[]): Promise<void> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const count = await db.product.count({ where: { id: { in: unique }, businessId: ctx.businessId } });
  if (count !== unique.length) throw new NotFoundError(model);
}
