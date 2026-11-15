# Dealership Management System ("Dealer Hub") — Implementation Plan

This plan is written to be executed by a coding model that has not seen the conversation. Everything it needs is here. Where a library API is stated, verify it against the installed version's docs before relying on it: nothing below has been run yet.

---

## 1. Context

**Who and why.** The owner of "Khan Enterprise" recently became a dealer of Crown Cement in Bangladesh. He needs one system to manage customers, the supplier company, inventory, staff, balances, memos and reports. Today this is typically done in a paper khata.

**Hard requirements from the user.**
- Next.js for frontend and backend, SQLite database, Prisma ORM, Tailwind + shadcn/ui, simple modern UI with slight animation.
- Developer-friendly, reusable code.
- **Generic**: must not be cement-specific. Any product, any unit, any number of supplier companies. Cement appears only in seed data.
- **SaaS later, not now**: no signup or billing, but the database is tenant-ready. Every record carries `businessId`; exactly one business exists in v1.
- UI in **English and Bangla**, switchable, including printed memos.
- **Login with roles**: Owner, Manager, Staff.
- **Full system in one go** (all modules below), not a reduced first phase.

**Starting state.** `/home/polin-khan/Desktop/Khan Enterprise` is an empty folder, not a git repo. Node v24.14.1, npm 11.11.0, pnpm 10.33.2 are installed. Use pnpm.

---

## 2. Domain research: how a Bangladeshi dealership runs

Web research returned little cement-specific detail, because company dealer agreements are not published. The model combines what was found with common trade practice. Items marked **(assumed)** are trade practice not confirmed by a source; build them as described, and keep them easy to change.

### 2.1 What research confirmed
- Dealerships move large volume on thin margins and **almost everything sells on credit**. A forgotten due of ৳50,000 can erase a month's profit. A paper khata is the usual, risky, record. Source: hisabplus.com dealership article.
- Local dealership software centres on: per-customer credit ledger with **credit limit, current due, payment history**; due aging and overdue alerts; partial and advance payments; customer and supplier ledgers; delivery challan; A4 and POS bill printing; low-stock alerts; commission and incentive calculation by product, volume or target; multi-godown stock.
- Cement price chain (Daily Star): factory gate about ৳460–480 per bag, dealer level ৳500–520, retail ৳520–550. So dealer margin is small per bag, and profit reporting must be exact.
- Companies drive dealers with **credit and slab-based incentives**; one older study describes per-volume rewards (for example one reward per 5,000 bags in a month).
- General dealership commission is quoted at 2–10% depending on category (hishabee.io).
- Local terms in use: **khata** (ledger book), **godown** (warehouse), **baki** (due), **memo / cash memo** (invoice), **challan** (delivery note), **DO** (delivery order).

### 2.2 Business flow the system models
1. **Buying from the company.** The dealer pays the company, usually by bank deposit and often in advance. The company issues a DO or invoice and sends goods by truck. The dealer has a running account with the company: sometimes in advance, sometimes payable. **(assumed)** A security deposit may be held by the company.
2. **Landed cost.** Truck fare and unloading labour paid by the dealer add to the cost of the goods.
3. **Direct delivery (assumed).** For bulk orders the truck goes from factory to the customer's site and never enters the godown.
4. **Selling.** Customers are retailers, contractors, end users (house owners) and sub-dealers. Most sales are on credit, with part payment at sale time. Walk-in cash customers also exist.
5. **Documents.** Cash memo / invoice, delivery challan (no prices), money receipt, customer statement.
6. **Charges on a memo.** Transport and labour may be charged to the customer.
7. **Collections.** Cash, bank transfer, cheque (may be post-dated, may bounce), bKash / Nagad / Rocket.
8. **Company incentives.** Commission per unit and target bonuses (monthly, quarterly, yearly). Usually credited to the dealer's account with the company, sometimes paid out.
9. **Running costs.** Shop and godown rent, transport, labour, utilities, entertainment, staff salary and advances.
10. **Owner.** Capital put in and drawings taken out.

### 2.3 Sources
- https://hisabplus.com/Blog/dealership-management-software-bangladesh
- https://www.hishabee.io/blog/dealership-business-accounting-rules-bangla
- https://www.bdstall.com/details/distribution-wholesale-management-erp-software-169576/
- https://www.prismerp.net/solutions/prismerp-sme
- https://www.slideshare.net/slideshow/bangladesh-cement-industry-market-outlook-2026-trends-challenges-strategic-insights/287370619
- https://www.lawyersnjurists.com/article/distribution-channel-of-king-brand-cement/
- https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sqlite

---

## 3. Stack and setup

### 3.1 Packages
| Purpose | Package |
|---|---|
| Framework | `next` (latest stable, App Router, TypeScript, `src/` dir, alias `@/*`), `react`, `react-dom` |
| DB | `prisma` (dev), `@prisma/client`, `@prisma/adapter-better-sqlite3`, `better-sqlite3`, `@types/better-sqlite3` (dev), `dotenv`, `tsx` (dev, for seed) |
| UI | Tailwind v4, shadcn/ui (`pnpm dlx shadcn@latest init`), `lucide-react`, `sonner`, `next-themes`, `motion` |
| Forms | `react-hook-form`, `@hookform/resolvers`, `zod` |
| Tables, charts | `@tanstack/react-table`, shadcn `chart` (Recharts) |
| i18n | `next-intl` |
| Auth | `bcryptjs`, `jose`, `server-only` |
| Dates | `date-fns` |
| Tests | `vitest` |

### 3.2 Scaffold steps
1. `create-next-app` derives the package name from the folder, and "Khan Enterprise" (space, capitals) is not a valid npm name. Scaffold into a subfolder `dealer-hub`, then move every file including dotfiles up into the project root and delete the subfolder. Package name: `dealer-hub`.
2. pnpm 10 blocks native build scripts by default. Allow them for `better-sqlite3`, `prisma`, `@prisma/engines` (`pnpm.onlyBuiltDependencies` in `package.json`, or `pnpm approve-builds`).
3. `git init` and a `.gitignore` that excludes `node_modules`, `.next`, `.env`, `prisma/*.db*`, `src/generated`.
4. shadcn components to add: button, input, label, textarea, select, checkbox, switch, radio-group, form, dialog, alert-dialog, sheet, dropdown-menu, popover, command, calendar, table, tabs, card, badge, separator, skeleton, tooltip, avatar, scroll-area, sidebar, breadcrumb, pagination, chart, sonner.

### 3.3 Version notes to verify at install time
- **Prisma 7 style** (the docs showed a Prisma 8 banner; follow the SQLite quickstart of whichever major installs):
  - `generator client { provider = "prisma-client"; output = "../src/generated/prisma" }`. Import the client from `@/generated/prisma/client`, not from `@prisma/client`.
  - The connection URL lives in `prisma.config.ts` (`defineConfig` with `schema`, `migrations.path`, `migrations.seed = "tsx prisma/seed.ts"`, `datasource.url = env("DATABASE_URL")`), not in the schema.
  - `new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL }) })`. A client without an adapter throws.
- **Next.js 16**: `params`, `searchParams`, `cookies()`, `headers()` are async. The request interceptor file is `src/proxy.ts` (called `middleware.ts` before 16). If the build complains about bundling `better-sqlite3`, add it to `serverExternalPackages`.
- **next-intl without locale routing**: `createNextIntlPlugin` in `next.config.ts`, `src/i18n/request.ts` reads a `locale` cookie (default `en`) and loads `messages/{locale}.json`.

### 3.4 Environment
`.env` and `.env.example`:
```
DATABASE_URL="file:./prisma/dev.db"
SESSION_SECRET="<32+ random bytes, base64>"
```

### 3.5 Scripts (`package.json`)
`dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `db:migrate` (`prisma migrate dev`), `db:generate`, `db:seed`, `db:reset`, `db:studio`.

---

## 4. Core conventions (read before writing any code)

### 4.1 Numbers
- **Money** is stored as `BigInt` **paisa** (৳1 = 100 paisa). Prisma `Int` is 32-bit and would cap at about ৳2.1 crore. All arithmetic is integer.
- **Quantity** is stored as `Int` **thousandths of a unit** (1 bag = 1000). This allows kg, ton, feet. Each `Unit` has `allowDecimal`; when false the UI only accepts whole numbers.
- **Line total** = `round(qtyMilli × unitPricePaisa / 1000)`.
- Services return plain DTOs with money as `number` (paisa) and qty as `number` (milli). No `bigint` leaves a service. `src/lib/money.ts` and `src/lib/qty.ts` own all conversion, parsing and formatting. UI components never do arithmetic on display strings.
- Display: `formatMoney(paisa, locale)` gives `৳ 1,25,000.00` using `en-IN` grouping (lakh/crore) for English and `bn-BD` digits for Bangla. `amountInWords(paisa, locale)` gives "Taka One Lakh Twenty Five Thousand Only" and the Bangla equivalent, for memos.

### 4.2 Three ledgers are the only source of truth
No document stores a running balance. Balances are always aggregated.

| Ledger table | Answers | Balance formula |
|---|---|---|
| `StockMovement` | stock on hand per product per warehouse | `Σ qty` (signed) |
| `PartyLedgerEntry` | what a customer owes, what we owe a supplier | `Σ debit − Σ credit`. Positive: the party owes us. Negative: we owe the party. |
| `AccountEntry` | cash, bank and mobile balances; the day book | `Σ amountIn − Σ amountOut` |

Every ledger row has `refType` + `refId` pointing at the document that created it.

### 4.3 Posting
- Each document type has one `post…` and one `unpost…` function in its feature's `service.ts`.
- Create = insert document + `post` inside a single `prisma.$transaction`.
- Edit = `unpost` (delete ledger rows by `refType/refId`) + update document + `post`, in one transaction.
- Cancel = `unpost` + set `status = CANCELLED`. Documents are never hard-deleted. Cancelled documents stay visible, greyed, and are excluded from all reports.
- Every create, edit and cancel writes an `AuditLog` row.

### 4.4 Tenant scope (the SaaS seam)
- Every service function takes `ctx: { businessId, userId, role }` as its first argument and puts `businessId: ctx.businessId` in every `where` and every `create`.
- `ctx` comes only from `requireSession()`. Client input never supplies `businessId`.
- Before using any id from client input (party, product, warehouse, account), check that it belongs to `ctx.businessId`.

### 4.5 Dates
- Business timezone constant `Asia/Dhaka` in `src/lib/dates.ts`.
- Each document has a user-chosen `date` (business date, defaults to today) separate from `createdAt`.
- Report presets: today, yesterday, this week, this month, last month, this fiscal year (1 July to 30 June), custom range.

### 4.6 Document numbers
`Counter` table gives gapless per-business, per-year sequences, incremented inside the posting transaction. Format `PREFIX-YYYY-00001`. Default prefixes (editable in settings): sale `INV`, purchase `PUR`, sale return `SR`, purchase return `PR`, payment in `RCV`, payment out `PAY`, expense `EXP`, transfer `TRF`, stock adjustment `ADJ`.

### 4.7 Bilingual data
- UI strings come from `messages/en.json` and `messages/bn.json`, namespaced per feature (`common`, `nav`, `sales`, `purchases`, …).
- User-entered master data has `name` and optional `nameBn`. Helper `localizedName(record, locale)` returns `nameBn` in Bangla when present, else `name`.
- Enum labels are translated through messages (`enums.customerType.RETAILER`), never hard-coded.
- Fonts via `next/font/google`: Geist for Latin, Hind Siliguri for Bangla.

---

## 5. Data model (`prisma/schema.prisma`)

Add the reverse relation fields Prisma requires and the indexes listed. All money fields are `BigInt`, all qty fields `Int` (milli). Every model has `id String @id @default(cuid())`, `businessId String` with relation to `Business`, `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt` unless noted. Add `@@index([businessId])` everywhere and `@@index([businessId, date])` on every dated document and ledger.

### 5.1 Enums
```prisma
enum Role              { OWNER MANAGER STAFF }
enum PartyKind         { CUSTOMER SUPPLIER BOTH }
enum CustomerType      { RETAILER CONTRACTOR END_USER SUB_DEALER OTHER }
enum DocStatus         { ACTIVE CANCELLED }
enum StockMovementType { OPENING PURCHASE SALE SALE_RETURN PURCHASE_RETURN TRANSFER_IN TRANSFER_OUT DAMAGE ADJUSTMENT }
enum AdjustmentType    { OPENING DAMAGE ADJUSTMENT }
enum LedgerEntryType   { OPENING SALE SALE_RETURN PURCHASE PURCHASE_RETURN PAYMENT_IN PAYMENT_OUT INCENTIVE ADJUSTMENT }
enum AccountType       { CASH BANK MOBILE }
enum AccountEntryType  { OPENING PAYMENT_IN PAYMENT_OUT EXPENSE SALARY ADVANCE OWNER_CAPITAL OWNER_DRAWING TRANSFER_IN TRANSFER_OUT PURCHASE_COST INCENTIVE }
enum PaymentDirection  { IN OUT }
enum PaymentMethod     { CASH BANK_TRANSFER CHEQUE MOBILE_BANKING }
enum PaymentStatus     { CLEARED PENDING BOUNCED CANCELLED }
enum OwnerTxnType      { CAPITAL DRAWING }
enum IncentiveType     { COMMISSION TARGET_BONUS OTHER }
enum IncentiveSettlement { LEDGER_CREDIT MONEY_RECEIVED }
enum TargetMetric      { QUANTITY AMOUNT }
enum RefType           { OPENING SALE SALE_RETURN PURCHASE PURCHASE_RETURN PAYMENT EXPENSE SALARY ADVANCE OWNER_TXN TRANSFER STOCK_TRANSFER STOCK_ADJUSTMENT INCENTIVE }
```

### 5.2 Tenant and access
```prisma
model Business {
  id, name, nameBn?, ownerName?, phone?, email?, address?, addressBn?
  logoPath?            // file under /public/uploads
  tradeLicenseNo?, binNo?        // shown on memo when set
  memoFooter?, memoFooterBn?     // e.g. "Goods once sold are not returnable"
  currencySymbol       String  @default("৳")
  allowNegativeStock   Boolean @default(false)
  docPrefixes          String  @default("{}")   // JSON overrides of the defaults in 4.6
}
model User {
  id, businessId, name, username, passwordHash, role Role, phone?
  locale   String  @default("en")
  isActive Boolean @default(true)
  @@unique([businessId, username])
}
model Counter  { id, businessId, key String, year Int, value Int  @@unique([businessId, key, year]) }
model AuditLog { id, businessId, userId, action String /* CREATE|UPDATE|CANCEL|LOGIN */, entity String, entityId String, summary String?, createdAt }
```

### 5.3 Parties
```prisma
model Area  { id, businessId, name, nameBn?  @@unique([businessId, name]) }
model Party {
  id, businessId
  kind          PartyKind
  code          String?          // auto "C-0001" / "S-0001"
  name, nameBn?
  contactPerson?, phone?, altPhone?, email?
  address?, areaId? -> Area
  nidNo?                         // customer identity, optional
  customerType  CustomerType?    // customers only
  creditLimit   BigInt  @default(0)   // 0 = no limit
  creditDays    Int     @default(0)   // 0 = not set; used for overdue flag
  // supplier-only
  dealerCode?                    // our dealer code with that company
  officerName?, officerPhone?    // company's territory officer
  securityDeposit BigInt @default(0)  // informational, shown on supplier profile
  note?
  isActive Boolean @default(true)
  @@index([businessId, kind]) @@index([businessId, phone])
}
model PartyLedgerEntry {
  id, businessId, partyId -> Party, date DateTime
  type   LedgerEntryType
  debit  BigInt @default(0)
  credit BigInt @default(0)
  refType RefType, refId String
  note?
  @@index([businessId, partyId, date]) @@index([refType, refId])
}
```
A party's opening balance is one `PartyLedgerEntry` of type `OPENING` created with the party (debit if they owe us, credit if we owe them), editable from the party form.

### 5.4 Catalog
```prisma
model Unit     { id, businessId, name, nameBn?, shortName, allowDecimal Boolean @default(false)  @@unique([businessId, name]) }
model Category { id, businessId, name, nameBn?  @@unique([businessId, name]) }
model Brand    { id, businessId, name, nameBn?  @@unique([businessId, name]) }
model Product {
  id, businessId
  name, nameBn?, sku?
  categoryId? -> Category, brandId? -> Brand
  supplierId? -> Party           // default supplier company
  unitId -> Unit
  purchasePrice BigInt @default(0)   // default buy price per unit
  salePrice     BigInt @default(0)   // default sell price per unit
  avgCost       BigInt @default(0)   // weighted average landed cost, maintained by posting
  lowStockLevel Int    @default(0)   // milli-units; 0 = no alert
  isActive Boolean @default(true)
  @@unique([businessId, sku])
}
```

### 5.5 Stock
```prisma
model Warehouse {
  id, businessId, name, nameBn?, address?
  isDefault Boolean @default(false)
  isVirtual Boolean @default(false)   // true only for the seeded "Direct Delivery" warehouse
  isActive  Boolean @default(true)
}
model StockMovement {
  id, businessId, productId -> Product, warehouseId -> Warehouse, date DateTime
  type StockMovementType
  qty  Int          // signed: + in, − out
  unitCost BigInt   // cost per unit at the time
  refType RefType, refId String
  @@index([businessId, productId, warehouseId]) @@index([refType, refId])
}
model StockTransfer     { id, businessId, number, date, fromWarehouseId, toWarehouseId, note?, status DocStatus, createdById }
model StockTransferItem { id, transferId, productId, qty Int }
model StockAdjustment   { id, businessId, number, date, warehouseId, type AdjustmentType, reason?, status DocStatus, createdById }
model StockAdjustmentItem { id, adjustmentId, productId, qty Int /* signed */, unitCost BigInt }
```

### 5.6 Purchases
```prisma
model Purchase {
  id, businessId, number, date
  supplierId -> Party, warehouseId -> Warehouse
  supplierInvoiceNo?, doNo?            // company invoice and delivery order numbers
  vehicleNo?, driverName?, driverPhone?
  subTotal BigInt, discount BigInt @default(0)
  total BigInt                          // subTotal − discount: what we owe the supplier
  transportCost BigInt @default(0)      // paid by us to a third party, part of landed cost
  labourCost    BigInt @default(0)
  costAccountId? -> Account             // account the transport+labour was paid from
  isDirectDelivery Boolean @default(false)
  note?, status DocStatus @default(ACTIVE), createdById -> User
  @@unique([businessId, number])
}
model PurchaseItem { id, purchaseId, productId, qty Int, unitPrice BigInt, lineTotal BigInt, landedUnitCost BigInt }
model PurchaseReturn     { id, businessId, number, date, supplierId, warehouseId, purchaseId?, total BigInt, note?, status, createdById }
model PurchaseReturnItem { id, returnId, productId, qty Int, unitPrice BigInt, lineTotal BigInt }
```

### 5.7 Sales
```prisma
model Sale {
  id, businessId, number, date
  customerId? -> Party                  // null = walk-in
  walkInName?, walkInPhone?
  warehouseId -> Warehouse
  salesmanId? -> Employee
  subTotal BigInt, discount BigInt @default(0)
  transportCharge BigInt @default(0)    // charged to customer
  labourCharge    BigInt @default(0)
  total BigInt                          // subTotal − discount + transportCharge + labourCharge
  deliveryAddress?, vehicleNo?, driverName?, driverPhone?
  isDirectDelivery Boolean @default(false)
  linkedPurchaseId?                     // set for direct delivery
  note?, status DocStatus @default(ACTIVE), createdById -> User
  @@unique([businessId, number]) @@index([businessId, customerId])
}
model SaleItem { id, saleId, productId, qty Int, unitPrice BigInt, lineTotal BigInt, unitCost BigInt /* avgCost snapshot at posting */ }
model SaleReturn     { id, businessId, number, date, customerId?, warehouseId, saleId?, total BigInt, note?, status, createdById }
model SaleReturnItem { id, returnId, productId, qty Int, unitPrice BigInt, lineTotal BigInt, unitCost BigInt }
```

### 5.8 Money
```prisma
model Account {
  id, businessId, name, nameBn?, type AccountType
  bankName?, branch?, accountNo?        // BANK
  mobileProvider?, mobileNo?            // MOBILE: bKash, Nagad, Rocket
  isDefault Boolean @default(false), isActive Boolean @default(true)
}
model AccountEntry {
  id, businessId, accountId -> Account, date DateTime
  type AccountEntryType
  amountIn BigInt @default(0), amountOut BigInt @default(0)
  refType RefType, refId String, note?
  @@index([businessId, accountId, date]) @@index([refType, refId])
}
model Payment {
  id, businessId, number, date
  direction PaymentDirection            // IN = money received, OUT = money paid
  partyId? -> Party                     // null only for a walk-in sale payment
  accountId -> Account
  amount BigInt
  method PaymentMethod
  status PaymentStatus @default(CLEARED)
  chequeNo?, chequeBank?, chequeDate DateTime?, clearedAt DateTime?
  txnRef?                               // bank or bKash transaction id
  saleId? -> Sale, purchaseId? -> Purchase   // optional link
  note?, createdById -> User
  @@unique([businessId, number]) @@index([businessId, partyId])
}
model AccountTransfer { id, businessId, number, date, fromAccountId, toAccountId, amount BigInt, note?, status DocStatus, createdById }
model ExpenseCategory { id, businessId, name, nameBn?  @@unique([businessId, name]) }
model Expense { id, businessId, number, date, categoryId -> ExpenseCategory, accountId -> Account, amount BigInt, paidTo?, note?, status DocStatus, createdById }
model OwnerTransaction { id, businessId, date, type OwnerTxnType, accountId -> Account, amount BigInt, note?, status DocStatus, createdById }
```

### 5.9 Staff
```prisma
model Employee {
  id, businessId, name, nameBn?, designation?, phone?, address?, nidNo?
  joinDate DateTime?, monthlySalary BigInt @default(0)
  userId? -> User @unique               // set when this employee also logs in
  isActive Boolean @default(true)
}
model SalaryPayment {
  id, businessId, employeeId -> Employee, date
  month String                          // "2026-11"
  basic BigInt, bonus BigInt @default(0), deduction BigInt @default(0)
  advanceDeducted BigInt @default(0)
  netPaid BigInt                        // basic + bonus − deduction − advanceDeducted
  accountId -> Account, note?, status DocStatus, createdById
  @@index([businessId, month])
}
model EmployeeAdvance { id, businessId, employeeId, date, amount BigInt, accountId, note?, status DocStatus, createdById }
```
Advance balance of an employee = `Σ EmployeeAdvance.amount − Σ SalaryPayment.advanceDeducted` (active rows only).

### 5.10 Company schemes
```prisma
model SupplierTarget {
  id, businessId, supplierId -> Party, title
  periodStart DateTime, periodEnd DateTime
  metric TargetMetric
  targetValue BigInt                    // milli-units when QUANTITY, paisa when AMOUNT
  productId?, categoryId?               // optional scope; both null = all of that supplier's purchases
  rewardNote?                           // free text, e.g. "৳5 per bag above target"
}
model Incentive {
  id, businessId, supplierId -> Party, date
  type IncentiveType, periodLabel?      // e.g. "Oct 2026"
  amount BigInt
  settlement IncentiveSettlement
  accountId? -> Account                 // required when MONEY_RECEIVED
  targetId? -> SupplierTarget
  note?, status DocStatus, createdById
}
```

---

## 6. Posting rules (the accounting core)

All amounts are paisa. "Party Dr" means a `PartyLedgerEntry` debit, "Party Cr" a credit. All rules run in one transaction with the document write.

| Document | Stock | Party ledger | Account |
|---|---|---|---|
| **Purchase** | `+qty` per item into warehouse, type PURCHASE, `unitCost = landedUnitCost` | Supplier **Cr** `total` | if `transportCost + labourCost > 0` and `costAccountId` set: **out**, type PURCHASE_COST |
| **Purchase return** | `−qty`, PURCHASE_RETURN | Supplier **Dr** `total` | none |
| **Sale** (credit customer) | `−qty` per item, SALE, `unitCost = product.avgCost` | Customer **Dr** `total` | none (payment is a separate `Payment`) |
| **Sale** (walk-in) | same | none | via its `Payment` |
| **Sale return** | `+qty`, SALE_RETURN at the item's `unitCost` | Customer **Cr** `total` (skip for walk-in) | refund, if any, is a separate `Payment` OUT |
| **Payment IN**, status CLEARED | none | Party **Cr** `amount` (skip if no party) | **in**, PAYMENT_IN |
| **Payment OUT**, status CLEARED | none | Party **Dr** `amount` | **out**, PAYMENT_OUT |
| **Payment**, status PENDING or BOUNCED | none | **nothing** | **nothing** |
| **Account transfer** | none | none | **out** from source TRANSFER_OUT, **in** to target TRANSFER_IN |
| **Expense** | none | none | **out**, EXPENSE |
| **Salary payment** | none | none | **out** `netPaid`, SALARY |
| **Employee advance** | none | none | **out**, ADVANCE |
| **Owner capital / drawing** | none | none | **in** OWNER_CAPITAL / **out** OWNER_DRAWING |
| **Incentive**, LEDGER_CREDIT | none | Supplier **Dr** `amount` (reduces what we owe) | none |
| **Incentive**, MONEY_RECEIVED | none | none | **in**, INCENTIVE |
| **Stock transfer** | `−qty` TRANSFER_OUT at source, `+qty` TRANSFER_IN at target, at `avgCost` | none | none |
| **Stock adjustment** | signed `qty`, type per `AdjustmentType` | none | none |
| **Account opening balance** | none | none | **in** (or out), OPENING, `refType OPENING`, `refId = accountId` |

### 6.1 Detailed rules
- **Landed cost.** `landedUnitCost = unitPrice × (1 − discountShare) + (transportCost + labourCost) share`, where shares are allocated to each line in proportion to `lineTotal`, then divided by qty. Round to whole paisa; put any rounding remainder on the last line.
- **Weighted average cost.** After any post or unpost that changes inbound stock of a product (purchase, purchase return, opening adjustment), call `recomputeAvgCost(tx, productId)`: replay that product's movements in date order across all non-virtual and virtual warehouses, updating the average on each inbound movement (`newAvg = (onHand × avg + inQty × inCost) / (onHand + inQty)`; if `onHand ≤ 0` the new average is `inCost`). Save to `Product.avgCost`. Volumes are small, so replay is acceptable and always correct.
- **Sale cost snapshot.** `SaleItem.unitCost` is `Product.avgCost` at the moment the sale is posted. Known limitation, state it in the README: back-dated purchases do not re-cost sales already posted.
- **Stock check.** Before posting a sale, purchase return, transfer or negative adjustment, check on-hand in that warehouse. If insufficient and `Business.allowNegativeStock` is false, reject with a message naming the product and available quantity.
- **Direct delivery.** One form creates a `Purchase` and a `Sale` together, both with `isDirectDelivery = true`, both using the seeded virtual warehouse "Direct Delivery", and `Sale.linkedPurchaseId` set. Net stock effect in the virtual warehouse is zero, real godown stock is untouched, and both party ledgers and profit are correct. Cancelling either cancels both.
- **Payment at sale time.** The sale form has an optional "received now" block (amount, account, method). It creates a `Payment` IN with `saleId` set, in the same transaction.
- **Walk-in sale.** `customerId` null. Must be paid in full at sale time, otherwise reject: a due cannot exist without a party.
- **Memo payment status** is derived, not stored: `PAID` if linked cleared payments ≥ total, `PARTIAL` if > 0, else `DUE`. The party balance is what matters; this label is a convenience.
- **Cheques.** A cheque payment is created as PENDING and posts nothing. "Mark cleared" sets CLEARED, `clearedAt`, and posts ledger and account rows dated `clearedAt`. "Mark bounced" sets BOUNCED and posts nothing. A cleared cheque can be reverted to PENDING by Owner or Manager (unposts).
- **Credit limit.** When posting a credit sale: if `creditLimit > 0` and `currentBalance + total − receivedNow > creditLimit`, Staff are blocked; Owner and Manager see a confirm dialog and may override. The override is recorded in `AuditLog`.
- **Overdue.** A customer is overdue when `creditDays > 0`, balance > 0, and the oldest unpaid sale is older than `creditDays`.
- **Due aging (FIFO).** Per customer: take all debits (sales, opening) oldest first, apply the total of all credits against them in order; what remains unpaid is bucketed by age: 0–30, 31–60, 61–90, 90+ days.
- **Editing.** Sales, purchases, returns, expenses and payments are editable by Owner and Manager. Staff can edit only their own documents created the same day.

### 6.2 Profit and loss definition
For a date range, active documents only:
1. **Sales revenue** = Σ `Sale.subTotal − Sale.discount` − Σ `SaleReturn.total`
2. **Cost of goods sold** = Σ `SaleItem.qty × unitCost / 1000` − Σ `SaleReturnItem.qty × unitCost / 1000`
3. **Gross profit** = 1 − 2
4. **Other income** = Σ sale `transportCharge + labourCharge` + Σ `Incentive.amount`
5. **Operating expenses** = Σ `Expense.amount` grouped by category + Σ `SalaryPayment` (`basic + bonus − deduction`)
6. **Stock loss** = Σ damage adjustments `|qty| × unitCost / 1000`
7. **Net profit** = 3 + 4 − 5 − 6

Stock value = Σ over products of `onHand × avgCost / 1000`.

---

## 7. Authentication and roles

- **Login**: username + password. `bcryptjs` hash compare. On success, sign a JWT (`jose`, HS256, `SESSION_SECRET`, 7-day expiry) holding `userId`, `businessId`, `role`; set it as an httpOnly, sameSite=lax cookie named `session`.
- `src/proxy.ts`: redirect to `/login` when the cookie is missing or invalid, for every path except `/login`, static assets and `_next`. Redirect `/login` to `/dashboard` when already signed in. This is only a convenience gate.
- `src/lib/auth.ts`: `getSession()` and `requireSession()` (wrapped in React `cache`). `requireSession()` verifies the cookie **and** reloads the user from the database to confirm `isActive` and the current role, then returns `ctx`. Every service call and server action starts from it.
- `src/lib/permissions.ts`: one map `ROLE_PERMISSIONS: Record<Role, Permission[]>` plus `can(role, permission)` and `assertCan(ctx, permission)`. The sidebar, page guards and server actions all read this map.

| Permission | Owner | Manager | Staff |
|---|---|---|---|
| `sale.create`, `sale.view`, `payment.receive`, `customer.view`, `customer.create`, `stock.view`, `product.view` | yes | yes | yes |
| `sale.edit`, `sale.cancel`, `sale.overrideCreditLimit`, `return.manage` | yes | yes | own same-day edit only |
| `purchase.manage`, `supplier.manage`, `payment.pay`, `stock.adjust`, `stock.transfer`, `product.manage`, `customer.edit` | yes | yes | no |
| `expense.manage`, `staff.manage`, `salary.manage`, `incentive.manage`, `cheque.manage`, `account.view`, `account.transfer` | yes | yes | no |
| `report.operational` (sales, purchases, stock, dues, day book, expenses) | yes | yes | due list and own sales only |
| `cost.view` (purchase price, avg cost, margin), `report.profit`, `owner.manage`, `user.manage`, `settings.manage`, `backup.download`, `audit.view` | yes | no | no |

Staff never receive cost price, average cost, profit or account balances in any DTO: strip them in the service, not only in the UI.

---

## 8. Code architecture

```
prisma/
  schema.prisma
  seed.ts
prisma.config.ts
messages/en.json, messages/bn.json
src/
  proxy.ts
  i18n/request.ts
  generated/prisma/                 (git-ignored)
  app/
    layout.tsx                      fonts, NextIntlClientProvider, ThemeProvider, Toaster
    (auth)/login/page.tsx
    (app)/layout.tsx                requireSession, AppSidebar, Topbar
    (app)/template.tsx              page enter animation
    (app)/dashboard/page.tsx
    (app)/sales/{page, new/page, [id]/page, [id]/edit/page}.tsx
    (app)/sales/direct/new/page.tsx
    (app)/sales/returns/{page, new/page}.tsx
    (app)/purchases/{page, new/page, [id]/page, [id]/edit/page}.tsx
    (app)/purchases/returns/{page, new/page}.tsx
    (app)/customers/{page, [id]/page}.tsx
    (app)/suppliers/{page, [id]/page}.tsx
    (app)/products/page.tsx
    (app)/stock/{page, movements/page, transfers/page, adjustments/page}.tsx
    (app)/accounts/{page, [id]/page, transfers/page}.tsx
    (app)/payments/{page, cheques/page}.tsx
    (app)/expenses/page.tsx
    (app)/staff/{page, [id]/page, salary/page}.tsx
    (app)/incentives/{page, targets/page}.tsx
    (app)/owner/page.tsx
    (app)/reports/{page, day-book, dues, party-statement, sales, purchases, stock, profit-loss, expenses, salary}/page.tsx
    (app)/settings/{business, users, areas, units, categories, brands, warehouses, expense-categories, audit-log}/page.tsx
    print/layout.tsx                bare layout, print CSS
    print/sale/[id]/page.tsx        memo; ?type=challan hides prices
    print/payment/[id]/page.tsx     money receipt
    print/statement/[partyId]/page.tsx
    api/backup/route.ts             owner-only download of the SQLite file
  features/
    <feature>/schema.ts             zod schemas and inferred types
    <feature>/service.ts            `import "server-only"`; queries + post/unpost; takes ctx
    <feature>/actions.ts            "use server"; thin wrappers built with safe-action
    <feature>/components/*.tsx      forms, columns, dialogs for that feature
    features: auth, dashboard, parties, products, stock, purchases, sales, payments,
              accounts, expenses, staff, incentives, owner, reports, settings
  components/
    ui/                             shadcn output, untouched
    layout/                         AppSidebar, Topbar, LocaleSwitcher, ThemeToggle, UserMenu, Breadcrumbs
    shared/                         see 8.2
  lib/
    db.ts            Prisma singleton (globalThis in dev) with the better-sqlite3 adapter
    auth.ts, permissions.ts, safe-action.ts
    money.ts, qty.ts, amount-in-words.ts, dates.ts
    doc-number.ts    nextNumber(tx, ctx, key)
    ledger.ts        low-level writers: addStockMovement, addPartyEntry, addAccountEntry, removeByRef
    balances.ts      getStockOnHand, getPartyBalance(s), getAccountBalance(s)
    audit.ts, export-csv.ts, nav.ts (sidebar config with required permission per item)
    utils.ts         cn()
```

### 8.1 Patterns
- **Reads**: async Server Components call service functions directly. List pages are driven by URL `searchParams` (`q`, `page`, `pageSize`, `from`, `to`, `status`, filters) with server-side pagination, so links are shareable and the back button works.
- **Writes**: client forms call server actions. `safe-action.ts` exposes `createAction({ permission, schema, handler })` which runs `requireSession`, `assertCan`, `schema.parse`, the handler, and returns `{ ok: true, data } | { ok: false, error, fieldErrors? }`. It maps known domain errors (`InsufficientStockError`, `CreditLimitError`, `NotFoundError`) to translated messages. Actions call `revalidatePath` for the affected routes.
- **Forms**: `react-hook-form` + `zodResolver` with the same zod schema the action uses. Money inputs take taka with two decimals and convert to paisa in the schema transform; qty inputs convert to milli.
- **No business logic in components or actions**; it lives in `service.ts` and `lib/`.
- **Naming**: files kebab-case, components PascalCase, one component per file, named exports. No `any`.

### 8.2 Shared components (`src/components/shared/`)
| Component | Role |
|---|---|
| `DataTable` | generic over row type; column defs, server pagination, sort, search box, toolbar slot, row actions, loading skeleton, empty state, CSV export button |
| `PageHeader` | title, description, breadcrumb, action buttons |
| `StatCard` | icon, label, value with count-up, optional trend; stagger-in animation |
| `FormDialog` / `FormSheet` | dialog or side sheet wrapping a form, handles pending state and toast |
| `ConfirmDialog` | destructive or override confirmations |
| `MoneyInput`, `QtyInput` | numeric inputs bound to paisa / milli values |
| `MoneyText`, `QtyText` | locale-aware display |
| `DatePicker`, `DateRangePicker` | with the presets from 4.5 |
| `PartyCombobox` | async search by name, phone or code; shows current balance; "add new" inline |
| `ProductCombobox` | search; shows stock in the selected warehouse and price |
| `AccountSelect`, `WarehouseSelect` | simple selects |
| `LineItemsEditor` | editable item rows (product, qty, unit, price, line total) with running subtotal; used by sale, purchase, both returns, direct delivery, transfer and adjustment forms |
| `PaymentFields` | account, method, and conditional cheque or transaction-id fields; used by the sale form and the payment dialog |
| `LedgerTable` | date, particulars, debit, credit, running balance; used for party statements and account statements |
| `StatusBadge` | PAID / PARTIAL / DUE, ACTIVE / CANCELLED, cheque statuses |
| `EmptyState`, `PrintButton`, `PrintShell` | PrintShell renders the business letterhead and footer for all print pages |

### 8.3 UI and animation
- Layout: collapsible shadcn sidebar grouped as Overview (Dashboard), Trade (Sales, Purchases, Returns), People (Customers, Suppliers, Staff), Inventory (Products, Stock), Money (Payments, Cheques, Accounts, Expenses, Incentives, Owner), Reports, Settings. Items hidden when the role lacks the permission. Topbar: quick "New sale" button, locale switch (EN / বাং), theme toggle, user menu.
- Neutral palette with one accent colour, light and dark themes, rounded cards, generous spacing, tabular figures for all numbers, right-aligned money columns.
- Works on a phone: sidebar becomes a sheet, tables scroll horizontally, forms stack.
- Animation, kept light, all disabled under `prefers-reduced-motion`: page fade and 8px rise in `(app)/template.tsx` (about 200ms); staggered stat cards; count-up on dashboard numbers; row fade when line items are added or removed; shadcn's default dialog, sheet and dropdown transitions; subtle hover lift on cards.
- Every mutation shows a `sonner` toast; every list has a skeleton and an empty state.

---

## 9. Screens in detail

### Dashboard
- Stat cards: today's sales, today's collection, cash in hand (all CASH accounts), bank + mobile balance, total customer due, total supplier balance (payable or advance), stock value, this month's net profit. Cost, profit and balance cards only with the matching permission.
- 30-day sales vs collection chart; top 5 products this month.
- Lists: low stock, top 10 dues, overdue customers, pending cheques, last 10 memos.
- Quick actions: new sale, receive payment, new purchase, add expense.

### Sales
- **List**: number, date, customer, total, received, status badge, salesman; filters by date range, customer, status, salesman; search by number or customer.
- **New / edit memo**: date; customer combobox or walk-in toggle (name, phone); warehouse; salesman; `LineItemsEditor` (price defaults to `salePrice`, stock shown per line); discount; transport charge; labour charge; delivery address, vehicle no, driver name and phone; note; summary panel (subtotal, discount, charges, total, previous due, received now, new balance); `PaymentFields` for "received now"; credit-limit warning. Buttons: Save, Save and print.
- **View**: memo details, linked payments, returns, audit trail; actions: print memo, print challan, receive payment, return, edit, cancel.
- **Direct delivery form**: supplier and customer on one screen, items with buy price and sell price, both DO number and delivery details; creates the linked purchase and sale.
- **Returns**: pick the original memo (optional) to prefill items, set return qty and warehouse, optional refund payment.

### Purchases
- **List** and **view** mirror sales.
- **New / edit**: date; supplier; warehouse; supplier invoice no; DO no; vehicle and driver; items (price defaults to `purchasePrice`); discount; transport cost; labour cost; account the costs were paid from; optional "paid now" block creating a Payment OUT; note.
- **Returns**: mirror of sale returns.

### Customers and Suppliers
- **List**: code, name, phone, area, type, balance (coloured: due red, advance green), overdue badge; filter by area, type, "has due"; search.
- **Form**: all `Party` fields relevant to the kind, plus opening balance and its direction.
- **Profile**: header with balance, credit limit and usage bar, phone; tabs: Ledger (`LedgerTable` with date range, print statement), Memos or Purchases, Payments (including pending cheques), Returns. Supplier profile adds security deposit, dealer code, officer contact, targets and incentives.

### Products and Stock
- **Products**: list with category, brand, supplier, unit, prices, total stock, low-stock badge; form with all `Product` fields; activate or deactivate.
- **Stock**: matrix of product × warehouse with totals and stock value; filter by category, brand, warehouse, "low stock only".
- **Movements**: stock ledger per product and warehouse with running quantity and a link to the source document.
- **Transfers**: list and form (from, to, items).
- **Adjustments**: list and form with type Opening stock, Damage or Adjustment, reason, signed quantities; opening stock asks for unit cost.

### Accounts, Payments, Cheques
- **Accounts**: cards per account with balance; form (type-specific fields, opening balance); account page with `LedgerTable` statement.
- **Transfers**: between accounts (for example cash deposited to bank).
- **Payments**: list of all receipts and payments with filters (direction, party, account, method, date); "Receive payment" and "Make payment" dialogs: party (shows current balance), amount, date, `PaymentFields`, optional link to a memo, note; print money receipt.
- **Cheques**: register of cheque payments by status with actions Mark cleared, Mark bounced, Revert.

### Expenses, Staff, Incentives, Owner
- **Expenses**: list with category and date filters, monthly total; form (date, category, amount, account, paid to, note).
- **Staff**: list (name, designation, phone, salary, advance balance, active); form; profile with salary history and advances. **Salary sheet** for a chosen month: one row per active employee with basic, bonus, deduction, advance balance, advance to deduct, net payable, paid status; pay one or pay all. **Advance** dialog.
- **Targets**: per supplier, with a progress bar computed from active purchases minus purchase returns in the period (quantity or amount, optionally scoped to a product or category), and days remaining.
- **Incentives**: list and form (supplier, date, type, period label, amount, settlement, account when money received, linked target).
- **Owner**: capital and drawings list and form, with totals.

### Reports
Each report has a date range (or as-of date), relevant filters, a print view and CSV export.
| Report | Content |
|---|---|
| Day book | all `AccountEntry` rows for a day or range grouped by account: opening balance, receipts, payments, closing balance |
| Customer due list | each customer with balance, last payment date, days since last sale, aging buckets, total |
| Party statement | ledger for one party with opening and closing balance |
| Sales | by day, by product, by customer, by salesman; quantity, amount, and margin when permitted |
| Purchases | by day, by supplier, by product |
| Stock | on-hand by product and warehouse, value at average cost, low-stock list |
| Profit and loss | section 6.2, with expense breakdown by category |
| Expenses | by category and by day |
| Supplier account | balance per supplier, purchases, payments and incentives in the period |
| Salary sheet | month-wise paid salaries and outstanding advances |

### Settings
Business profile (names, address, phone, logo upload, licence and BIN numbers, memo footer, negative-stock switch, document prefixes); users (create, role, reset password, deactivate); areas; units; categories; brands; warehouses; expense categories; audit log viewer; download database backup.

### Print pages
- A4 portrait, print CSS with `@page` margins, no app chrome, auto-open the print dialog when `?auto=1`.
- **Memo**: letterhead (logo, business name, address, phone), memo number and date, customer name, address and phone, item table (serial, description, quantity, unit, rate, amount), subtotal, discount, transport, labour, total, amount in words, paid, due on this memo, previous balance, current total balance, footer text, signature lines for customer and authorised person.
- **Challan**: the same without prices and money, plus vehicle and driver, and a "received by" signature.
- **Money receipt**: number, date, received from, amount in figures and words, method and cheque details, balance after payment.
- **Statement**: party ledger for the range.
- All rendered in the active locale.

---

## 10. Seed data (`prisma/seed.ts`)

Idempotent (skip if a business exists).
- Business "Khan Enterprise" (`nameBn` "খান এন্টারপ্রাইজ").
- Users: `owner` / `owner123` (OWNER), `manager` / `manager123` (MANAGER), `staff` / `staff123` (STAFF). The README must tell the owner to change these.
- Units: Bag (ব্যাগ), Kg, Ton, Piece, Feet (Kg, Ton and Feet allow decimals).
- Categories: Cement, Rod, Others. Brand: Crown Cement.
- Supplier: "Crown Cement PLC" with a sample dealer code and officer.
- Products (generic catalogue, sample prices in the researched range): Crown Portland Composite Cement 50kg bag, Crown Ordinary Portland Cement 50kg bag.
- Warehouses: "Main Godown" (default) and the virtual "Direct Delivery".
- Accounts: Cash (default), one bank account, one bKash account.
- Areas: three sample areas. Expense categories: Rent, Transport, Labour, Electricity, Entertainment, Mobile and Internet, Maintenance, Others.
- Demo activity through the real service functions (so ledgers stay consistent): a few customers of each type, one purchase, several sales with mixed payment, one pending cheque, one expense, two employees.

---

## 11. Build order

1. **Scaffold** (3.2), Tailwind, shadcn, fonts, theme, next-intl wiring, base `(app)` layout with sidebar and topbar, locale switch working.
2. **Schema**, first migration, `lib/db.ts`, seed of master data only.
3. **Auth**: login page, session, proxy, `requireSession`, permissions, `safe-action`, audit helper.
4. **Lib core**: money, qty, amount-in-words, dates, doc-number, ledger writers, balances. Unit-test money, qty and amount-in-words.
5. **Shared components** (8.2), starting with `DataTable`, `FormDialog`, inputs and comboboxes.
6. **Settings and master data**: business, users, areas, units, categories, brands, warehouses, expense categories, accounts, products, customers, suppliers (with opening balances).
7. **Posting core with tests**: purchases, sales, returns, stock transfer and adjustment, average cost, stock check, direct delivery.
8. **Money**: payments, cheques, account transfers, expenses, owner transactions.
9. **Staff and salary; targets and incentives.**
10. **Print pages**: memo, challan, receipt, statement.
11. **Dashboard and reports**, CSV export, backup download.
12. **Finish**: complete Bangla translations, demo seed activity, empty states, mobile pass, README (setup, default logins, conventions from section 4, how to add a feature, known limitations).

Commit after each step.

---

## 12. Verification

**Automated**
- `pnpm db:reset` (migrate + seed) runs clean.
- `pnpm lint`, `pnpm typecheck`, `pnpm build` pass.
- `pnpm test` against a temporary SQLite file, covering at least:
  - purchase of 500 bags raises stock by 500 and credits the supplier by the total; transport and labour raise landed cost and debit the chosen account
  - credit sale of 100 bags lowers stock, debits the customer, snapshots cost
  - part payment at sale time credits the customer and raises the account balance
  - walk-in sale without full payment is rejected
  - sale above available stock is rejected when negative stock is off
  - sale return restores stock and credits the customer
  - editing a sale leaves exactly one set of ledger rows; cancelling leaves none
  - pending cheque posts nothing; clearing posts; bouncing posts nothing
  - weighted average cost after two purchases at different prices
  - direct delivery leaves godown stock unchanged and both ledgers correct
  - credit limit blocks Staff and allows Owner override
  - FIFO aging buckets
  - profit and loss totals for a small fixed scenario
  - a query with another `businessId` returns nothing

**Manual** (`pnpm dev`, log in as `owner`)
1. Create a product, a customer with a ৳50,000 credit limit, and a purchase of 500 bags with a DO number.
2. Sell 100 bags on credit with ৳10,000 received in cash. Check: stock 400, customer due equals total minus 10,000, cash up by 10,000.
3. Print the memo and the challan in English, switch to Bangla, print again.
4. Receive a cheque, confirm the due is unchanged, mark it cleared, confirm the due drops.
5. Add an expense and pay one salary with an advance deduction. Check the day book and profit and loss.
6. Log in as `staff`: no cost prices, no profit report, no account balances, cannot cancel a memo; direct URL access to `/reports/profit-loss` is refused.
7. Resize to phone width and check the sale form and a list page.

---

## 13. Out of scope for v1 (do not build)

SaaS signup, subscriptions and billing; SMS or WhatsApp due reminders; VAT / Mushak returns; loans and interest; attendance; barcode scanning; secondary units and unit conversion (for example bag to ton); van and route sales; mobile app; multi-currency; double-entry general ledger and balance sheet.
