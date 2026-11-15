/**
 * Role → permission map. The sidebar, page guards, server actions and
 * services all read this one map, so access rules live in exactly one place.
 */
import type { Role } from "@/generated/prisma/enums";
import { ForbiddenError } from "./errors";

export const PERMISSIONS = [
  // everyone
  "sale.create",
  "sale.view",
  "payment.receive",
  "customer.view",
  "customer.create",
  "stock.view",
  "product.view",
  "report.dues",
  "report.ownSales",
  // manager and owner
  "sale.edit",
  "sale.cancel",
  "sale.overrideCreditLimit",
  "return.manage",
  "purchase.manage",
  "supplier.manage",
  "payment.pay",
  "payment.manage",
  "stock.adjust",
  "stock.transfer",
  "product.manage",
  "customer.edit",
  "expense.manage",
  "staff.manage",
  "salary.manage",
  "incentive.manage",
  "cheque.manage",
  "account.view",
  "account.transfer",
  "report.operational",
  // owner only
  "cost.view",
  "report.profit",
  "owner.manage",
  "user.manage",
  "settings.manage",
  "backup.download",
  "audit.view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const STAFF: Permission[] = [
  "sale.create",
  "sale.view",
  "payment.receive",
  "customer.view",
  "customer.create",
  "stock.view",
  "product.view",
  "report.dues",
  "report.ownSales",
];

const MANAGER: Permission[] = [
  ...STAFF,
  "sale.edit",
  "sale.cancel",
  "sale.overrideCreditLimit",
  "return.manage",
  "purchase.manage",
  "supplier.manage",
  "payment.pay",
  "payment.manage",
  "stock.adjust",
  "stock.transfer",
  "product.manage",
  "customer.edit",
  "expense.manage",
  "staff.manage",
  "salary.manage",
  "incentive.manage",
  "cheque.manage",
  "account.view",
  "account.transfer",
  "report.operational",
];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set(PERMISSIONS),
  MANAGER: new Set(MANAGER),
  STAFF: new Set(STAFF),
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function canAny(role: Role, permissions: Permission[]): boolean {
  return permissions.some((p) => can(role, p));
}

export function assertCan(ctx: { role: Role }, permission: Permission): void {
  if (!can(ctx.role, permission)) throw new ForbiddenError();
}
