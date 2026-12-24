# SRI HASH Jewellers — Project and Interview Guide

## 1. Explain it simply

SRI HASH Jewellers is a read-only public jewellery showcase connected to a private owner management and billing workspace. Customers browse owner-approved designs and business information, then contact the business through owner-managed WhatsApp, Instagram and YouTube links. The owner manages the public content, catalogue, photos, services, locations, social links and bills from the protected admin portal.

The Gold Calculator is a non-saving valuation tool. Customer Bill Creation is a separate transaction-recording workflow that stores customer/item details, images, manual payment entries and owner-defined extra fields.

The current deployment architecture uses Cloudflare Workers, Workers Static Assets, D1 and R2. The project is not an online payment system, POS or automatic stock/inventory system.

Interview introduction:

> “I built a jewellery showcase and a separate authenticated owner workspace. The public storefront is read-only and displays owner-published designs and business information. Customers contact the shop using WhatsApp and the official social channels; there are no appointment or feedback submission forms. The owner uses a Cloudflare Worker API and D1 database to manage the catalogue, business profile, media metadata, gold valuation and customer bills. The Gold Calculator estimates metal value from entered assumptions, while Bill Creation records the actual customer/item details, photos, cash/UPI payments and balance due.”

## 2. Architecture

```text
Customer browser                         Owner browser
      |                                      |
      | public read-only site                | /admin/
      v                                      v
Workers Static Assets                 Owner UI + signed session
      |                                      |
      +------------------+-------------------+
                         |
                  /api/* Worker routes
                         |
           authentication + validation
                  /             \
                 v               v
             Cloudflare D1    Cloudflare R2
             business data    media objects
```

- Static customer/admin files are served from `site/`.
- Existing file-based handlers in `functions/` are compiled by Wrangler into `dist/worker/index.js`.
- `/api` and `/api/*` are sent through the Worker first; other requests use Workers Static Assets.
- The Worker uses the D1 binding `DB` and R2 binding `MEDIA`.
- Customers can read published business data. Every owner mutation route is under `/api/admin/*` and requires an active owner session.

## 3. Customer workflow — read-only

1. The visitor opens the public home page.
2. The visitor browses published jewellery designs, categories, gallery, services and business information.
3. Saved favourites remain local to the visitor's device; they do not modify business records.
4. A product enquiry prepares a WhatsApp message when the owner has configured the number.
5. The visit section exposes owner-managed WhatsApp, Instagram and YouTube links.
6. No customer appointment, booking, feedback or public gold-calculator form is provided. The corresponding legacy POST APIs return HTTP 410 without writing new rows.

The public catalogue is a reference collection. It does not establish live stock, price, measured weight, purity, hallmark status or availability.

## 4. Owner workflow

1. The owner opens `/admin/` and signs in using a protected owner session.
2. The owner manages business information and social URLs; the public profile API returns the approved values to the storefront.
3. The owner adds, edits, publishes or hides catalogue designs and gallery items.
4. The owner uploads images and videos into the media library. A normal delete moves an unreferenced file into Trash; the owner can preview it privately, restore it, or permanently remove it.
5. The owner uses the Gold Calculator for estimate-only work.
6. The owner uses Bill Creation for a persistent customer bill with customer/item data, up to six photos, template selection, manual cash/UPI/other payments and up to twelve additional label/value fields.
7. The generated bill uses a saved calculation/business snapshot and can be viewed, printed or exported as an image. Subsequent payments are recorded in a separate payment ledger and the outstanding balance is recomputed from that ledger.

## 5. Gold Calculator vs Customer Bill

### Gold Calculator

- Used to understand a metal value or compare charge assumptions.
- No customer record, bill number, saved bill, photo or payment is required.
- Supports gross/non-gold/net weight, purity, rate basis, wastage, making, stones, other charges, hallmarking, discount and configured tax calculation.
- The backend calculation is authoritative; browser preview is for immediate feedback.
- It is an estimate from entered values, not a physical purity test, assay report or hallmark certificate.

### Customer Bill Creation

- Requires a customer name and records customer contact information where provided.
- Records item name/description, quantity/unit, weight, purity, rate and full price breakdown.
- Can include up to six private item photographs.
- Supports ten existing bill layouts.
- Records cash, UPI and other initial payments, UPI reference and notes.
- Allows additional payment entries after bill creation.
- Shows total, total paid, balance due and unpaid/partial/paid status.
- Supports up to twelve owner-defined label/value fields that are stored in the bill snapshot and printed on the document.

The bill total is not the same as the amount paid. Recording a payment is a manual bookkeeping entry; the website does not initiate UPI, card or bank payments.

A GST tax-invoice mode is only available when the business profile and invoice inputs satisfy the current checks. A tax adviser must verify tax treatment and invoice particulars before business use.

## 6. Technology and responsibilities

| Technology | Responsibility |
| --- | --- |
| HTML, CSS, JavaScript | Customer and owner interfaces |
| Cloudflare Workers | API execution and server-side rules |
| Workers Static Assets | Serves public storefront and admin shell |
| Wrangler | Compiles handlers, local development and deployment |
| Cloudflare D1 / SQLite | Business profile, catalogue, media metadata, bills and payment ledger |
| Cloudflare R2 | Public photos and private bill attachments |
| SQL migrations | Versioned schema additions |
| PBKDF2-HMAC-SHA-256 | Owner password hashing |
| Signed HttpOnly cookie | Owner session |
| GitHub Actions | Syntax, regression, migration, responsive and integration checks |
| Playwright | Browser-level workflow tests |

The app does not currently use Firebase customer accounts, a live market-rate provider, payment gateway, POS or automatic inventory system.

## 7. Database and migration workflow

The existing migration set includes:

- `0001_initial.sql`: administrators, settings, media metadata, products, services, locations, legacy appointment/feedback tables, analytics, login attempts and review cache.
- `0002_gallery.sql`: gallery records.
- `0003_public_rate_limits.sql`: public submission rate-limit data retained for legacy compatibility.
- `0004_gold_billing.sql`: bill numbering and bill snapshots.
- `0005_gold_bill_media.sql`: bill-to-photo relations.
- `0006_media_trash.sql`: media soft-delete marker and index.
- `0007_gold_bill_document_kind.sql`: distinguishes estimates from customer bills.
- `0008_gold_bill_payments.sql`: normalized manual payment ledger.

The latest three migrations are additive. They do not recreate or reset the existing database. Confirm the target D1 ID, migration history and unapplied migrations before changing production.

## 8. Security and operational boundaries

- All `/api/admin/*` endpoints validate the signed owner session and active admin record.
- Customers cannot access owner APIs using the public storefront.
- Customer booking and feedback POST endpoints are retired and return 410.
- Private bill photos require an authenticated owner session.
- Trashed media is filtered out of public queries and URLs; only an authenticated admin preview endpoint can view a trashed object.
- Permanent deletion requires the media to be in Trash and checks references to products, gallery, feedback and bills.
- Secrets such as `SESSION_SECRET` and `ADMIN_SETUP_TOKEN` belong in Cloudflare Worker secrets, not Git.
- R2 media copies already downloaded/cached by others cannot be recalled after deletion.
- The calculator is not a purity test, hallmark verification, assay certificate or guaranteed sale price.
- Manual payment records do not collect funds; they only record money received outside the website.

## 9. Testing status and gaps

Automated checks cover:
- JavaScript syntax.
- Gold calculation test cases.
- API security and validation behavior.
- Migration application to an isolated SQLite database.
- Customer/admin browser responsiveness at seven viewport widths.
- Local Worker + D1 browser integration for read-only storefront, owner login, social links, catalogue CRUD, calculator/bill separation, bill creation, custom fields and payment ledger.

These checks do not prove production deployment, production D1 migrations, production R2 permissions, actual R2 image quality, tax compliance, external Google API OAuth, accessibility conformance or assistive-technology behavior. Those require separate production and business verification.

## 10. Suggested interview walkthrough

1. Show the customer homepage and explain that published content is read-only.
2. Open catalogue and gallery. Explain how owner-managed D1 data controls public visibility.
3. Show WhatsApp, Instagram and YouTube links and explain that the URLs are configured by the owner.
4. Sign in to the admin portal and show catalogue, profile and media management.
5. Open the Gold Calculator and explain net weight, fineness, rate basis, wastage, making and charges.
6. Open Bill Creation and show a customer/item record, photo attachment, payment received, balance due and custom additional fields.
7. Open the migrations and explain how the bill document type, media Trash and payment ledger are added without recreating the database.
8. Explain the Worker/Static Assets/D1/R2 data flow and the limits of local CI versus production verification.
