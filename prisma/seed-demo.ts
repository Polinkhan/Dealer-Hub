/**
 * Demo data for previewing the app. It covers every screen and fills every
 * table, including the optional fields and the less common states:
 * cancelled documents, cleared, pending and bounced cheques, inactive
 * records, a second godown, stock transfers and adjustments, returns with
 * refunds, account transfers, owner drawings, salaries with bonus and
 * deductions, and company targets and incentives. The activity is spread
 * over the last six weeks.
 *
 * Everything goes through the real services, so the ledgers are exactly
 * what the app itself would produce. Run after `pnpm db:seed`:
 *
 *   pnpm db:demo
 *
 * Don't run this on the database you use for real business.
 */
import "dotenv/config";
import { createTransfer, cancelTransfer, saveAccount } from "../src/features/accounts/service";
import { cancelExpense, createOwnerTxn, saveExpense } from "../src/features/expenses/service";
import { createIncentive, saveTarget } from "../src/features/incentives/service";
import { saveParty } from "../src/features/parties/service";
import type { PartyInput } from "../src/features/parties/schema";
import { cancelPayment, chequeAction, createPayment } from "../src/features/payments/service";
import { saveProduct } from "../src/features/products/service";
import { createPurchaseReturn } from "../src/features/purchases/returns";
import { createPurchase } from "../src/features/purchases/service";
import { createSaleReturn } from "../src/features/sales/returns";
import { cancelSale, createDirectDelivery, createSale } from "../src/features/sales/service";
import { createUser, getBusinessSettings, saveLookup, setLookupActive, updateBusiness, updateUser } from "../src/features/settings/service";
import { cancelAdvance, giveAdvance, paySalary, saveEmployee } from "../src/features/staff/service";
import { createStockAdjustment, createStockTransfer } from "../src/features/stock/service";
import type { Ctx } from "../src/lib/context";
import { addDays, monthRange, todayInput } from "../src/lib/dates";
import { db } from "../src/lib/db";
import { takaToPaisa as TK } from "../src/lib/money";

const BAG = (n: number) => n * 1000;
const KG = (n: number) => Math.round(n * 1000);

type Method = "CASH" | "BANK_TRANSFER" | "CHEQUE" | "MOBILE_BANKING";

async function main() {
  const owner = await db.user.findFirst({ where: { role: "OWNER" }, orderBy: { createdAt: "asc" } });
  if (!owner) throw new Error("Run `pnpm db:seed` first.");
  if (await db.sale.count({ where: { businessId: owner.businessId } })) {
    console.log("Demo skipped: this business already has sales.");
    return;
  }
  const ctx: Ctx = { businessId: owner.businessId, userId: owner.id, role: "OWNER" };
  const businessId = ctx.businessId;
  const today = todayInput();
  const day = (n: number) => addDays(today, -n);

  const [supplier, warehouse, accounts, areas, products, units, categories, brands, users] = await Promise.all([
    db.party.findFirstOrThrow({ where: { businessId, kind: "SUPPLIER" } }),
    db.warehouse.findFirstOrThrow({ where: { businessId, isDefault: true } }),
    db.account.findMany({ where: { businessId } }),
    db.area.findMany({ where: { businessId }, orderBy: { name: "asc" } }),
    db.product.findMany({ where: { businessId }, orderBy: { name: "asc" } }),
    db.unit.findMany({ where: { businessId } }),
    db.category.findMany({ where: { businessId } }),
    db.brand.findMany({ where: { businessId } }),
    db.user.findMany({ where: { businessId } }),
  ]);
  const cash = accounts.find((a) => a.type === "CASH")!;
  const bank = accounts.find((a) => a.type === "BANK")!;
  const bkash = accounts.find((a) => a.type === "MOBILE")!;
  const opc = products.find((p) => p.sku === "CRN-OPC-50")!;
  const pcc = products.find((p) => p.sku === "CRN-PCC-50")!;
  const unit = (name: string) => units.find((u) => u.name === name)!;
  const category = (name: string) => categories.find((c) => c.name === name)!;
  const crownBrand = brands[0]!;

  const pay = (accountId: string, method: Method, amount: number, extra: { chequeNo?: string; chequeBank?: string; chequeDate?: string; txnRef?: string } = {}) => ({
    amount,
    accountId,
    method,
    chequeNo: extra.chequeNo ?? null,
    chequeBank: extra.chequeBank ?? null,
    chequeDate: extra.chequeDate ?? null,
    txnRef: extra.txnRef ?? null,
  });

  // ── Business profile: fill the fields the print pages show ──────────────
  const settings = await getBusinessSettings(ctx);
  await updateBusiness(ctx, {
    ...settings,
    ownerName: settings.ownerName && settings.ownerName !== "Owner" ? settings.ownerName : "Md. Abdul Khan",
    email: settings.email ?? "info@example.com",
    tradeLicenseNo: settings.tradeLicenseNo ?? "TRAD/DNCC/045812/2024",
    binNo: settings.binNo ?? "004512398-0101",
  });

  // ── Users: phones, a login linked to a salesman, and an inactive login ──
  for (const [i, u] of users.entries()) {
    await updateUser(ctx, { id: u.id, name: u.name, role: u.role, phone: `0170${i + 1}-11${i}22${i}`, isActive: true });
  }
  const staffUser = users.find((u) => u.role === "STAFF");
  const oldUser = await createUser(ctx, { name: "Former Clerk", username: "former.clerk", password: "demo1234", role: "STAFF", phone: "01722-000999" });
  await updateUser(ctx, { id: oldUser.id, name: "Former Clerk", role: "STAFF", phone: "01722-000999", isActive: false });

  // ── Lookups: extra and inactive entries ─────────────────────────────────
  const stationGodown = await saveLookup(ctx, { kind: "warehouse", name: "Station Road Godown", nameBn: "স্টেশন রোড গুদাম", address: "Plot 12, Station Road" });
  await saveLookup(ctx, { kind: "warehouse", id: warehouse.id, name: warehouse.name, nameBn: warehouse.nameBn, address: "Holding 45, Main Road, Bazar", isDefault: true });
  const oldGodown = await saveLookup(ctx, { kind: "warehouse", name: "Old Rented Godown", nameBn: "পুরনো ভাড়া গুদাম", address: "College Para" });
  await setLookupActive(ctx, "warehouse", oldGodown.id, false);

  const bsrm = await saveLookup(ctx, { kind: "brand", name: "BSRM", nameBn: "বিএসআরএম" });
  const oldBrand = await saveLookup(ctx, { kind: "brand", name: "Old Brand", nameBn: "পুরনো ব্র্যান্ড" });
  await setLookupActive(ctx, "brand", oldBrand.id, false);
  const sandCategory = await saveLookup(ctx, { kind: "category", name: "Sand", nameBn: "বালু" });
  const tiles = await saveLookup(ctx, { kind: "category", name: "Tiles", nameBn: "টাইলস" });
  await setLookupActive(ctx, "category", tiles.id, false);
  const cft = await saveLookup(ctx, { kind: "unit", name: "CFT", nameBn: "সিএফটি", shortName: "cft", allowDecimal: true });
  const gallon = await saveLookup(ctx, { kind: "unit", name: "Gallon", nameBn: "গ্যালন", shortName: "gal", allowDecimal: true });
  await setLookupActive(ctx, "unit", gallon.id, false);
  const college = await saveLookup(ctx, { kind: "area", name: "College Para", nameBn: "কলেজ পাড়া" });
  const oldArea = await saveLookup(ctx, { kind: "area", name: "Old Market", nameBn: "পুরাতন বাজার" });
  await setLookupActive(ctx, "area", oldArea.id, false);
  const donation = await saveLookup(ctx, { kind: "expenseCategory", name: "Donation", nameBn: "দান" });
  await setLookupActive(ctx, "expenseCategory", donation.id, false);

  // ── Accounts: opening money, full bank details, more wallets ────────────
  const accountBase = { bankName: null, branch: null, accountNo: null, mobileProvider: null, mobileNo: null };
  await saveAccount(ctx, { ...accountBase, id: cash.id, name: cash.name, nameBn: cash.nameBn, type: "CASH", isDefault: true, isActive: true, openingBalance: TK(50_000), openingDate: day(45) });
  await saveAccount(ctx, { ...accountBase, id: bank.id, name: bank.name, nameBn: bank.nameBn, type: "BANK", bankName: bank.bankName, branch: bank.branch, accountNo: "1102-0145-77812", isDefault: false, isActive: true, openingBalance: TK(200_000), openingDate: day(45) });
  await saveAccount(ctx, { ...accountBase, id: bkash.id, name: bkash.name, nameBn: bkash.nameBn, type: "MOBILE", mobileProvider: bkash.mobileProvider, mobileNo: bkash.mobileNo, isDefault: false, isActive: true, openingBalance: TK(5_000), openingDate: day(45) });
  const dbbl = await saveAccount(ctx, { ...accountBase, name: "DBBL Current", nameBn: "ডাচ-বাংলা চলতি হিসাব", type: "BANK", bankName: "Dutch-Bangla Bank", branch: "Bazar Branch", accountNo: "201-110-0045871", isDefault: false, isActive: true, openingBalance: 0, openingDate: day(45) });
  const nagad = await saveAccount(ctx, { ...accountBase, name: "Nagad", nameBn: "নগদ ওয়ালেট", type: "MOBILE", mobileProvider: "Nagad", mobileNo: "01700-000111", isDefault: false, isActive: true, openingBalance: 0, openingDate: day(45) });
  await saveAccount(ctx, { ...accountBase, name: "Old Petty Cash", nameBn: "পুরনো খুচরা ক্যাশ", type: "CASH", isDefault: false, isActive: false, openingBalance: 0, openingDate: day(45) });

  await createOwnerTxn(ctx, { date: day(44), type: "CAPITAL", accountId: bank.id, amount: TK(1_500_000), note: "Starting capital" });
  await createOwnerTxn(ctx, { date: day(7), type: "DRAWING", accountId: cash.id, amount: TK(25_000), note: "Family expenses" });

  // ── Parties ─────────────────────────────────────────────────────────────
  const partyBase: Omit<PartyInput, "kind" | "name"> = {
    nameBn: null, contactPerson: null, phone: null, altPhone: null, email: null, address: null, areaId: null, nidNo: null, customerType: null,
    creditLimit: 0, creditDays: 0, dealerCode: null, officerName: null, officerPhone: null, securityDeposit: 0, note: null, isActive: true,
    openingBalance: 0, openingDate: day(45),
  };
  await saveParty(ctx, {
    ...partyBase, id: supplier.id, kind: "SUPPLIER", name: supplier.name, nameBn: supplier.nameBn, contactPerson: "Depot In-charge", phone: "09612-000000",
    email: "depot@example.com", address: "Factory Depot, Narayanganj", dealerCode: supplier.dealerCode, officerName: supplier.officerName,
    officerPhone: supplier.officerPhone, securityDeposit: TK(500_000), note: "Main cement company. DO is issued after bank deposit.",
  });
  const steel = await saveParty(ctx, {
    ...partyBase, kind: "SUPPLIER", name: "Sample Steel Mills Ltd", nameBn: "স্যাম্পল স্টিল মিলস লিঃ", contactPerson: "Sales Desk", phone: "01900-000000",
    altPhone: "01900-000001", email: "sales@example.com", address: "Industrial Area, Chattogram", dealerCode: "SSM-114", officerName: "Area Officer",
    officerPhone: "01900-000002", securityDeposit: TK(100_000), note: "Rod supplier, pays 30 days after delivery", openingBalance: TK(-40_000),
  });
  const sandSupplier = await saveParty(ctx, {
    ...partyBase, kind: "BOTH", name: "Hossain Sand & Stone", nameBn: "হোসেন বালু ও পাথর", contactPerson: "Hossain", phone: "01555-000333",
    address: "Ghat Road", areaId: areas[0]?.id ?? null, customerType: "OTHER", creditLimit: TK(100_000), creditDays: 15, dealerCode: "HSS-01",
    note: "Sells us sand and buys cement from us",
  });

  // Products
  const kg = unit("Kg");
  const rod = await saveProduct(ctx, {
    name: "MS Rod 12 mm", nameBn: "এমএস রড ১২ মিমি", sku: "ROD-12", categoryId: category("Rod").id, brandId: null, supplierId: steel.id,
    unitId: kg.id, purchasePrice: TK(92), salePrice: TK(98), lowStockLevel: KG(500), isActive: true,
  });
  const rod10 = await saveProduct(ctx, {
    name: "BSRM Xtreme Rod 10 mm", nameBn: "বিএসআরএম এক্সট্রিম রড ১০ মিমি", sku: "BSRM-10", categoryId: category("Rod").id, brandId: bsrm.id,
    supplierId: steel.id, unitId: kg.id, purchasePrice: TK(95), salePrice: TK(102), lowStockLevel: KG(2_000), isActive: true,
  });
  const sand = await saveProduct(ctx, {
    name: "Sylhet Sand", nameBn: "সিলেট বালু", sku: "SAND-SYL", categoryId: sandCategory.id, brandId: null, supplierId: sandSupplier.id,
    unitId: cft.id, purchasePrice: TK(45), salePrice: TK(55), lowStockLevel: KG(300), isActive: true,
  });
  await saveProduct(ctx, {
    name: "Crown Cement 40 kg (discontinued)", nameBn: "ক্রাউন সিমেন্ট ৪০ কেজি (বন্ধ)", sku: "CRN-PCC-40", categoryId: category("Cement").id,
    brandId: crownBrand.id, supplierId: supplier.id, unitId: unit("Bag").id, purchasePrice: TK(380), salePrice: TK(420), lowStockLevel: 0, isActive: false,
  });

  // Customers
  const customerData = [
    { name: "Rahman Hardware", nameBn: "রহমান হার্ডওয়্যার", type: "RETAILER", limit: 300_000, days: 30, opening: 25_000, contact: "Mizanur Rahman", email: "rahman.hw@example.com", nid: "1987654321001", note: "Pays every Thursday" },
    { name: "Karim Construction", nameBn: "করিম কনস্ট্রাকশন", type: "CONTRACTOR", limit: 800_000, days: 45, opening: 0, contact: "Engr. Karim", email: "karim.const@example.com", nid: "1990123456002", note: "Building project on Station Road" },
    { name: "Selina Begum", nameBn: "সেলিনা বেগম", type: "END_USER", limit: 0, days: 0, opening: 0, contact: null, email: null, nid: "1985000111003", note: "Building her own house" },
    { name: "Molla Traders", nameBn: "মোল্লা ট্রেডার্স", type: "SUB_DEALER", limit: 500_000, days: 30, opening: 60_000, contact: "Jalal Molla", email: "molla.traders@example.com", nid: null, note: "Sub-dealer in the north area" },
    { name: "Nur Enterprise", nameBn: "নূর এন্টারপ্রাইজ", type: "RETAILER", limit: 200_000, days: 15, opening: 0, contact: "Nurul Islam", email: null, nid: null, note: null },
  ] as const;
  const customers: string[] = [];
  for (const [i, c] of customerData.entries()) {
    const area = areas[i % areas.length];
    const { id } = await saveParty(ctx, {
      ...partyBase, kind: "CUSTOMER", name: c.name, nameBn: c.nameBn, contactPerson: c.contact, phone: `0171${i}-55${i}${i}${i}${i}`,
      altPhone: i % 2 === 0 ? `0181${i}-66${i}${i}${i}${i}` : null, email: c.email, address: `Shop ${i + 3}, ${area?.name ?? "Bazar"}`,
      areaId: area?.id ?? null, nidNo: c.nid, customerType: c.type, creditLimit: TK(c.limit), creditDays: c.days, note: c.note,
      openingBalance: TK(c.opening),
    });
    customers.push(id);
  }
  await saveParty(ctx, {
    ...partyBase, kind: "CUSTOMER", name: "Closed Shop Traders", nameBn: "বন্ধ দোকান ট্রেডার্স", phone: "01799-000000", areaId: college.id,
    customerType: "RETAILER", note: "Shop closed, account kept for history", isActive: false,
  });

  // ── Staff (before sales, so memos can name a salesman) ─────────────────
  const manager = await saveEmployee(ctx, { name: "Abdul Karim", nameBn: "আব্দুল করিম", designation: "Manager", phone: "01711-000111", address: "North Para", nidNo: "1980111222333", joinDate: day(400), monthlySalary: TK(18_000), userId: null, isActive: true });
  const salesman = await saveEmployee(ctx, { name: "Shahin Alam", nameBn: "শাহিন আলম", designation: "Salesman", phone: "01611-000333", address: "Bazar", nidNo: "1995444555666", joinDate: day(200), monthlySalary: TK(14_000), userId: staffUser?.id ?? null, isActive: true });
  const labour = await saveEmployee(ctx, { name: "Rafiq Mia", nameBn: "রফিক মিয়া", designation: "Labour", phone: "01811-000222", address: null, nidNo: null, joinDate: day(60), monthlySalary: TK(10_000), userId: null, isActive: true });
  await saveEmployee(ctx, { name: "Jamal Uddin", nameBn: "জামাল উদ্দিন", designation: "Driver", phone: "01911-000444", address: "Station Road", nidNo: null, joinDate: day(500), monthlySalary: TK(12_000), userId: null, isActive: false });

  // ── Purchases ───────────────────────────────────────────────────────────
  const purchase = (d: number, items: Array<[string, number, number]>, doNo: string, paid: number, extra: { discount?: number; driver?: [string, string]; invoice?: string; note?: string } = {}) =>
    createPurchase(ctx, {
      date: day(d), supplierId: supplier.id, warehouseId: warehouse.id, supplierInvoiceNo: extra.invoice ?? null, doNo, vehicleNo: "DHA-T-11-" + doNo.slice(-4),
      driverName: extra.driver?.[0] ?? null, driverPhone: extra.driver?.[1] ?? null, items: items.map(([productId, qty, price]) => ({ productId, qty, unitPrice: TK(price) })),
      discount: TK(extra.discount ?? 0), transportCost: TK(6_000), labourCost: TK(2_000), costAccountId: cash.id, note: extra.note ?? null,
      payment: paid ? pay(bank.id, "BANK_TRANSFER", TK(paid), { txnRef: `BT-${doNo}` }) : null,
    });
  const firstPurchase = await purchase(42, [[pcc.id, BAG(800), 470], [opc.id, BAG(300), 490]], "DO-24011", 500_000, { discount: 5_000, driver: ["Kamal", "01733-000555"], invoice: "CCP-INV-1101", note: "First lot of the season" });
  await purchase(28, [[pcc.id, BAG(600), 472]], "DO-24188", 250_000, { driver: ["Babul", "01733-000666"] });
  await purchase(10, [[pcc.id, BAG(500), 475], [opc.id, BAG(200), 492]], "DO-24390", 0, { invoice: "CCP-INV-1188" });
  await createPurchase(ctx, {
    date: day(35), supplierId: steel.id, warehouseId: warehouse.id, supplierInvoiceNo: "SSM-7781", doNo: null, vehicleNo: "CTG-T-13-2290", driverName: "Selim",
    driverPhone: "01822-000777", items: [{ productId: rod.id, qty: KG(3_000), unitPrice: TK(92) }, { productId: rod10.id, qty: KG(1_500), unitPrice: TK(95) }],
    discount: TK(2_500), transportCost: TK(4_000), labourCost: TK(1_500), costAccountId: cash.id, note: "Rods for the monsoon stock",
    payment: pay(dbbl.id, "CHEQUE", TK(276_000), { chequeNo: "0098712", chequeBank: "Dutch-Bangla Bank", chequeDate: day(33) }),
  });
  await createPurchase(ctx, {
    date: day(30), supplierId: sandSupplier.id, warehouseId: stationGodown.id, supplierInvoiceNo: null, doNo: null, vehicleNo: null, driverName: null, driverPhone: null,
    items: [{ productId: sand.id, qty: KG(1_200), unitPrice: TK(45) }], discount: 0, transportCost: 0, labourCost: TK(1_000), costAccountId: cash.id, note: null,
    payment: pay(cash.id, "CASH", TK(30_000)),
  });

  // Return 10 torn OPC bags from the first lot; the company refunds by bank.
  await createPurchaseReturn(ctx, {
    date: day(39), purchaseId: firstPurchase.id, supplierId: supplier.id, warehouseId: warehouse.id,
    items: [{ productId: opc.id, qty: BAG(10), unitPrice: TK(490) }], note: "Torn bags in the lot", refund: pay(bank.id, "BANK_TRANSFER", TK(4_900), { txnRef: "RF-24011" }),
  });

  // ── Stock: opening, transfer, damage, count correction ──────────────────
  await createStockAdjustment(ctx, { date: day(45), warehouseId: warehouse.id, type: "OPENING", reason: "Stock in hand when we started using the app", items: [{ productId: rod10.id, qty: KG(800), unitCost: TK(93) }] });
  await createStockTransfer(ctx, { date: day(27), fromWarehouseId: warehouse.id, toWarehouseId: stationGodown.id, items: [{ productId: pcc.id, qty: BAG(150) }, { productId: opc.id, qty: BAG(50) }], note: "Stock for the Station Road site" });
  await createStockAdjustment(ctx, { date: day(24), warehouseId: warehouse.id, type: "DAMAGE", reason: "Rain water in the godown", items: [{ productId: pcc.id, qty: BAG(4), unitCost: 0 }] });
  await createStockAdjustment(ctx, { date: day(11), warehouseId: warehouse.id, type: "ADJUSTMENT", reason: "Monthly count", items: [{ productId: opc.id, qty: -BAG(2), unitCost: 0 }, { productId: rod.id, qty: KG(12.5), unitCost: 0 }] });

  // ── Sales ───────────────────────────────────────────────────────────────
  type SaleOpts = {
    customer: number | null; account?: string; method?: Method; transport?: number; labour?: number; discount?: number; godown?: string;
    salesman?: string; delivery?: [string, string, string, string]; note?: string; walkIn?: [string, string]; cheque?: { no: string; bank: string; date: string };
  };
  const sale = (d: number, items: Array<[string, number, number]>, paid: number, o: SaleOpts) =>
    createSale(ctx, {
      date: day(d), customerId: o.customer === null ? null : customers[o.customer], walkInName: o.customer === null ? (o.walkIn?.[0] ?? "Walk-in buyer") : null,
      walkInPhone: o.customer === null ? (o.walkIn?.[1] ?? null) : null, warehouseId: o.godown ?? warehouse.id, salesmanId: o.salesman ?? null,
      items: items.map(([productId, qty, price]) => ({ productId, qty, unitPrice: TK(price) })), discount: TK(o.discount ?? 0), transportCharge: TK(o.transport ?? 0),
      labourCharge: TK(o.labour ?? 0), deliveryAddress: o.delivery?.[0] ?? null, vehicleNo: o.delivery?.[1] ?? null, driverName: o.delivery?.[2] ?? null,
      driverPhone: o.delivery?.[3] ?? null, note: o.note ?? null, overrideCreditLimit: true,
      payment: paid ? pay(o.account ?? cash.id, o.method ?? "CASH", TK(paid), o.cheque ? { chequeNo: o.cheque.no, chequeBank: o.cheque.bank, chequeDate: o.cheque.date } : o.method === "MOBILE_BANKING" ? { txnRef: `BK${d}X7Q${d * 3}` } : {}) : null,
    });
  const site = (addr: string): [string, string, string, string] => [addr, "DHA-T-14-8812", "Jamal", "01911-000444"];

  await sale(40, [[pcc.id, BAG(150), 520]], 30_000, { customer: 0, salesman: salesman.id, labour: 1_500, note: "Delivered by our van" });
  await sale(38, [[pcc.id, BAG(300), 515], [opc.id, BAG(100), 540]], 100_000, { customer: 1, account: bank.id, method: "BANK_TRANSFER", transport: 3_000, labour: 2_000, discount: 1_500, salesman: salesman.id, delivery: site("Project site, Station Road") });
  await sale(36, [[pcc.id, BAG(20), 530]], 10_600, { customer: null, walkIn: ["Mr. Habib", "01555-123456"] });
  await sale(33, [[pcc.id, BAG(250), 510], [rod.id, KG(400), 98]], 50_000, { customer: 3, salesman: manager.id, discount: 2_000 });
  await sale(30, [[opc.id, BAG(60), 545]], 32_700, { customer: 2, account: bkash.id, method: "MOBILE_BANKING", delivery: site("House 7, North Para") });
  await sale(26, [[pcc.id, BAG(80), 520]], 0, { customer: 4 });
  await sale(25, [[pcc.id, BAG(60), 525], [opc.id, BAG(20), 548]], 0, { customer: 1, godown: stationGodown.id, salesman: salesman.id, delivery: site("Project site, Station Road") });
  await sale(22, [[pcc.id, BAG(120), 520], [rod.id, KG(250), 98]], 40_000, { customer: 0, salesman: salesman.id });
  const bigSale = await sale(18, [[pcc.id, BAG(400), 512]], 150_000, { customer: 1, account: bank.id, method: "CHEQUE", transport: 4_000, delivery: site("Project site, Station Road"), cheque: { no: "5521870", bank: "Sample Bank", date: day(15) } });
  await sale(17, [[sand.id, KG(300), 55]], 17_100, { customer: null, godown: stationGodown.id, walkIn: ["Site supervisor", "01666-777888"], labour: 600 });
  await sale(14, [[opc.id, BAG(120), 538]], 0, { customer: 3, salesman: manager.id });
  await sale(9, [[pcc.id, BAG(15), 530]], 7_950, { customer: null });
  await sale(6, [[pcc.id, BAG(100), 522]], 20_000, { customer: 0, account: nagad.id, method: "MOBILE_BANKING" });
  await sale(4, [[rod10.id, KG(600), 102]], 30_000, { customer: 1, salesman: salesman.id, delivery: site("Project site, Station Road"), transport: 1_500 });
  await sale(3, [[pcc.id, BAG(60), 520], [opc.id, BAG(30), 545]], 15_000, { customer: 4, account: bkash.id, method: "MOBILE_BANKING" });
  await sale(1, [[rod.id, KG(120.5), 99]], 11_929.5, { customer: 2 });
  await sale(0, [[pcc.id, BAG(200), 515]], 50_000, { customer: 1, salesman: salesman.id });

  // A memo entered by mistake and cancelled.
  const wrong = await sale(5, [[opc.id, BAG(10), 545]], 5_450, { customer: 4, note: "Entered twice by mistake" });
  await cancelSale(ctx, wrong.id);

  // Sand buyer (the party that is both customer and supplier).
  await createSale(ctx, {
    date: day(8), customerId: sandSupplier.id, walkInName: null, walkInPhone: null, warehouseId: warehouse.id, salesmanId: null,
    items: [{ productId: pcc.id, qty: BAG(30), unitPrice: TK(520) }], discount: 0, transportCharge: 0, labourCharge: 0, deliveryAddress: null,
    vehicleNo: null, driverName: null, driverPhone: null, note: "Adjusted against the sand bill", payment: null, overrideCreditLimit: true,
  });

  // A direct delivery: factory truck straight to the contractor's site.
  await createDirectDelivery(ctx, {
    date: day(12), supplierId: supplier.id, customerId: customers[1]!, salesmanId: salesman.id, doNo: "DO-24301", supplierInvoiceNo: "CCP-INV-1170",
    items: [{ productId: pcc.id, qty: BAG(500), buyPrice: TK(468), sellPrice: TK(505) }], discount: TK(2_500), transportCharge: TK(5_000), labourCharge: 0,
    transportCost: TK(3_500), labourCost: TK(1_000), costAccountId: cash.id, deliveryAddress: "Project site, Station Road", vehicleNo: "DHA-T-14-8812",
    driverName: "Factory driver", driverPhone: "01700-888999", note: "Straight from the factory", overrideCreditLimit: true,
    payment: pay(bank.id, "BANK_TRANSFER", TK(100_000), { txnRef: "BT-DD-24301" }),
  });

  // Returns: torn bags against a memo, and a refund in cash.
  await createSaleReturn(ctx, {
    date: day(16), saleId: bigSale.id, customerId: null, warehouseId: warehouse.id,
    items: [{ productId: pcc.id, qty: BAG(5), unitPrice: TK(512) }], note: "Torn bags", refund: null,
  });
  await createSaleReturn(ctx, {
    date: day(2), saleId: null, customerId: customers[2]!, warehouseId: warehouse.id,
    items: [{ productId: rod.id, qty: KG(20), unitPrice: TK(99) }], note: "Extra rod not needed", refund: pay(cash.id, "CASH", TK(1_980)),
  });

  // ── Collections and payments, with every cheque state ───────────────────
  const payment = (d: number, direction: "IN" | "OUT", partyId: string, accountId: string, amount: number, method: Method, extra: { chequeNo?: string; chequeBank?: string; chequeDate?: string; txnRef?: string; note?: string } = {}) =>
    createPayment(ctx, {
      date: day(d), direction, partyId, accountId, amount: TK(amount), method, chequeNo: extra.chequeNo ?? null, chequeBank: extra.chequeBank ?? null,
      chequeDate: extra.chequeDate ?? null, txnRef: extra.txnRef ?? null, note: extra.note ?? null,
    });
  await payment(20, "IN", customers[0]!, cash.id, 40_000, "CASH", { note: "Weekly collection" });
  await payment(19, "IN", customers[4]!, bkash.id, 15_000, "MOBILE_BANKING", { txnRef: "BK8Z2Q1M0P" });
  await payment(2, "IN", customers[3]!, bank.id, 100_000, "CHEQUE", { chequeNo: "4471023", chequeBank: "Sample Bank", chequeDate: addDays(today, 2) });
  const cleared = await payment(13, "IN", customers[1]!, dbbl.id, 200_000, "CHEQUE", { chequeNo: "7720145", chequeBank: "City Bank", chequeDate: day(11) });
  await chequeAction(ctx, { id: cleared.id, action: "CLEAR", date: day(10) });
  const bounced = await payment(21, "IN", customers[3]!, bank.id, 50_000, "CHEQUE", { chequeNo: "4470999", chequeBank: "Sample Bank", chequeDate: day(19), note: "Bounced: insufficient funds" });
  await chequeAction(ctx, { id: bounced.id, action: "BOUNCE", date: day(18) });
  const cancelled = await payment(15, "IN", customers[0]!, cash.id, 5_000, "CASH", { note: "Wrong customer" });
  await cancelPayment(ctx, cancelled.id);
  await payment(5, "OUT", supplier.id, bank.id, 300_000, "BANK_TRANSFER", { txnRef: "TRX-88213", note: "Deposit to company account" });
  await payment(3, "OUT", steel.id, dbbl.id, 80_000, "CHEQUE", { chequeNo: "0098790", chequeBank: "Dutch-Bangla Bank", chequeDate: addDays(today, 5), note: "Post-dated cheque for rod bill" });
  await payment(6, "OUT", sandSupplier.id, cash.id, 20_000, "CASH");

  // ── Moving money between accounts ───────────────────────────────────────
  await createTransfer(ctx, { date: day(29), fromAccountId: cash.id, toAccountId: bank.id, amount: TK(100_000), note: "Cash deposited at the bank" });
  await createTransfer(ctx, { date: day(16), fromAccountId: bank.id, toAccountId: dbbl.id, amount: TK(150_000), note: "Funds for supplier cheques" });
  await createTransfer(ctx, { date: day(9), fromAccountId: bkash.id, toAccountId: cash.id, amount: TK(20_000), note: "bKash cash out" });
  const wrongTransfer = await createTransfer(ctx, { date: day(8), fromAccountId: cash.id, toAccountId: nagad.id, amount: TK(5_000), note: "Wrong account" });
  await cancelTransfer(ctx, wrongTransfer.id);

  // ── Running costs ───────────────────────────────────────────────────────
  const categoriesByName = new Map((await db.expenseCategory.findMany({ where: { businessId } })).map((c) => [c.name, c.id]));
  const expense = (d: number, cat: string, amount: number, paidTo: string | null, accountId = cash.id, note: string | null = null) =>
    saveExpense(ctx, { date: day(d), categoryId: categoriesByName.get(cat)!, accountId, amount: TK(amount), paidTo, note });
  await expense(40, "Rent", 15_000, "Godown owner", bank.id, "Main godown rent");
  await expense(39, "Rent", 8_000, "Station Road landlord", bank.id);
  await expense(25, "Electricity", 2_300, "PDB", bkash.id);
  await expense(23, "Mobile and Internet", 1_100, "ISP", bkash.id);
  await expense(18, "Labour", 4_500, "Loading team");
  await expense(15, "Maintenance", 3_200, "Mechanic", cash.id, "Van tyre change");
  await expense(8, "Entertainment", 1_200, null);
  await expense(4, "Transport", 3_500, null);
  await expense(2, "Others", 650, null, cash.id, "Stationery");
  const wrongExpense = await expense(1, "Transport", 900, null, cash.id, "Entered twice");
  await cancelExpense(ctx, wrongExpense.id);

  // ── Salaries and advances ───────────────────────────────────────────────
  await giveAdvance(ctx, { employeeId: labour.id, date: day(20), amount: TK(3_000), accountId: cash.id, note: "Eid" });
  await giveAdvance(ctx, { employeeId: salesman.id, date: day(6), amount: TK(2_000), accountId: bkash.id, note: "Medical" });
  const wrongAdvance = await giveAdvance(ctx, { employeeId: manager.id, date: day(5), amount: TK(1_000), accountId: cash.id, note: "Entered by mistake" });
  await cancelAdvance(ctx, wrongAdvance.id);
  const lastMonth = monthRange(addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7));
  const salaries: Array<[typeof manager, number, number, number, number, string | null]> = [
    [manager, 18_000, 2_000, 0, 0, "Bonus for meeting the target"],
    [salesman, 14_000, 1_000, 500, 0, "Deduction: two days absent"],
    [labour, 10_000, 0, 0, 2_000, null],
  ];
  for (const [e, basic, bonus, deduction, advance, note] of salaries) {
    await paySalary(ctx, {
      employeeId: e.id, month: lastMonth.from.slice(0, 7), date: addDays(lastMonth.to, 1), basic: TK(basic), bonus: TK(bonus), deduction: TK(deduction),
      advanceDeducted: TK(advance), accountId: e === manager ? bank.id : cash.id, note,
    });
  }

  // ── Company targets and incentives ──────────────────────────────────────
  const month = monthRange(today.slice(0, 7));
  await saveTarget(ctx, { supplierId: supplier.id, title: "This month's target", periodStart: month.from, periodEnd: month.to, metric: "QUANTITY", targetValue: BAG(2_000), productId: null, categoryId: null, rewardNote: "৳5 per bag on the whole month if achieved" });
  await saveTarget(ctx, { supplierId: supplier.id, title: "OPC push", periodStart: month.from, periodEnd: month.to, metric: "QUANTITY", targetValue: BAG(400), productId: opc.id, categoryId: null, rewardNote: "Free tour for two" });
  const lastTarget = await saveTarget(ctx, { supplierId: supplier.id, title: "Last month's cement target", periodStart: lastMonth.from, periodEnd: lastMonth.to, metric: "AMOUNT", targetValue: TK(800_000), productId: null, categoryId: category("Cement").id, rewardNote: "1% of purchases" });
  await saveTarget(ctx, { supplierId: steel.id, title: "Rod quarter target", periodStart: day(40), periodEnd: addDays(today, 50), metric: "QUANTITY", targetValue: KG(10_000), productId: null, categoryId: category("Rod").id, rewardNote: null });
  await createIncentive(ctx, { supplierId: supplier.id, date: day(15), type: "COMMISSION", periodLabel: "Last month", amount: TK(12_000), settlement: "LEDGER_CREDIT", accountId: null, targetId: null, note: "Per-bag commission" });
  await createIncentive(ctx, { supplierId: supplier.id, date: day(3), type: "TARGET_BONUS", periodLabel: lastMonth.from.slice(0, 7), amount: TK(8_000), settlement: "MONEY_RECEIVED", accountId: bank.id, targetId: lastTarget.id, note: "Target achieved" });
  await createIncentive(ctx, { supplierId: steel.id, date: day(9), type: "OTHER", periodLabel: null, amount: TK(2_500), settlement: "LEDGER_CREDIT", accountId: null, targetId: null, note: "Dealer meeting gift" });

  console.log("Demo data added for every screen.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
