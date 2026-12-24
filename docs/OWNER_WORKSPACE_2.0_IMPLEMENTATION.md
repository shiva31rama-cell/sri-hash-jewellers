# SRI HASH JEWELLERS — Owner Workspace 2.0 implementation notes

## Upgrade approach

This work extends the existing SRI HASH Jewellers application. It does not replace the current Cloudflare Worker, D1 database, R2 media bucket, customer storefront, owner login, catalogue, gallery, custom-order stories, gold calculator, market-rate reference or detailed gold-bill workflow.

All new schema changes are additive migrations. Existing migrations 0001–0012 are retained. Migrations 0013–0015 add business-management records; they have **not** been applied to production D1 as part of this branch.

The public storefront remains a read-only jewellery showcase. It has no booking, appointment, request, enquiry or public feedback forms. Customers reach the business using the existing WhatsApp, telephone and social links.

## Current additions in this branch

### Owner screens

- Overview: operational totals read from business records.
- Customers: owner-managed customer profiles, archive action and customer ledger.
- Suppliers: supplier directory.
- Inventory: SKU register, opening quantity, purity, HUID/barcode fields, reorder levels, controlled adjustments and per-item movement history.
- Purchases: supplier purchase receipt, inventory receipt and later supplier payment recording.
- POS & sales: multi-item invoice creation (up to 20 lines), payment recording and stock reduction. Invoice lines preserve item snapshots and update stock in one D1 batch.
- Old-gold exchange: customer approval, selected purity-specific metal account, weight/purity valuation preview, exchange receipt and ledger posting.
- Metal stock: separate fine-metal balances by metal and purity, with controlled adjustments and movement history.
- Karigars and jobs: assign metal from a fine-metal account, record returned metal and wastage, and require reconciliation before completion.
- Repairs: customer-linked repair intake and status tracking.
- Expenses: expense entry and auditable voiding.
- Accounts & cash: opening balances by payment channel, movement-based channel summaries, customer receivables, customer credit balances and supplier payables.
- Business reports: date-filtered sales, purchases, expenses, exchange receipts, metal movements and inventory snapshot, with CSV export.

### Customer-facing screen

- Existing Forest, Ivory and Midnight visual themes remain.
- English/Telugu selector covers storefront navigation, key headings, generated card labels, empty states and rate notices.
- Owner-entered product names, categories, descriptions, service copy and location details remain in the language entered by the owner; they are not machine-translated.
- The owner workspace now has a persistent English/Telugu selector for navigation and common operational labels. Translation coverage is still partial and must be expanded before claiming full bilingual support.

## New database migrations

- `0013_business_management_core.sql`
  - Customers, suppliers, stock items and stock movements.
  - Purchase receipts, purchase lines and supplier payments.
  - POS sales, sale lines and sale payments.
  - Customer ledger, expenses, karigars, karigar jobs, repairs and audit events.
- `0014_metal_stock_ledger.sql`
  - Fine-metal accounts and metal movements.
  - Adds the optional metal-account link to karigar jobs.
- `0015_exchanges_and_account_openings.sql`
  - Old-gold exchange receipts.
  - Payment-channel opening balances.

The migrations preserve the existing application tables. Do not reset or recreate the production D1 database.

## Numeric and transaction model

- Money is persisted as integer paise.
- Weights are persisted as integer milligrams (0.001 g resolution).
- POS sale posting updates the invoice, inventory quantity, stock-movement record, payment record, customer ledger and audit event as a D1 batch.
- Purchase receiving updates purchase records, SKU stock, stock movements, supplier payment records and audit events.
- Customer-linked sales post a debit to the customer ledger; payments and old-gold exchange credits post credits. Receivables are calculated from customer-ledger balances plus walk-in sale balances.
- Fine-metal issues and returns are tracked independently from piece-count inventory. A karigar job can be completed only when cumulative returned weight plus recorded wastage reconciles to the issued metal.
- Exchange valuation is recalculated on the Worker: net weight × purity gives fine weight; fine weight × rate per gram gives gross valuation; deductions are subtracted. The selected fine-metal account must match the exchange metal and purity, and customer approval is mandatory.

## Business API boundary

New endpoints live under `/api/admin/business/*` and are dispatched only after the existing owner-session authentication check.

- `overview`
- `customers`, `customers/:id`, `customers/:id/archive`, `customers/:id/ledger`
- `suppliers`
- `inventory`, `inventory/:id/adjust`, `inventory/:id/movements`
- `purchases`, `purchases/:id/payments`
- `sales`, `sales/:id/payments`
- `expenses`, `expenses/:id/void`
- `metal-stock`, `metal-stock/:id/adjust`, `metal-stock/movements`
- `karigars`, `karigar-jobs`, `karigar-jobs/:id/return`
- `repairs`, `repairs/:id`
- `exchanges`
- `accounts`, `accounts/opening`
- `reports?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `audit`

## Scope that is not complete yet

This branch is a staged foundation, not a claim that all 13 modules are production-complete.

- Multi-user staff accounts, role-based permissions, manager/billing/stock/accountant/karigar login and two-factor authentication are not implemented; the new APIs currently use the existing owner session.
- POS supports up to 20 sale lines with stock deduction and payment posting. Sale returns, exchange of finished jewellery, credit notes, estimate/advance-receipt documents, printable statutory invoices, PDF generation and WhatsApp bill delivery remain to be built.
- The new inventory register is not yet linked to the existing public catalogue products or the existing detailed gold-bill line items. Those data sets are intentionally not auto-merged.
- Supplier purchase returns, supplier ledger statements and complete purchase tax configuration remain outstanding.
- Cash/UPI/bank/card balances are only movement summaries (opening balance + sales payments − supplier payments − posted expenses). Transfers, cash withdrawals, deposits, reconciliation and complete double-entry accounting are not yet implemented. These balances are not a statutory balance sheet.
- Reports currently export CSV, not Excel/PDF. The “sales less purchases and expenses” comparison is not accounting profit or loss.
- Customer loyalty points, scheduled reminders, branch management, barcode/QR generation and scanner workflows remain outstanding.
- Secure backup/restore operations, full disaster-recovery testing, staff activity reports and expanded audit review tools remain outstanding.
- English/Telugu coverage is currently partial.

## Validation and release controls

- The work is isolated on branch `owner-workspace-2.0-foundation` and draft PR #3.
- No production deployment or production migration is performed by this implementation branch.
- Run syntax, API/security, migration, Worker/D1 integration, responsive browser and CodeQL checks against the latest PR commit.
- Before staging, inspect the destination D1 migration history and verify a restorable backup.
- Apply migrations 0013–0015 to an isolated staging D1 database first; seed no fake operational business records in production.
- Only after staging workflows and owner acceptance should a reviewed release be merged and deployed. Production migrations must be scheduled and approved separately.
