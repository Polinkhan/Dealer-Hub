import "server-only";
import type { DocStatus } from "@/generated/prisma/enums";
import { audit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction, type Db } from "@/lib/db";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import { addAccountEntry, removeLedgerRows } from "@/lib/ledger";
import { formatMoney, fromBig, toBig } from "@/lib/money";
import { assertOwned } from "@/lib/ownership";
import { nn } from "@/lib/zod";
import type { AdvanceInput, EmployeeInput, SalaryInput } from "./schema";

/** Active staff for salesman pickers. */
export async function employeeOptions(ctx: Ctx) {
  return db.employee.findMany({
    where: { businessId: ctx.businessId, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, nameBn: true, userId: true },
  });
}
export type EmployeeOption = Awaited<ReturnType<typeof employeeOptions>>[number];

/** Outstanding advance per employee: advances given − advances deducted from salary. */
async function advanceBalances(client: Db, ctx: Ctx, employeeIds?: string[]): Promise<Map<string, number>> {
  const filter = { businessId: ctx.businessId, status: "ACTIVE" as const, ...(employeeIds ? { employeeId: { in: employeeIds } } : {}) };
  const [given, deducted] = await Promise.all([
    client.employeeAdvance.groupBy({ by: ["employeeId"], where: filter, _sum: { amount: true } }),
    client.salaryPayment.groupBy({ by: ["employeeId"], where: filter, _sum: { advanceDeducted: true } }),
  ]);
  const result = new Map<string, number>();
  for (const g of given) result.set(g.employeeId, fromBig(g._sum.amount));
  for (const d of deducted) result.set(d.employeeId, (result.get(d.employeeId) ?? 0) - fromBig(d._sum.advanceDeducted));
  return result;
}

export interface EmployeeRow {
  id: string;
  name: string;
  nameBn: string | null;
  designation: string | null;
  phone: string | null;
  address: string | null;
  nidNo: string | null;
  joinDate: string | null;
  monthlySalary: number;
  userId: string | null;
  isActive: boolean;
  advanceBalance: number;
}

export async function listEmployees(ctx: Ctx, opts: { includeInactive?: boolean } = {}): Promise<EmployeeRow[]> {
  const employees = await db.employee.findMany({
    where: { businessId: ctx.businessId, ...(opts.includeInactive ? {} : { isActive: true }) },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });
  const advances = await advanceBalances(db, ctx);
  return employees.map((e) => ({
    id: e.id,
    name: e.name,
    nameBn: e.nameBn,
    designation: e.designation,
    phone: e.phone,
    address: e.address,
    nidNo: e.nidNo,
    joinDate: e.joinDate ? toDateInput(e.joinDate) : null,
    monthlySalary: fromBig(e.monthlySalary),
    userId: e.userId,
    isActive: e.isActive,
    advanceBalance: advances.get(e.id) ?? 0,
  }));
}

export async function getEmployee(ctx: Ctx, id: string) {
  const employee = (await listEmployees(ctx, { includeInactive: true })).find((e) => e.id === id);
  if (!employee) throw new NotFoundError("employee");
  const [salaries, advances] = await Promise.all([
    db.salaryPayment.findMany({
      where: { businessId: ctx.businessId, employeeId: id },
      orderBy: [{ month: "desc" }, { createdAt: "desc" }],
      include: { account: { select: { name: true } } },
    }),
    db.employeeAdvance.findMany({
      where: { businessId: ctx.businessId, employeeId: id },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: { account: { select: { name: true } } },
    }),
  ]);
  return {
    employee,
    salaries: salaries.map((s) => ({
      id: s.id,
      month: s.month,
      date: toDateInput(s.date),
      basic: fromBig(s.basic),
      bonus: fromBig(s.bonus),
      deduction: fromBig(s.deduction),
      advanceDeducted: fromBig(s.advanceDeducted),
      netPaid: fromBig(s.netPaid),
      accountName: s.account.name,
      note: s.note,
      status: s.status as DocStatus,
    })),
    advances: advances.map((a) => ({
      id: a.id,
      date: toDateInput(a.date),
      amount: fromBig(a.amount),
      accountName: a.account.name,
      note: a.note,
      status: a.status as DocStatus,
    })),
  };
}
export type EmployeeDetail = Awaited<ReturnType<typeof getEmployee>>;

export async function saveEmployee(ctx: Ctx, input: EmployeeInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    if (input.userId && !(await tx.user.findFirst({ where: { id: input.userId, businessId: ctx.businessId } }))) {
      throw new NotFoundError("user");
    }
    const data = {
      name: input.name,
      nameBn: nn(input.nameBn),
      designation: nn(input.designation),
      phone: nn(input.phone),
      address: nn(input.address),
      nidNo: nn(input.nidNo),
      joinDate: input.joinDate ? fromDateInput(input.joinDate) : null,
      monthlySalary: toBig(input.monthlySalary),
      userId: input.userId,
      isActive: input.isActive,
    };
    if (input.id) {
      const existing = await tx.employee.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
      if (!existing) throw new NotFoundError("employee");
      await tx.employee.update({ where: { id: input.id }, data });
      await audit(tx, ctx, "UPDATE", "Employee", input.id, input.name);
      return { id: input.id };
    }
    const created = await tx.employee.create({ data: { ...data, businessId: ctx.businessId } });
    await audit(tx, ctx, "CREATE", "Employee", created.id, input.name);
    return { id: created.id };
  });
}

// ─────────────────────────── Advances ───────────────────────────

export async function giveAdvance(ctx: Ctx, input: AdvanceInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    await assertOwned(tx, ctx, "employee", input.employeeId);
    await assertOwned(tx, ctx, "account", input.accountId);
    const date = fromDateInput(input.date);
    const adv = await tx.employeeAdvance.create({
      data: {
        businessId: ctx.businessId,
        employeeId: input.employeeId,
        date,
        amount: toBig(input.amount),
        accountId: input.accountId,
        note: nn(input.note),
        createdById: ctx.userId,
      },
    });
    await addAccountEntry(tx, ctx, { refType: "ADVANCE", refId: adv.id, date }, { accountId: input.accountId, type: "ADVANCE", amountOut: input.amount, note: nn(input.note) });
    await audit(tx, ctx, "CREATE", "EmployeeAdvance", adv.id, String(input.amount));
    return { id: adv.id };
  });
}

export async function cancelAdvance(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const adv = await tx.employeeAdvance.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!adv) throw new NotFoundError("advance");
    if (adv.status === "CANCELLED") throw new AppError("cancelledDoc");
    await tx.employeeAdvance.update({ where: { id }, data: { status: "CANCELLED" } });
    // Salary already deducted more than the remaining advances would allow.
    const balance = (await advanceBalances(tx, ctx, [adv.employeeId])).get(adv.employeeId) ?? 0;
    if (balance < 0) throw new ValidationError("advanceUsed");
    await removeLedgerRows(tx, ctx, "ADVANCE", id);
    await audit(tx, ctx, "CANCEL", "EmployeeAdvance", id);
  });
}

// ─────────────────────────── Salary ───────────────────────────

export async function paySalary(ctx: Ctx, input: SalaryInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    const employee = await tx.employee.findFirst({ where: { id: input.employeeId, businessId: ctx.businessId } });
    if (!employee) throw new NotFoundError("employee");
    await assertOwned(tx, ctx, "account", input.accountId);
    const already = await tx.salaryPayment.count({
      where: { businessId: ctx.businessId, employeeId: input.employeeId, month: input.month, status: "ACTIVE" },
    });
    if (already > 0) throw new ValidationError("salaryAlreadyPaid", { month: input.month, name: employee.name });
    const outstanding = (await advanceBalances(tx, ctx, [input.employeeId])).get(input.employeeId) ?? 0;
    if (input.advanceDeducted > outstanding) throw new ValidationError("advanceExceeds", { max: formatMoney(outstanding) });
    const netPaid = input.basic + input.bonus - input.deduction - input.advanceDeducted;
    if (netPaid < 0) throw new ValidationError("salaryNegative");

    const date = fromDateInput(input.date);
    const salary = await tx.salaryPayment.create({
      data: {
        businessId: ctx.businessId,
        employeeId: input.employeeId,
        date,
        month: input.month,
        basic: toBig(input.basic),
        bonus: toBig(input.bonus),
        deduction: toBig(input.deduction),
        advanceDeducted: toBig(input.advanceDeducted),
        netPaid: toBig(netPaid),
        accountId: input.accountId,
        note: nn(input.note),
        createdById: ctx.userId,
      },
    });
    await addAccountEntry(
      tx,
      ctx,
      { refType: "SALARY", refId: salary.id, date },
      { accountId: input.accountId, type: "SALARY", amountOut: netPaid, note: `${employee.name} ${input.month}` },
    );
    await audit(tx, ctx, "CREATE", "SalaryPayment", salary.id, `${employee.name} ${input.month} ${netPaid}`);
    return { id: salary.id };
  });
}

export async function cancelSalary(ctx: Ctx, id: string): Promise<void> {
  await transaction(async (tx) => {
    const s = await tx.salaryPayment.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!s) throw new NotFoundError("salary");
    if (s.status === "CANCELLED") throw new AppError("cancelledDoc");
    await removeLedgerRows(tx, ctx, "SALARY", id);
    await tx.salaryPayment.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit(tx, ctx, "CANCEL", "SalaryPayment", id, s.month);
  });
}

export interface SalarySheetRow {
  employeeId: string;
  name: string;
  nameBn: string | null;
  designation: string | null;
  monthlySalary: number;
  advanceBalance: number;
  paid: { id: string; netPaid: number; bonus: number; deduction: number; advanceDeducted: number; date: string } | null;
}

/** One row per active employee for `month`, showing whether salary is paid. */
export async function salarySheet(ctx: Ctx, month: string): Promise<SalarySheetRow[]> {
  const [employees, payments] = await Promise.all([
    listEmployees(ctx),
    db.salaryPayment.findMany({ where: { businessId: ctx.businessId, month, status: "ACTIVE" } }),
  ]);
  const paidMap = new Map(payments.map((p) => [p.employeeId, p]));
  // Include inactive employees who were paid this month.
  const ids = new Set(employees.map((e) => e.id));
  const extra = payments.filter((p) => !ids.has(p.employeeId)).map((p) => p.employeeId);
  const others = extra.length ? (await listEmployees(ctx, { includeInactive: true })).filter((e) => extra.includes(e.id)) : [];
  return [...employees, ...others].map((e) => {
    const p = paidMap.get(e.id);
    return {
      employeeId: e.id,
      name: e.name,
      nameBn: e.nameBn,
      designation: e.designation,
      monthlySalary: e.monthlySalary,
      advanceBalance: e.advanceBalance,
      paid: p
        ? {
            id: p.id,
            netPaid: fromBig(p.netPaid),
            bonus: fromBig(p.bonus),
            deduction: fromBig(p.deduction),
            advanceDeducted: fromBig(p.advanceDeducted),
            date: toDateInput(p.date),
          }
        : null,
    };
  });
}

export async function userOptions(ctx: Ctx) {
  return db.user.findMany({ where: { businessId: ctx.businessId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, username: true } });
}
