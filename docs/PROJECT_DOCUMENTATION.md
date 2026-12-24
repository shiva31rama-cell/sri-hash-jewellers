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
- Instagram, Facebook, YouTube, WhatsApp and Google review links.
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

Normal delete moves a media record to Trash. Trashed files are not served by the public media endpoint. Owners can privately preview and restore them. Delete Forever and Empty Trash delete the R2 object and D1 metadata after reference checks.

The application blocks deletion when a product, gallery entry, bill, feedback relation or custom-order record references the asset. Copies already downloaded or cached externally cannot be recalled.

Accepted formats are common raster images and MP4/WEBM videos. The current upload limits are 8 MB per image and 15 MB per video. Image compression, thumbnails and automatic R2 usage alerts remain future work.

### 4.5 Precious-metal market rates

Provider: Metals.Dev spot API.

Supported metals:
- Gold.
- Silver.
- Platinum.
- Palladium.

The Worker requests INR and gram units. The API key is stored as `METALS_DEV_API_KEY`, never in browser JavaScript.

Flow:
1. Owner opens Market rates.
2. Owner clicks Refresh live rates.
3. Worker calls the provider.
4. Worker checks HTTP status, provider success status and all four positive numeric values.
5. Worker updates D1 only after the response passes validation.
6. Public endpoint returns cached data for owner-enabled metals.
7. Owner sets a separate business rate and chooses public visibility.

The provider advertises no charge for the first 100 requests/month and a maximum 60-second data delay; actual monthly quota depends on the selected plan. Refresh is manual/on-demand in this implementation. Do not claim second-by-second streaming or exchange/MCX/IBJA authority pricing. The provider Terms require an active subscription for commercial publication. Its FAQ says choosing the Free plan automatically cancels the subscription, so the Free plan does not qualify for commercial use. The Worker blocks refresh until the owner confirms an eligible active paid plan and sets METALS_DEV_COMMERCIAL_USE_ENABLED=true. MCX/IBJA authority rates are documented as paid-plan data from 1 January 2027.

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
- Owner-defined extra fields.

The current app supports up to six bill photos, ten bill templates and twelve additional label/value fields.

Payment ledger methods include cash, UPI, bank transfer, card and other. These are manual receipts recorded by the owner. No funds are collected by this application.

The server rejects a payment above the outstanding balance. Bill total, total paid and balance due are computed independently.

## 5. Precious-metal data provider details

### Provider request

```text
GET https://api.metals.dev/v1/latest
    ?api_key=<METALS_DEV_API_KEY>
    &currency=INR
    &unit=g
```

Expected data fields include:
- `status`
- `timestamp`
- `currency`
- `unit`
- `metals.gold`
- `metals.silver`
- `metals.platinum`
- `metals.palladium`

### Important limitations

- A provider spot quote is not the local shop's final retail rate.
- It may differ from MCX, IBJA, a jeweller's rate card, buyback rates and retail prices.
- The provider advertises the first 100 requests/month at no charge; the account quota depends on the selected plan.
- This app refreshes on demand to conserve the quota.
- Provider outage, quota exhaustion or missing API key must never cause invented rates to be shown.
- Previously cached data remains stored if a refresh fails; the UI should show its last fetched timestamp.
- Verify current commercial display terms before using the provider in a live business website.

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
  P[Metals.Dev API]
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
- Password hashing via Web Crypto/PBKDF2 helper.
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
- [ ] Run remote migration list and review unapplied migrations.
- [ ] Apply additive migrations 0006–0009 to the correct D1 database.
- [ ] Verify `DB` binding and `MEDIA` R2 binding to `srihashpictures`.
- [ ] Set `SESSION_SECRET`.
- [ ] Set one-time `ADMIN_SETUP_TOKEN`; remove/rotate after owner setup.
- [ ] Set `METALS_DEV_API_KEY` if live market refresh is required.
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

