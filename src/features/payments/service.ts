import "server-only";
import type { PaymentDirection, PaymentMethod, PaymentStatus } from "@/generated/prisma/enums";
import type { Payment } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { getPartyBalance } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { dateRangeWhere, fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction, type Tx } from "@/lib/db";
import { nextDocNumber } from "@/lib/doc-number";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import { addAccountEntry, addPartyEntry, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { assertOwned } from "@/lib/ownership";
import { nn } from "@/lib/zod";
import type { ChequeActionInput, InlinePaymentInput, PaymentInput } from "./schema";

// ─────────────────────────── Posting ───────────────────────────

/**
 * A payment posts only when CLEARED: party ledger (IN credits, OUT debits)
 * and the account. Pending or bounced cheques post nothing. A cleared cheque
 * posts on its clearing date.
 */
async function postPayment(tx: Tx, ctx: Ctx, p: Payment): Promise<void> {
  if (p.status !== "CLEARED") return;
  const amount = fromBig(p.amount);
  const ref = { refType: "PAYMENT" as const, refId: p.id, date: p.clearedAt ?? p.date };
  if (p.partyId) {
    await addPartyEntry(tx, ctx, ref, {
      partyId: p.partyId,
      type: p.direction === "IN" ? "PAYMENT_IN" : "PAYMENT_OUT",
      credit: p.direction === "IN" ? amount : 0,
      debit: p.direction === "OUT" ? amount : 0,
      note: p.note,
    });
  }
  await addAccountEntry(tx, ctx, ref, {
    accountId: p.accountId,
    type: p.direction === "IN" ? "PAYMENT_IN" : "PAYMENT_OUT",
    amountIn: p.direction === "IN" ? amount : 0,
    amountOut: p.direction === "OUT" ? amount : 0,
    note: p.note,
  });
}

export interface PaymentLinks {
  saleId?: string | null;
  purchaseId?: string | null;
  saleReturnId?: string | null;
  purchaseReturnId?: string | null;
}

export interface CreatePaymentData {
  date: Date;
  direction: PaymentDirection;
  partyId: string | null;
  accountId: string;
  amount: number;
  method: PaymentMethod;
  chequeNo?: string | null;
  chequeBank?: string | null;
  chequeDate?: string | null;
  txnRef?: string | null;
  note?: string | null;
  links?: PaymentLinks;
}

/** Create and post a payment inside an existing transaction. Cheques start PENDING. */
export async function createPaymentTx(tx: Tx, ctx: Ctx, data: CreatePaymentData): Promise<Payment> {
  await assertOwned(tx, ctx, "account", data.accountId);
  await assertOwned(tx, ctx, "party", data.partyId);
  const number = await nextDocNumber(tx, ctx, data.direction === "IN" ? "PAYMENT_IN" : "PAYMENT_OUT", data.date);
  const status: PaymentStatus = data.method === "CHEQUE" ? "PENDING" : "CLEARED";
  const payment = await tx.payment.create({
    data: {
      businessId: ctx.businessId,
      number,
      date: data.date,
      direction: data.direction,
      partyId: data.partyId,
      accountId: data.accountId,
      amount: toBig(data.amount),
      method: data.method,
      status,
      chequeNo: data.method === "CHEQUE" ? nn(data.chequeNo) : null,
      chequeBank: data.method === "CHEQUE" ? nn(data.chequeBank) : null,
      chequeDate: data.method === "CHEQUE" && data.chequeDate ? fromDateInput(data.chequeDate) : null,
      clearedAt: status === "CLEARED" ? data.date : null,
      txnRef: data.method === "CHEQUE" ? null : nn(data.txnRef),
      note: nn(data.note),
      saleId: data.links?.saleId ?? null,
      purchaseId: data.links?.purchaseId ?? null,
      saleReturnId: data.links?.saleReturnId ?? null,
      purchaseReturnId: data.links?.purchaseReturnId ?? null,
      createdById: ctx.userId,
    },
  });
  await postPayment(tx, ctx, payment);
  await audit(tx, ctx, "CREATE", "Payment", payment.id, `${number} ${data.direction} ${data.amount}`);
  return payment;
}

/** The "received now / paid now" block of a memo; no-op when amount is 0. */
export async function createInlinePayment(
  tx: Tx,
  ctx: Ctx,
  inline: InlinePaymentInput | null | undefined,
  base: { date: Date; direction: PaymentDirection; partyId: string | null; links: PaymentLinks; note?: string },
): Promise<Payment | null> {
  if (!inline || inline.amount <= 0) return null;
  if (!inline.accountId) throw new ValidationError("accountRequired");
  return createPaymentTx(tx, ctx, { ...inline, ...base });
}

/** Cancel one payment (unpost + mark CANCELLED). Used by payment cancel and by document cancel. */
export async function cancelPaymentTx(tx: Tx, ctx: Ctx, paymentId: string): Promise<void> {
  const payment = await tx.payment.findFirst({ where: { id: paymentId, businessId: ctx.businessId } });
  if (!payment) throw new NotFoundError("payment");
  if (payment.status === "CANCELLED") return;
  await removeLedgerRows(tx, ctx, "PAYMENT", payment.id);
  await tx.payment.update({ where: { id: payment.id }, data: { status: "CANCELLED" } });
  await audit(tx, ctx, "CANCEL", "Payment", payment.id, payment.number);
}

/** Cancel every active payment linked to a document. */
export async function cancelLinkedPayments(tx: Tx, ctx: Ctx, links: PaymentLinks): Promise<void> {
  const or = Object.entries(links)
    .filter(([, v]) => v)
    .map(([k, v]) => ({ [k]: v }));
  if (or.length === 0) return;
  const payments = await tx.payment.findMany({
    where: { businessId: ctx.businessId, status: { not: "CANCELLED" }, OR: or },
    select: { id: true },
  });
  for (const p of payments) await cancelPaymentTx(tx, ctx, p.id);
}

// ─────────────────────────── Standalone payments ───────────────────────────

export async function createPayment(ctx: Ctx, input: PaymentInput): Promise<{ id: string; number: string }> {
  return transaction(async (tx) => {
    if (input.saleId && !(await tx.sale.findFirst({ where: { id: input.saleId, businessId: ctx.businessId, customerId: input.partyId } }))) {
      throw new NotFoundError("sale");
    }
    if (input.purchaseId && !(await tx.purchase.findFirst({ where: { id: input.purchaseId, businessId: ctx.businessId, supplierId: input.partyId } }))) {
      throw new NotFoundError("purchase");
    }
    const p = await createPaymentTx(tx, ctx, {
      ...input,
      date: fromDateInput(input.date),
      links: { saleId: input.saleId, purchaseId: input.purchaseId },
    });
    return { id: p.id, number: p.number };
  });
}

/** Edit amount, account, method, date or note. Re-posts the ledgers. */
export async function updatePayment(ctx: Ctx, input: PaymentInput & { id: string }): Promise<void> {
  await transaction(async (tx) => {
    const existing = await tx.payment.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
    if (!existing) throw new NotFoundError("payment");
    if (existing.status === "CANCELLED") throw new AppError("cancelledDoc");
    await assertOwned(tx, ctx, "account", input.accountId);
    await assertOwned(tx, ctx, "party", input.partyId);
    await removeLedgerRows(tx, ctx, "PAYMENT", existing.id);

    const date = fromDateInput(input.date);
    const isCheque = input.method === "CHEQUE";
    // Switching to/from cheque resets the clearing state.
    const status: PaymentStatus = isCheque ? (existing.method === "CHEQUE" ? existing.status : "PENDING") : "CLEARED";
    const updated = await tx.payment.update({
      where: { id: existing.id },
      data: {
        date,
        partyId: input.partyId,
        accountId: input.accountId,
        amount: toBig(input.amount),
        method: input.method,
        status,
        chequeNo: isCheque ? nn(input.chequeNo) : null,
        chequeBank: isCheque ? nn(input.chequeBank) : null,
        chequeDate: isCheque && input.chequeDate ? fromDateInput(input.chequeDate) : null,
        clearedAt: status === "CLEARED" ? (isCheque ? existing.clearedAt : date) : null,
        txnRef: isCheque ? null : nn(input.txnRef),
        note: nn(input.note),
      },
    });
    await postPayment(tx, ctx, updated);
    await audit(tx, ctx, "UPDATE", "Payment", existing.id, existing.number);
  });
}

export async function cancelPayment(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const payment = await tx.payment.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!payment) throw new NotFoundError("payment");
    if (payment.status === "CANCELLED") throw new AppError("cancelledDoc");
    await cancelPaymentTx(tx, ctx, id);
  });
}

/** Clear, bounce or revert a cheque. Clearing posts on `date`; revert puts a cleared cheque back to pending. */
export async function chequeAction(ctx: Ctx, input: ChequeActionInput): Promise<void> {
  await transaction(async (tx) => {
    const payment = await tx.payment.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
    if (!payment || payment.method !== "CHEQUE") throw new NotFoundError("cheque");
    const allowed =
      (input.action === "CLEAR" && payment.status === "PENDING") ||
      (input.action === "BOUNCE" && payment.status === "PENDING") ||
      (input.action === "REVERT" && (payment.status === "CLEARED" || payment.status === "BOUNCED"));
    if (!allowed) throw new ValidationError("chequeState");

    await removeLedgerRows(tx, ctx, "PAYMENT", payment.id);
    const status: PaymentStatus = input.action === "CLEAR" ? "CLEARED" : input.action === "BOUNCE" ? "BOUNCED" : "PENDING";
    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: { status, clearedAt: status === "CLEARED" ? fromDateInput(input.date) : null },
    });
    await postPayment(tx, ctx, updated);
    await audit(tx, ctx, "STATUS", "Payment", payment.id, `${payment.number}: ${status}`);
  });
}

// ─────────────────────────── Queries ───────────────────────────

export interface PaymentRow {
  id: string;
  number: string;
  date: string;
  direction: PaymentDirection;
  partyId: string | null;
  partyName: string | null;
  partyKind: string | null;
  accountName: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  chequeNo: string | null;
  chequeBank: string | null;
  chequeDate: string | null;
  clearedAt: string | null;
  txnRef: string | null;
  note: string | null;
  saleId: string | null;
  saleNumber: string | null;
  purchaseId: string | null;
  purchaseNumber: string | null;
  accountId: string;
}

export interface PaymentFilters {
  from?: string;
  to?: string;
  direction?: PaymentDirection;
  method?: PaymentMethod;
  status?: PaymentStatus;
  accountId?: string;
  partyId?: string;
  saleId?: string;
  purchaseId?: string;
}

export async function listPayments(ctx: Ctx, params: ListParams, filters: PaymentFilters = {}): Promise<Paged<PaymentRow>> {
  const where = {
    businessId: ctx.businessId,
    ...(filters.from && filters.to ? { date: dateRangeWhere(filters.from, filters.to) } : {}),
    ...(filters.direction ? { direction: filters.direction } : {}),
    ...(filters.method ? { method: filters.method } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.accountId ? { accountId: filters.accountId } : {}),
    ...(filters.partyId ? { partyId: filters.partyId } : {}),
    ...(filters.saleId ? { saleId: filters.saleId } : {}),
    ...(filters.purchaseId ? { purchaseId: filters.purchaseId } : {}),
    ...(params.q
      ? {
          OR: [
            { number: { contains: params.q } },
            { chequeNo: { contains: params.q } },
            { txnRef: { contains: params.q } },
            { note: { contains: params.q } },
            { party: { name: { contains: params.q } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.payment.count({ where }),
    db.payment.findMany({
      where,
      orderBy: filters.status === "PENDING" ? [{ chequeDate: "asc" }, { date: "asc" }] : [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        party: { select: { name: true, kind: true } },
        account: { select: { name: true } },
        sale: { select: { number: true } },
        purchase: { select: { number: true } },
      },
    }),
  ]);
  return { total, page: params.page, pageSize: params.pageSize, rows: rows.map(toRow) };
}

type PaymentWithRelations = Payment & {
  party: { name: string; kind: string } | null;
  account: { name: string };
  sale: { number: string } | null;
  purchase: { number: string } | null;
};

function toRow(p: PaymentWithRelations): PaymentRow {
  return {
    id: p.id,
    number: p.number,
    date: toDateInput(p.date),
    direction: p.direction,
    partyId: p.partyId,
    partyName: p.party?.name ?? null,
    partyKind: p.party?.kind ?? null,
    accountId: p.accountId,
    accountName: p.account.name,
    amount: fromBig(p.amount),
    method: p.method,
    status: p.status,
    chequeNo: p.chequeNo,
    chequeBank: p.chequeBank,
    chequeDate: p.chequeDate ? toDateInput(p.chequeDate) : null,
    clearedAt: p.clearedAt ? toDateInput(p.clearedAt) : null,
    txnRef: p.txnRef,
    note: p.note,
    saleId: p.saleId,
    saleNumber: p.sale?.number ?? null,
    purchaseId: p.purchaseId,
    purchaseNumber: p.purchase?.number ?? null,
  };
}

export async function getPayment(ctx: Ctx, id: string): Promise<PaymentRow & { balanceAfter: number | null; createdBy: string }> {
  const p = await db.payment.findFirst({
    where: { id, businessId: ctx.businessId },
    include: {
      party: { select: { name: true, kind: true } },
      account: { select: { name: true } },
      sale: { select: { number: true } },
      purchase: { select: { number: true } },
      createdBy: { select: { name: true } },
    },
  });
  if (!p) throw new NotFoundError("payment");
  const balanceAfter = p.partyId ? await getPartyBalance(db, ctx, p.partyId) : null;
  return { ...toRow(p), balanceAfter, createdBy: p.createdBy.name };
}

/** Pending cheques due on or before a date (dashboard). */
export async function pendingCheques(ctx: Ctx, limit = 10): Promise<PaymentRow[]> {
  const rows = await db.payment.findMany({
    where: { businessId: ctx.businessId, method: "CHEQUE", status: "PENDING" },
    orderBy: [{ chequeDate: "asc" }, { date: "asc" }],
    take: limit,
    include: { party: { select: { name: true, kind: true } }, account: { select: { name: true } }, sale: { select: { number: true } }, purchase: { select: { number: true } } },
  });
  return rows.map(toRow);
}
