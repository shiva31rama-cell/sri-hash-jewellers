# Current Product Scope — SRI HASH Jewellers

## Customer experience

The public website is read-only. Customers can browse owner-published jewellery designs, gallery media, services, office locations, approved market reference prices and customer stories. Customers can save favourites locally and contact the business through owner-managed WhatsApp, Instagram, YouTube, phone and email links.

There are no public appointment/booking forms, feedback submission forms, customer accounts, checkout or payment gateway. Public POST endpoints for legacy bookings/feedback return HTTP 410.

## Owner workspace

The owner manages the business profile, branding assets, catalogue, gallery, services, locations, media, custom orders, customer stories, precious-metal rates, gold valuation and customer bills.

### Dynamic profile

The owner can update business name, subtitle, tagline, description, primary/alternate phones, WhatsApp, email, address, working hours, map URL, Facebook, Instagram and YouTube links, logo, dark logo, favicon, social-sharing image, brand colours, privacy notice and verified legal/GST information. Office/branch information is managed in Locations.

### Precious-metal rates

Metals.Dev spot API is used for gold, silver, platinum and palladium in INR per gram. The owner manually refreshes the provider cache to conserve the current Free plan's documented 100 requests/month. Public rates are only shown when enabled and a cached spot value exists. Owner business rates are separate from market spot references. Saved bills retain their original applied rate snapshot. Configure `METALS_DEV_API_KEY` and `METALS_DEV_COMMERCIAL_USE_ENABLED=true` as Worker secrets only after activating an eligible paid plan. The provider Terms require an active subscription for commercial publication. Its FAQ says choosing the Free plan automatically cancels the subscription, so the Free plan does not qualify for commercial use. The Worker blocks refresh until the owner confirms an eligible active paid plan and sets METALS_DEV_COMMERCIAL_USE_ENABLED=true. MCX/IBJA authority rates are documented as paid-plan data from 1 January 2027.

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
- Media Trash is a soft-delete; permanent deletion is reference-checked.

## Explicit exclusions

- Customer login/Google sign-in.
- Public order form or online checkout.
- Online payment gateway.
- POS integration and automatic inventory tracking.
- Public booking or feedback submission.
- Automated SMS/email/WhatsApp notifications.
- Automated image compression/thumbnail generation and R2 usage alerts.
- Automated scheduled market refresh; current implementation is manual/on-demand.
- Purity testing, assay certification or hallmark verification.

## Production gates

Apply additive migrations through 0010 to the intended D1 database, verify D1/R2 bindings, configure `SESSION_SECRET`, `ADMIN_SETUP_TOKEN` and optional `METALS_DEV_API_KEY`, complete owner setup, then test deployed profile/media/custom-order/market-rate/billing workflows. Local CI does not prove production configuration or tax compliance.
