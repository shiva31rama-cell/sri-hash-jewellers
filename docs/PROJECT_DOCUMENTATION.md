# SRI HASH Jewellers — Complete Project Documentation

**Project:** SRI HASH Jewellers  
**Repository:** https://github.com/shiva31rama-cell/sri-hash-jewellers  
**Primary branch:** `main`  
**Architecture:** Cloudflare Workers + Workers Static Assets + D1 + R2  
**Document purpose:** Product requirements, architecture, workflows, data model, security, operations, testing and interview explanation.

---

## 1. Executive summary

SRI HASH Jewellers is a jewellery business showcase and private owner-management platform. The customer website is a read-only presentation layer. The authenticated owner portal manages business identity, public content, media, custom orders, cached precious-metal reference prices, gold calculations and customer bills.

The application deliberately separates:
- Public browsing from owner mutations.
- Market spot reference from the shop's applied business rate.
- A quick valuation from a saved customer bill.
- Customer private information from consented public customer stories.
- R2 media objects from D1 media metadata.
- Bill totals from manual payment records.

There is no customer checkout, payment gateway, POS, automatic inventory accounting, customer login, appointment form or public feedback form in the current scope.

## 2. Business objectives

1. Give customers a polished, responsive jewellery catalogue and a simple way to contact the shop.
2. Let the owner change business identity and published website content without editing source code.
3. Keep photos, videos, logos and bill attachments in centrally managed R2 storage.
4. Provide useful live spot reference prices for gold, silver, platinum and palladium.
5. Make custom jewellery work and customer-approved experiences visible without exposing private customer records.
6. Separate quick gold valuation from formal saved customer billing.
7. Record manual cash/UPI/other receipts and outstanding balances accurately.
8. Keep the system maintainable through versioned SQL migrations, tests and clear documentation.

## 3. User roles and permissions

### Customer / visitor

Can:
- Browse published jewellery designs and gallery.
- Read published business profile, services and locations.
- View owner-enabled cached metal market references.
- View aggregated completed custom-order counts.
- View customer stories, photos, videos and feedback only when explicitly approved for publication.
- Save favourites locally in their browser.
- Contact the business using configured WhatsApp, Instagram, YouTube, phone and email links.

Cannot:
- Sign into the owner portal.
- Create or edit catalogue, custom-order or media records.
- Submit a booking, appointment or public feedback form.
- Use the private gold calculator or create a bill.
- View customer phone numbers, private notes, bill records or private bill photos.

### Owner / administrator

Can:
- Sign in to the owner portal.
- Change the business profile and branding assets.
- Manage public catalogue, gallery, services and locations.
- Upload/preview/manage media and use the Trash lifecycle.
- Record custom orders received offline or via external communication.
- Publish customer stories only with explicit consent and completed work.
- Refresh market data, choose public metals and set business rates.
- Calculate gold valuation and create customer bills.
- Record subsequent manual payments and view reports.

All owner mutations require a valid active owner session.

## 4. Product modules

### 4.1 Customer storefront

Public files are under `site/`.

Main views:
- Home / brand introduction.
- Jewellery designs.
- Gallery.
- Customer stories.
- Services.
- Visit/contact.
- Public purity education.
- Market reference rates shown only when enabled and cached.

Customer navigation uses hash-based route views, preserving browser Back/Forward. The page uses no public customer submission forms.

### 4.2 Owner dashboard

The admin dashboard aggregates:
- Opt-in page views and browser sessions.
- Published designs.
- Saved bills.
- Recorded custom orders.
- Completed custom orders and distinct completed customers.
- Published customer stories.

Analytics are opt-in. Session IDs are not verified unique people. Custom-order counts are derived from owner-entered business records and must not be represented as independently verified sales.

### 4.3 Business profile and dynamic branding

The profile stores:
- Business name and subtitle.
- Tagline and description.
- Main/alternate phone and WhatsApp.
- Email, address, hours and map URL.
- Instagram, Facebook, YouTube and WhatsApp links.
- Logo, dark-background logo, favicon and Open Graph image media IDs.
- Primary and accent colours.
- Verified registration and tax fields.
- Public privacy/disclosure copy.
- Public metal-rate visibility.

The owner uploads images through the profile form. The server writes them to R2 and stores the returned media IDs in the profile JSON. Public profile reads resolve only active public image assets and return their URLs. The browser updates document title, brand text, logo, favicon, Open Graph image metadata, theme colour, phone/email/social links and CSS custom properties. New bills store a snapshot of the active brand logo, subtitle and colours; old bill snapshots are not silently rewritten when the profile changes.

The Locations module is the canonical source for branch/office entries. Do not duplicate all branch details into the profile JSON.

### 4.4 Media library

Media objects are stored in R2; D1 stores:
- ID.
- Object key.
- Original file name.
- Content type.
- File size.
- Visibility.
- Creation time.
- Optional soft-delete timestamp.
- Optional WebP thumbnail object key and size.

Normal delete moves a media record to Trash. Trashed files are not served by the public media endpoint. Owners can privately preview and restore them. Delete Forever and Empty Trash delete the R2 original and thumbnail objects plus D1 metadata after reference checks.

The application blocks deletion when a product, gallery entry, bill, feedback relation or custom-order record references the asset. Copies already downloaded or cached externally cannot be recalled.

Accepted formats are common raster images and MP4/WEBM videos. The browser optimizes JPEG/PNG/AVIF images to a maximum 2560-pixel dimension, converts them to WebP only when the result is smaller, and creates a 480-pixel WebP thumbnail when the browser can decode the source. Animated GIF, WebP and unsupported formats are retained as uploaded. The server validates thumbnail type, signature and size before writing both objects to R2.

The Media Library supports file-name/visibility metadata editing (visibility changes are blocked while an asset is referenced), text/type/visibility filtering, creation date, file size, reference counts, an app-managed storage footprint, active/trash totals and a warning state. It is calculated from D1-tracked media records and thumbnail sizes; it is not a live account-wide R2 usage or billing meter. The default warning and critical thresholds are 70% and 90% of the 10 GB standard R2 free storage reference and can be overridden with MEDIA_USAGE_WARNING_BYTES and MEDIA_USAGE_CRITICAL_BYTES. Cloudflare bills storage using GB-month, so the instantaneous display is an operational warning, not a bill prediction.
### 4.5 Precious-metal market rates

Provider: GoldAPI.dev spot API.

Supported metals:
- Gold (XAU).
- Silver (XAG).
- Platinum (XPT).
- Palladium (XPD).

The Worker uses the private GOLDAPI_DEV_API_KEY secret. It requests INR per gram from the provider and validates the metal symbol, currency, timestamp, unit and positive quote for all four metals before writing a complete snapshot to D1.

Flow:
1. Owner opens Market rates.
2. Owner clicks Refresh live rates.
3. Worker atomically claims a 10-minute D1 refresh slot before external calls.
4. Worker calls all four metal endpoints.
5. Worker updates D1 only after the complete four-metal response passes validation.
6. Public endpoint returns cached data only for owner-enabled metals with a fresh provider timestamp.
7. Owner sets a separate business rate and chooses public visibility.

One refresh uses four provider requests. The current Free plan documents 100 requests/hour. The public storefront displays the required GoldAPI.dev attribution link beside reference prices. These are indicative spot references, not official IBJA/MCX benchmark rates or the shop's final retail quote. Provider terms disclaim accuracy/availability warranties and restrict redistribution through a separate API/feed without a separate agreement.

The API stores market spot and owner business rate separately. Gold Desk can fill the rate input from either value. The owner must choose the correct rate basis. A saved bill retains the applied rate snapshot and is not changed by future market updates.
### 4.6 Custom orders and customer stories

The custom-order record stores:
- Internal customer name and phone.
- Public display label.
- Design title and private notes.
- Status.
- Customer feedback approved for publication.
- Optional public image and video media IDs.
- Explicit public consent and publish flag.

Allowed statuses:
- `enquiry`
- `accepted`
- `in_progress`
- `completed`
- `cancelled`

Publishing requires:
- Status = completed.
- Public consent = true.
- Published = true.

Public endpoint returns only consented completed published stories. It returns aggregate counts, not internal names, phone numbers or private notes. Public customer labels are owner-entered display labels, not inferred identities.

Custom orders are recorded by the owner from external channels or in-person work. This module does not create a public order form or online checkout.

### 4.7 Gold valuation calculator

Inputs:
- Gross weight.
- Non-gold deductions.
- Purity mode and purity value.
- Rate per gram and rate basis.
- Wastage mode and percentage.
- Making method and amount.
- Stone charges.
- Other charges.
- Hallmarking charges.
- Discount.
- Tax options, subject to registration validation.

Core values:
- Net weight = gross weight − non-gold weight.
- Fine-gold content = net weight × fineness / 1,000.
- If using a 24K/999 reference, rate is purity-adjusted once.
- If using a rate already matching selected purity, do not adjust purity a second time.
- Wastage and making follow the selected method.
- Other charges and discount are included in the server calculation.

The browser preview is a convenience. The backend calculation is authoritative. The tool is not a purity test, assay report or hallmark certificate.

### 4.8 Customer bill creation

A customer bill is a persistent business record containing:
- Customer and item details.
- Weight, purity, rate basis and applied rate.
- Charge breakdown.
- Bill template.
- Private item photographs.
- Calculation snapshot.
- Initial payment entries.
- Subsequent payment ledger entries.
- Outstanding balance and payment status.
- Up to twelve owner-defined custom label/multiline-value fields and a separate customer-facing note; private owner notes stay off the customer copy.

The current app supports up to six bill photos, ten bill templates and twelve additional label/value fields.

Payment ledger methods include cash, UPI, bank transfer, card and other. These are manual receipts recorded by the owner. No funds are collected by this application.

The server rejects a payment above the outstanding balance. Bill total, total paid and balance due are computed independently.

## 5. Precious-metal data provider details

### Provider request

The Worker calls the GoldAPI.dev REST endpoint for each metal, using its symbol and INR currency path. Gold uses the 24K path segment. The API key is sent in the server-side X-API-Key header and is never returned to the browser.

Example gold request:

```text
GET https://goldapi.dev/api/v1/price/XAU/INR/24
X-API-Key: <GOLDAPI_DEV_API_KEY>
```

### Important limitations

- A provider spot quote is not the local shop's final retail rate.
- It may differ from MCX, IBJA, a jeweller's rate card, buyback rates and retail prices.
- The provider's currently documented Free plan allows 100 requests/hour and requires visible attribution for commercial display; the public market-rate card links to GoldAPI.dev.
- One refresh makes four provider calls and the Worker enforces a persistent 10-minute cooldown, including failed attempts and concurrent requests.
- Provider outage, quota exhaustion, invalid timestamps or a missing API key must never cause invented rates to be shown.
- Previously cached data remains stored if a refresh fails; the UI shows the last successful fetch time.
- The provider terms disclaim accuracy/availability warranties and restrict redistribution through a separate API/feed without a separate agreement.
## 6. System architecture

```mermaid
flowchart LR
  subgraph Browser
    C[Customer website]
    A[Owner portal]
  end
  subgraph Cloudflare
    W[Worker API]
    AS[Workers Static Assets]
    D[(D1)]
    R[(R2)]
  end
  P[GoldAPI.dev API]
  C --> AS
  A --> AS
  C --> W
  A --> W
  W --> D
  W --> R
  W --> P
  P --> W
```

### Request flow

1. Browser requests a static HTML/CSS/JS asset.
2. Workers Static Assets serves the file.
3. Browser requests `/api/public/*` or `/api/admin/*`.
4. Worker validates origin and route.
5. Admin routes verify signed session and active admin record.
6. Worker reads/writes D1.
7. Worker reads/writes R2 when handling media.
8. Worker returns JSON or media response.

### Key files

| Path | Responsibility |
|---|---|
| `site/index.html` | Customer storefront structure |
| `site/assets/site.css` | Public styles and responsive layout |
| `site/assets/site.js` | Customer routing, API reads, profile and story rendering |
| `site/admin/index.html` | Owner portal shell |
| `site/admin/admin.js` | Admin navigation, dashboard, profile, media, rates and custom-order UI |
| `site/admin/gold-desk.js` | Gold calculator, bill creation, preview and exports |
| `site/admin/admin.css` | Owner workspace styling |
| `functions/api/[[path]].js` | Worker API router |
| `functions/_lib/auth.js` | Owner password/session helpers |
| `functions/_lib/gold.mjs` | Server-side bill calculation |
| `migrations/` | Ordered D1 SQL schema changes |
| `scripts/` | Unit, integration and responsive test scripts |
| `.github/workflows/` | CI and security workflows |
| `wrangler.toml` | Worker build, D1 and R2 configuration |

## 7. Data model overview

Main D1 tables:
- `admins`
- `settings`
- `media`
- `products`
- `services`
- `locations`
- `gallery_items`
- `page_events`
- `login_attempts`
- `google_reviews`
- `gold_bills`
- `gold_bill_media`
- `gold_bill_payments`
- `metal_rates`
- `custom_orders`

Legacy `bookings`, `feedback` and `feedback_media` tables remain for historical/data continuity, but public submission endpoints are retired.

## 8. API overview

### Public
- `GET /api/health`
- `GET /api/public/profile`
- `GET /api/public/products`
- `GET /api/public/services`
- `GET /api/public/locations`
- `GET /api/public/gallery`
- `GET /api/public/market-rates`
- `GET /api/public/customer-stories`
- `GET /api/media/:id`

### Owner
- `GET/PUT /api/admin/settings`
- `GET /api/admin/dashboard`
- `GET /api/admin/market-rates`
- `POST /api/admin/market-rates/refresh`
- `PUT /api/admin/market-rates`
- `GET/POST /api/admin/custom-orders`
- `PUT/DELETE /api/admin/custom-orders/:id`
- `GET/POST /api/admin/media`
- `DELETE /api/admin/media/:id`
- `POST /api/admin/media/:id/restore`
- `DELETE /api/admin/media/:id/permanent`
- `GET/POST/PUT /api/admin/gold-bills`
- `POST /api/admin/gold-bills/:id/payments`

## 9. Database migration history

| Version | Change |
|---|---|
| 0001 | Core business, admin, media, analytics and legacy submission schema |
| 0002 | Gallery |
| 0003 | Legacy public rate limits |
| 0004 | Gold billing |
| 0005 | Bill media |
| 0006 | Media Trash |
| 0007 | Bill document kind |
| 0008 | Payment ledger |
| 0009 | Precious-metal rates and custom orders/customer stories |

Migrations are additive. Never reset the production D1 database to install a new feature.

## 10. Security and privacy

- Signed HttpOnly owner session.
- Active admin validation for owner API routes.
- Password hashing via Web Crypto/PBKDF2-HMAC-SHA256 at the Cloudflare Workers production ceiling (100,000 iterations), with a separate HMAC pepper stored as a Worker secret. This is below OWASP's 600,000-iteration PBKDF2-HMAC-SHA256 recommendation; use a long high-entropy owner password, login rate limiting and plan migration to Argon2id-capable or managed identity.
- Origin validation and input validation.
- Provider key held in Worker secret.
- Public APIs exclude private owner registration fields and customer contact data.
- Bill photos require owner authentication.
- Customer stories require explicit consent and completed status.
- Media deletion checks references.
- No customer payment credentials are collected.
- No public booking/feedback submissions.
- Opt-in analytics only.

## 11. Local development

1. Install Node.js 22+ and npm.
2. Copy `.dev.vars.example` to `.dev.vars` and keep the file out of Git.
3. Apply local migrations:
   ```bash
   npx wrangler d1 migrations apply sri-hash-jewellers --local --config wrangler.toml
   ```
4. Run local Worker:
   ```bash
   npx wrangler dev --local
   ```
5. Run tests:
   ```bash
   node --test scripts/gold-calculation.test.mjs
   node --test scripts/api-routes.test.mjs
   node scripts/responsive-smoke.mjs
   ```

The GitHub integration workflow creates disposable local D1 state and runs Playwright. It does not touch production D1.

## 12. Production deployment checklist

- [ ] Confirm Cloudflare account ID and intended D1 database ID.
- [ ] Confirm the Cloudflare account member or API token has D1 Edit permission; code 7403 is a service authorization failure.
- [ ] Run remote migration list and review unapplied migrations.
- [ ] Apply additive migrations 0006–0012 to the correct D1 database.
- [ ] Verify `DB` binding and `MEDIA` R2 binding to `srihashpictures`.
- [ ] Set `SESSION_SECRET`.
- [ ] Set a separate random `PASSWORD_PEPPER` (at least 32 characters); do not rotate it without forcing owner password resets.
- [ ] Set one-time `ADMIN_SETUP_TOKEN`; remove after owner setup.
- [ ] Set `GOLDAPI_DEV_API_KEY` from a GoldAPI.dev account. Without this Worker secret, live market-rate refresh returns HTTP 503; owner-entered business rates still work.
- [ ] Test Worker health endpoint.
- [ ] Test owner login and profile update.
- [ ] Test logo upload and public brand update.
- [ ] Test market-rate refresh and last-fetched timestamp.
- [ ] Test custom-order privacy and consent publishing.
- [ ] Test image/video media and R2 Trash/Restore.
- [ ] Test bill creation, photos, payment ledger and PDF/image export.
- [ ] Confirm tax invoice correctness with a qualified tax adviser.

## 13. Interview walkthrough

1. Show customer homepage, design catalogue and local favourites.
2. Show dynamic market reference cards and explain provider cache vs business rate.
3. Show customer stories and explain consent and privacy.
4. Sign in to admin; update brand name, subtitle, logo and contact links.
5. Show catalogue and media library.
6. Add a custom-order record and explain how only consented completed work is public.
7. Open Gold Desk; explain gross/net weight, purity, rate basis, wastage and making.
8. Create a customer bill; show cash/UPI records, total paid and balance due.
9. Explain D1 migrations, R2 media, Worker API and CI workflows.

## 14. GitHub badges and achievements

README badges show workflow status, language metadata, repository size, commit activity, stars, forks, issues and pull requests. They are automatically generated from GitHub and Shields.io.

GitHub profile achievements are awarded by GitHub based on genuine activity. They cannot be manually assigned by the repository owner. Useful real activity includes meaningful pull requests, useful code reviews, issue discussions, answering Discussions and collaborating with contributors. Do not create spam issues, empty pull requests or artificial stars to game the system.

