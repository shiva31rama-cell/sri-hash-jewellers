# SRI HASH Jewellers — Interview Guide

## 1. One-minute explanation

> “SRI HASH Jewellers is a jewellery showcase and owner-management platform that I built using HTML, CSS, JavaScript, Cloudflare Workers, D1 and R2. The customer website is read-only: visitors browse published jewellery designs, view approved customer stories and cached precious-metal reference rates, then contact the shop through WhatsApp and official social channels.
>
> The owner portal controls the business profile, brand logo, colours, phone numbers, social links, catalogue, media library, custom-order records, market-rate refresh and billing. The live-rate API key stays on the Worker. The Worker fetches spot prices and stores a validated INR-per-gram snapshot in D1. The owner can set a separate business rate for billing.
>
> The Gold Calculator is an estimate-only tool. Customer Bill Creation is a separate saved workflow that records customer and item details, photos, a calculation snapshot, cash/UPI payment entries, balance due and owner-defined fields. D1 stores structured business records, R2 stores media, and GitHub Actions tests calculations, APIs, migrations, responsive layouts and local Worker integration.”

## 2. Simple architecture

```text
Customer browser                         Owner browser
       |                                      |
       v                                      v
Workers Static Assets                 /admin/ owner portal
       |                                      |
       +----------------- Worker API ----------+
                           |
              +------------+-------------+
              |            |             |
              v            v             v
          Cloudflare D1  Cloudflare R2  GoldAPI.dev
          business data  media objects  spot data
```

- Static UI: `site/`.
- API: `functions/api/[[path]].js`.
- Gold calculation: `functions/_lib/gold.mjs`.
- Database: Cloudflare D1 (SQLite).
- Media: Cloudflare R2 with browser-side image optimization, WebP thumbnails and a tracked storage warning.
- Build/deploy/local: Wrangler.
- Browser tests: Playwright.
- Automation/security: GitHub Actions and CodeQL.

## 3. Explain the customer flow

1. Visitor opens the home page.
2. The page fetches public profile, published designs, services, locations, gallery, cached market rates and consented customer stories.
3. The visitor browses reference designs and saves favourites locally.
4. The visitor can view aggregated completed custom-order counts and approved photos/videos.
5. The visitor opens WhatsApp, Instagram, YouTube, phone or email to contact the business.
6. No customer appointment, booking, feedback submission, checkout or public gold-calculator form exists.

The catalogue is a reference collection. It does not prove stock, live price, measured weight, purity, hallmark status or availability.

## 4. Explain the owner flow

1. Owner signs into `/admin/`.
2. Owner changes brand name, subtitle, logo, colours, phone numbers, email, address and Facebook/Instagram/YouTube links in Business profile.
3. Profile image uploads go to R2; D1 stores the media ID. The public profile API resolves the active image URL.
4. Owner manages catalogue, gallery, services and branch locations.
5. Owner uploads photos/videos to Media Library.
6. Owner records custom work received in-store or via WhatsApp.
7. Owner can publish a completed customer story only after recording explicit permission.
8. Owner refreshes the market data and sets the separate business rate.
9. Owner calculates a valuation or creates a saved customer bill.

## 5. Explain live market rates and multi-metal billing

- Provider: GoldAPI.dev.
- Metals: gold, silver, platinum and palladium.
- Requested currency/unit: INR per gram.
- The bill calculator can use the selected metal's 999 reference or the owner's business rate.
- API key: Worker secret `GOLDAPI_DEV_API_KEY`.
- Refresh: owner-triggered; the Worker fetches all four metals together and caches the complete snapshot in D1.
- Public display: only owner-enabled metals with a valid cached spot price.
- Attribution: the public price card visibly links to GoldAPI.dev as required for Free-plan commercial display.

Interview answer:

> “The frontend never calls the market provider directly and never sees the API key. The admin clicks Refresh. The Worker calls GoldAPI.dev's four INR endpoints, validates symbol, currency, per-gram value and timestamp for each metal, then writes the snapshot to D1 only when all four pass. One refresh uses four provider requests. An atomic D1 refresh guard records every attempt before provider calls, so failed requests and simultaneous owner clicks cannot bypass the 10-minute cooldown. The dashboard shows the last attempt and last successful refresh. The customer page reads cached values and displays provider attribution. The owner separately controls the shop's business rate.”

The provider's Free plan permits commercial display with a visible attribution link. Its Terms say prices are not an official benchmark and are supplied without accuracy or availability warranties; do not describe them as official IBJA/MCX authority prices or a guaranteed shop quotation. The Terms also prohibit redistributing raw or derived data through another API/feed without a separate agreement.

## 6. Explain customer stories and privacy

> “Custom orders are entered by the owner because the business receives work in-store or through external channels. The database stores the real customer name and phone privately. The public API returns only an owner-approved display label, design title, feedback and selected media when the order is completed and the customer has explicitly consented. Aggregate counts are calculated from the owner-entered records.”

No public customer submission form or account system is used. Do not publish customer faces, voices, names, feedback or design media without permission.

## 7. Metal Calculator vs Customer Bill

### Metal Calculator

- Estimate only.
- Does not save a customer bill or payment.
- Supports gold, silver, platinum and palladium.
- Uses gross weight, other-material deductions, net weight, purity/fineness, rate basis, wastage, making and additional charges.
- Gold allows Touch/fineness/karat; silver/platinum/palladium use fineness in parts per thousand.
- 24K/999 rates are purity-adjusted once.
- A rate already matching the selected purity is not adjusted twice.
- Backend calculation is authoritative.
- Not a physical purity test, assay report or hallmark certificate.

### Customer Bill Creation

- Requires customer name.
- Saves customer/item information.
- Can include up to six private item photos.
- Stores a server-calculated bill snapshot including the business logo, subtitle and brand colours that were active at issue time.
- Uses one of ten bill templates.
- Records initial cash/UPI/other receipts.
- Allows later manual payment entries.
- Shows total, amount paid, balance and payment status.
- Allows up to twelve owner-defined additional fields.

Interview answer:

> “The bill total is a calculated amount due. The same snapshot model supports different metals; the selected metal and purity basis are saved with the bill. Non-gold tax invoice mode remains blocked until its tax classification is verified. Payment entries are separate receipts. If the bill is ₹92,191.69 and the customer pays ₹10,000 cash plus ₹5,000 UPI, total paid is ₹15,000 and outstanding is ₹77,191.69. Those are manual accounting entries, not online payment processing.”

## 8. Technology stack — two-line answers

| Technology | Simple explanation | Where it is used |
|---|---|---|
| HTML | Structures pages and forms | Storefront/admin markup |
| CSS | Controls responsive visual design | Public and admin styles |
| JavaScript | Handles browser behavior and API requests | Navigation, profile updates, billing UI |
| Cloudflare Workers | Runs server-side code close to users | Authenticated API and validation |
| Cloudflare D1 | Serverless SQL database | Business data, orders, rates and bills |
| Cloudflare R2 | Object storage for files | Logos, optimized catalogue photos, WebP thumbnails, videos and bill images |
| Wrangler | Cloudflare development/deploy CLI | Local Worker, migrations and deployment |
| Playwright | Browser automation framework | End-to-end and responsive tests |
| GitHub Actions | Automated repository workflows | CI and CodeQL |
| GoldAPI.dev API | External precious-metal spot data | Market reference rates |

## 9. Common technical interview questions

**Why Cloudflare Workers?**  
It runs API logic without maintaining a traditional server and integrates with D1, R2 and static assets.

**Why D1 and R2 separately?**  
D1 is for structured searchable business records; R2 is for larger binary media files. D1 stores metadata and object references, not image bytes.

**How do you protect admin routes?**  
The Worker verifies the signed session cookie and active admin record before processing owner API actions. The frontend hiding a page is not the security boundary.

**How are live rates handled?**  
Server-side API key, validated response, D1 cache, public read-only endpoint, manual refresh to conserve quota.

**How do you keep historical bills correct?**  
Store the calculation inputs and server-calculated snapshot. New market rates do not modify an old bill.

**How do you protect customer data?**  
Private name/phone/notes stay in owner APIs. Public stories require completed status and explicit consent; public response contains only approved display data.

**How do you test it?**  
Unit tests for calculation, API/security tests, SQL migrations in isolated SQLite, Worker/D1 Playwright integration and responsive browser tests.

## 10. GitHub badges and achievements

README badges show real CI state, repository metadata and activity. CodeQL adds static security analysis; Dependabot proposes dependency and GitHub Actions updates.

GitHub profile achievements are awarded by GitHub, not by README badges. Earn them through genuine activity: meaningful code changes, useful pull requests, reviews, discussions and collaboration. Do not create empty PRs or spam issues just to chase badges.
