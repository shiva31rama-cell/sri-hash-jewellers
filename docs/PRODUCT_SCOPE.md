# Current Product Scope — SRI HASH Jewellers

## Customer experience

The public website is read-only. Customers can browse owner-published jewellery designs, gallery media, services, office locations, approved market reference prices and customer stories. Customers can save favourites locally and contact the business through owner-managed WhatsApp, Instagram, YouTube, phone and email links.

There are no public appointment/booking forms, feedback submission forms, customer accounts, checkout or payment gateway. Public POST endpoints for legacy bookings/feedback return HTTP 410.

## Owner workspace

The owner manages the business profile, branding assets, catalogue, gallery, services, locations, media, custom orders, customer stories, precious-metal rates, gold valuation and customer bills.

### Dynamic profile

The owner can update business name, subtitle, tagline, description, primary/alternate phones, WhatsApp, email, address, working hours, map URL, Facebook, Instagram and YouTube links, logo, dark logo, favicon, social-sharing image, brand colours, privacy notice and verified legal/GST information. Office/branch information is managed in Locations.

### Precious-metal rates

GoldAPI.dev spot API is used for gold, silver, platinum and palladium in INR per gram. The Worker uses the private `GOLDAPI_DEV_API_KEY` secret and validates the provider's per-gram quote and timestamp for all four metals before writing a complete snapshot to D1. The Free plan documents 100 requests/hour and permits commercial display when a visible GoldAPI.dev attribution link is shown near the prices; the storefront displays this link. One refresh uses four calls. A persistent D1 guard atomically claims the 10-minute cooldown before any provider calls, including failed attempts, so concurrent owner clicks cannot bypass it. The admin dashboard shows the last attempt, last success and last error code. This limits the app to at most 24 calls/hour through its refresh route. These prices are indicative spot references, not official IBJA/MCX benchmark rates or the shop's final retail quote. The provider terms disclaim accuracy/availability warranties and prohibit raw/derived redistribution through a separate feed or API without a separate agreement. Owner business rates remain separate from market spot. Saved bills retain their applied rate snapshot.

### Custom orders and customer stories

The owner records custom orders received offline, in-store or through external communication. Each record includes private customer details, design information, status, approved feedback, optional public image/video, explicit consent and publication status.

Only completed records with explicit public consent can be published. The customer page shows aggregate completed-order/customer counts and curated stories. Private customer name, phone and internal notes are never returned publicly. Counts are derived from owner-entered records and are not independent verification of sales.

### Gold calculator and bill creation

The calculator is estimate-only. Customer bill creation stores a customer/item calculation snapshot, selected template, photos, initial manual payments, subsequent payment ledger rows, custom fields and balance due. Payment records do not collect money. New bill documents snapshot the current business name, contact information, logo, subtitle and brand colours. Later profile edits do not rewrite issued bills. GST invoices require verified registration and professional tax review.

## Data and privacy

- Cloudflare D1 stores business records, rates, custom orders, bill snapshots and payment ledger.
- Cloudflare R2 stores public media and private bill attachments.
- Admin APIs require an active signed owner session.
- Public APIs expose only published data and consented customer stories.
- Media Library includes client-side image optimization, WebP thumbnail generation, search/type/visibility filters, file-name/visibility metadata editing, date/size/reference display, tracked storage warnings and a soft-delete Trash workflow. Permanent deletion is reference-checked. Visibility changes are blocked while media is referenced.

## Explicit exclusions

- Google Reviews and Google Business Profile OAuth integration.
- Customer login/Google sign-in.
- Public order form or online checkout.
- Online payment gateway.
- POS integration and automatic inventory tracking.
- Public booking or feedback submission.
- Automated email/SMS/WhatsApp notifications. The Media Library provides client-side image optimization, WebP thumbnails and a D1-tracked storage warning; it is not an account-wide R2 billing alert.
- Automated scheduled market refresh; current implementation is manual/on-demand.
- Purity testing, assay certification or hallmark verification.

## Production gates

Apply additive migrations through 0012 to the intended D1 database, verify D1/R2 bindings, configure `SESSION_SECRET`, `PASSWORD_PEPPER`, and one-time `ADMIN_SETUP_TOKEN`, complete owner setup, and configure `GOLDAPI_DEV_API_KEY` from a GoldAPI.dev account to enable live rates. The Worker has no live-rate provider access until this secret is set. Then test deployed profile/media/custom-order/market-rate/billing workflows. Google Reviews has been removed from the active application; its historical D1 table is intentionally retained. Local CI does not prove production configuration or tax compliance.
