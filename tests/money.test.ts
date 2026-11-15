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

describe("profit and loss", () => {
  it("adds up a small fixed scenario", async () => {
    const { profitAndLoss } = await import("@/features/reports/service");
    const { createSale } = await import("@/features/sales/service");
    const { createSaleReturn } = await import("@/features/sales/returns");
    const { createStockAdjustment } = await import("@/features/stock/service");
    const { saleInput } = await import("./helpers");

    // 500 bags landed at ৳480 (৳470 + ৳5,000 truck fare).
    await createPurchase(f.ownerCtx, purchaseInput(f, { transportCost: TK(5_000), costAccountId: f.cash.id }));
    // Sell 100 @ ৳520 with ৳200 discount and ৳1,500 transport charged.
    const sale = await createSale(f.ownerCtx, saleInput(f, { discount: TK(200), transportCharge: TK(1_500) }));
    // 10 bags come back at ৳520.
    await createSaleReturn(f.ownerCtx, {
      date: f.today,
      saleId: sale.id,
      customerId: null,
      warehouseId: f.main.id,
      items: [{ productId: f.cement.id, qty: BAG(10), unitPrice: TK(520) }],
      note: null,
      refund: null,
    });
    // 2 bags damaged at ৳480.
    await createStockAdjustment(f.ownerCtx, { date: f.today, warehouseId: f.main.id, type: "DAMAGE", reason: null, items: [{ productId: f.cement.id, qty: BAG(2), unitCost: 0 }] });
    await saveExpense(f.ownerCtx, { date: f.today, categoryId: f.expenseCategory.id, accountId: f.cash.id, amount: TK(3_000), paidTo: null, note: null });
    await paySalary(f.ownerCtx, { employeeId: f.employee.id, month: f.today.slice(0, 7), date: f.today, basic: TK(12_000), bonus: 0, deduction: TK(1_000), advanceDeducted: 0, accountId: f.cash.id, note: null });
    await createIncentive(f.ownerCtx, { supplierId: f.supplier.id, date: f.today, type: "COMMISSION", periodLabel: null, amount: TK(2_000), settlement: "LEDGER_CREDIT", accountId: null, targetId: null, note: null });

    const p = await profitAndLoss(f.ownerCtx, { from: f.today, to: f.today });
    expect(p.grossSales).toBe(TK(52_000 - 200));
    expect(p.salesReturns).toBe(TK(5_200));
    expect(p.revenue).toBe(TK(46_600));
    expect(p.cogs).toBe(TK(48_000 - 4_800)); // 100 sold − 10 returned, at ৳480
    expect(p.grossProfit).toBe(TK(3_400));
    expect(p.otherIncome).toBe(TK(1_500 + 2_000));
    expect(p.operatingExpenses).toBe(TK(3_000 + 11_000));
    expect(p.stockLoss).toBe(TK(960));
    expect(p.netProfit).toBe(TK(3_400 + 3_500 - 14_000 - 960));
  });
});
