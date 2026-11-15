# Dealer Hub

Dealership management for a Bangladeshi dealer: customers and their dues,
supplier companies, stock across godowns, sales memos, purchases, payments
and cheques, staff salary, company incentives and reports. Built first for a
Crown Cement dealer, but nothing is cement-specific: any product, any unit,
any number of supplier companies. The database is tenant-ready for a future
SaaS version.

English and Bangla, switchable from the top bar (memos print in the chosen
language).

## Stack

- Next.js 16 (App Router, server actions), React 19, TypeScript
- SQLite through Prisma 7.10 with the `better-sqlite3` driver adapter
- Tailwind CSS 4, shadcn/ui (Radix), `motion` for light animation
- `next-intl` (cookie locale, no URL prefix), `react-hook-form` + `zod`
- Vitest for the accounting tests

## Getting started

Requirements: Node 20+ (tested on 24) and pnpm 10.

```bash
pnpm install                 # also runs `prisma generate`
cp .env.example .env         # then set SESSION_SECRET (see the file)
pnpm db:migrate              # create prisma/dev.db
pnpm db:seed                 # one business, users, units, godowns, accounts
pnpm db:demo                 # optional: six weeks of sample activity
pnpm dev                     # http://localhost:3000
```

Default logins created by the seed. **Change these passwords in
Settings → Users before real use.**

| Username  | Password     | Role    |
| --------- | ------------ | ------- |
| `owner`   | `owner123`   | Owner   |
| `manager` | `manager123` | Manager |
| `staff`   | `staff123`   | Staff   |

Only run `pnpm db:demo` on a database you are trying things out on. To start
over with an empty business: `pnpm db:reset` (deletes all data).

### Scripts

| Script             | What it does                                         |
| ------------------ | ---------------------------------------------------- |
| `pnpm dev`         | Development server                                   |
| `pnpm build`       | Production build                                     |
| `pnpm start`       | Run the production build                             |
| `pnpm lint`        | ESLint                                               |
| `pnpm typecheck`   | Route types + `tsc --noEmit`                         |
| `pnpm test`        | Accounting tests on a throwaway `prisma/test.db`     |
| `pnpm db:migrate`  | Apply/create migrations                              |
| `pnpm db:seed`     | Seed master data (skips if a business exists)        |
| `pnpm db:demo`     | Add demo activity through the real services          |
| `pnpm db:reset`    | Drop everything, migrate, seed                       |
| `pnpm db:studio`   | Prisma Studio                                        |

### Backups

Owner → Settings → Business → **Download backup** saves the whole database
as one `.db` file (a consistent snapshot, safe while the app is in use). To
restore, stop the app and replace `prisma/dev.db` (or whatever `DATABASE_URL`
points at) with the backup.

Uploaded logos live in `storage/` (git-ignored). Back that folder up too.

### Running for the shop

On a VPS: push to `main` and GitHub Actions builds it and deploys it (pm2
behind nginx, with automatic database backups and rollback). The VPS never
builds, so 1 GB of RAM is enough. One-time setup is in
[docs/DEPLOY.md](docs/DEPLOY.md).

On a shop PC instead: `pnpm build && pnpm start`. Other devices on the same
network open `http://<pc-ip>:3000`. The session cookie is `Secure` in
production, so either serve over HTTPS or set `INSECURE_COOKIES=1` for a
plain-HTTP LAN.

## Roles

| Can…                                                        | Owner | Manager | Staff                 |
| ----------------------------------------------------------- | :---: | :-----: | :-------------------: |
| Make memos, receive payments, add customers, see stock/dues | ✓     | ✓       | ✓                     |
| Edit memos                                                  | ✓     | ✓       | own, same day         |
| Cancel memos, returns, purchases, pay out, stock changes    | ✓     | ✓       |                       |
| Expenses, staff and salary, incentives, cheques, accounts   | ✓     | ✓       |                       |
| Cost prices, profit, owner capital, users, settings, backup | ✓     |         |                       |

All rules live in `src/lib/permissions.ts`. Pages, the sidebar, server
actions and services read that one map. Cost fields are removed in the
services for roles without `cost.view`, not just hidden in the UI.

## How the code is organised

```
prisma/schema.prisma        data model (read the header comment first)
prisma/seed.ts, seed-demo.ts
messages/en.json, bn.json   all UI text; a test fails if their keys differ
src/app/                    routes only: (auth)/login, (app)/…, print/…, api/…
src/features/<feature>/
  schema.ts                 zod schemas shared by form and server action
  service.ts                server-only queries and posting; first arg is ctx
  actions.ts                "use server" wrappers built with createAction
  components/               that feature's forms, dialogs and widgets
src/components/ui/          shadcn output, left as generated
src/components/shared/      DataTable, FormField, MoneyInput, LineItemsEditor…
src/lib/                    money, qty, dates, ledger, balances, auth, permissions…
tests/                      Vitest, against a real SQLite file
```

### Conventions (read before changing anything)

1. **Money is integer paisa, quantity is integer milli-units.** ৳1 = 100,
   1 bag = 1000, 2.5 kg = 2500. The database stores money as `BigInt`;
   services convert to `number` at the boundary, so no `bigint` reaches the
   UI. Forms hold integers too (`MoneyInput`/`QtyInput` show taka and units).
   Use `lineTotal()`, `formatMoney()`, `formatQty()`; never do arithmetic on
   display strings.
2. **Balances are never stored.** They are sums over three ledgers:
   `StockMovement` (stock), `PartyLedgerEntry` (customer/supplier balance,
   debit = they owe us) and `AccountEntry` (cash, bank, bKash). Every ledger
   row points back at its document with `refType` + `refId`.
3. **Posting.** Each document type has a `post…`/`unpost…` pair in its
   service. Create = write the document and post it in one
   `transaction()`. Edit = unpost, update, post. Cancel = unpost and mark
   `CANCELLED`. Documents are never deleted. Every change writes an
   `AuditLog` row.
4. **Tenant scope.** Every service function takes `ctx` (`businessId`,
   `userId`, `role`) from `requireSession()` and filters every query by
   `ctx.businessId`. Ids from the browser are checked with `assertOwned()`.
   This is what lets the app become multi-tenant SaaS later.
5. **Business dates** are a Dhaka calendar day stored as local midnight
   (`src/lib/dates.ts`); the UI and URLs use `YYYY-MM-DD`.
6. **Server actions** are built with `createAction({ permission, schema,
   handler })`: session → permission → zod → handler → revalidate. Services
   throw `AppError` subclasses; the wrapper turns them into messages from
   `errors.<code>` in the message files.
7. **Text** always comes from `messages/*.json`. Master data has `name` and
   optional `nameBn`; show it with `fmt.name()`, units with `fmt.unit()`.

### Adding a feature

1. Add models to `prisma/schema.prisma` (with `businessId` and a relation to
   `Business`), then `pnpm db:migrate --name <change>`.
2. Create `src/features/<name>/{schema,service,actions}.ts`, following
   `features/expenses` (small) or `features/purchases` (documents that post
   stock and money).
3. If it needs a new permission, add it to `src/lib/permissions.ts`.
4. Add the page under `src/app/(app)/<name>/`, using `PageHeader`,
   `DataTable`, `FormDialog` and `FormField`.
5. Add a sidebar entry in `src/lib/nav.ts`.
6. Add the strings to both `messages/en.json` and `messages/bn.json`.
7. Add a test in `tests/` for any posting rule.

## Business rules worth knowing

- **Landed cost.** Truck fare and unloading labour on a purchase are spread
  over its lines by value and added to the cost of the goods. Average cost
  is a weighted average, replayed from the stock ledger after every change.
- **Direct delivery.** Factory truck straight to the customer's site: one
  form creates a linked purchase and memo through a virtual "Direct
  Delivery" godown, so real godown stock is untouched and the memo carries
  the exact landed cost. Cancelling either side cancels both.
- **Credit limit.** A memo that takes a customer over their limit is blocked
  for staff; owner/manager confirm and the override is audited.
- **Walk-in sales** must be paid in full; a due needs a named customer.
- **Cheques** count only once marked cleared (on the clearing date).
  Bounced cheques post nothing.
- **Cancelling a memo or purchase also cancels the payments recorded with
  it** (they are nearly always part of the same mistake). Payments recorded
  separately are left alone and show as an advance.
- **Returns** are limited to what was sold/bought on the original memo and
  can't be edited (cancel and enter again).
- No edit or cancel may leave a godown negative (for example cancelling a
  purchase whose goods were already sold).
- **Due aging** is first-in-first-out: payments settle the oldest debits
  first.
- **Profit and loss**: net sales − cost of goods (at the average cost when
  sold) + transport/labour charged + incentives − expenses − salaries −
  stock damage and corrections.

## Known limitations

- A back-dated purchase does not re-cost sales already made; each sale keeps
  the average cost from the moment it was posted.
- One business only. SaaS signup, subscriptions and billing are not built;
  the login form would also need a business code.
- No SMS/WhatsApp reminders, VAT/Mushak returns, loans, attendance,
  barcodes, unit conversion (bag ↔ ton) or van/route sales.
- Printing uses the browser's print dialog (A4).

## Decisions that differ from `docs/PLAN.md`

- **Cache Components is off** (`next.config.ts`). Every page is behind login
  and reads live balances, so there is nothing to prerender.
- **No TanStack Table.** Version 9 is a full API rewrite; since tables sort
  and paginate on the server through URL parameters, a small typed
  `DataTable` is simpler.
- **Prisma is pinned to 7.10.1.** `prisma@latest` resolved to an 8.0 release
  candidate at install time.
- **Demo data is a separate script** (`pnpm db:demo`) so a real business
  never starts with sample memos in its books.
- **Uploaded logos are stored in `storage/`** and served by a route handler,
  because Next.js only serves `public/` files that existed at build time.
- The stock report is the Stock page itself (it has CSV export and print).
- **`output: "standalone"`** in `next.config.ts`, so GitHub can build a small
  self-contained server for the VPS. `pnpm start` still works and only prints
  a warning about it.
- **Migrations on the server use `scripts/migrate.mjs`, not the Prisma CLI.**
  The CLI and its engines are about 150 MB. The script writes the same
  `_prisma_migrations` rows, so `prisma migrate status` still works against
  the production database.
