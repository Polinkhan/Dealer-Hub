/**
 * Optional demo activity for trying the app: customers, purchases, memos
 * with mixed payments, a return, a pending cheque, expenses, staff salary
 * and a company incentive, spread over the last six weeks.
 *
 * Everything goes through the real services, so the ledgers are exactly
 * what the app itself would produce. Run after `pnpm db:seed`:
 *
 *   pnpm db:demo
 *
 * Don't run this on the database you use for real business.
 */
import "dotenv/config";
import { saveAccount } from "../src/features/accounts/service";
import { createOwnerTxn, saveExpense } from "../src/features/expenses/service";
import { createIncentive, saveTarget } from "../src/features/incentives/service";
import { saveParty } from "../src/features/parties/service";
import { createPayment } from "../src/features/payments/service";
import { saveProduct } from "../src/features/products/service";
import { createPurchase } from "../src/features/purchases/service";
import { createSaleReturn } from "../src/features/sales/returns";
import { createDirectDelivery, createSale } from "../src/features/sales/service";
import { giveAdvance, paySalary, saveEmployee } from "../src/features/staff/service";
import type { Ctx } from "../src/lib/context";
import { addDays, monthRange, todayInput } from "../src/lib/dates";
import { db } from "../src/lib/db";
import { takaToPaisa as TK } from "../src/lib/money";

const BAG = (n: number) => n * 1000;

async function main() {
  const owner = await db.user.findFirst({ where: { role: "OWNER" }, orderBy: { createdAt: "asc" } });
  if (!owner) throw new Error("Run `pnpm db:seed` first.");
  if (await db.sale.count({ where: { businessId: owner.businessId } })) {
    console.log("Demo skipped: this business already has sales.");
    return;
  }
  const ctx: Ctx = { businessId: owner.businessId, userId: owner.id, role: "OWNER" };
  const today = todayInput();
  const day = (n: number) => addDays(today, -n);

  const [supplier, warehouse, accounts, areas, products, units, categories] = await Promise.all([
    db.party.findFirstOrThrow({ where: { businessId: ctx.businessId, kind: "SUPPLIER" } }),
    db.warehouse.findFirstOrThrow({ where: { businessId: ctx.businessId, isDefault: true } }),
    db.account.findMany({ where: { businessId: ctx.businessId } }),
    db.area.findMany({ where: { businessId: ctx.businessId } }),
    db.product.findMany({ where: { businessId: ctx.businessId }, orderBy: { name: "asc" } }),
    db.unit.findMany({ where: { businessId: ctx.businessId } }),
    db.category.findMany({ where: { businessId: ctx.businessId } }),
  ]);
  const cash = accounts.find((a) => a.type === "CASH")!;
  const bank = accounts.find((a) => a.type === "BANK")!;
  const bkash = accounts.find((a) => a.type === "MOBILE")!;
  const opc = products.find((p) => p.sku === "CRN-OPC-50")!;
  const pcc = products.find((p) => p.sku === "CRN-PCC-50")!;
  const pay = (accountId: string, method: "CASH" | "BANK_TRANSFER" | "MOBILE_BANKING", amount: number) => ({
    amount,
    accountId,
    method,
    chequeNo: null,
    chequeBank: null,
    chequeDate: null,
    txnRef: null,
  });

  // Opening money and owner capital.
  await saveAccount(ctx, { ...cash, id: cash.id, nameBn: cash.nameBn, bankName: null, branch: null, accountNo: null, mobileProvider: null, mobileNo: null, openingBalance: TK(50_000), openingDate: day(45) });
  await createOwnerTxn(ctx, { date: day(44), type: "CAPITAL", accountId: bank.id, amount: TK(1_500_000), note: "Starting capital" });

  // A second, non-cement supplier and product to show the app is generic.
  const steel = await saveParty(ctx, {
    kind: "SUPPLIER", name: "Sample Steel Mills Ltd", nameBn: null, contactPerson: null, phone: "01900-000000", altPhone: null, email: null,
    address: "Industrial Area", areaId: null, nidNo: null, customerType: null, creditLimit: 0, creditDays: 0, dealerCode: "SSM-114",
    officerName: null, officerPhone: null, securityDeposit: 0, note: null, isActive: true, openingBalance: 0, openingDate: day(45),
  });
  const kg = units.find((u) => u.name === "Kg")!;
  const rodCategory = categories.find((c) => c.name === "Rod")!;
  const rod = await saveProduct(ctx, {
    name: "MS Rod 12 mm", nameBn: "এমএস রড ১২ মিমি", sku: "ROD-12", categoryId: rodCategory.id, brandId: null, supplierId: steel.id,
    unitId: kg.id, purchasePrice: TK(92), salePrice: TK(98), lowStockLevel: 500_000, isActive: true,
  });

  // Customers.
  const customerData = [
    { name: "Rahman Hardware", nameBn: "রহমান হার্ডওয়্যার", type: "RETAILER", limit: 300_000, days: 30, opening: 25_000 },
    { name: "Karim Construction", nameBn: "করিম কনস্ট্রাকশন", type: "CONTRACTOR", limit: 800_000, days: 45, opening: 0 },
    { name: "Selina Begum", nameBn: "সেলিনা বেগম", type: "END_USER", limit: 0, days: 0, opening: 0 },
    { name: "Molla Traders", nameBn: "মোল্লা ট্রেডার্স", type: "SUB_DEALER", limit: 500_000, days: 30, opening: 60_000 },
    { name: "Nur Enterprise", nameBn: "নূর এন্টারপ্রাইজ", type: "RETAILER", limit: 200_000, days: 15, opening: 0 },
  ] as const;
  const customers: string[] = [];
  for (const [i, c] of customerData.entries()) {
    const { id } = await saveParty(ctx, {
      kind: "CUSTOMER", name: c.name, nameBn: c.nameBn, contactPerson: null, phone: `0171${i}-55${i}${i}${i}${i}`, altPhone: null, email: null,
      address: areas[i % areas.length]?.name ?? null, areaId: areas[i % areas.length]?.id ?? null, nidNo: null, customerType: c.type,
      creditLimit: TK(c.limit), creditDays: c.days, dealerCode: null, officerName: null, officerPhone: null, securityDeposit: 0, note: null,
      isActive: true, openingBalance: TK(c.opening), openingDate: day(45),
    });
    customers.push(id);
  }

  // Purchases from the company (paid from the bank), and rods.
  const purchase = (d: number, items: Array<[string, number, number]>, doNo: string, paid: number) =>
    createPurchase(ctx, {
      date: day(d), supplierId: supplier.id, warehouseId: warehouse.id, supplierInvoiceNo: null, doNo, vehicleNo: "DHA-T-11-" + doNo.slice(-4),
      driverName: null, driverPhone: null, items: items.map(([productId, qty, price]) => ({ productId, qty, unitPrice: TK(price) })),
      discount: 0, transportCost: TK(6_000), labourCost: TK(2_000), costAccountId: cash.id, note: null,
      payment: paid ? pay(bank.id, "BANK_TRANSFER", TK(paid)) : null,
    });
  await purchase(42, [[pcc.id, BAG(800), 470], [opc.id, BAG(300), 490]], "DO-24011", 500_000);
  await purchase(28, [[pcc.id, BAG(600), 472]], "DO-24188", 250_000);
  await purchase(10, [[pcc.id, BAG(500), 475], [opc.id, BAG(200), 492]], "DO-24390", 0);
  await createPurchase(ctx, {
    date: day(35), supplierId: steel.id, warehouseId: warehouse.id, supplierInvoiceNo: "SSM-7781", doNo: null, vehicleNo: null, driverName: null,
    driverPhone: null, items: [{ productId: rod.id, qty: 3_000_000, unitPrice: TK(92) }], discount: 0, transportCost: TK(4_000), labourCost: 0,
    costAccountId: cash.id, note: null, payment: pay(bank.id, "BANK_TRANSFER", TK(276_000)),
  });

  // Memos over the weeks, with cash, bKash and credit.
  const sale = (d: number, customer: number | null, items: Array<[string, number, number]>, paid: number, account = cash, method: "CASH" | "MOBILE_BANKING" = "CASH", transport = 0) =>
    createSale(ctx, {
      date: day(d), customerId: customer === null ? null : customers[customer], walkInName: customer === null ? "Walk-in buyer" : null,
      walkInPhone: null, warehouseId: warehouse.id, salesmanId: null, items: items.map(([productId, qty, price]) => ({ productId, qty, unitPrice: TK(price) })),
      discount: 0, transportCharge: TK(transport), labourCharge: 0, deliveryAddress: null, vehicleNo: null, driverName: null, driverPhone: null,
      note: null, payment: paid ? pay(account.id, method, TK(paid)) : null, overrideCreditLimit: true,
    });
  await sale(40, 0, [[pcc.id, BAG(150), 520]], 30_000);
  await sale(38, 1, [[pcc.id, BAG(300), 515], [opc.id, BAG(100), 540]], 100_000, bank as typeof cash, "CASH", 3_000);
  await sale(36, null, [[pcc.id, BAG(20), 530]], 10_600);
  await sale(33, 3, [[pcc.id, BAG(250), 510], [rod.id, 400_000, 98]], 50_000);
  await sale(30, 2, [[opc.id, BAG(60), 545]], 32_700, bkash as typeof cash, "MOBILE_BANKING");
  await sale(26, 4, [[pcc.id, BAG(80), 520]], 0);
  await sale(22, 0, [[pcc.id, BAG(120), 520], [rod.id, 250_000, 98]], 40_000);
  const bigSale = await sale(18, 1, [[pcc.id, BAG(400), 512]], 150_000, bank as typeof cash, "CASH", 4_000);
  await sale(14, 3, [[opc.id, BAG(120), 538]], 0);
  await sale(9, null, [[pcc.id, BAG(15), 530]], 7_950);
  await sale(6, 0, [[pcc.id, BAG(100), 522]], 20_000);
  await sale(3, 4, [[pcc.id, BAG(60), 520], [opc.id, BAG(30), 545]], 15_000, bkash as typeof cash, "MOBILE_BANKING");
  await sale(1, 2, [[rod.id, 120_500, 99]], 11_929.5);
  await sale(0, 1, [[pcc.id, BAG(200), 515]], 50_000);

  // A direct delivery: factory truck straight to the contractor's site.
  await createDirectDelivery(ctx, {
    date: day(12), supplierId: supplier.id, customerId: customers[1], salesmanId: null, doNo: "DO-24301", supplierInvoiceNo: null,
    items: [{ productId: pcc.id, qty: BAG(500), buyPrice: TK(468), sellPrice: TK(505) }], discount: 0, transportCharge: 0, labourCharge: 0,
    transportCost: 0, labourCost: 0, costAccountId: null, deliveryAddress: "Project site, Station Road", vehicleNo: "DHA-T-14-8812",
    driverName: null, driverPhone: null, note: null, payment: null, overrideCreditLimit: true,
  });

  // A few bags came back torn.
  await createSaleReturn(ctx, {
    date: day(16), saleId: bigSale.id, customerId: null, warehouseId: warehouse.id,
    items: [{ productId: pcc.id, qty: BAG(5), unitPrice: TK(512) }], note: "Torn bags", refund: null,
  });

  // Collections: cash, and a cheque still waiting to clear.
  await createPayment(ctx, { date: day(20), direction: "IN", partyId: customers[0], accountId: cash.id, amount: TK(40_000), method: "CASH", chequeNo: null, chequeBank: null, chequeDate: null, txnRef: null, note: null });
  await createPayment(ctx, { date: day(2), direction: "IN", partyId: customers[3], accountId: bank.id, amount: TK(100_000), method: "CHEQUE", chequeNo: "4471023", chequeBank: "Sample Bank", chequeDate: addDays(today, 2), txnRef: null, note: null });
  await createPayment(ctx, { date: day(5), direction: "OUT", partyId: supplier.id, accountId: bank.id, amount: TK(300_000), method: "BANK_TRANSFER", chequeNo: null, chequeBank: null, chequeDate: null, txnRef: "TRX-88213", note: "Deposit to company account" });

  // Running costs.
  const categoriesByName = new Map((await db.expenseCategory.findMany({ where: { businessId: ctx.businessId } })).map((c) => [c.name, c.id]));
  const expense = (d: number, cat: string, amount: number, paidTo: string | null) =>
    saveExpense(ctx, { date: day(d), categoryId: categoriesByName.get(cat)!, accountId: cash.id, amount: TK(amount), paidTo, note: null });
  await expense(40, "Rent", 15_000, "Godown owner");
  await expense(25, "Electricity", 2_300, null);
  await expense(18, "Labour", 4_500, "Loading team");
  await expense(8, "Entertainment", 1_200, null);
  await expense(4, "Transport", 3_500, null);

  // Staff.
  const manager = await saveEmployee(ctx, { name: "Abdul Karim", nameBn: "আব্দুল করিম", designation: "Manager", phone: "01711-000111", address: null, nidNo: null, joinDate: day(60), monthlySalary: TK(18_000), userId: null, isActive: true });
  const labour = await saveEmployee(ctx, { name: "Rafiq Mia", nameBn: "রফিক মিয়া", designation: "Labour", phone: "01811-000222", address: null, nidNo: null, joinDate: day(60), monthlySalary: TK(10_000), userId: null, isActive: true });
  await giveAdvance(ctx, { employeeId: labour.id, date: day(20), amount: TK(3_000), accountId: cash.id, note: "Eid" });
  const lastMonth = monthRange(addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7));
  for (const e of [manager, labour]) {
    await paySalary(ctx, {
      employeeId: e.id, month: lastMonth.from.slice(0, 7), date: addDays(lastMonth.to, 1), basic: e === manager ? TK(18_000) : TK(10_000), bonus: 0,
      deduction: 0, advanceDeducted: e === labour ? TK(2_000) : 0, accountId: cash.id, note: null,
    });
  }

  // Company target and incentive.
  const month = monthRange(today.slice(0, 7));
  await saveTarget(ctx, { supplierId: supplier.id, title: "This month's target", periodStart: month.from, periodEnd: month.to, metric: "QUANTITY", targetValue: BAG(2_000), productId: null, categoryId: null, rewardNote: "৳5 per bag on the whole month if achieved" });
  await createIncentive(ctx, { supplierId: supplier.id, date: day(15), type: "COMMISSION", periodLabel: "Last month", amount: TK(12_000), settlement: "LEDGER_CREDIT", accountId: null, targetId: null, note: null });

  console.log("Demo activity added.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
