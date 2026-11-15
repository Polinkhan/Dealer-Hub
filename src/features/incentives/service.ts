import "server-only";
import type { DocStatus, IncentiveSettlement, IncentiveType, TargetMetric } from "@/generated/prisma/enums";
import { audit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { dateRangeWhere, daysBetween, fromDateInput, toDateInput, todayInput } from "@/lib/dates";
import { db, transaction } from "@/lib/db";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import { addAccountEntry, addPartyEntry, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwned } from "@/lib/ownership";
import { nn } from "@/lib/zod";
import type { IncentiveInput, TargetInput } from "./schema";

// ─────────────────────────── Targets ───────────────────────────

export interface TargetRow {
  id: string;
  supplierId: string;
  supplierName: string;
  title: string;
  periodStart: string;
  periodEnd: string;
  metric: TargetMetric;
  targetValue: number;
  achieved: number;
  percent: number;
  daysLeft: number;
  productId: string | null;
  productName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  unitShort: string | null;
  unitBn: string | null;
  rewardNote: string | null;
}

/**
 * Progress = active purchases from the supplier in the period (minus their
 * returns), optionally only one product or category. Quantity or amount.
 */
async function achieved(ctx: Ctx, t: { supplierId: string; periodStart: Date; periodEnd: Date; metric: TargetMetric; productId: string | null; categoryId: string | null }) {
  const period = dateRangeWhere(toDateInput(t.periodStart), toDateInput(t.periodEnd));
  const productFilter = t.productId ? { productId: t.productId } : t.categoryId ? { product: { categoryId: t.categoryId } } : {};
  const [bought, returned] = await Promise.all([
    db.purchaseItem.aggregate({
      where: { purchase: { businessId: ctx.businessId, supplierId: t.supplierId, status: "ACTIVE", date: period }, ...productFilter },
      _sum: { qty: true, lineTotal: true },
    }),
    db.purchaseReturnItem.aggregate({
      where: { return: { businessId: ctx.businessId, supplierId: t.supplierId, status: "ACTIVE", date: period }, ...productFilter },
      _sum: { qty: true, lineTotal: true },
    }),
  ]);
  return t.metric === "QUANTITY"
    ? (bought._sum.qty ?? 0) - (returned._sum.qty ?? 0)
    : fromBig(bought._sum.lineTotal) - fromBig(returned._sum.lineTotal);
}

export async function listTargets(ctx: Ctx, opts: { supplierId?: string } = {}): Promise<TargetRow[]> {
  const targets = await db.supplierTarget.findMany({
    where: { businessId: ctx.businessId, ...(opts.supplierId ? { supplierId: opts.supplierId } : {}) },
    orderBy: [{ periodEnd: "desc" }],
    include: {
      supplier: { select: { name: true } },
      product: { select: { name: true, unit: { select: { shortName: true, nameBn: true } } } },
      category: { select: { name: true } },
    },
  });
  const today = fromDateInput(todayInput());
  return Promise.all(
    targets.map(async (t) => {
      const value = await achieved(ctx, t);
      const target = fromBig(t.targetValue);
      return {
        id: t.id,
        supplierId: t.supplierId,
        supplierName: t.supplier.name,
        title: t.title,
        periodStart: toDateInput(t.periodStart),
        periodEnd: toDateInput(t.periodEnd),
        metric: t.metric,
        targetValue: target,
        achieved: value,
        percent: target > 0 ? Math.round((value / target) * 100) : 0,
        daysLeft: Math.max(0, daysBetween(today, t.periodEnd)),
        productId: t.productId,
        productName: t.product?.name ?? null,
        categoryId: t.categoryId,
        categoryName: t.category?.name ?? null,
        unitShort: t.product?.unit.shortName ?? null,
        unitBn: t.product?.unit.nameBn ?? null,
        rewardNote: t.rewardNote,
      };
    }),
  );
}

export async function saveTarget(ctx: Ctx, input: TargetInput): Promise<{ id: string }> {
  if (input.periodEnd < input.periodStart) throw new ValidationError("periodOrder");
  return transaction(async (tx) => {
    await assertOwned(tx, ctx, "party", input.supplierId);
    await assertOwned(tx, ctx, "product", input.productId);
    const data = {
      supplierId: input.supplierId,
      title: input.title,
      periodStart: fromDateInput(input.periodStart),
      periodEnd: fromDateInput(input.periodEnd),
      metric: input.metric,
      targetValue: toBig(input.targetValue),
      productId: input.productId,
      categoryId: input.productId ? null : input.categoryId,
      rewardNote: nn(input.rewardNote),
    };
    if (input.id) {
      const existing = await tx.supplierTarget.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
      if (!existing) throw new NotFoundError("target");
      await tx.supplierTarget.update({ where: { id: input.id }, data });
      await audit(tx, ctx, "UPDATE", "SupplierTarget", input.id, input.title);
      return { id: input.id };
    }
    const created = await tx.supplierTarget.create({ data: { ...data, businessId: ctx.businessId } });
    await audit(tx, ctx, "CREATE", "SupplierTarget", created.id, input.title);
    return { id: created.id };
  });
}

export async function deleteTarget(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const target = await tx.supplierTarget.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!target) throw new NotFoundError("target");
    // Incentives keep their link; detach them first.
    await tx.incentive.updateMany({ where: { targetId: id }, data: { targetId: null } });
    await tx.supplierTarget.delete({ where: { id } });
    await audit(tx, ctx, "CANCEL", "SupplierTarget", id, target.title);
  });
}

// ─────────────────────────── Incentives ───────────────────────────

/**
 * Commission or bonus from a company.
 * - LEDGER_CREDIT: the company credits our account with them → supplier debited (we owe less).
 * - MONEY_RECEIVED: paid out to us → money into an account.
 */
export async function createIncentive(ctx: Ctx, input: IncentiveInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    const supplier = await tx.party.findFirst({ where: { id: input.supplierId, businessId: ctx.businessId, kind: { in: ["SUPPLIER", "BOTH"] } } });
    if (!supplier) throw new NotFoundError("supplier");
    if (input.settlement === "MONEY_RECEIVED") {
      if (!input.accountId) throw new ValidationError("accountRequired");
      await assertOwned(tx, ctx, "account", input.accountId);
    }
    if (input.targetId && !(await tx.supplierTarget.findFirst({ where: { id: input.targetId, businessId: ctx.businessId } }))) {
      throw new NotFoundError("target");
    }
    const date = fromDateInput(input.date);
    const incentive = await tx.incentive.create({
      data: {
        businessId: ctx.businessId,
        supplierId: input.supplierId,
        date,
        type: input.type,
        periodLabel: nn(input.periodLabel),
        amount: toBig(input.amount),
        settlement: input.settlement,
        accountId: input.settlement === "MONEY_RECEIVED" ? input.accountId : null,
        targetId: input.targetId,
        note: nn(input.note),
        createdById: ctx.userId,
      },
    });
    const ref = { refType: "INCENTIVE" as const, refId: incentive.id, date };
    if (input.settlement === "LEDGER_CREDIT") {
      await addPartyEntry(tx, ctx, ref, { partyId: input.supplierId, type: "INCENTIVE", debit: input.amount, note: nn(input.periodLabel) });
    } else {
      await addAccountEntry(tx, ctx, ref, { accountId: input.accountId!, type: "INCENTIVE", amountIn: input.amount, note: supplier.name });
    }
    await audit(tx, ctx, "CREATE", "Incentive", incentive.id, `${input.type} ${input.amount}`);
    return { id: incentive.id };
  });
}

export async function cancelIncentive(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const incentive = await tx.incentive.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!incentive) throw new NotFoundError("incentive");
    if (incentive.status === "CANCELLED") throw new AppError("cancelledDoc");
    await removeLedgerRows(tx, ctx, "INCENTIVE", id);
    await tx.incentive.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit(tx, ctx, "CANCEL", "Incentive", id);
  });
}

export interface IncentiveRow {
  id: string;
  date: string;
  supplierName: string;
  type: IncentiveType;
  periodLabel: string | null;
  amount: number;
  settlement: IncentiveSettlement;
  accountName: string | null;
  targetTitle: string | null;
  note: string | null;
  status: DocStatus;
}

export async function listIncentives(ctx: Ctx, params: ListParams, range: { from: string; to: string }): Promise<Paged<IncentiveRow> & { sum: number }> {
  const where = { businessId: ctx.businessId, date: dateRangeWhere(range.from, range.to) };
  const [total, rows, sum] = await Promise.all([
    db.incentive.count({ where }),
    db.incentive.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { supplier: { select: { name: true } }, account: { select: { name: true } }, target: { select: { title: true } } },
    }),
    db.incentive.aggregate({ where: { ...where, status: "ACTIVE" }, _sum: { amount: true } }),
  ]);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    sum: fromBig(sum._sum.amount),
    rows: rows.map((r) => ({
      id: r.id,
      date: toDateInput(r.date),
      supplierName: r.supplier.name,
      type: r.type,
      periodLabel: r.periodLabel,
      amount: fromBig(r.amount),
      settlement: r.settlement,
      accountName: r.account?.name ?? null,
      targetTitle: r.target?.title ?? null,
      note: r.note,
      status: r.status,
    })),
  };
}
