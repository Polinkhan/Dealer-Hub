import "server-only";
import type { RefType } from "@/generated/prisma/enums";
import type { Db } from "./db";
import type { Ctx } from "./context";

export interface RefInfo {
  /** Document number, e.g. INV-2026-00012. Empty for opening balances. */
  number: string;
  /** Where the document can be viewed. */
  href?: string;
  /** Counterparty or short description, when the document has one. */
  party?: string | null;
}

const key = (refType: RefType, refId: string) => `${refType}:${refId}`;

/**
 * Resolve ledger references to document numbers and links in a few batched
 * queries. Used by party ledgers, account statements and stock movements.
 */
export async function resolveRefs(
  db: Db,
  ctx: Ctx,
  refs: Array<{ refType: RefType; refId: string }>,
): Promise<Map<string, RefInfo>> {
  const byType = new Map<RefType, Set<string>>();
  for (const r of refs) {
    if (!byType.has(r.refType)) byType.set(r.refType, new Set());
    byType.get(r.refType)!.add(r.refId);
  }
  const out = new Map<string, RefInfo>();
  const businessId = ctx.businessId;
  const ids = (t: RefType) => [...(byType.get(t) ?? [])];
  const q = (n: string) => encodeURIComponent(n);

  const tasks: Array<Promise<void>> = [];
  if (byType.has("SALE"))
    tasks.push(
      db.sale
        .findMany({ where: { businessId, id: { in: ids("SALE") } }, select: { id: true, number: true, walkInName: true, customer: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("SALE", r.id), { number: r.number, href: `/sales/${r.id}`, party: r.customer?.name ?? r.walkInName }))),
    );
  if (byType.has("SALE_RETURN"))
    tasks.push(
      db.saleReturn
        .findMany({ where: { businessId, id: { in: ids("SALE_RETURN") } }, select: { id: true, number: true, customer: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("SALE_RETURN", r.id), { number: r.number, href: `/sales/returns?q=${q(r.number)}`, party: r.customer?.name }))),
    );
  if (byType.has("PURCHASE"))
    tasks.push(
      db.purchase
        .findMany({ where: { businessId, id: { in: ids("PURCHASE") } }, select: { id: true, number: true, supplier: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("PURCHASE", r.id), { number: r.number, href: `/purchases/${r.id}`, party: r.supplier.name }))),
    );
  if (byType.has("PURCHASE_RETURN"))
    tasks.push(
      db.purchaseReturn
        .findMany({ where: { businessId, id: { in: ids("PURCHASE_RETURN") } }, select: { id: true, number: true, supplier: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("PURCHASE_RETURN", r.id), { number: r.number, href: `/purchases/returns?q=${q(r.number)}`, party: r.supplier.name }))),
    );
  if (byType.has("PAYMENT"))
    tasks.push(
      db.payment
        .findMany({ where: { businessId, id: { in: ids("PAYMENT") } }, select: { id: true, number: true, party: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("PAYMENT", r.id), { number: r.number, href: `/payments?q=${q(r.number)}`, party: r.party?.name }))),
    );
  if (byType.has("EXPENSE"))
    tasks.push(
      db.expense
        .findMany({ where: { businessId, id: { in: ids("EXPENSE") } }, select: { id: true, number: true, paidTo: true, category: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("EXPENSE", r.id), { number: r.number, href: `/expenses?q=${q(r.number)}`, party: r.paidTo ?? r.category.name }))),
    );
  if (byType.has("SALARY"))
    tasks.push(
      db.salaryPayment
        .findMany({ where: { businessId, id: { in: ids("SALARY") } }, select: { id: true, month: true, employeeId: true, employee: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("SALARY", r.id), { number: r.month, href: `/staff/${r.employeeId}`, party: r.employee.name }))),
    );
  if (byType.has("ADVANCE"))
    tasks.push(
      db.employeeAdvance
        .findMany({ where: { businessId, id: { in: ids("ADVANCE") } }, select: { id: true, employeeId: true, employee: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("ADVANCE", r.id), { number: "", href: `/staff/${r.employeeId}`, party: r.employee.name }))),
    );
  if (byType.has("TRANSFER"))
    tasks.push(
      db.accountTransfer
        .findMany({ where: { businessId, id: { in: ids("TRANSFER") } }, select: { id: true, number: true, fromAccount: { select: { name: true } }, toAccount: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("TRANSFER", r.id), { number: r.number, href: `/accounts/transfers?q=${q(r.number)}`, party: `${r.fromAccount.name} → ${r.toAccount.name}` }))),
    );
  if (byType.has("STOCK_TRANSFER"))
    tasks.push(
      db.stockTransfer
        .findMany({ where: { businessId, id: { in: ids("STOCK_TRANSFER") } }, select: { id: true, number: true } })
        .then((rows) => rows.forEach((r) => out.set(key("STOCK_TRANSFER", r.id), { number: r.number, href: `/stock/transfers?q=${q(r.number)}` }))),
    );
  if (byType.has("STOCK_ADJUSTMENT"))
    tasks.push(
      db.stockAdjustment
        .findMany({ where: { businessId, id: { in: ids("STOCK_ADJUSTMENT") } }, select: { id: true, number: true } })
        .then((rows) => rows.forEach((r) => out.set(key("STOCK_ADJUSTMENT", r.id), { number: r.number, href: `/stock/adjustments?q=${q(r.number)}` }))),
    );
  if (byType.has("OWNER_TXN"))
    for (const id of ids("OWNER_TXN")) out.set(key("OWNER_TXN", id), { number: "", href: "/owner" });
  if (byType.has("INCENTIVE"))
    tasks.push(
      db.incentive
        .findMany({ where: { businessId, id: { in: ids("INCENTIVE") } }, select: { id: true, periodLabel: true, supplier: { select: { name: true } } } })
        .then((rows) => rows.forEach((r) => out.set(key("INCENTIVE", r.id), { number: r.periodLabel ?? "", href: "/incentives", party: r.supplier.name }))),
    );
  for (const id of ids("OPENING")) out.set(key("OPENING", id), { number: "" });

  await Promise.all(tasks);
  return out;
}

export function refKey(refType: RefType, refId: string): string {
  return key(refType, refId);
}
