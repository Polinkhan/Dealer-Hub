import { beforeEach, describe, expect, it } from "vitest";
import { cancelExpense, createOwnerTxn, saveExpense } from "@/features/expenses/service";
import { cancelIncentive, createIncentive, listTargets, saveTarget } from "@/features/incentives/service";
import { createPurchase } from "@/features/purchases/service";
import { cancelAdvance, cancelSalary, getEmployee, giveAdvance, paySalary } from "@/features/staff/service";
import { monthRange } from "@/lib/dates";
import { BAG, TK, createFixture, purchaseInput, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await createFixture();
});

describe("expenses and owner capital", () => {
  it("expense leaves the account; cancelling puts it back", async () => {
    const e = await saveExpense(f.ownerCtx, { date: f.today, categoryId: f.expenseCategory.id, accountId: f.cash.id, amount: TK(8_000), paidTo: "Landlord", note: null });
    expect(await f.account(f.cash.id)).toBe(-TK(8_000));
    await saveExpense(f.ownerCtx, { id: e.id, date: f.today, categoryId: f.expenseCategory.id, accountId: f.cash.id, amount: TK(9_000), paidTo: "Landlord", note: null });
    expect(await f.account(f.cash.id)).toBe(-TK(9_000));
    await cancelExpense(f.ownerCtx, e.id);
    expect(await f.account(f.cash.id)).toBe(0);
  });

  it("capital in and drawing out", async () => {
    await createOwnerTxn(f.ownerCtx, { date: f.today, type: "CAPITAL", accountId: f.bank.id, amount: TK(500_000), note: null });
    await createOwnerTxn(f.ownerCtx, { date: f.today, type: "DRAWING", accountId: f.bank.id, amount: TK(20_000), note: null });
    expect(await f.account(f.bank.id)).toBe(TK(480_000));
  });
});

describe("salary and advances", () => {
  it("deducts advances from salary and blocks double payment", async () => {
    await giveAdvance(f.ownerCtx, { employeeId: f.employee.id, date: f.today, amount: TK(3_000), accountId: f.cash.id, note: null });
    const month = f.today.slice(0, 7);
    const salary = { employeeId: f.employee.id, month, date: f.today, basic: TK(12_000), bonus: TK(500), deduction: 0, accountId: f.cash.id, note: null };
    await expect(paySalary(f.ownerCtx, { ...salary, advanceDeducted: TK(4_000) })).rejects.toMatchObject({ code: "advanceExceeds" });

    const paid = await paySalary(f.ownerCtx, { ...salary, advanceDeducted: TK(3_000) });
    expect(await f.account(f.cash.id)).toBe(-TK(3_000) - TK(9_500));
    expect((await getEmployee(f.ownerCtx, f.employee.id)).employee.advanceBalance).toBe(0);
    await expect(paySalary(f.ownerCtx, { ...salary, advanceDeducted: 0 })).rejects.toMatchObject({ code: "salaryAlreadyPaid" });

    // The advance was used by the salary, so it can't be cancelled on its own.
    const advanceId = (await getEmployee(f.ownerCtx, f.employee.id)).advances[0].id;
    await expect(cancelAdvance(f.ownerCtx, advanceId)).rejects.toMatchObject({ code: "advanceUsed" });
    await cancelSalary(f.ownerCtx, paid.id);
    await cancelAdvance(f.ownerCtx, advanceId);
    expect(await f.account(f.cash.id)).toBe(0);
  });
});

describe("company incentives and targets", () => {
  it("a ledger credit lowers what we owe; money received fills an account", async () => {
    await createPurchase(f.ownerCtx, purchaseInput(f));
    const credit = await createIncentive(f.ownerCtx, {
      supplierId: f.supplier.id,
      date: f.today,
      type: "COMMISSION",
      periodLabel: "Oct",
      amount: TK(2_500),
      settlement: "LEDGER_CREDIT",
      accountId: null,
      targetId: null,
      note: null,
    });
    expect(await f.party(f.supplier.id)).toBe(-TK(235_000) + TK(2_500));
    await createIncentive(f.ownerCtx, {
      supplierId: f.supplier.id,
      date: f.today,
      type: "TARGET_BONUS",
      periodLabel: null,
      amount: TK(10_000),
      settlement: "MONEY_RECEIVED",
      accountId: f.bank.id,
      targetId: null,
      note: null,
    });
    expect(await f.account(f.bank.id)).toBe(TK(10_000));
    await cancelIncentive(f.ownerCtx, credit.id);
    expect(await f.party(f.supplier.id)).toBe(-TK(235_000));
  });

  it("target progress counts purchases in the period", async () => {
    const month = monthRange(f.today.slice(0, 7));
    await saveTarget(f.ownerCtx, {
      supplierId: f.supplier.id,
      title: "Monthly",
      periodStart: month.from,
      periodEnd: month.to,
      metric: "QUANTITY",
      targetValue: BAG(1000),
      productId: null,
      categoryId: null,
      rewardNote: null,
    });
    await createPurchase(f.ownerCtx, purchaseInput(f, { items: [{ productId: f.cement.id, qty: BAG(250), unitPrice: TK(470) }] }));
    const [target] = await listTargets(f.ownerCtx);
    expect(target.achieved).toBe(BAG(250));
    expect(target.percent).toBe(25);
  });
});
