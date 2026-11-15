import { beforeEach, describe, expect, it } from "vitest";
import { computeAging } from "@/features/parties/aging";
import { listParties } from "@/features/parties/service";
import { chequeAction, createPayment } from "@/features/payments/service";
import { createPurchaseReturn } from "@/features/purchases/returns";
import { cancelPurchase, createPurchase, updatePurchase } from "@/features/purchases/service";
import { cancelSaleReturn, createSaleReturn } from "@/features/sales/returns";
import { cancelSale, createDirectDelivery, createSale, updateSale } from "@/features/sales/service";
import { createStockAdjustment, createStockTransfer } from "@/features/stock/service";
import { allocate, landedUnitCosts } from "@/lib/costing";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError, CreditLimitError } from "@/lib/errors";
import { BAG, TK, cashPayment, createFixture, ledgerRows, purchaseInput, saleInput, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await createFixture();
});

async function avgCost(productId: string) {
  return Number((await db.product.findUniqueOrThrow({ where: { id: productId } })).avgCost);
}

describe("costing", () => {
  it("allocates with the remainder on the last line", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([33, 33, 34]);
    expect(allocate(0, [5, 5])).toEqual([0, 0]);
  });

  it("spreads discount and transport over lines by value", () => {
    // 100 bags @ ৳470 + 50 bags @ ৳490, ৳1,000 discount, ৳3,000 transport
    const costs = landedUnitCosts(
      [
        { qty: BAG(100), unitPrice: TK(470) },
        { qty: BAG(50), unitPrice: TK(490) },
      ],
      TK(1000),
      TK(3000),
    );
    // Net extra ৳2,000 over ৳71,500 of goods.
    expect(costs[0]).toBe(48315); // ৳483.15
    expect(costs[1]).toBe(50371); // ৳503.71
  });
});

describe("purchases", () => {
  it("raises stock, credits the supplier and books transport from the chosen account", async () => {
    const p = await createPurchase(
      f.ownerCtx,
      purchaseInput(f, { transportCost: TK(4000), labourCost: TK(1000), costAccountId: f.cash.id }),
    );
    expect(p.number).toMatch(/^PUR-\d{4}-00001$/);
    expect(await f.stock(f.cement.id)).toBe(BAG(500));
    expect(await f.party(f.supplier.id)).toBe(-TK(235_000)); // we owe 500 × ৳470
    expect(await f.account(f.cash.id)).toBe(-TK(5000));
    // Landed cost ৳470 + ৳5,000/500 = ৳480
    expect(await avgCost(f.cement.id)).toBe(TK(480));
  });

  it("weighted average over two purchases", async () => {
    await createPurchase(f.ownerCtx, purchaseInput(f, { items: [{ productId: f.cement.id, qty: BAG(100), unitPrice: TK(460) }] }));
    await createPurchase(f.ownerCtx, purchaseInput(f, { items: [{ productId: f.cement.id, qty: BAG(300), unitPrice: TK(480) }] }));
    expect(await avgCost(f.cement.id)).toBe(TK(475)); // (100×460 + 300×480) / 400
  });

  it("refuses cancelling a purchase whose goods were already sold", async () => {
    const p = await createPurchase(f.ownerCtx, purchaseInput(f, { items: [{ productId: f.cement.id, qty: BAG(100), unitPrice: TK(470) }] }));
    await createSale(f.ownerCtx, saleInput(f, { items: [{ productId: f.cement.id, qty: BAG(80), unitPrice: TK(520) }] }));
    await expect(cancelPurchase(f.ownerCtx, p.id)).rejects.toMatchObject({ code: "stockWouldGoNegative" });
    await expect(
      updatePurchase(f.ownerCtx, { ...purchaseInput(f, { items: [{ productId: f.cement.id, qty: BAG(50), unitPrice: TK(470) }] }), id: p.id }),
    ).rejects.toMatchObject({ code: "stockWouldGoNegative" });
  });

  it("purchase return sends stock back and reduces what we owe", async () => {
    const p = await createPurchase(f.ownerCtx, purchaseInput(f));
    await createPurchaseReturn(f.ownerCtx, {
      date: f.today,
      purchaseId: p.id,
      supplierId: f.supplier.id,
      warehouseId: f.main.id,
      items: [{ productId: f.cement.id, qty: BAG(20), unitPrice: TK(470) }],
      note: null,
      refund: null,
    });
    expect(await f.stock(f.cement.id)).toBe(BAG(480));
    expect(await f.party(f.supplier.id)).toBe(-TK(235_000) + TK(9_400));
    await expect(
      createPurchaseReturn(f.ownerCtx, {
        date: f.today,
        purchaseId: p.id,
        supplierId: f.supplier.id,
        warehouseId: f.main.id,
        items: [{ productId: f.cement.id, qty: BAG(481), unitPrice: TK(470) }],
        note: null,
        refund: null,
      }),
    ).rejects.toMatchObject({ code: "returnExceeds" });
  });
});

describe("sales", () => {
  beforeEach(async () => {
    await createPurchase(f.ownerCtx, purchaseInput(f));
  });

  it("credit sale lowers stock, debits the customer and snapshots cost", async () => {
    const s = await createSale(f.ownerCtx, saleInput(f));
    expect(await f.stock(f.cement.id)).toBe(BAG(400));
    expect(await f.party(f.customer.id)).toBe(TK(52_000));
    const item = await db.saleItem.findFirstOrThrow({ where: { saleId: s.id } });
    expect(Number(item.unitCost)).toBe(TK(470));
  });

  it("part payment at sale time credits the customer and fills the cash box", async () => {
    await createSale(f.ownerCtx, saleInput(f, { payment: cashPayment(f, TK(10_000)) }));
    expect(await f.party(f.customer.id)).toBe(TK(42_000));
    expect(await f.account(f.cash.id)).toBe(TK(10_000));
  });

  it("walk-in sale must be paid in full", async () => {
    await expect(createSale(f.ownerCtx, saleInput(f, { customerId: null, walkInName: "Walk-in" }))).rejects.toMatchObject({
      code: "walkInMustPayFull",
    });
    await createSale(f.ownerCtx, saleInput(f, { customerId: null, walkInName: "Walk-in", payment: cashPayment(f, TK(52_000)) }));
    expect(await f.account(f.cash.id)).toBe(TK(52_000));
  });

  it("refuses selling more than the godown has", async () => {
    await expect(
      createSale(f.ownerCtx, saleInput(f, { items: [{ productId: f.cement.id, qty: BAG(501), unitPrice: TK(520) }] })),
    ).rejects.toMatchObject({ code: "insufficientStock" });
    // Stock in another godown doesn't count.
    await expect(createSale(f.ownerCtx, saleInput(f, { warehouseId: f.second.id }))).rejects.toMatchObject({ code: "insufficientStock" });
  });

  it("charges and discount flow into the memo total", async () => {
    const s = await createSale(f.ownerCtx, saleInput(f, { discount: TK(500), transportCharge: TK(1500), labourCharge: TK(500) }));
    const sale = await db.sale.findUniqueOrThrow({ where: { id: s.id } });
    expect(Number(sale.total)).toBe(TK(52_000 - 500 + 1500 + 500));
    expect(await f.party(f.customer.id)).toBe(TK(53_500));
  });

  it("editing leaves one set of ledger rows; cancelling leaves none", async () => {
    const s = await createSale(f.ownerCtx, saleInput(f, { payment: cashPayment(f, TK(2_000)) }));
    await updateSale(f.ownerCtx, { ...saleInput(f, { items: [{ productId: f.cement.id, qty: BAG(150), unitPrice: TK(510) }] }), id: s.id });
    expect(await ledgerRows("SALE", s.id)).toEqual({ stock: 1, party: 1, account: 0 });
    expect(await f.stock(f.cement.id)).toBe(BAG(350));
    expect(await f.party(f.customer.id)).toBe(TK(76_500) - TK(2_000));

    await cancelSale(f.ownerCtx, s.id);
    expect(await ledgerRows("SALE", s.id)).toEqual({ stock: 0, party: 0, account: 0 });
    expect(await f.stock(f.cement.id)).toBe(BAG(500));
    // The payment taken with the memo is cancelled too.
    expect(await f.party(f.customer.id)).toBe(0);
    expect(await f.account(f.cash.id)).toBe(0);
    await expect(cancelSale(f.ownerCtx, s.id)).rejects.toMatchObject({ code: "cancelledDoc" });
  });

  it("staff may edit only their own memo on the same day", async () => {
    const own = await createSale(f.staffCtx, saleInput(f));
    await updateSale(f.staffCtx, { ...saleInput(f, { items: [{ productId: f.cement.id, qty: BAG(90), unitPrice: TK(520) }] }), id: own.id });
    const others = await createSale(f.ownerCtx, saleInput(f));
    await expect(updateSale(f.staffCtx, { ...saleInput(f), id: others.id })).rejects.toMatchObject({ code: "staffEditWindow" });
  });

  it("credit limit blocks staff and lets the owner override", async () => {
    await db.party.update({ where: { id: f.customer.id }, data: { creditLimit: BigInt(TK(50_000)) } });
    const blocked = createSale(f.staffCtx, saleInput(f));
    await expect(blocked).rejects.toBeInstanceOf(CreditLimitError);
    await expect(blocked).rejects.toMatchObject({ code: "creditLimitBlocked" });

    await expect(createSale(f.ownerCtx, saleInput(f))).rejects.toMatchObject({ code: "creditLimitConfirm" });
    await createSale(f.ownerCtx, saleInput(f, { overrideCreditLimit: true }));
    expect(await db.auditLog.count({ where: { businessId: f.businessId, action: "OVERRIDE" } })).toBe(1);

    // Paying enough now keeps the customer within the limit.
    await db.party.update({ where: { id: f.customer.id }, data: { creditLimit: BigInt(TK(60_000)) } });
    await expect(createSale(f.staffCtx, saleInput(f, { payment: cashPayment(f, TK(50_000)) }))).resolves.toBeTruthy();
  });

  it("sale return restores stock at the sold cost and credits the customer", async () => {
    const s = await createSale(f.ownerCtx, saleInput(f));
    const r = await createSaleReturn(f.ownerCtx, {
      date: f.today,
      saleId: s.id,
      customerId: null,
      warehouseId: f.main.id,
      items: [{ productId: f.cement.id, qty: BAG(10), unitPrice: TK(520) }],
      note: null,
      refund: null,
    });
    expect(await f.stock(f.cement.id)).toBe(BAG(410));
    expect(await f.party(f.customer.id)).toBe(TK(52_000 - 5_200));
    await expect(
      createSaleReturn(f.ownerCtx, {
        date: f.today,
        saleId: s.id,
        customerId: null,
        warehouseId: f.main.id,
        items: [{ productId: f.cement.id, qty: BAG(91), unitPrice: TK(520) }],
        note: null,
        refund: null,
      }),
    ).rejects.toMatchObject({ code: "returnExceeds" });
    // A memo with returns can't be cancelled until the returns are.
    await expect(cancelSale(f.ownerCtx, s.id)).rejects.toMatchObject({ code: "hasReturns" });
    await cancelSaleReturn(f.ownerCtx, r.id);
    await cancelSale(f.ownerCtx, s.id);
    expect(await f.stock(f.cement.id)).toBe(BAG(500));
  });
});

describe("payments and cheques", () => {
  it("pending cheque posts nothing; clearing posts; bouncing posts nothing", async () => {
    const p = await createPayment(f.ownerCtx, {
      date: f.today,
      direction: "IN",
      partyId: f.customer.id,
      accountId: f.bank.id,
      amount: TK(20_000),
      method: "CHEQUE",
      chequeNo: "123456",
      chequeBank: "Sonali",
      chequeDate: addDays(f.today, 3),
      txnRef: null,
      note: null,
    });
    expect(await ledgerRows("PAYMENT", p.id)).toEqual({ stock: 0, party: 0, account: 0 });

    await chequeAction(f.ownerCtx, { id: p.id, action: "CLEAR", date: addDays(f.today, 3) });
    expect(await f.party(f.customer.id)).toBe(-TK(20_000));
    expect(await f.account(f.bank.id)).toBe(TK(20_000));

    await chequeAction(f.ownerCtx, { id: p.id, action: "REVERT", date: f.today });
    await chequeAction(f.ownerCtx, { id: p.id, action: "BOUNCE", date: f.today });
    expect(await ledgerRows("PAYMENT", p.id)).toEqual({ stock: 0, party: 0, account: 0 });
    await expect(chequeAction(f.ownerCtx, { id: p.id, action: "CLEAR", date: f.today })).rejects.toBeInstanceOf(AppError);
  });
});

describe("stock", () => {
  beforeEach(async () => {
    await createPurchase(f.ownerCtx, purchaseInput(f));
  });

  it("transfers between godowns", async () => {
    await createStockTransfer(f.ownerCtx, {
      date: f.today,
      fromWarehouseId: f.main.id,
      toWarehouseId: f.second.id,
      items: [{ productId: f.cement.id, qty: BAG(120) }],
      note: null,
    });
    expect(await f.stock(f.cement.id)).toBe(BAG(380));
    expect(await f.stock(f.cement.id, f.second.id)).toBe(BAG(120));
    await createSale(f.ownerCtx, saleInput(f, { warehouseId: f.second.id }));
    expect(await f.stock(f.cement.id, f.second.id)).toBe(BAG(20));
  });

  it("opening stock sets cost; damage writes stock off", async () => {
    await createStockAdjustment(f.ownerCtx, {
      date: f.today,
      warehouseId: f.main.id,
      type: "OPENING",
      reason: null,
      items: [{ productId: f.opc.id, qty: BAG(40), unitCost: TK(495) }],
    });
    expect(await f.stock(f.opc.id)).toBe(BAG(40));
    expect(await avgCost(f.opc.id)).toBe(TK(495));
    await createStockAdjustment(f.ownerCtx, {
      date: f.today,
      warehouseId: f.main.id,
      type: "DAMAGE",
      reason: "Torn bags",
      items: [{ productId: f.opc.id, qty: BAG(3), unitCost: 0 }],
    });
    expect(await f.stock(f.opc.id)).toBe(BAG(37));
  });
});

describe("direct delivery", () => {
  it("leaves godown stock alone and posts both sides", async () => {
    const result = await createDirectDelivery(f.ownerCtx, {
      date: f.today,
      supplierId: f.supplier.id,
      customerId: f.customer.id,
      salesmanId: null,
      doNo: "DO-77",
      supplierInvoiceNo: null,
      items: [{ productId: f.cement.id, qty: BAG(200), buyPrice: TK(465), sellPrice: TK(515) }],
      discount: 0,
      transportCharge: TK(2_000),
      labourCharge: 0,
      transportCost: TK(1_000),
      labourCost: 0,
      costAccountId: f.cash.id,
      deliveryAddress: "Site",
      vehicleNo: null,
      driverName: null,
      driverPhone: null,
      note: null,
      payment: null,
      overrideCreditLimit: false,
    });
    expect(await f.stock(f.cement.id)).toBe(0);
    expect(await f.stock(f.cement.id, f.direct.id)).toBe(0);
    expect(await f.party(f.supplier.id)).toBe(-TK(93_000));
    expect(await f.party(f.customer.id)).toBe(TK(103_000 + 2_000));
    const item = await db.saleItem.findFirstOrThrow({ where: { saleId: result.saleId } });
    expect(Number(item.unitCost)).toBe(TK(470)); // ৳465 + ৳1,000 / 200 bags
    // Direct purchases don't touch the godown average.
    expect(await avgCost(f.cement.id)).toBe(0);

    await cancelSale(f.ownerCtx, result.saleId);
    expect(await f.party(f.supplier.id)).toBe(0);
    expect(await f.party(f.customer.id)).toBe(0);
    expect(await f.account(f.cash.id)).toBe(0);
  });
});

describe("aging", () => {
  it("settles the oldest debits first", async () => {
    await createPurchase(f.ownerCtx, purchaseInput(f));
    await createSale(f.ownerCtx, saleInput(f, { date: addDays(f.today, -75), items: [{ productId: f.cement.id, qty: BAG(10), unitPrice: TK(500) }] }));
    await createSale(f.ownerCtx, saleInput(f, { date: addDays(f.today, -40), items: [{ productId: f.cement.id, qty: BAG(10), unitPrice: TK(500) }] }));
    await createSale(f.ownerCtx, saleInput(f, { date: addDays(f.today, -5), items: [{ productId: f.cement.id, qty: BAG(10), unitPrice: TK(500) }] }));
    await createPayment(f.ownerCtx, {
      date: f.today,
      direction: "IN",
      partyId: f.customer.id,
      accountId: f.cash.id,
      amount: TK(7_000),
      method: "CASH",
      chequeNo: null,
      chequeBank: null,
      chequeDate: null,
      txnRef: null,
      note: null,
    });
    const aging = (await computeAging(db, f.ownerCtx, [f.customer.id])).get(f.customer.id)!;
    expect(aging.balance).toBe(TK(8_000));
    // ৳7,000 paid: the 75-day memo (৳5,000) is cleared, ৳3,000 left on the 40-day one.
    expect(aging.buckets).toEqual([TK(5_000), TK(3_000), 0, 0]);

    await db.party.update({ where: { id: f.customer.id }, data: { creditDays: 30 } });
    const list = await listParties(f.ownerCtx, "CUSTOMER", { q: "", page: 1, pageSize: 20, dir: "asc" });
    expect(list.rows.find((r) => r.id === f.customer.id)?.overdue).toBe(true);
  });
});

describe("tenant isolation", () => {
  it("another business sees none of this business's data", async () => {
    await createPurchase(f.ownerCtx, purchaseInput(f));
    await createSale(f.ownerCtx, saleInput(f));
    const other = await createFixture();
    const list = await listParties(other.ownerCtx, "CUSTOMER", { q: "", page: 1, pageSize: 50, dir: "asc" });
    expect(list.rows.map((r) => r.id)).not.toContain(f.customer.id);
    // Using this business's ids from the other business is refused.
    await expect(createSale(other.ownerCtx, saleInput(f))).rejects.toMatchObject({ code: "notFound" });
    expect(await other.stock(f.cement.id, f.main.id)).toBe(0);
  });
});
