/**
 * Test fixture: a fresh business with users, godowns, accounts, a supplier,
 * a customer and two products. Every test file builds its own business, so
 * tests never see each other's data.
 */
import { randomUUID } from "node:crypto";
import { getAccountBalance, getOnHand, getPartyBalance } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { todayInput } from "@/lib/dates";
import { takaToPaisa } from "@/lib/money";

export const BAG = (n: number) => n * 1000; // milli-units
export const TK = takaToPaisa; // taka → paisa

export async function createFixture() {
  const tag = randomUUID().slice(0, 8);
  const business = await db.business.create({ data: { name: `Test ${tag}` } });
  const businessId = business.id;
  const [owner, staff] = await Promise.all([
    db.user.create({ data: { businessId, name: "Owner", username: `owner-${tag}`, passwordHash: "x", role: "OWNER" } }),
    db.user.create({ data: { businessId, name: "Staff", username: `staff-${tag}`, passwordHash: "x", role: "STAFF" } }),
  ]);
  const unit = await db.unit.create({ data: { businessId, name: "Bag", shortName: "bag" } });
  const [main, second, direct] = await Promise.all([
    db.warehouse.create({ data: { businessId, name: "Main", isDefault: true } }),
    db.warehouse.create({ data: { businessId, name: "Second" } }),
    db.warehouse.create({ data: { businessId, name: "Direct", isVirtual: true } }),
  ]);
  const [cash, bank] = await Promise.all([
    db.account.create({ data: { businessId, name: "Cash", type: "CASH", isDefault: true } }),
    db.account.create({ data: { businessId, name: "Bank", type: "BANK" } }),
  ]);
  const [supplier, customer] = await Promise.all([
    db.party.create({ data: { businessId, kind: "SUPPLIER", name: "Cement Co" } }),
    db.party.create({ data: { businessId, kind: "CUSTOMER", name: "Rahim" } }),
  ]);
  const [cement, opc] = await Promise.all([
    db.product.create({ data: { businessId, name: "PCC", unitId: unit.id, purchasePrice: BigInt(TK(470)), salePrice: BigInt(TK(520)) } }),
    db.product.create({ data: { businessId, name: "OPC", unitId: unit.id, purchasePrice: BigInt(TK(490)), salePrice: BigInt(TK(545)) } }),
  ]);
  const expenseCategory = await db.expenseCategory.create({ data: { businessId, name: "Rent" } });
  const employee = await db.employee.create({ data: { businessId, name: "Karim", monthlySalary: BigInt(TK(12000)) } });

  const ownerCtx: Ctx = { businessId, userId: owner.id, role: "OWNER" };
  const staffCtx: Ctx = { businessId, userId: staff.id, role: "STAFF" };

  return {
    businessId,
    ownerCtx,
    staffCtx,
    main,
    second,
    direct,
    cash,
    bank,
    supplier,
    customer,
    cement,
    opc,
    expenseCategory,
    employee,
    today: todayInput(),
    stock: (productId: string, warehouseId = main.id) => getOnHand(db, ownerCtx, productId, warehouseId),
    party: (partyId: string) => getPartyBalance(db, ownerCtx, partyId),
    account: (accountId: string) => getAccountBalance(db, ownerCtx, accountId),
  };
}

export type Fixture = Awaited<ReturnType<typeof createFixture>>;

export const noPayment = null;

export function cashPayment(f: Fixture, amount: number) {
  return { amount, accountId: f.cash.id, method: "CASH" as const, chequeNo: null, chequeBank: null, chequeDate: null, txnRef: null };
}

export function purchaseInput(f: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    date: f.today,
    supplierId: f.supplier.id,
    warehouseId: f.main.id,
    supplierInvoiceNo: null,
    doNo: "DO-1",
    vehicleNo: null,
    driverName: null,
    driverPhone: null,
    items: [{ productId: f.cement.id, qty: BAG(500), unitPrice: TK(470) }],
    discount: 0,
    transportCost: 0,
    labourCost: 0,
    costAccountId: null,
    note: null,
    payment: null,
    ...overrides,
  };
}

export function saleInput(f: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    date: f.today,
    customerId: f.customer.id as string | null,
    walkInName: null,
    walkInPhone: null,
    warehouseId: f.main.id,
    salesmanId: null,
    items: [{ productId: f.cement.id, qty: BAG(100), unitPrice: TK(520) }],
    discount: 0,
    transportCharge: 0,
    labourCharge: 0,
    deliveryAddress: null,
    vehicleNo: null,
    driverName: null,
    driverPhone: null,
    note: null,
    payment: null,
    ...overrides,
  };
}

/** Count ledger rows a document left behind, across all three ledgers. */
export async function ledgerRows(refType: string, refId: string) {
  const where = { refType: refType as never, refId };
  const [stock, party, account] = await Promise.all([
    db.stockMovement.count({ where }),
    db.partyLedgerEntry.count({ where }),
    db.accountEntry.count({ where }),
  ]);
  return { stock, party, account };
}
