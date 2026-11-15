import "server-only";
import type { DocStatus } from "@/generated/prisma/enums";
import type { Sale, SaleItem } from "@/generated/prisma/client";
import { cancelLinkedPayments, createInlinePayment } from "@/features/payments/service";
// Direct delivery links a sale to a purchase; see the note in purchases/service.ts.
import { cancelPurchaseTx, createPurchaseTx, virtualWarehouseId } from "@/features/purchases/service";
import { audit } from "@/lib/audit";
import { assertStockAvailable, getPartyBalance } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { lineTotals, memoStatus } from "@/lib/costing";
import { dateRangeWhere, fromDateInput, toDateInput, todayInput } from "@/lib/dates";
import { db, transaction, type Tx } from "@/lib/db";
import { nextDocNumber } from "@/lib/doc-number";
import { AppError, CreditLimitError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addPartyEntry, addStockMovements, recomputeAvgCost, removeLedgerRows } from "@/lib/ledger";
import type { ListParams, Paged } from "@/lib/list-params";
import { formatMoney, fromBig, toBig } from "@/lib/money";
import { assertOwned, assertOwnedMany } from "@/lib/ownership";
import { can } from "@/lib/permissions";
import { nn } from "@/lib/zod";
import type { DirectDeliveryInput, SaleInput } from "./schema";

type SaleWithItems = Sale & { items: SaleItem[] };

// ─────────────────────────── Checks ───────────────────────────

async function assertCustomer(tx: Tx, ctx: Ctx, customerId: string): Promise<{ creditLimit: number }> {
  const party = await tx.party.findFirst({
    where: { id: customerId, businessId: ctx.businessId, kind: { in: ["CUSTOMER", "BOTH"] } },
    select: { creditLimit: true },
  });
  if (!party) throw new NotFoundError("customer");
  return { creditLimit: fromBig(party.creditLimit) };
}

/**
 * Credit limit: if the customer would end up owing more than their limit,
 * staff are blocked; owner/manager must confirm (overrideCreditLimit), which
 * is written to the audit log.
 */
async function checkCreditLimit(
  tx: Tx,
  ctx: Ctx,
  customerId: string,
  addedDue: number,
  override: boolean | undefined,
  docNumber: string,
): Promise<void> {
  const { creditLimit } = await assertCustomer(tx, ctx, customerId);
  if (creditLimit <= 0 || addedDue <= 0) return;
  const after = (await getPartyBalance(tx, ctx, customerId)) + addedDue;
  if (after <= creditLimit) return;
  const canOverride = can(ctx.role, "sale.overrideCreditLimit");
  if (!override || !canOverride) {
    throw new CreditLimitError(formatMoney(creditLimit), formatMoney(after), canOverride);
  }
  await audit(tx, ctx, "OVERRIDE", "Sale", docNumber, `credit limit ${creditLimit} exceeded: ${after}`);
}

/** Staff may edit only their own memos, on the day they made them. */
function assertCanEdit(ctx: Ctx, sale: Sale): void {
  if (can(ctx.role, "sale.edit")) return;
  if (sale.createdById === ctx.userId && toDateInput(sale.createdAt) === todayInput()) return;
  throw new AppError("staffEditWindow");
}

/** Money taken now that counts against the due (pending cheques don't). */
function clearedNow(payment: SaleInput["payment"]): number {
  return payment && payment.amount > 0 && payment.method !== "CHEQUE" ? payment.amount : 0;
}

function totals(input: Pick<SaleInput, "items" | "discount" | "transportCharge" | "labourCharge">) {
  const lines = lineTotals(input.items);
  const subTotal = lines.reduce((s, v) => s + v, 0);
  if (input.discount > subTotal) throw new ValidationError("discountTooHigh");
  return { lines, subTotal, total: subTotal - input.discount + input.transportCharge + input.labourCharge };
}

/** Cost per unit to snapshot on each sale line. */
async function costSnapshot(tx: Tx, productIds: string[]): Promise<Map<string, number>> {
  const products = await tx.product.findMany({ where: { id: { in: productIds } }, select: { id: true, avgCost: true, purchasePrice: true } });
  return new Map(products.map((p) => [p.id, fromBig(p.avgCost) || fromBig(p.purchasePrice)]));
}

// ─────────────────────────── Posting ───────────────────────────

async function postSale(tx: Tx, ctx: Ctx, sale: SaleWithItems): Promise<void> {
  const ref = { refType: "SALE" as const, refId: sale.id, date: sale.date };
  await addStockMovements(
    tx,
    ctx,
    ref,
    sale.items.map((i) => ({ productId: i.productId, warehouseId: sale.warehouseId, type: "SALE", qty: -i.qty, unitCost: fromBig(i.unitCost) })),
  );
  if (sale.customerId) {
    await addPartyEntry(tx, ctx, ref, { partyId: sale.customerId, type: "SALE", debit: fromBig(sale.total) });
  }
  await recomputeAvgCost(tx, ctx, sale.items.map((i) => i.productId));
}

async function unpostSale(tx: Tx, ctx: Ctx, sale: SaleWithItems): Promise<void> {
  const productIds = await removeLedgerRows(tx, ctx, "SALE", sale.id);
  await recomputeAvgCost(tx, ctx, productIds);
}

// ─────────────────────────── Create / update / cancel ───────────────────────────

interface CreateSaleOptions {
  isDirectDelivery?: boolean;
  linkedPurchaseId?: string;
  /** Fixed unit cost per product (direct delivery uses the purchase's landed cost). */
  unitCosts?: Map<string, number>;
}

export async function createSaleTx(tx: Tx, ctx: Ctx, input: SaleInput, opts: CreateSaleOptions = {}): Promise<SaleWithItems> {
  await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));
  await assertOwned(tx, ctx, "employee", input.salesmanId);
  if (!opts.isDirectDelivery) {
    const w = await tx.warehouse.findFirst({ where: { id: input.warehouseId, businessId: ctx.businessId }, select: { isVirtual: true } });
    if (!w) throw new NotFoundError("warehouse");
    if (w.isVirtual) throw new ValidationError("virtualWarehouse");
  }

  const { lines, subTotal, total } = totals(input);
  const date = fromDateInput(input.date);
  const number = await nextDocNumber(tx, ctx, "SALE", date);

  if (input.customerId) {
    await checkCreditLimit(tx, ctx, input.customerId, total - clearedNow(input.payment), input.overrideCreditLimit, number);
  } else if (!input.payment || input.payment.amount < total || input.payment.method === "CHEQUE") {
    throw new ValidationError("walkInMustPayFull");
  }

  await assertStockAvailable(tx, ctx, input.warehouseId, input.items);
  const costs = opts.unitCosts ?? (await costSnapshot(tx, input.items.map((i) => i.productId)));

  const sale = await tx.sale.create({
    data: {
      businessId: ctx.businessId,
      number,
      date,
      customerId: input.customerId,
      walkInName: input.customerId ? null : nn(input.walkInName),
      walkInPhone: input.customerId ? null : nn(input.walkInPhone),
      warehouseId: input.warehouseId,
      salesmanId: input.salesmanId,
      subTotal: toBig(subTotal),
      discount: toBig(input.discount),
      transportCharge: toBig(input.transportCharge),
      labourCharge: toBig(input.labourCharge),
      total: toBig(total),
      deliveryAddress: nn(input.deliveryAddress),
      vehicleNo: nn(input.vehicleNo),
      driverName: nn(input.driverName),
      driverPhone: nn(input.driverPhone),
      isDirectDelivery: opts.isDirectDelivery ?? false,
      linkedPurchaseId: opts.linkedPurchaseId ?? null,
      note: nn(input.note),
      createdById: ctx.userId,
      items: {
        create: input.items.map((l, i) => ({
          productId: l.productId,
          qty: l.qty,
          unitPrice: toBig(l.unitPrice),
          lineTotal: toBig(lines[i]),
          unitCost: toBig(costs.get(l.productId) ?? 0),
        })),
      },
    },
    include: { items: true },
  });
  await postSale(tx, ctx, sale);
  await createInlinePayment(tx, ctx, input.payment, {
    date,
    direction: "IN",
    partyId: input.customerId,
    links: { saleId: sale.id },
  });
  await audit(tx, ctx, "CREATE", "Sale", sale.id, `${number} total ${total}`);
  return sale;
}

export async function createSale(ctx: Ctx, input: SaleInput): Promise<{ id: string; number: string }> {
  return transaction(async (tx) => {
    const sale = await createSaleTx(tx, ctx, input);
    return { id: sale.id, number: sale.number };
  });
}

/** Edit a memo's items, charges and details. Payments are managed separately. */
export async function updateSale(ctx: Ctx, input: SaleInput & { id: string }): Promise<void> {
  await transaction(async (tx) => {
    const existing = await tx.sale.findFirst({ where: { id: input.id, businessId: ctx.businessId }, include: { items: true } });
    if (!existing) throw new NotFoundError("sale");
    if (existing.status === "CANCELLED") throw new AppError("cancelledDoc");
    if (existing.isDirectDelivery) throw new AppError("editDirect");
    assertCanEdit(ctx, existing);
    if (await tx.saleReturn.count({ where: { saleId: existing.id, status: "ACTIVE" } })) throw new ValidationError("hasReturns");
    await assertOwnedMany(tx, ctx, "product", input.items.map((i) => i.productId));
    await assertOwned(tx, ctx, "employee", input.salesmanId);
    const w = await tx.warehouse.findFirst({ where: { id: input.warehouseId, businessId: ctx.businessId }, select: { isVirtual: true } });
    if (!w || w.isVirtual) throw new ValidationError("virtualWarehouse");
    // Payments taken with the memo belong to its customer, so the customer can't change under them.
    if (existing.customerId !== input.customerId) {
      const linked = await tx.payment.count({ where: { saleId: existing.id, status: { not: "CANCELLED" } } });
      if (linked > 0) throw new ValidationError("customerHasPayments");
    }

    await unpostSale(tx, ctx, existing);
    const { lines, subTotal, total } = totals(input);

    if (input.customerId) {
      // After unposting, the customer's balance no longer includes this memo.
      await checkCreditLimit(tx, ctx, input.customerId, total, input.overrideCreditLimit, existing.number);
    } else {
      const paid = await tx.payment.aggregate({ where: { saleId: existing.id, status: "CLEARED" }, _sum: { amount: true } });
      if (fromBig(paid._sum.amount) < total) throw new ValidationError("walkInMustPayFull");
    }
    await assertStockAvailable(tx, ctx, input.warehouseId, input.items);
    const costs = await costSnapshot(tx, input.items.map((i) => i.productId));

    await tx.saleItem.deleteMany({ where: { saleId: existing.id } });
    const updated = await tx.sale.update({
      where: { id: existing.id },
      data: {
        date: fromDateInput(input.date),
        customerId: input.customerId,
        walkInName: input.customerId ? null : nn(input.walkInName),
        walkInPhone: input.customerId ? null : nn(input.walkInPhone),
        warehouseId: input.warehouseId,
        salesmanId: input.salesmanId,
        subTotal: toBig(subTotal),
        discount: toBig(input.discount),
        transportCharge: toBig(input.transportCharge),
        labourCharge: toBig(input.labourCharge),
        total: toBig(total),
        deliveryAddress: nn(input.deliveryAddress),
        vehicleNo: nn(input.vehicleNo),
        driverName: nn(input.driverName),
        driverPhone: nn(input.driverPhone),
        note: nn(input.note),
        items: {
          create: input.items.map((l, i) => ({
            productId: l.productId,
            qty: l.qty,
            unitPrice: toBig(l.unitPrice),
            lineTotal: toBig(lines[i]),
            unitCost: toBig(costs.get(l.productId) ?? 0),
          })),
        },
      },
      include: { items: true },
    });
    await postSale(tx, ctx, updated);
    await audit(tx, ctx, "UPDATE", "Sale", existing.id, `${existing.number} total ${total}`);
  });
}

export async function cancelSaleTx(tx: Tx, ctx: Ctx, id: string, opts: { fromLinkedPurchase?: boolean } = {}): Promise<void> {
  const sale = await tx.sale.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: true } });
  if (!sale) throw new NotFoundError("sale");
  if (sale.status === "CANCELLED") {
    if (opts.fromLinkedPurchase) return;
    throw new AppError("cancelledDoc");
  }
  if (await tx.saleReturn.count({ where: { saleId: id, status: "ACTIVE" } })) throw new ValidationError("hasReturns");
  await unpostSale(tx, ctx, sale);
  await tx.sale.update({ where: { id }, data: { status: "CANCELLED" } });
  await cancelLinkedPayments(tx, ctx, { saleId: id });
  await audit(tx, ctx, "CANCEL", "Sale", id, sale.number);
  if (sale.linkedPurchaseId && !opts.fromLinkedPurchase) {
    await cancelPurchaseTx(tx, ctx, sale.linkedPurchaseId, { fromLinkedSale: true });
  }
}

export async function cancelSale(ctx: Ctx, id: string): Promise<void> {
  await transaction((tx) => cancelSaleTx(tx, ctx, id));
}

// ─────────────────────────── Direct delivery ───────────────────────────

/**
 * One form, two documents: a purchase from the supplier and a sale to the
 * customer, both through the virtual Direct Delivery godown so real godown
 * stock is untouched. The sale carries the purchase's exact landed cost.
 */
export async function createDirectDelivery(ctx: Ctx, input: DirectDeliveryInput): Promise<{ saleId: string; saleNumber: string; purchaseNumber: string }> {
  if (!can(ctx.role, "purchase.manage")) throw new ForbiddenError();
  return transaction(async (tx) => {
    await assertCustomer(tx, ctx, input.customerId);
    const warehouseId = await virtualWarehouseId(tx, ctx);
    const common = {
      date: input.date,
      warehouseId,
      vehicleNo: input.vehicleNo,
      driverName: input.driverName,
      driverPhone: input.driverPhone,
      note: input.note,
    };
    const purchase = await createPurchaseTx(
      tx,
      ctx,
      {
        ...common,
        supplierId: input.supplierId,
        supplierInvoiceNo: input.supplierInvoiceNo,
        doNo: input.doNo,
        items: input.items.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.buyPrice })),
        discount: 0,
        transportCost: input.transportCost,
        labourCost: input.labourCost,
        costAccountId: input.costAccountId,
        payment: null,
      },
      { isDirectDelivery: true },
    );
    const unitCosts = new Map<string, number>();
    for (const item of purchase.items) unitCosts.set(item.productId, fromBig(item.landedUnitCost));

    const sale = await createSaleTx(
      tx,
      ctx,
      {
        ...common,
        customerId: input.customerId,
        salesmanId: input.salesmanId,
        walkInName: null,
        walkInPhone: null,
        items: input.items.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.sellPrice })),
        discount: input.discount,
        transportCharge: input.transportCharge,
        labourCharge: input.labourCharge,
        deliveryAddress: input.deliveryAddress,
        payment: input.payment,
        overrideCreditLimit: input.overrideCreditLimit,
      },
      { isDirectDelivery: true, linkedPurchaseId: purchase.id, unitCosts },
    );
    return { saleId: sale.id, saleNumber: sale.number, purchaseNumber: purchase.number };
  });
}

// ─────────────────────────── Queries ───────────────────────────

export interface SaleRow {
  id: string;
  number: string;
  date: string;
  customerId: string | null;
  customerName: string;
  isWalkIn: boolean;
  salesmanName: string | null;
  warehouseName: string;
  itemsSummary: string;
  total: number;
  received: number;
  memoStatus: "PAID" | "PARTIAL" | "DUE";
  status: DocStatus;
  isDirectDelivery: boolean;
  createdById: string;
}

export interface SaleFilters {
  from: string;
  to: string;
  customerId?: string;
  salesmanId?: string;
  createdById?: string;
  memoStatus?: "PAID" | "PARTIAL" | "DUE";
  status?: DocStatus;
}

export async function listSales(ctx: Ctx, params: ListParams, filters: SaleFilters): Promise<Paged<SaleRow>> {
  const where = {
    businessId: ctx.businessId,
    date: dateRangeWhere(filters.from, filters.to),
    ...(filters.customerId ? { customerId: filters.customerId } : {}),
    ...(filters.salesmanId ? { salesmanId: filters.salesmanId } : {}),
    ...(filters.createdById ? { createdById: filters.createdById } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(params.q
      ? {
          OR: [
            { number: { contains: params.q } },
            { walkInName: { contains: params.q } },
            { walkInPhone: { contains: params.q } },
            { vehicleNo: { contains: params.q } },
            { customer: { name: { contains: params.q } } },
            { customer: { phone: { contains: params.q } } },
          ],
        }
      : {}),
  };
  const include = {
    customer: { select: { name: true } },
    salesman: { select: { name: true } },
    warehouse: { select: { name: true } },
    items: { include: { product: { select: { name: true } } } },
    payments: { where: { status: "CLEARED" as const, direction: "IN" as const }, select: { amount: true } },
  };
  const toRow = (s: Awaited<ReturnType<typeof db.sale.findMany<{ include: typeof include }>>>[number]): SaleRow => {
    const total = fromBig(s.total);
    const received = s.payments.reduce((sum, p) => sum + fromBig(p.amount), 0);
    return {
      id: s.id,
      number: s.number,
      date: toDateInput(s.date),
      customerId: s.customerId,
      customerName: s.customer?.name ?? s.walkInName ?? "",
      isWalkIn: !s.customerId,
      salesmanName: s.salesman?.name ?? null,
      warehouseName: s.warehouse.name,
      itemsSummary: s.items.map((i) => i.product.name).join(", "),
      total,
      received,
      memoStatus: memoStatus(total, received),
      status: s.status,
      isDirectDelivery: s.isDirectDelivery,
      createdById: s.createdById,
    };
  };

  // Memo status is derived from payments, so that filter runs in memory.
  if (filters.memoStatus) {
    const all = (await db.sale.findMany({ where: { ...where, status: "ACTIVE" }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], include })).map(toRow);
    const rows = all.filter((r) => r.memoStatus === filters.memoStatus);
    const start = (params.page - 1) * params.pageSize;
    return { total: rows.length, page: params.page, pageSize: params.pageSize, rows: rows.slice(start, start + params.pageSize) };
  }
  const [total, rows] = await Promise.all([
    db.sale.count({ where }),
    db.sale.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include,
    }),
  ]);
  return { total, page: params.page, pageSize: params.pageSize, rows: rows.map(toRow) };
}

/**
 * The customer's balance just before this memo, ignoring the memo itself and
 * the payments taken with it (used for "previous due" on the printed memo).
 */
async function balanceBefore(ctx: Ctx, sale: Sale, linkedPaymentIds: string[]): Promise<number> {
  if (!sale.customerId) return 0;
  const saleEntry = await db.partyLedgerEntry.findFirst({ where: { refType: "SALE", refId: sale.id }, select: { createdAt: true } });
  const cutoff = saleEntry?.createdAt ?? sale.createdAt;
  const agg = await db.partyLedgerEntry.aggregate({
    where: {
      businessId: ctx.businessId,
      partyId: sale.customerId,
      OR: [{ date: { lt: sale.date } }, { date: sale.date, createdAt: { lt: cutoff } }],
      NOT: [{ refType: "SALE", refId: sale.id }, { refType: "PAYMENT", refId: { in: linkedPaymentIds } }],
    },
    _sum: { debit: true, credit: true },
  });
  return fromBig(agg._sum.debit) - fromBig(agg._sum.credit);
}

export async function getSale(ctx: Ctx, id: string) {
  const s = await db.sale.findFirst({
    where: { id, businessId: ctx.businessId },
    include: {
      customer: { select: { id: true, code: true, name: true, nameBn: true, phone: true, address: true } },
      salesman: { select: { id: true, name: true, nameBn: true } },
      warehouse: { select: { id: true, name: true, nameBn: true } },
      createdBy: { select: { name: true } },
      items: { include: { product: { select: { name: true, nameBn: true, unit: { select: { shortName: true, nameBn: true, allowDecimal: true } } } } } },
      payments: { include: { account: { select: { name: true } } }, orderBy: { date: "asc" } },
      returns: { select: { id: true, number: true, date: true, total: true, status: true } },
      linkedPurchase: { select: { id: true, number: true, supplier: { select: { name: true } } } },
    },
  });
  if (!s) throw new NotFoundError("sale");
  const showCost = can(ctx.role, "cost.view");
  const activePayments = s.payments.filter((p) => p.status !== "CANCELLED");
  const received = activePayments.filter((p) => p.status === "CLEARED" && p.direction === "IN").reduce((sum, p) => sum + fromBig(p.amount), 0);
  const total = fromBig(s.total);
  const previousBalance = await balanceBefore(ctx, s, s.payments.map((p) => p.id));
  const cost = s.items.reduce((sum, i) => sum + Math.round((i.qty * fromBig(i.unitCost)) / 1000), 0);
  return {
    id: s.id,
    number: s.number,
    date: toDateInput(s.date),
    status: s.status,
    customer: s.customer,
    walkInName: s.walkInName,
    walkInPhone: s.walkInPhone,
    warehouse: s.warehouse,
    salesman: s.salesman,
    subTotal: fromBig(s.subTotal),
    discount: fromBig(s.discount),
    transportCharge: fromBig(s.transportCharge),
    labourCharge: fromBig(s.labourCharge),
    total,
    received,
    due: Math.max(0, total - received),
    memoStatus: memoStatus(total, received),
    previousBalance,
    /** previous + this memo − paid with it */
    balanceAfter: previousBalance + total - received,
    deliveryAddress: s.deliveryAddress,
    vehicleNo: s.vehicleNo,
    driverName: s.driverName,
    driverPhone: s.driverPhone,
    isDirectDelivery: s.isDirectDelivery,
    linkedPurchase: s.linkedPurchase,
    note: s.note,
    createdBy: s.createdBy.name,
    createdById: s.createdById,
    createdAt: s.createdAt.toISOString(),
    profit: showCost ? fromBig(s.subTotal) - fromBig(s.discount) - cost : null,
    items: s.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      productName: i.product.name,
      productNameBn: i.product.nameBn,
      unit: i.product.unit.shortName,
      unitBn: i.product.unit.nameBn,
      qty: i.qty,
      unitPrice: fromBig(i.unitPrice),
      lineTotal: fromBig(i.lineTotal),
      unitCost: showCost ? fromBig(i.unitCost) : null,
    })),
    payments: s.payments.map((p) => ({
      id: p.id,
      number: p.number,
      date: toDateInput(p.date),
      direction: p.direction,
      amount: fromBig(p.amount),
      method: p.method,
      status: p.status,
      accountName: p.account.name,
      chequeNo: p.chequeNo,
    })),
    returns: s.returns.map((r) => ({ id: r.id, number: r.number, date: toDateInput(r.date), total: fromBig(r.total), status: r.status })),
  };
}
export type SaleDetail = Awaited<ReturnType<typeof getSale>>;

/** Whether the current user may edit this memo (for showing the button). */
export function canEditSale(ctx: Ctx, sale: { createdById: string; createdAt: string; status: DocStatus; isDirectDelivery: boolean }): boolean {
  if (sale.status !== "ACTIVE" || sale.isDirectDelivery) return false;
  if (can(ctx.role, "sale.edit")) return true;
  return sale.createdById === ctx.userId && toDateInput(new Date(sale.createdAt)) === todayInput();
}
