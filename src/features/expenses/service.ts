import "server-only";
import type { DocStatus, OwnerTxnType } from "@/generated/prisma/enums";
import { audit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { dateRangeWhere, fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction, type Tx } from "@/lib/db";
import { nextDocNumber } from "@/lib/doc-number";
import { AppError, NotFoundError } from "@/lib/errors";
import { addAccountEntry, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwned } from "@/lib/ownership";
import { nn } from "@/lib/zod";
import type { ExpenseInput, OwnerTxnInput } from "./schema";

// ─────────────────────────── Expenses ───────────────────────────

async function postExpense(tx: Tx, ctx: Ctx, e: { id: string; date: Date; accountId: string; amount: bigint; paidTo: string | null; note: string | null }) {
  await addAccountEntry(
    tx,
    ctx,
    { refType: "EXPENSE", refId: e.id, date: e.date },
    { accountId: e.accountId, type: "EXPENSE", amountOut: fromBig(e.amount), note: [e.paidTo, e.note].filter(Boolean).join(" · ") || null },
  );
}

export async function saveExpense(ctx: Ctx, input: ExpenseInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    await assertOwned(tx, ctx, "account", input.accountId);
    await assertOwned(tx, ctx, "expenseCategory", input.categoryId);
    const date = fromDateInput(input.date);
    const data = {
      date,
      categoryId: input.categoryId,
      accountId: input.accountId,
      amount: toBig(input.amount),
      paidTo: nn(input.paidTo),
      note: nn(input.note),
    };
    if (input.id) {
      const existing = await tx.expense.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
      if (!existing) throw new NotFoundError("expense");
      if (existing.status === "CANCELLED") throw new AppError("cancelledDoc");
      await removeLedgerRows(tx, ctx, "EXPENSE", existing.id);
      const updated = await tx.expense.update({ where: { id: existing.id }, data });
      await postExpense(tx, ctx, updated);
      await audit(tx, ctx, "UPDATE", "Expense", existing.id, existing.number);
      return { id: existing.id };
    }
    const number = await nextDocNumber(tx, ctx, "EXPENSE", date);
    const expense = await tx.expense.create({ data: { ...data, businessId: ctx.businessId, number, createdById: ctx.userId } });
    await postExpense(tx, ctx, expense);
    await audit(tx, ctx, "CREATE", "Expense", expense.id, `${number} ${input.amount}`);
    return { id: expense.id };
  });
}

export async function cancelExpense(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const e = await tx.expense.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!e) throw new NotFoundError("expense");
    if (e.status === "CANCELLED") throw new AppError("cancelledDoc");
    await removeLedgerRows(tx, ctx, "EXPENSE", id);
    await tx.expense.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit(tx, ctx, "CANCEL", "Expense", id, e.number);
  });
}

export interface ExpenseRow {
  id: string;
  number: string;
  date: string;
  categoryId: string;
  categoryName: string;
  categoryNameBn: string | null;
  accountId: string;
  accountName: string;
  amount: number;
  paidTo: string | null;
  note: string | null;
  status: DocStatus;
}

export async function listExpenses(
  ctx: Ctx,
  params: ListParams,
  filters: { from: string; to: string; categoryId?: string; accountId?: string },
): Promise<Paged<ExpenseRow> & { total: number; sum: number; byCategory: Array<{ name: string; nameBn: string | null; amount: number }> }> {
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(filters.from, filters.to),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.accountId ? { accountId: filters.accountId } : {}),
    ...(params.q ? { OR: [{ number: { contains: params.q } }, { paidTo: { contains: params.q } }, { note: { contains: params.q } }] } : {}),
  };
  const [total, rows, grouped, categories] = await Promise.all([
    db.expense.count({ where }),
    db.expense.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { category: { select: { name: true, nameBn: true } }, account: { select: { name: true } } },
    }),
    db.expense.groupBy({ by: ["categoryId"], where: { ...where, status: "ACTIVE" }, _sum: { amount: true } }),
    db.expenseCategory.findMany({ where: { businessId: ctx.businessId }, select: { id: true, name: true, nameBn: true } }),
  ]);
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const byCategory = grouped
    .map((g) => ({ name: catMap.get(g.categoryId)?.name ?? "", nameBn: catMap.get(g.categoryId)?.nameBn ?? null, amount: fromBig(g._sum.amount) }))
    .sort((a, b) => b.amount - a.amount);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    sum: byCategory.reduce((s, c) => s + c.amount, 0),
    byCategory,
    rows: rows.map((e) => ({
      id: e.id,
      number: e.number,
      date: toDateInput(e.date),
      categoryId: e.categoryId,
      categoryName: e.category.name,
      categoryNameBn: e.category.nameBn,
      accountId: e.accountId,
      accountName: e.account.name,
      amount: fromBig(e.amount),
      paidTo: e.paidTo,
      note: e.note,
      status: e.status,
    })),
  };
}

export async function expenseCategoryOptions(ctx: Ctx) {
  return db.expenseCategory.findMany({
    where: { businessId: ctx.businessId, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, nameBn: true },
  });
}

// ─────────────────────────── Owner capital ───────────────────────────

export async function createOwnerTxn(ctx: Ctx, input: OwnerTxnInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    await assertOwned(tx, ctx, "account", input.accountId);
    const date = fromDateInput(input.date);
    const txn = await tx.ownerTransaction.create({
      data: {
        businessId: ctx.businessId,
        date,
        type: input.type,
        accountId: input.accountId,
        amount: toBig(input.amount),
        note: nn(input.note),
        createdById: ctx.userId,
      },
    });
    await addAccountEntry(
      tx,
      ctx,
      { refType: "OWNER_TXN", refId: txn.id, date },
      {
        accountId: input.accountId,
        type: input.type === "CAPITAL" ? "OWNER_CAPITAL" : "OWNER_DRAWING",
        amountIn: input.type === "CAPITAL" ? input.amount : 0,
        amountOut: input.type === "DRAWING" ? input.amount : 0,
        note: nn(input.note),
      },
    );
    await audit(tx, ctx, "CREATE", "OwnerTransaction", txn.id, `${input.type} ${input.amount}`);
    return { id: txn.id };
  });
}

export async function cancelOwnerTxn(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const txn = await tx.ownerTransaction.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!txn) throw new NotFoundError("ownerTransaction");
    if (txn.status === "CANCELLED") throw new AppError("cancelledDoc");
    await removeLedgerRows(tx, ctx, "OWNER_TXN", id);
    await tx.ownerTransaction.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit(tx, ctx, "CANCEL", "OwnerTransaction", id);
  });
}

export interface OwnerTxnRow {
  id: string;
  date: string;
  type: OwnerTxnType;
  accountName: string;
  amount: number;
  note: string | null;
  status: DocStatus;
}

export async function listOwnerTxns(ctx: Ctx, params: ListParams) {
  const where = { businessId: ctx.businessId };
  const [total, rows, sums] = await Promise.all([
    db.ownerTransaction.count({ where }),
    db.ownerTransaction.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { account: { select: { name: true } } },
    }),
    db.ownerTransaction.groupBy({ by: ["type"], where: { ...where, status: "ACTIVE" }, _sum: { amount: true } }),
  ]);
  const capital = fromBig(sums.find((s) => s.type === "CAPITAL")?._sum.amount);
  const drawing = fromBig(sums.find((s) => s.type === "DRAWING")?._sum.amount);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    capital,
    drawing,
    rows: rows.map(
      (r): OwnerTxnRow => ({
        id: r.id,
        date: toDateInput(r.date),
        type: r.type,
        accountName: r.account.name,
        amount: fromBig(r.amount),
        note: r.note,
        status: r.status,
      }),
    ),
  };
}
