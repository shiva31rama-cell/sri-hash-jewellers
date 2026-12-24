# SRI HASH Jewellers

A dynamic jewellery showcase and owner-managed jewellery business workspace built with Cloudflare Workers, D1 and R2. The public website is read-only; the authenticated owner portal controls branding, catalogue, media, custom-order records, precious-metal reference rates and customer billing.

[![Validate](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/validate.yml/badge.svg?branch=main)](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/validate.yml)
[![Worker + D1 integration](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/pages-d1-integration.yml/badge.svg?branch=main)](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/pages-d1-integration.yml)
[![Responsive tests](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/responsive-smoke.yml/badge.svg?branch=main)](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/responsive-smoke.yml)
[![CodeQL](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/shiva31rama-cell/sri-hash-jewellers/actions/workflows/codeql.yml)
![Last commit](https://img.shields.io/github/last-commit/shiva31rama-cell/sri-hash-jewellers)
![Top language](https://img.shields.io/github/languages/top/shiva31rama-cell/sri-hash-jewellers)
![Languages](https://img.shields.io/github/languages/count/shiva31rama-cell/sri-hash-jewellers)
![Repository size](https://img.shields.io/github/repo-size/shiva31rama-cell/sri-hash-jewellers)
![Commit activity](https://img.shields.io/github/commit-activity/m/shiva31rama-cell/sri-hash-jewellers)
![Stars](https://img.shields.io/github/stars/shiva31rama-cell/sri-hash-jewellers?style=social)
![Forks](https://img.shields.io/github/forks/shiva31rama-cell/sri-hash-jewellers?style=social)
![Open issues](https://img.shields.io/github/issues/shiva31rama-cell/sri-hash-jewellers)
![Pull requests](https://img.shields.io/github/issues-pr/shiva31rama-cell/sri-hash-jewellers)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![Cloudflare D1](https://img.shields.io/badge/Database-D1-orange?logo=cloudflare)
![Cloudflare R2](https://img.shields.io/badge/Storage-R2-orange?logo=cloudflare)
![Playwright](https://img.shields.io/badge/Tests-Playwright-2EAD33?logo=playwright)

> **Working branch: `main`.** Changes are committed directly to `main` for this project. Do not create development branches unless the owner changes this instruction.

## Project documentation

- [Complete technical and product documentation](docs/PROJECT_DOCUMENTATION.md)
- [Product scope and production gates](docs/PRODUCT_SCOPE.md)
- [Interview guide and technology explanations](docs/INTERVIEW_GUIDE.md)

## 1. Product at a glance

SRI HASH Jewellers has two connected interfaces:

- **Customer website:** read-only catalogue, brand information, approved customer stories, public market-reference cards and direct contact links.
- **Owner workspace:** private authenticated dashboard for business profile, dynamic branding, catalogue, gallery, media, custom orders, live market-rate references and multi-metal customer bill creation for gold, silver, platinum and palladium.

The customer website does not accept appointment, booking, public feedback, payment or checkout submissions. Customers contact the shop through WhatsApp, Instagram, YouTube, phone or email configured by the owner. The owner manually records orders received in-store or through those channels.

## 2. Features

### Public customer website

- Business name, subtitle, tagline, description, colours, logo and contact information are loaded from the owner-managed profile.
- Published jewellery designs, categories, search and device-local favourites.
- Gallery photographs and approved business information.
- Gold purity and hallmark education; no public gold calculator.
- Precious-metal spot references when the owner enables public display and the provider cache contains valid data.
- Customer custom-order statistics and curated customer stories with approved feedback, photographs and videos.
- WhatsApp, Instagram, YouTube, phone, email and business-location links.
- Customer content is read-only. No public customer order, booking or feedback form is provided.

### Private owner workspace

Open `/admin/`. Every `/api/admin/*` mutation requires an active owner session.

| Module | Owner capabilities |
|---|---|
| Overview | Website activity, published designs, bills, custom-order and customer-story counts |
| Business profile | Business name, subtitle, tagline, phone numbers, email, WhatsApp, social links, address and hours |
| Dynamic branding | Upload/replace logo variants, favicon and social-sharing image; update primary/accent colours |
| Catalogue | Add, edit, publish, hide and delete jewellery reference designs |
| Gallery | Publish, edit and remove approved images |
| Services / Locations | Manage services, branch/location names, addresses, phone numbers, map links and opening hours |
| Media library | Upload/optimize, generate WebP thumbnails, search/filter, edit file-name/visibility metadata, inspect dates/sizes/reference counts, monitor tracked storage, Trash/Restore/permanent delete |
| Custom orders & stories | Record in-store/WhatsApp custom work, track status, attach photos/videos and publish approved customer stories |
| Market rates | Refresh provider spot data, set owner business rates and choose which metals are public |
| Metal calculator | Estimate-only calculations for gold, silver, platinum and palladium |
| Bill creation | Save customer/item bills with photos, templates, payment records and custom fields |
| Reports | Opt-in first-party page and product activity |
| Customer reviews | Google review sync removed; customers use the business's official contact channels |

### Dynamic business profile

The owner profile is the source of truth for the customer-facing brand and contact details. It includes:

- Business name and subtitle.
- Tagline and description.
- Facebook, Instagram, YouTube, WhatsApp, phone and email channels.
- Primary and alternate phone numbers.
- WhatsApp number.
- Email, address/service area, working hours and map URL.
- Instagram, Facebook and YouTube URLs.
- Main logo, dark-background logo, favicon and Open Graph/social-sharing image.
- Primary and accent colours.
- Verified legal/GST details and privacy notice.

Brand assets are uploaded to R2 through the admin profile. The profile stores media IDs; the public API resolves only active public image assets to URLs. Public profile/content endpoints use `Cache-Control: no-store` so a fresh page load sees saved changes without waiting for an old 60-second API cache. New customer page loads receive the saved brand and contact details without a code deployment. Existing browser tabs may need a reload. New bills also store a snapshot of the active logo, brand subtitle and colours; changing the profile later does not rewrite issued bills.

Branch/office details are managed in the Locations module, not duplicated in the brand profile.

### Media optimization and storage warnings

- JPEG, PNG and AVIF uploads are decoded in the browser, resized to a maximum 2560-pixel dimension and converted to WebP only when the result is smaller.
- A 480-pixel WebP thumbnail is generated when browser decoding succeeds. Animated GIF, WebP and unsupported formats are preserved unchanged.
- Thumbnails are stored as separate R2 objects and tracked in D1. Trash, Restore and permanent deletion handle both original and thumbnail objects.
- The Media Library supports text/type/visibility filtering, file-name and visibility metadata editing, creation dates, original/thumbnail sizes and reference counts. Visibility changes are blocked while an asset is referenced. The Media Library reports the D1-tracked footprint, including active files, Trash and thumbnails. Default warning/critical thresholds are 7 GB and 9 GB, configurable with MEDIA_USAGE_WARNING_BYTES and MEDIA_USAGE_CRITICAL_BYTES.
- This is an app-managed storage estimate, not a live account-wide R2 meter or a billing forecast. Cloudflare measures standard R2 storage in GB-month; objects outside this application are not included.


## 3. Live precious-metal market data

The integration uses [GoldAPI.dev](https://goldapi.dev/) live spot data for:

- Gold (XAU)
- Silver (XAG)
- Platinum (XPT)
- Palladium (XPD)

The Worker calls four endpoints using the private `GOLDAPI_DEV_API_KEY` secret:

- `/api/v1/price/XAU/INR/24` — 24K gold reference.
- `/api/v1/price/XAG/INR` — silver.
- `/api/v1/price/XPT/INR` — platinum.
- `/api/v1/price/XPD/INR` — palladium.

The response's `gram` value is used as INR per gram; the provider symbol, currency, timestamp and positive price are validated. The browser never receives the API key. See the [API reference](https://goldapi.dev/docs/api-reference), [pricing](https://goldapi.dev/pricing) and [Terms of Service](https://goldapi.dev/terms).

### Refresh and usage limits

The current GoldAPI.dev Free plan documents 100 requests/hour. One refresh uses four provider calls. A persistent D1 guard atomically claims a refresh slot before any provider call, including failed attempts, and blocks concurrent clicks for 10 minutes. This limits the app to at most 24 provider calls/hour through this route even during provider errors. The admin dashboard shows the last attempt, last success and last error code. Refresh remains owner-triggered; the website reads cached D1 values rather than calling the provider for each visitor.

### Commercial attribution and limitations

GoldAPI.dev permits commercial display on the Free plan when a visible link to GoldAPI.dev is shown near displayed prices. The public Market rates section includes this link. Its Terms say the data is not an official benchmark, is supplied without accuracy/currentness/availability warranties and cannot be redistributed or resold through a separate API/feed without a separate agreement. The website labels these figures as indicative spot references; they are not IBJA/MCX authority rates or the shop's final retail quotation.

### Spot reference vs shop rate

These are deliberately separate values:

- **Spot market reference:** provider-supplied indicative market data.
- **Business rate:** rate chosen by the owner for the shop's own billing policy.

A saved bill stores its own rate and calculation snapshot. Later market changes never rewrite an existing bill. The Metal Desk offers **Use live spot** and **Use shop rate** buttons for the currently selected metal, plus a source/timestamp note. The bill snapshots store the metal type, applied rate, purity, rate basis and calculation. The legacy database column name `net_gold_weight` is retained for compatibility; the API and invoice expose the generic net-metal meaning.

The customer page labels the displayed figure as a spot reference and explains that final shop prices are confirmed separately. It does not imply that spot data is a guaranteed retail buying/selling price.

## 4. Customer custom orders and showcase

The **Custom orders & stories** module is an owner-entered record system for custom jewellery work received in-store, by phone or through WhatsApp. It is not an online checkout or public order form.

Each record stores:
- Internal customer name and phone (owner-only).
- Public display label (for example, “Customer from Bhimavaram”).
- Design title and private design notes.
- Status: enquiry, accepted, in progress, completed or cancelled.
- Customer feedback text approved for publication.
- Selected public image and video media IDs.
- Explicit consent to publish.
- Published/unpublished state.

The public customer dashboard shows:
- Distinct customers with completed custom work (aggregate count).
- Completed custom orders.
- Featured customer stories.
- Approved design photographs, videos and feedback.

**Privacy rule:** customer names, phone numbers and private notes are never returned by the public customer-stories API. A story can only be published when the order is completed and explicit customer consent is recorded. Aggregate counts are calculated from owner-entered D1 records; they are not independent verification of external sales.

Upload story photos/videos first through Media Library, then select the media in the custom-order record. Normal media deletion is blocked while a custom-order record references the asset.

## 5. Metal calculator vs customer bill

### Metal calculator — estimate only

The calculator is private to the owner. It supports gold, silver, platinum and palladium, and does not create a customer, bill number, payment record or tax invoice.

Calculation inputs:
1. Gross weight and non-gold deductions.
2. Net gold weight = gross weight − non-gold weight.
3. Purity as Touch (%), fineness (ppt) or supported karat.
4. Rate basis: a 24K/999 gold reference or a 999 pure-metal reference (purity adjusted once), or a rate already matching the selected purity.
5. Wastage: none, weight-based percentage or value-based percentage.
6. Making: per net gram, percentage of metal plus wastage or fixed amount.
7. Stone, other and hallmarking charges.
8. Discount and configured tax inputs where valid.

The backend recalculates submitted values and is authoritative. This is not a physical purity test, assay report or hallmark certificate.

### Customer bill — saved business record

The bill-creation module records:
- Customer name and contact information.
- Item name, description, quantity and unit.
- Gross/non-gold/net weight, purity, rate basis and applied rate.
- Wastage, making, stones, other charges, hallmarking, discount and applicable tax.
- Up to six private bill photographs.
- One of the existing ten bill templates.
- Cash, UPI and other initial payment records, references and notes.
- Later payment entries in the normalized payment ledger.
- Up to twelve owner-defined label/multiline-value fields, plus a separate customer-facing note. Internal owner notes are not printed.
- Bill number, full calculation snapshot, total, amount paid, balance and payment status.

Bill total, paid amount and balance are separate. Payment entries are manual records only; the site does not collect funds or initiate UPI/card/bank transfers. The API prevents a payment from exceeding the current outstanding balance.

GST invoice mode requires verified business registration and required invoice inputs. Verify tax treatment with a qualified tax professional before issuing real tax invoices.

## 6. Technology stack

| Technology | Responsibility |
|---|---|
| HTML5 | Public storefront and owner portal markup |
| CSS3 | Responsive customer/admin UI, themes and brand styling |
| JavaScript ES modules | Browser behavior, routing, form handling and API clients |
| Cloudflare Workers | Server-side API execution, auth, validation and data access |
| Workers Static Assets | Serves the `site/` public and admin files |
| Cloudflare D1 (SQLite) | Business profile, catalogue, locations, media metadata, custom orders, rates, bills and payments |
| Cloudflare R2 | Public brand/catalogue/gallery/customer-story media and private bill photos |
| Wrangler | Local development, migration management, build and deployment |
| SQL migrations | Ordered, additive database changes |
| Web Crypto API | Password hashing/session signing support |
| Playwright | Browser-level workflow and responsive testing |
| GitHub Actions | Syntax, unit, SQL migration, Worker integration and responsive checks |
| GoldAPI.dev REST API | Live spot references for four precious metals |
| jsPDF + html2canvas (loaded on PDF export) | Multi-page customer bill PDF downloads |

No React, Firebase customer authentication, POS, payment gateway or inventory system is currently used in this repository.

## 7. Architecture and data flow

```mermaid
flowchart TD
  C[Customer browser] --> A[Workers Static Assets]
  O[Owner browser /admin] --> A
  C --> P[Public Worker API]
  O --> S[Authenticated Admin Worker API]
  P --> D[(Cloudflare D1)]
  S --> D
  S --> R[(Cloudflare R2)]
  P --> R
  S --> M[GoldAPI.dev API]
  M --> S
  D --> P
  D --> S
```

- Customer GET routes expose only published public records and approved customer stories.
- Owner routes authenticate the signed HttpOnly session before any mutation.
- R2 stores media bytes; D1 stores metadata, references and business records.
- Market-rate refresh is performed by the Worker using a server-side secret; D1 stores the latest snapshot.
- Bills store calculation snapshots and payment ledger rows separately.

## 8. Important API routes

### Public GET routes

| Route | Purpose |
|---|---|
| `GET /api/health` | Worker/D1/R2 health metadata |
| `GET /api/public/profile` | Published business and brand profile |
| `GET /api/public/products` | Published catalogue |
| `GET /api/public/services` | Published services |
| `GET /api/public/locations` | Published office/branch details |
| `GET /api/public/gallery` | Published gallery media |
| `GET /api/public/market-rates` | Owner-enabled cached spot references |
| `GET /api/public/customer-stories` | Aggregate counts and consented completed stories |
| `GET /api/media/:id` | Public media; private media requires owner auth |

### Owner routes (authenticated)

| Route | Purpose |
|---|---|
| `GET/PUT /api/admin/settings` | Business profile, branding and public visibility |
| `GET /api/admin/dashboard` | Owner dashboard aggregates |
| `GET /api/admin/market-rates` | Market and owner business rates |
| `POST /api/admin/market-rates/refresh` | Server-side provider refresh |
| `PUT /api/admin/market-rates` | Owner business rate and public visibility |
| `GET/POST /api/admin/custom-orders` | List/create custom-order records |
| `PUT/DELETE /api/admin/custom-orders/:id` | Update/delete custom-order records |
| `GET/POST /api/admin/media` | List/upload media |
| `DELETE /api/admin/media/:id` | Move media into Trash |
| `POST /api/admin/media/:id/restore` | Restore trashed media |
| `DELETE /api/admin/media/:id/permanent` | Permanently delete trashed media |
| `GET/POST/PUT /api/admin/gold-bills` | Bill creation/history |
| `POST /api/admin/gold-bills/:id/payments` | Record subsequent manual payment |

The old public booking and feedback POST routes return HTTP 410. They do not create new customer submissions.

## 9. Database migrations

| Migration | Purpose |
|---|---|
| `0001_initial.sql` | Admin, settings, media, products, services, locations, legacy booking/feedback tables, analytics and review cache |
| `0002_gallery.sql` | Gallery |
| `0003_public_rate_limits.sql` | Legacy public rate-limit data |
| `0004_gold_billing.sql` | Bill sequence and bill records |
| `0005_gold_bill_media.sql` | Bill photo relations |
| `0006_media_trash.sql` | Soft-delete and Trash index |
| `0007_gold_bill_document_kind.sql` | Estimate vs customer bill document kind |
| `0008_gold_bill_payments.sql` | Normalized payment ledger |
| `0009_market_rates_custom_orders.sql` | Metal-rate cache/business rates and custom-order/story records |
| `0010_multi_metal_bills.sql` | Adds a metal type to saved customer bills; existing bills default to gold |
| `0011_market_refresh_guard.sql` | Adds an atomic D1 refresh guard so failed/concurrent attempts cannot bypass the 10-minute provider cooldown |
| `0012_media_thumbnails.sql` | Adds thumbnail object metadata and corrects legacy provider labels to GoldAPI.dev |

Migrations are additive. Do not reset or recreate the existing production D1 database.

## 10. Security, privacy and reliability

- Admin routes require a signed owner session and active admin record.
- Passwords are hashed server-side with PBKDF2-HMAC-SHA256 at the Cloudflare Workers production ceiling (100,000 iterations) and a separate secret HMAC pepper. This is a platform-constrained compromise, not equivalent to OWASP's 600,000-iteration PBKDF2 recommendation; retain a high-entropy owner password and login rate limiting, and plan migration to an Argon2id-capable or managed identity service.
- The PASSWORD_PEPPER is separate from SESSION_SECRET, must be generated randomly, and must remain stable. Rotating it requires owner password resets.
- Secrets are Cloudflare Worker secrets, never source-controlled.
- Provider keys are never sent to the browser.
- Public APIs return published/consented data only.
- Customer phone, internal name and private design notes remain owner-only.
- Customer stories require explicit consent and completed status.
- Bill photos are private and require an authenticated owner session.
- Trashed media is removed from public routes; Restore checks that the R2 object still exists.
- Permanent media deletion is blocked while active records reference the media.
- Existing external copies or cached downloads cannot be recalled after permanent deletion.
- Market spot and owner business rate are separate; historical bills retain their own snapshot.
- Analytics are opt-in; session counts are not verified unique people.

## 11. Local development

Requirements: Node.js 22+ and npm.

1. Clone the repository and install the local toolchain:
   ```bash
   npm install --no-save --package-lock=false wrangler@4 playwright
   ```
2. Create local-only `.dev.vars` from `.dev.vars.example`.
3. Apply migrations to isolated local D1:
   ```bash
   npx wrangler d1 migrations apply sri-hash-jewellers --local --config wrangler.toml
   ```
4. Start the local Worker:
   ```bash
   npx wrangler dev --local
   ```
5. Run tests:
   ```bash
   node --test scripts/gold-calculation.test.mjs
   node --test scripts/api-routes.test.mjs
   node scripts/responsive-smoke.mjs
   ```
6. The GitHub Actions Worker integration workflow starts a disposable local Worker/D1 instance and uses Playwright to exercise owner/customer flows.

## 12. Production setup and deployment

Before deploying:

1. Verify the intended Cloudflare account and D1 database ID in `wrangler.toml`.
2. Check remote migration status:
   ```bash
   npx wrangler d1 migrations list sri-hash-jewellers --remote --config wrangler.toml
   ```
3. Apply only pending additive migrations after reviewing the target:
   ```bash
   npx wrangler d1 migrations apply sri-hash-jewellers --remote --config wrangler.toml
   ```
4. Confirm the R2 binding `MEDIA` points to `srihashpictures`.
5. Configure Worker secrets:
   ```bash
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put PASSWORD_PEPPER
   npx wrangler secret put ADMIN_SETUP_TOKEN
   npx wrangler secret put GOLDAPI_DEV_API_KEY
   ```
6. Use a strong one-time setup token to create the owner, then remove/rotate the setup secret.
7. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
8. Verify `/api/health`, public profile, customer stories, owner sign-in, R2 upload/Trash/Restore, market-rate refresh, bill photos, payment ledger and print/export on the deployed domain.

If Wrangler reports D1 API error 7403, the active OAuth session or API token lacks the required D1 permission. Cloudflare documents 7403 as a service authorization failure. Create an account-scoped API token with Account > D1 > Edit, then set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the current terminal session. Do not paste the token into Git, .dev.vars, a chat or a command history. Remove the temporary environment variables when finished. If the account member itself lacks D1 Edit, an account administrator must grant the role. Do not bypass this error by recreating the database.

Do not run a remote migration or deployment until the account/database target and secrets have been checked. Local CI does not prove production bindings or production data correctness.

## 13. Testing and quality gates

GitHub Actions includes:

- **Validate:** JavaScript syntax, gold calculation tests, API/security tests and SQL migrations in SQLite.
- **Worker + D1 integration:** disposable local D1, Wrangler Worker and Playwright customer/admin workflows, including thumbnail serving and media-usage calculations.
- **Responsive browser tests:** customer and admin UI at seven viewport widths.
- **CodeQL:** static security analysis for JavaScript.

A passing test badge reports the latest workflow state; it is not a guarantee of tax compliance, market data accuracy, production configuration or accessibility conformance.

## 14. Interview explanation

**30-second explanation**

> “I built SRI HASH Jewellers as a jewellery showcase and owner-management platform using Cloudflare Workers, D1 and R2. Customers browse the public catalogue, approved custom-order stories and cached precious-metal references, then contact the shop directly. The owner manages the brand profile, logo, social links, catalogue, customer custom orders, media, market rates and billing through a protected admin portal. The Gold Calculator is estimate-only; customer bill creation stores a calculation snapshot and separate cash/UPI payment ledger. GitHub Actions runs API, database, Worker integration and responsive browser tests.”

**Explain the market-rate flow**

> “The browser never receives the market API key. The owner clicks refresh; the Worker calls GoldAPI.dev's four INR endpoints, validates symbol, currency, per-gram price and timestamp, then stores the complete snapshot in D1. The storefront reads cached values and shows the required provider attribution link. The owner sets separate business rates. A saved bill snapshots its metal, rate basis and calculation so future updates do not rewrite old bills.”

**Explain custom customer stories**

> “Custom orders received offline or on WhatsApp are recorded by the owner. The customer phone and internal notes stay private. Only completed work with explicit publication consent can be featured publicly. Customer counts are aggregates from those owner-entered records, not claims generated from page views.”

## 15. GitHub badges vs GitHub profile achievements

The badges at the top of this README are repository status/metadata badges generated from GitHub Actions and repository data. They update automatically.

GitHub profile achievements (such as Pull Shark, YOLO, Quickdraw, Galaxy Brain or Starstruck) are separate platform awards. A repository owner cannot award them manually. They are earned through genuine GitHub activity. Do not create spam issues, meaningless pull requests or artificial stars just to chase achievements.
