/**
 * Seed one business with master data. Idempotent: does nothing when a
 * business already exists. Run with `pnpm db:seed` (or `pnpm db:reset`).
 *
 * Demo activity (purchases, sales, payments) is created through the real
 * services in prisma/seed-demo.ts so all ledgers stay consistent.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { takaToPaisa } from "../src/lib/money";

async function main() {
  if (await db.business.findFirst()) {
    console.log("Seed skipped: a business already exists.");
    return;
  }

  const business = await db.business.create({
    data: {
      name: "Khan Enterprise",
      nameBn: "খান এন্টারপ্রাইজ",
      ownerName: "Owner",
      phone: "01700-000000",
      address: "Main Road, Bazar, Bangladesh",
      addressBn: "মেইন রোড, বাজার, বাংলাদেশ",
      memoFooter: "Goods once sold are not returnable without the memo. Thank you for your business.",
      memoFooterBn: "মেমো ছাড়া বিক্রিত পণ্য ফেরত নেওয়া হয় না। আপনার সহযোগিতার জন্য ধন্যবাদ।",
    },
  });
  const businessId = business.id;

  const hash = (p: string) => bcrypt.hash(p, 10);
  await db.user.createMany({
    data: [
      { businessId, name: "Owner", username: "owner", passwordHash: await hash("owner123"), role: "OWNER" },
      { businessId, name: "Manager", username: "manager", passwordHash: await hash("manager123"), role: "MANAGER" },
      { businessId, name: "Staff", username: "staff", passwordHash: await hash("staff123"), role: "STAFF" },
    ],
  });

  const [bag] = await Promise.all([
    db.unit.create({ data: { businessId, name: "Bag", nameBn: "ব্যাগ", shortName: "bag" } }),
    db.unit.create({ data: { businessId, name: "Kg", nameBn: "কেজি", shortName: "kg", allowDecimal: true } }),
    db.unit.create({ data: { businessId, name: "Ton", nameBn: "টন", shortName: "ton", allowDecimal: true } }),
    db.unit.create({ data: { businessId, name: "Piece", nameBn: "পিস", shortName: "pcs" } }),
    db.unit.create({ data: { businessId, name: "Feet", nameBn: "ফুট", shortName: "ft", allowDecimal: true } }),
  ]);

  const [cement] = await Promise.all([
    db.category.create({ data: { businessId, name: "Cement", nameBn: "সিমেন্ট" } }),
    db.category.create({ data: { businessId, name: "Rod", nameBn: "রড" } }),
    db.category.create({ data: { businessId, name: "Others", nameBn: "অন্যান্য" } }),
  ]);
  const brand = await db.brand.create({ data: { businessId, name: "Crown Cement", nameBn: "ক্রাউন সিমেন্ট" } });

  const supplier = await db.party.create({
    data: {
      businessId,
      kind: "SUPPLIER",
      code: "S-0001",
      name: "Crown Cement PLC",
      nameBn: "ক্রাউন সিমেন্ট পিএলসি",
      dealerCode: "DLR-0000",
      officerName: "Territory Officer",
      officerPhone: "01800-000000",
    },
  });
  await db.counter.create({ data: { businessId, key: "PARTY_SUPPLIER", year: 0, value: 1 } });

  await db.product.createMany({
    data: [
      {
        businessId,
        name: "Crown Portland Composite Cement (50 kg)",
        nameBn: "ক্রাউন পোর্টল্যান্ড কম্পোজিট সিমেন্ট (৫০ কেজি)",
        sku: "CRN-PCC-50",
        categoryId: cement.id,
        brandId: brand.id,
        supplierId: supplier.id,
        unitId: bag.id,
        purchasePrice: takaToPaisa(470),
        salePrice: takaToPaisa(520),
        lowStockLevel: 50_000,
      },
      {
        businessId,
        name: "Crown Ordinary Portland Cement (50 kg)",
        nameBn: "ক্রাউন অর্ডিনারি পোর্টল্যান্ড সিমেন্ট (৫০ কেজি)",
        sku: "CRN-OPC-50",
        categoryId: cement.id,
        brandId: brand.id,
        supplierId: supplier.id,
        unitId: bag.id,
        purchasePrice: takaToPaisa(490),
        salePrice: takaToPaisa(545),
        lowStockLevel: 30_000,
      },
    ],
  });

  await db.warehouse.createMany({
    data: [
      { businessId, name: "Main Godown", nameBn: "প্রধান গুদাম", isDefault: true },
      { businessId, name: "Direct Delivery", nameBn: "সরাসরি ডেলিভারি", isVirtual: true },
    ],
  });

  await db.account.createMany({
    data: [
      { businessId, name: "Cash", nameBn: "নগদ ক্যাশ", type: "CASH", isDefault: true },
      { businessId, name: "Bank Account", nameBn: "ব্যাংক হিসাব", type: "BANK", bankName: "Sample Bank PLC", branch: "Main Branch" },
      { businessId, name: "bKash", nameBn: "বিকাশ", type: "MOBILE", mobileProvider: "bKash", mobileNo: "01700-000000" },
    ],
  });

  await db.area.createMany({
    data: [
      { businessId, name: "Bazar", nameBn: "বাজার" },
      { businessId, name: "North Para", nameBn: "উত্তর পাড়া" },
      { businessId, name: "Station Road", nameBn: "স্টেশন রোড" },
    ],
  });

  const expenseCategories: Array<[string, string]> = [
    ["Rent", "ভাড়া"],
    ["Transport", "পরিবহন"],
    ["Labour", "শ্রমিক"],
    ["Electricity", "বিদ্যুৎ"],
    ["Entertainment", "আপ্যায়ন"],
    ["Mobile and Internet", "মোবাইল ও ইন্টারনেট"],
    ["Maintenance", "রক্ষণাবেক্ষণ"],
    ["Others", "অন্যান্য"],
  ];
  await db.expenseCategory.createMany({
    data: expenseCategories.map(([name, nameBn]) => ({ businessId, name, nameBn })),
  });

  console.log("Seeded business, users (owner/manager/staff), units, products, godowns, accounts.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
