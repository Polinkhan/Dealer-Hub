import "server-only";
import type { AccountType } from "@/generated/prisma/enums";
import { audit } from "@/lib/audit";
import { getAccountBalance, getAccountBalances } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { dateRangeWhere, fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction } from "@/lib/db";
import { nextDocNumber } from "@/lib/doc-number";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import { addAccountEntry, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwned } from "@/lib/ownership";
import { refKey, resolveRefs } from "@/lib/refs";
import { nn } from "@/lib/zod";
import type { AccountInput, TransferInput } from "./schema";

export interface AccountRow {
  id: string;
  name: string;
  nameBn: string | null;
  type: AccountType;
  bankName: string | null;
  branch: string | null;
  accountNo: string | null;
  mobileProvider: string | null;
  mobileNo: string | null;
  isDefault: boolean;
  isActive: boolean;
  balance: number;
  openingBalance: number;
  openingDate: string;
}

async function openingEntries(ctx: Ctx, accountIds: string[]) {
  const rows = await db.accountEntry.findMany({
    where: { businessId: ctx.businessId, refType: "OPENING", refId: { in: accountIds } },
  });
  return new Map(rows.map((r) => [r.refId, { amount: fromBig(r.amountIn) - fromBig(r.amountOut), date: toDateInput(r.date) }]));
}

export async function listAccounts(ctx: Ctx, opts: { includeInactive?: boolean } = {}): Promise<AccountRow[]> {
  const accounts = await db.account.findMany({
    where: { businessId: ctx.businessId, ...(opts.includeInactive ? {} : { isActive: true }) },
    orderBy: [{ isActive: "desc" }, { isDefault: "desc" }, { type: "asc" }, { name: "asc" }],
  });
  const [balances, openings] = await Promise.all([getAccountBalances(db, ctx), openingEntries(ctx, accounts.map((a) => a.id))]);
  return accounts.map((a) => ({
    id: a.id,
    name: a.name,
    nameBn: a.nameBn,
    type: a.type,
    bankName: a.bankName,
    branch: a.branch,
    accountNo: a.accountNo,
    mobileProvider: a.mobileProvider,
    mobileNo: a.mobileNo,
    isDefault: a.isDefault,
    isActive: a.isActive,
    balance: balances.get(a.id) ?? 0,
    openingBalance: openings.get(a.id)?.amount ?? 0,
    openingDate: openings.get(a.id)?.date ?? toDateInput(a.createdAt),
  }));
}

/** Lightweight options for payment forms (no balances, safe for every role). */
export async function accountOptions(ctx: Ctx) {
  const accounts = await db.account.findMany({
    where: { businessId: ctx.businessId, isActive: true },
    orderBy: [{ isDefault: "desc" }, { type: "asc" }, { name: "asc" }],
    select: { id: true, name: true, nameBn: true, type: true, isDefault: true },
  });
  return accounts;
}
export type AccountOption = Awaited<ReturnType<typeof accountOptions>>[number];

export async function saveAccount(ctx: Ctx, input: AccountInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    const data = {
      name: input.name,
      nameBn: nn(input.nameBn),
      type: input.type,
      bankName: input.type === "BANK" ? nn(input.bankName) : null,
      branch: input.type === "BANK" ? nn(input.branch) : null,
      accountNo: input.type === "BANK" ? nn(input.accountNo) : null,
      mobileProvider: input.type === "MOBILE" ? nn(input.mobileProvider) : null,
      mobileNo: input.type === "MOBILE" ? nn(input.mobileNo) : null,
      isDefault: input.isDefault,
      isActive: input.isDefault ? true : input.isActive,
    };
    if (input.isDefault) {
      await tx.account.updateMany({ where: { businessId: ctx.businessId }, data: { isDefault: false } });
    }

    let id = input.id;
    if (id) {
      const existing = await tx.account.findFirst({ where: { id, businessId: ctx.businessId } });
      if (!existing) throw new NotFoundError("account");
      await tx.account.update({ where: { id }, data });
      await audit(tx, ctx, "UPDATE", "Account", id, input.name);
    } else {
      const created = await tx.account.create({ data: { ...data, businessId: ctx.businessId } });
      id = created.id;
      await audit(tx, ctx, "CREATE", "Account", id, input.name);
    }

    // Opening balance is one ledger row (refType OPENING, refId = account id).
    await tx.accountEntry.deleteMany({ where: { businessId: ctx.businessId, refType: "OPENING", refId: id } });
    await addAccountEntry(
      tx,
      ctx,
      { refType: "OPENING", refId: id, date: fromDateInput(input.openingDate) },
      {
        accountId: id,
        type: "OPENING",
        amountIn: Math.max(input.openingBalance, 0),
        amountOut: Math.max(-input.openingBalance, 0),
      },
    );
    return { id };
  });
}

export interface StatementResult {
  account: AccountRow;
  opening: number;
  lines: Array<{
    id: string;
    date: string;
    type: string;
    note: string | null;
    refNumber: string;
    refHref?: string;
    party?: string | null;
    amountIn: number;
    amountOut: number;
    balance: number;
  }>;
}

export async function getAccountStatement(ctx: Ctx, accountId: string, range: { from: string; to: string }): Promise<StatementResult> {
  const account = (await listAccounts(ctx, { includeInactive: true })).find((a) => a.id === accountId);
  if (!account) throw new NotFoundError("account");
  const where = dateRangeWhere(range.from, range.to);
  const [opening, entries] = await Promise.all([
    getAccountBalance(db, ctx, accountId, { before: where.gte }),
    db.accountEntry.findMany({
      where: { businessId: ctx.businessId, accountId, date: where },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
  ]);
  const refs = await resolveRefs(db, ctx, entries);
  let balance = opening;
  return {
    account,
    opening,
    lines: entries.map((e) => {
      const amountIn = fromBig(e.amountIn);
      const amountOut = fromBig(e.amountOut);
      balance += amountIn - amountOut;
      const ref = refs.get(refKey(e.refType, e.refId));
      return {
        id: e.id,
        date: toDateInput(e.date),
        type: e.type,
        note: e.note,
        refNumber: ref?.number ?? "",
        refHref: ref?.href,
        party: ref?.party,
        amountIn,
        amountOut,
        balance,
      };
    }),
  };
}

// ─────────────────────────── Transfers ───────────────────────────

export interface TransferRow {
  id: string;
  number: string;
  date: string;
  fromAccount: string;
  toAccount: string;
  amount: number;
  note: string | null;
  status: "ACTIVE" | "CANCELLED";
}

export async function listTransfers(ctx: Ctx, params: ListParams & { from: string; to: string }): Promise<Paged<TransferRow>> {
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(params.from, params.to),
    ...(params.q ? { OR: [{ number: { contains: params.q } }, { note: { contains: params.q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.accountTransfer.count({ where }),
    db.accountTransfer.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { fromAccount: { select: { name: true } }, toAccount: { select: { name: true } } },
    }),
  ]);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    rows: rows.map((r) => ({
      id: r.id,
      number: r.number,
      date: toDateInput(r.date),
      fromAccount: r.fromAccount.name,
      toAccount: r.toAccount.name,
      amount: fromBig(r.amount),
      note: r.note,
      status: r.status,
    })),
  };
}

export async function createTransfer(ctx: Ctx, input: TransferInput): Promise<{ id: string; number: string }> {
  if (input.fromAccountId === input.toAccountId) throw new ValidationError("sameAccount");
  return transaction(async (tx) => {
    await assertOwned(tx, ctx, "account", input.fromAccountId);
    await assertOwned(tx, ctx, "account", input.toAccountId);
    const date = fromDateInput(input.date);
    const number = await nextDocNumber(tx, ctx, "ACCOUNT_TRANSFER", date);
    const transfer = await tx.accountTransfer.create({
      data: {
        businessId: ctx.businessId,
        number,
        date,
        fromAccountId: input.fromAccountId,
        toAccountId: input.toAccountId,
        amount: toBig(input.amount),
        note: nn(input.note),
        createdById: ctx.userId,
      },
    });
    const ref = { refType: "TRANSFER" as const, refId: transfer.id, date };
    await addAccountEntry(tx, ctx, ref, { accountId: input.fromAccountId, type: "TRANSFER_OUT", amountOut: input.amount, note: input.note });
    await addAccountEntry(tx, ctx, ref, { accountId: input.toAccountId, type: "TRANSFER_IN", amountIn: input.amount, note: input.note });
    await audit(tx, ctx, "CREATE", "AccountTransfer", transfer.id, number);
    return { id: transfer.id, number };
  });
}

export async function cancelTransfer(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const transfer = await tx.accountTransfer.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!transfer) throw new NotFoundError("transfer");
    if (transfer.status === "CANCELLED") throw new AppError("cancelledDoc");
    await removeLedgerRows(tx, ctx, "TRANSFER", id);
    await tx.accountTransfer.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit(tx, ctx, "CANCEL", "AccountTransfer", id, transfer.number);
  });
}
