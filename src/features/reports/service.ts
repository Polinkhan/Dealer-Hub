import "server-only";
import { computeAging } from "@/features/parties/aging";
import { kindsFor } from "@/features/parties/service";
import { getAccountBalances, getPartyBalances } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { addDays, dateRangeWhere, daysBetween, toDateInput } from "@/lib/dates";
import { db } from "@/lib/db";
import { fromBig } from "@/lib/money";
import { can } from "@/lib/permissions";
import { refKey, resolveRefs } from "@/lib/refs";

export interface Range {
  from: string;
  to: string;
}

const costOf = (qty: number, unitCost: bigint) => Math.round((qty * Number(unitCost)) / 1000);

// ─────────────────────────── Day book ───────────────────────────

export async function dayBook(ctx: Ctx, range: Range) {
  const where = dateRangeWhere(range.from, range.to);
  const [accounts, opening, entries] = await Promise.all([
    db.account.findMany({ where: { businessId: ctx.businessId }, orderBy: [{ isDefault: "desc" }, { type: "asc" }, { name: "asc" }] }),
    getAccountBalances(db, ctx, { before: where.gte }),
    db.accountEntry.findMany({ where: { businessId: ctx.businessId, date: where }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }),
  ]);
  const refs = await resolveRefs(db, ctx, entries);
  const sections = accounts
    .map((a) => {
      const rows = entries.filter((e) => e.accountId === a.id);
      const open = opening.get(a.id) ?? 0;
      let balance = open;
      const lines = rows.map((e) => {
        const amountIn = fromBig(e.amountIn);
        const amountOut = fromBig(e.amountOut);
        balance += amountIn - amountOut;
        const ref = refs.get(refKey(e.refType, e.refId));
        return {
          id: e.id,
          date: toDateInput(e.date),
          type: e.type,
          refNumber: ref?.number ?? "",
          refHref: ref?.href,
          party: ref?.party ?? null,
          note: e.note,
          amountIn,
          amountOut,
          balance,
        };
      });
      return {
        account: { id: a.id, name: a.name, nameBn: a.nameBn, type: a.type },
        opening: open,
        totalIn: lines.reduce((s, l) => s + l.amountIn, 0),
        totalOut: lines.reduce((s, l) => s + l.amountOut, 0),
        closing: balance,
        lines,
      };
    })
    .filter((s) => s.lines.length > 0 || s.opening !== 0);
  return {
    sections,
    totals: {
      opening: sections.reduce((s, x) => s + x.opening, 0),
      in: sections.reduce((s, x) => s + x.totalIn, 0),
      out: sections.reduce((s, x) => s + x.totalOut, 0),
      closing: sections.reduce((s, x) => s + x.closing, 0),
    },
  };
}

// ─────────────────────────── Customer dues ───────────────────────────

export interface DueRow {
  id: string;
  code: string | null;
  name: string;
  nameBn: string | null;
  phone: string | null;
  areaName: string | null;
  balance: number;
  buckets: [number, number, number, number];
  creditDays: number;
  overdue: boolean;
  lastPayment: string | null;
  lastSale: string | null;
  daysSinceSale: number | null;
}

export async function dueList(ctx: Ctx, filters: { areaId?: string } = {}) {
  const parties = await db.party.findMany({
    where: { businessId: ctx.businessId, kind: { in: kindsFor("CUSTOMER") }, ...(filters.areaId ? { areaId: filters.areaId } : {}) },
    include: { area: { select: { name: true } } },
  });
  const balances = await getPartyBalances(db, ctx, parties.map((p) => p.id));
  const owing = parties.filter((p) => (balances.get(p.id) ?? 0) > 0);
  const ids = owing.map((p) => p.id);
  const [aging, lastPayments, lastSales] = await Promise.all([
    computeAging(db, ctx, ids),
    db.payment.groupBy({ by: ["partyId"], where: { businessId: ctx.businessId, partyId: { in: ids }, direction: "IN", status: "CLEARED" }, _max: { date: true } }),
    db.sale.groupBy({ by: ["customerId"], where: { businessId: ctx.businessId, customerId: { in: ids }, status: "ACTIVE" }, _max: { date: true } }),
  ]);
  const payMap = new Map(lastPayments.map((p) => [p.partyId, p._max.date]));
  const saleMap = new Map(lastSales.map((s) => [s.customerId, s._max.date]));
  const now = new Date();
  const rows: DueRow[] = owing
    .map((p) => {
      const a = aging.get(p.id)!;
      const lastSale = saleMap.get(p.id) ?? null;
      const overdue = p.creditDays > 0 && !!a.oldestUnpaid && daysBetween(a.oldestUnpaid, now) > p.creditDays;
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        nameBn: p.nameBn,
        phone: p.phone,
        areaName: p.area?.name ?? null,
        balance: a.balance,
        buckets: a.buckets,
        creditDays: p.creditDays,
        overdue,
        lastPayment: payMap.get(p.id) ? toDateInput(payMap.get(p.id)!) : null,
        lastSale: lastSale ? toDateInput(lastSale) : null,
        daysSinceSale: lastSale ? daysBetween(lastSale, now) : null,
      };
    })
    .sort((a, b) => b.balance - a.balance);
  const totals = rows.reduce(
    (t, r) => ({ balance: t.balance + r.balance, buckets: t.buckets.map((v, i) => v + r.buckets[i]) as DueRow["buckets"] }),
    { balance: 0, buckets: [0, 0, 0, 0] as DueRow["buckets"] },
  );
  return { rows, totals };
}

// ─────────────────────────── Sales ───────────────────────────

export type SalesGroup = "day" | "product" | "customer" | "salesman";

export interface GroupRow {
  key: string;
  label: string;
  labelBn?: string | null;
  count: number;
  qty: number | null;
  unit: string | null;
  unitBn?: string | null;
  amount: number;
  cost: number | null;
  margin: number | null;
}

/** Sales summary; staff without report.operational only see their own memos. */
export async function salesReport(ctx: Ctx, range: Range, group: SalesGroup) {
  const showCost = can(ctx.role, "cost.view");
  const ownOnly = !can(ctx.role, "report.operational");
  const sales = await db.sale.findMany({
    where: { businessId: ctx.businessId, status: "ACTIVE", date: dateRangeWhere(range.from, range.to), ...(ownOnly ? { createdById: ctx.userId } : {}) },
    include: {
      customer: { select: { id: true, name: true, nameBn: true } },
      salesman: { select: { id: true, name: true, nameBn: true } },
      items: { include: { product: { select: { id: true, name: true, nameBn: true, unit: { select: { shortName: true, nameBn: true } } } } } },
    },
  });
  const map = new Map<string, GroupRow>();
  const bump = (key: string, init: Omit<GroupRow, "count" | "amount" | "cost" | "margin" | "qty">, amount: number, cost: number, qty: number | null) => {
    const row = map.get(key) ?? { ...init, count: 0, amount: 0, cost: showCost ? 0 : null, margin: showCost ? 0 : null, qty: qty === null ? null : 0 };
    row.count += 1;
    row.amount += amount;
    if (row.qty !== null && qty !== null) row.qty += qty;
    if (showCost) {
      row.cost! += cost;
      row.margin = row.amount - row.cost!;
    }
    map.set(key, row);
  };

  for (const s of sales) {
    const goods = fromBig(s.subTotal) - fromBig(s.discount);
    const cost = s.items.reduce((sum, i) => sum + costOf(i.qty, i.unitCost), 0);
    if (group === "product") {
      const sub = fromBig(s.subTotal);
      for (const i of s.items) {
        // Spread the memo discount over lines by value.
        const share = sub > 0 ? Math.round((fromBig(i.lineTotal) * fromBig(s.discount)) / sub) : 0;
        bump(
          i.product.id,
          { key: i.product.id, label: i.product.name, labelBn: i.product.nameBn, unit: i.product.unit.shortName, unitBn: i.product.unit.nameBn },
          fromBig(i.lineTotal) - share,
          costOf(i.qty, i.unitCost),
          i.qty,
        );
      }
    } else if (group === "customer") {
      const key = s.customer?.id ?? "walk-in";
      bump(key, { key, label: s.customer?.name ?? "—", labelBn: s.customer?.nameBn, unit: null }, goods, cost, null);
    } else if (group === "salesman") {
      const key = s.salesman?.id ?? "none";
      bump(key, { key, label: s.salesman?.name ?? "—", labelBn: s.salesman?.nameBn, unit: null }, goods, cost, null);
    } else {
      const key = toDateInput(s.date);
      bump(key, { key, label: key, unit: null }, goods, cost, null);
    }
  }
  const rows = [...map.values()].sort((a, b) => (group === "day" ? a.key.localeCompare(b.key) : b.amount - a.amount));
  const charges = sales.reduce((s, x) => s + fromBig(x.transportCharge) + fromBig(x.labourCharge), 0);
  return {
    rows,
    ownOnly,
    totals: {
      count: sales.length,
      amount: rows.reduce((s, r) => s + r.amount, 0),
      cost: showCost ? rows.reduce((s, r) => s + (r.cost ?? 0), 0) : null,
      margin: showCost ? rows.reduce((s, r) => s + (r.margin ?? 0), 0) : null,
      charges,
    },
  };
}

// ─────────────────────────── Purchases ───────────────────────────

export type PurchaseGroup = "day" | "supplier" | "product";

export async function purchasesReport(ctx: Ctx, range: Range, group: PurchaseGroup) {
  const purchases = await db.purchase.findMany({
    where: { businessId: ctx.businessId, status: "ACTIVE", date: dateRangeWhere(range.from, range.to) },
    include: {
      supplier: { select: { id: true, name: true, nameBn: true } },
      items: { include: { product: { select: { id: true, name: true, nameBn: true, unit: { select: { shortName: true, nameBn: true } } } } } },
    },
  });
  const map = new Map<string, GroupRow>();
  for (const p of purchases) {
    if (group === "product") {
      for (const i of p.items) {
        const row = map.get(i.productId) ?? { key: i.productId, label: i.product.name, labelBn: i.product.nameBn, unit: i.product.unit.shortName, unitBn: i.product.unit.nameBn, count: 0, qty: 0, amount: 0, cost: null, margin: null };
        row.count += 1;
        row.qty! += i.qty;
        row.amount += fromBig(i.lineTotal);
        map.set(i.productId, row);
      }
    } else {
      const key = group === "supplier" ? p.supplierId : toDateInput(p.date);
      const row = map.get(key) ?? {
        key,
        label: group === "supplier" ? p.supplier.name : key,
        labelBn: group === "supplier" ? p.supplier.nameBn : null,
        unit: null,
        count: 0,
        qty: null,
        amount: 0,
        cost: null,
        margin: null,
      };
      row.count += 1;
      row.amount += fromBig(p.total);
      map.set(key, row);
    }
  }
  const rows = [...map.values()].sort((a, b) => (group === "day" ? a.key.localeCompare(b.key) : b.amount - a.amount));
  return {
    rows,
    totals: {
      count: purchases.length,
      amount: rows.reduce((s, r) => s + r.amount, 0),
      extraCosts: purchases.reduce((s, p) => s + fromBig(p.transportCost) + fromBig(p.labourCost), 0),
    },
  };
}

// ─────────────────────────── Profit and loss ───────────────────────────

/** See docs/PLAN.md section 6.2. */
export async function profitAndLoss(ctx: Ctx, range: Range) {
  const date = dateRangeWhere(range.from, range.to);
  const active = { businessId: ctx.businessId, status: "ACTIVE" as const, date };
  const [sales, saleItems, returns, returnItems, incentives, expenses, categories, salaries, adjustments] = await Promise.all([
    db.sale.aggregate({ where: active, _sum: { subTotal: true, discount: true, transportCharge: true, labourCharge: true } }),
    db.saleItem.findMany({ where: { sale: active }, select: { qty: true, unitCost: true } }),
    db.saleReturn.aggregate({ where: active, _sum: { total: true } }),
    db.saleReturnItem.findMany({ where: { return: active }, select: { qty: true, unitCost: true } }),
    db.incentive.aggregate({ where: active, _sum: { amount: true } }),
    db.expense.groupBy({ by: ["categoryId"], where: active, _sum: { amount: true } }),
    db.expenseCategory.findMany({ where: { businessId: ctx.businessId }, select: { id: true, name: true, nameBn: true } }),
    db.salaryPayment.aggregate({ where: active, _sum: { basic: true, bonus: true, deduction: true } }),
    db.stockAdjustmentItem.findMany({ where: { adjustment: { ...active, type: { in: ["DAMAGE", "ADJUSTMENT"] } } }, select: { qty: true, unitCost: true } }),
  ]);

  const grossSales = fromBig(sales._sum.subTotal) - fromBig(sales._sum.discount);
  const salesReturns = fromBig(returns._sum.total);
  const revenue = grossSales - salesReturns;
  const cogs = saleItems.reduce((s, i) => s + costOf(i.qty, i.unitCost), 0) - returnItems.reduce((s, i) => s + costOf(i.qty, i.unitCost), 0);
  const grossProfit = revenue - cogs;
  const charges = fromBig(sales._sum.transportCharge) + fromBig(sales._sum.labourCharge);
  const incentiveIncome = fromBig(incentives._sum.amount);
  const otherIncome = charges + incentiveIncome;
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const expenseLines = expenses
    .map((e) => ({ name: catMap.get(e.categoryId)?.name ?? "", nameBn: catMap.get(e.categoryId)?.nameBn ?? null, amount: fromBig(e._sum.amount) }))
    .sort((a, b) => b.amount - a.amount);
  const salary = fromBig(salaries._sum.basic) + fromBig(salaries._sum.bonus) - fromBig(salaries._sum.deduction);
  const operatingExpenses = expenseLines.reduce((s, e) => s + e.amount, 0) + salary;
  // Damage and count corrections: negative quantity is a loss, positive a gain.
  const stockLoss = -adjustments.reduce((s, i) => s + costOf(i.qty, i.unitCost), 0);
  const netProfit = grossProfit + otherIncome - operatingExpenses - stockLoss;

  return {
    grossSales,
    salesReturns,
    revenue,
    cogs,
    grossProfit,
    charges,
    incentiveIncome,
    otherIncome,
    expenseLines,
    salary,
    operatingExpenses,
    stockLoss,
    netProfit,
    margin: revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0,
  };
}
export type ProfitAndLoss = Awaited<ReturnType<typeof profitAndLoss>>;

// ─────────────────────────── Expenses ───────────────────────────

export async function expensesReport(ctx: Ctx, range: Range) {
  const where = { businessId: ctx.businessId, status: "ACTIVE" as const, date: dateRangeWhere(range.from, range.to) };
  const [byCategory, categories, rows] = await Promise.all([
    db.expense.groupBy({ by: ["categoryId"], where, _sum: { amount: true }, _count: true }),
    db.expenseCategory.findMany({ where: { businessId: ctx.businessId }, select: { id: true, name: true, nameBn: true } }),
    db.expense.findMany({ where, select: { date: true, amount: true } }),
  ]);
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const days = new Map<string, number>();
  for (const r of rows) days.set(toDateInput(r.date), (days.get(toDateInput(r.date)) ?? 0) + fromBig(r.amount));
  return {
    byCategory: byCategory
      .map((c) => ({ key: c.categoryId, label: catMap.get(c.categoryId)?.name ?? "", labelBn: catMap.get(c.categoryId)?.nameBn ?? null, count: c._count, amount: fromBig(c._sum.amount) }))
      .sort((a, b) => b.amount - a.amount),
    byDay: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, amount]) => ({ day, amount })),
    total: rows.reduce((s, r) => s + fromBig(r.amount), 0),
  };
}

// ─────────────────────────── Supplier accounts ───────────────────────────

export async function supplierAccounts(ctx: Ctx, range: Range) {
  const date = dateRangeWhere(range.from, range.to);
  const suppliers = await db.party.findMany({
    where: { businessId: ctx.businessId, kind: { in: kindsFor("SUPPLIER") } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, nameBn: true, code: true },
  });
  const ids = suppliers.map((s) => s.id);
  const [opening, movements] = await Promise.all([
    db.partyLedgerEntry.groupBy({ by: ["partyId"], where: { businessId: ctx.businessId, partyId: { in: ids }, date: { lt: date.gte } }, _sum: { debit: true, credit: true } }),
    db.partyLedgerEntry.groupBy({ by: ["partyId", "type"], where: { businessId: ctx.businessId, partyId: { in: ids }, date }, _sum: { debit: true, credit: true } }),
  ]);
  const openMap = new Map(opening.map((o) => [o.partyId, fromBig(o._sum.debit) - fromBig(o._sum.credit)]));
  const rows = suppliers.map((s) => {
    const mine = movements.filter((m) => m.partyId === s.id);
    const net = (type: string) => mine.filter((m) => m.type === type).reduce((sum, m) => sum + fromBig(m._sum.credit) - fromBig(m._sum.debit), 0);
    const open = openMap.get(s.id) ?? 0;
    const change = mine.reduce((sum, m) => sum + fromBig(m._sum.debit) - fromBig(m._sum.credit), 0);
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      nameBn: s.nameBn,
      // Shown as "we owe" (positive) for readability.
      opening: -open,
      purchases: net("PURCHASE"),
      returns: -net("PURCHASE_RETURN"),
      payments: -net("PAYMENT_OUT") + net("PAYMENT_IN"),
      incentives: -net("INCENTIVE"),
      closing: -(open + change),
    };
  });
  return { rows: rows.filter((r) => r.opening || r.purchases || r.returns || r.payments || r.incentives || r.closing) };
}

// ─────────────────────────── Salary ───────────────────────────

export async function salaryReport(ctx: Ctx, range: Range) {
  const fromMonth = range.from.slice(0, 7);
  const toMonth = range.to.slice(0, 7);
  const payments = await db.salaryPayment.findMany({
    where: { businessId: ctx.businessId, status: "ACTIVE", month: { gte: fromMonth, lte: toMonth } },
    orderBy: [{ month: "asc" }],
    include: { employee: { select: { id: true, name: true, nameBn: true } } },
  });
  const advances = await db.employeeAdvance.groupBy({ by: ["employeeId"], where: { businessId: ctx.businessId, status: "ACTIVE" }, _sum: { amount: true } });
  const deducted = await db.salaryPayment.groupBy({ by: ["employeeId"], where: { businessId: ctx.businessId, status: "ACTIVE" }, _sum: { advanceDeducted: true } });
  const outstanding = new Map<string, number>();
  for (const a of advances) outstanding.set(a.employeeId, fromBig(a._sum.amount));
  for (const d of deducted) outstanding.set(d.employeeId, (outstanding.get(d.employeeId) ?? 0) - fromBig(d._sum.advanceDeducted));
  const months = [...new Set(payments.map((p) => p.month))].sort();
  const byEmployee = new Map<string, { id: string; name: string; nameBn: string | null; months: Record<string, number>; total: number; advance: number }>();
  for (const p of payments) {
    const row = byEmployee.get(p.employeeId) ?? { id: p.employeeId, name: p.employee.name, nameBn: p.employee.nameBn, months: {}, total: 0, advance: outstanding.get(p.employeeId) ?? 0 };
    row.months[p.month] = (row.months[p.month] ?? 0) + fromBig(p.netPaid);
    row.total += fromBig(p.netPaid);
    byEmployee.set(p.employeeId, row);
  }
  return { months, rows: [...byEmployee.values()], total: payments.reduce((s, p) => s + fromBig(p.netPaid), 0) };
}

// ─────────────────────────── Dashboard ───────────────────────────

export async function dashboard(ctx: Ctx, today: string) {
  const showMoney = can(ctx.role, "account.view");
  const showProfit = can(ctx.role, "report.profit");
  const todayRange = dateRangeWhere(today, today);
  const start30 = addDays(today, -29);
  const monthStart = `${today.slice(0, 7)}-01`;
  const own = can(ctx.role, "report.operational") ? {} : { createdById: ctx.userId };

  const [todaySales, todayCollection, accounts, balances, series, collections, topItems, recent] = await Promise.all([
    db.sale.aggregate({ where: { businessId: ctx.businessId, status: "ACTIVE", date: todayRange, ...own }, _sum: { total: true }, _count: true }),
    db.payment.aggregate({ where: { businessId: ctx.businessId, direction: "IN", status: "CLEARED", date: todayRange }, _sum: { amount: true } }),
    showMoney ? db.account.findMany({ where: { businessId: ctx.businessId, isActive: true }, select: { id: true, type: true } }) : Promise.resolve([]),
    showMoney ? getAccountBalances(db, ctx) : Promise.resolve(new Map<string, number>()),
    db.sale.findMany({ where: { businessId: ctx.businessId, status: "ACTIVE", date: dateRangeWhere(start30, today), ...own }, select: { date: true, total: true } }),
    db.payment.findMany({ where: { businessId: ctx.businessId, direction: "IN", status: "CLEARED", date: dateRangeWhere(start30, today) }, select: { date: true, amount: true } }),
    db.saleItem.groupBy({
      by: ["productId"],
      where: { sale: { businessId: ctx.businessId, status: "ACTIVE", date: dateRangeWhere(monthStart, today) } },
      _sum: { qty: true, lineTotal: true },
      orderBy: { _sum: { qty: "desc" } },
      take: 5,
    }),
    db.sale.findMany({
      where: { businessId: ctx.businessId, ...own },
      orderBy: [{ createdAt: "desc" }],
      take: 8,
      include: { customer: { select: { name: true } }, payments: { where: { status: "CLEARED", direction: "IN" }, select: { amount: true } } },
    }),
  ]);

  const cash = accounts.filter((a) => a.type === "CASH").reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);
  const bank = accounts.filter((a) => a.type !== "CASH").reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);

  const days: Array<{ day: string; sales: number; collection: number }> = [];
  for (let i = 0; i < 30; i++) days.push({ day: addDays(start30, i), sales: 0, collection: 0 });
  const dayIndex = new Map(days.map((d, i) => [d.day, i]));
  for (const s of series) {
    const i = dayIndex.get(toDateInput(s.date));
    if (i !== undefined) days[i].sales += fromBig(s.total);
  }
  for (const p of collections) {
    const i = dayIndex.get(toDateInput(p.date));
    if (i !== undefined) days[i].collection += fromBig(p.amount);
  }

  const products = await db.product.findMany({
    where: { id: { in: topItems.map((t) => t.productId) } },
    select: { id: true, name: true, nameBn: true, unit: { select: { shortName: true, nameBn: true } } },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  return {
    showMoney,
    showProfit,
    todaySales: fromBig(todaySales._sum.total),
    todayMemos: todaySales._count,
    todayCollection: fromBig(todayCollection._sum.amount),
    cash,
    bank,
    series: days,
    topProducts: topItems.map((t) => ({
      id: t.productId,
      name: productMap.get(t.productId)?.name ?? "",
      nameBn: productMap.get(t.productId)?.nameBn ?? null,
      unit: productMap.get(t.productId)?.unit.shortName ?? "",
      unitBn: productMap.get(t.productId)?.unit.nameBn ?? null,
      qty: t._sum.qty ?? 0,
      amount: fromBig(t._sum.lineTotal),
    })),
    recent: recent.map((s) => {
      const received = s.payments.reduce((sum, p) => sum + fromBig(p.amount), 0);
      const total = fromBig(s.total);
      return {
        id: s.id,
        number: s.number,
        date: toDateInput(s.date),
        customer: s.customer?.name ?? s.walkInName ?? "",
        total,
        status: s.status,
        memoStatus: received >= total ? ("PAID" as const) : received > 0 ? ("PARTIAL" as const) : ("DUE" as const),
      };
    }),
    monthRange: { from: monthStart, to: today },
  };
}

/** Supplier balance: positive = we owe the companies in total. */
export async function totalSupplierPayable(ctx: Ctx): Promise<number> {
  const suppliers = await db.party.findMany({ where: { businessId: ctx.businessId, kind: "SUPPLIER" }, select: { id: true } });
  const balances = await getPartyBalances(db, ctx, suppliers.map((s) => s.id));
  return -[...balances.values()].reduce((s, v) => s + v, 0);
}

