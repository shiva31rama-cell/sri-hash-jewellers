# SRI HASH Jewellers

A customer-facing jewellery showcase and private owner-management and billing workspace for SRI HASH Jewellers, Bhimavaram, Andhra Pradesh.

**Current product model:** the public website is read-only. Customers browse owner-published information and designs, then contact the business through owner-managed WhatsApp, Instagram and YouTube links. All catalogue, media, business-profile, gold-calculation and billing changes are performed by authenticated owners under `/admin/`.

The application uses Cloudflare Workers, Workers Static Assets, D1 and R2. The existing file-based handler source in `functions/` is compiled by Wrangler into the Worker entry point.

**Working branch: `main`.** Project changes are committed directly to `main`; do not create development branches for this project.

## Customer website — public and read-only

The public storefront is served from `site/`. It presents:

- Business introduction, owner-managed business profile and published contact information.
- Published jewellery reference designs, categories, search and device-local saved favourites.
- Published gallery photographs and business services/locations.
- Owner-managed WhatsApp contact, Instagram profile and YouTube channel links.
- Publicly visible business/purity information and approved brand content.

Customers cannot submit appointment, booking or website-feedback forms. The corresponding POST API endpoints return HTTP 410 and do not create new records. Historical appointment and feedback tables are retained in D1 for safe schema/data continuity; they are not part of the current customer workflow or admin navigation.

There is no public gold calculator. Gold valuation and bill creation are private owner tools.

Catalogue records are reference designs, not verified live stock. They do not imply current availability, price, weight, purity, hallmark status or a confirmed order. Product enquiry links prepare a WhatsApp message when the owner has configured a valid WhatsApp number.

## Private owner workspace

Open `/admin/`. The application requires an active administrator session for every `/api/admin/*` route. Main owner modules:

- **Overview:** published catalogue and gallery counts, saved-bill counts and opt-in website activity.
- **Catalogue:** create, edit, publish, hide and delete jewellery reference designs.
- **Gallery:** select approved public media and manage customer-visible gallery entries.
- **Services and locations:** owner-managed business information displayed on the public storefront.
- **Media library:** upload, list and preview active images/videos; move unused files to Trash; restore files; permanently delete or empty Trash.
- **Business profile:** manage name, description, address, hours, phone, WhatsApp, Instagram, YouTube, social/review links, gold reference settings and private registration details.
- **Google reviews:** admin-side review integration surface; live import requires owner-authorized Google OAuth configuration.
- **Reports:** opt-in first-party activity summaries.
- **Gold calculator:** estimate-only workspace. It does not save a bill, collect customer details or record payments.
- **Bill creation:** create a customer bill/estimate using entered customer and item data, photos, manual payment records and owner-defined additional fields. It supports ten existing bill layouts, a saved history, print/Save PDF and PNG/SVG image export.

## Gold calculator and customer bill are different workflows

### Gold calculator

Use this to estimate a jewellery item's metal value and compare charge methods. It does not generate a bill or claim to test physical purity.

The calculation engine uses these explicit inputs:

1. Gross weight and non-gold deductions.
2. Net gold weight = gross weight minus non-gold weight.
3. Purity as Touch (%), fineness (parts per thousand) or supported karat grade.
4. Rate basis: a 24K/999 reference rate (purity-adjusted once) or a rate already matching the selected purity.
5. Wastage: none, weight-based percentage or value-based percentage.
6. Making: per net gram, percentage of metal plus wastage, or fixed amount.
7. Stone, other and hallmarking charges.
8. Discount and, only when valid owner registration and required tax data are present, the configured GST calculation.

The backend recalculates the submitted values. The browser preview is for owner convenience; the server result is authoritative. A calculator result is not a purity test, assay report, hallmark certificate, guaranteed resale price or tax opinion.

### Customer bill creation

A customer bill is a persistent business record, not merely a calculation. It captures:

- Customer name and contact information.
- Item name, description, quantity/unit and entered weight/purity/rate details.
- Up to six private item photographs when R2 is configured.
- The selected standard bill layout.
- The complete price breakdown and an immutable calculation/business snapshot.
- Manual payments received through cash, UPI or other methods, UPI reference and notes.
- Outstanding balance/payment status.
- Up to twelve additional owner-defined label/value fields per bill (for example, exchange weight, order reference or delivery note).

The bill total and payment ledger are separate. Initial amounts and later payment entries are stored in `gold_bill_payments`; an additional payment cannot exceed the remaining balance. Recording a cash/UPI payment is a manual accounting entry only—this website does not initiate or collect payments.

A non-tax customer bill is distinguished from a GST tax-invoice state. Tax invoice use remains locked behind configured registration details and required recipient/HSN/place-of-supply data. A qualified tax adviser must verify the applicable tax treatment before real tax invoices are issued.

## Architecture

```text
Customer browser
  |
  +-- GET public pages and published content
  |      |
  |      +-- Workers Static Assets: site/
  |      +-- Worker API: /api/public/*
  |      +-- WhatsApp / Instagram / YouTube (external links)
  |
Owner browser (/admin/)
  |
  +-- Signed HttpOnly owner session
  +-- Worker API: /api/admin/*
         |
         +-- D1 (DB): profile, catalogue, services, locations,
         |            analytics, media metadata, bill snapshots,
         |            bill images and payment ledger
         |
         +-- R2 (MEDIA): public media and private bill attachments
```

### Current Worker build configuration

`wrangler.toml` points Wrangler to:

- Worker entry point: `./dist/worker/index.js`.
- Build command: `npx wrangler pages functions build --outdir=./dist/worker`, which compiles the existing `functions/` handler tree.
- Static assets: `./site`.
- API worker-first paths: `/api` and `/api/*`.
- D1 binding: `DB`.
- R2 binding: `MEDIA`, bucket `srihashpictures`.

The Pages-only `site/_routes.json` is excluded from the static asset output using `site/.assetsignore`. The app is deployed as a Cloudflare Worker using the Workers Builds command `npx wrangler deploy`, not as a Pages project.

The R2 binding is now declared in Wrangler. A successful local/CI test does not prove that the production Worker has the binding, or that production R2 objects/permissions are configured. Verify the deployed Worker settings and health endpoint after deployment.

## Database migrations

Migration files are additive and ordered:

- `0001_initial.sql` — original admin, profile, catalogue, service, location, booking/feedback history, analytics, media and Google-review tables.
- `0002_gallery.sql` — gallery records.
- `0003_public_rate_limits.sql` — public submission rate limiting retained for older endpoints/history.
- `0004_gold_billing.sql` — bill sequence and bill records.
- `0005_gold_bill_media.sql` — multiple bill-photo relations.
- `0006_media_trash.sql` — soft-delete timestamp and Trash index for media.
- `0007_gold_bill_document_kind.sql` — separates valuation estimates from customer bills.
- `0008_gold_bill_payments.sql` — normalized cash/UPI/other payment ledger.

The three latest migrations are additive; they do not recreate the existing database. Before production use, check migration status and apply only the unapplied migrations to the intended D1 database. Never reset or recreate the existing production D1 database.

## Security and configuration

Owner authentication uses a signed HMAC session in an HttpOnly, Secure, SameSite=Strict cookie, validates the active admin record on authenticated requests, and hashes passwords using PBKDF2-HMAC-SHA-256. These controls still require security testing in the actual deployed environment.

Set secrets in the Cloudflare Worker under **Settings → Variables and Secrets**:

- `SESSION_SECRET` — required for signing owner sessions.
- `ADMIN_SETUP_TOKEN` — one-time first-owner setup token; remove it after setup.
- `LOGIN_RATE_SALT` — optional independent rate-limit hashing salt.
- Google OAuth secrets — only if the owner configures the Google Business Profile review import.

Never commit real secrets or paste their values into chat or source code.

Public product/gallery media is intended for owner-approved public assets. Private bill photos require an authenticated owner session. Media deletion normally moves an unreferenced asset to Trash; Restore checks that its R2 object still exists. Delete Forever/Empty Trash permanently deletes the R2 object and metadata. Copies already downloaded or cached by others cannot be recalled.

## Local development and testing

Use Node.js 22 or a current supported Node.js release.

1. Create local-only variables by copying `.dev.vars.example` to `.dev.vars`.
2. Apply migrations to the isolated local D1 database:
   ```bash
   npx wrangler d1 migrations apply sri-hash-jewellers --local --config wrangler.toml
   ```
3. Start the Worker locally:
   ```bash
   npx wrangler dev --local
   ```
4. Run validation:
   ```bash
   node --test scripts/gold-calculation.test.mjs
   node --experimental-default-type=module --test scripts/api-routes.test.mjs
   node scripts/responsive-smoke.mjs
   ```
5. The Worker + local D1 browser integration workflow is defined in `.github/workflows/pages-d1-integration.yml`.

GitHub Actions validation tests JavaScript syntax, gold calculations, API behavior and SQL migrations in an isolated SQLite database. Responsive browser tests cover seven viewport widths. The Worker integration test runs local Wrangler, isolated D1 and Playwright flows; it does not touch production D1 or prove production deployment.

Production still requires:
- Apply migrations 0006–0008 to the intended D1 database.
- Confirm Worker D1 and R2 bindings.
- Set production secrets securely.
- Complete owner setup.
- Test public pages, social links, admin login, R2 upload/trash/restore, bill photo access, payment ledger and actual print output on the deployed Worker.

## Current limitations / not implemented

- No customer appointment or feedback forms.
- No customer accounts or Google sign-in.
- No online payment gateway; payments are manually recorded by the owner.
- No automatic stock/inventory accounting, POS, shipping or loyalty.
- No automatic SMS/email/WhatsApp notifications.
- No external live precious-metal market feed; the owner supplies and timestamps business reference rates.
- No full dynamic logo/favicon/social-sharing brand-asset manager yet.
- No image compression/thumbnail pipeline or R2 usage-threshold notifications yet.
- Google Business Profile review synchronization requires OAuth configuration and production verification.
- No claim is made that a production Worker deployment, R2 binding or GST compliance has been verified.

