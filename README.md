# SRI HASH Jewellers

A customer-facing jewellery website and private owner workspace for SRI HASH Jewellers, Bhimavaram. The application uses Cloudflare Workers, Workers Static Assets and Cloudflare D1. The existing file-based API handlers in `functions/` are compiled into a Worker bundle by Wrangler during local development and deployment; the customer frontend itself has no framework build step.

**The working branch is `main`.** Project reviews, implementation and documentation are committed directly to `main`; do not create additional development branches for this work.

## Customer website

- Responsive storefront with a feature-based, same-tab navigation flow: Home, Designs, Gold value, Services, Booking, Brand promotion, Feedback and Visit.
- Feature links open a dedicated view in the same application instead of scrolling through one long page. The URL hash records the active view, supports browser Back/Forward and can be used to open a view directly.
- Brand promotion landing page with approved feature entry points; it does not invent discounts, stock claims or time-limited offers.
- Responsive mobile quick navigation, saved-design shortlist, category filters and design search.
- Progressive disclosure for long reference information and optional enquiry fields.
- Business profile, services, service-area information and public gallery.
- Gold-value estimator and educational purity information. A published rate is an owner-entered reference value, not a live market feed.
- Appointment requests with a unique reference and a pending status until the owner confirms them.
- Private website feedback form, direct contact options and optional first-party analytics enabled only after visitor consent.
- Customer browsing and enquiries are guest-accessible; a customer sign-in system is not implemented.

Catalogue records are reference designs. They are not evidence of live stock, current price, weight, purity, hallmark status or availability. Use owner-approved descriptions and photographs before representing the catalogue as current inventory.

## Private owner workspace

Open `/admin/`. The authenticated owner workspace has hash-based page navigation and browser Back/Forward support. Main sections include Overview, Appointments, Catalogue, Gallery, Services, Locations, Feedback, Google reviews, Media library, Reports and Business profile.

The Gold Desk is separated into two focused routes:

- **Gold calculator** — admin-only calculation workspace for weight, non-gold deductions, purity, rate basis, wastage and making-charge comparisons. It is not a customer quotation or purity certificate.
- **Bill creation** — customer and item details, weight/purity/rate inputs, live calculation, up to six image selections, saved estimate/invoice history, ten branded bill layouts, Print / Save PDF and Save image (PNG when the browser can rasterise the preview, otherwise SVG).

Photo selection and camera capture controls are present, but image files cannot be persisted or delivered until Cloudflare R2 is configured and the `MEDIA` binding is tested. A saved bill without uploaded media remains supported. The tax-invoice option remains restricted by the existing verified GST profile checks.

All `/api/admin/*` routes require a valid owner session. Customer browsing remains guest-accessible and does not grant owner privileges.

## Architecture and current provider state

| Component | Role | State in this implementation |
|---|---|---|
| Cloudflare Workers | Runs the API Worker and serves the website | Worker deployment configuration included |
| Workers Static Assets | Serves `site/` and routes `/api` requests through the Worker first | Configured |
| Existing Functions source | File-based API handlers in `functions/`, compiled into `dist/worker/index.js` | Wrangler build command configured |
| Cloudflare D1 | Business records, bookings, feedback metadata, analytics and bills | `DB` binding configured in Wrangler; verify target before deployment |
| Cloudflare R2 | Public media and private attachments | **Not connected in this phase** |
| Firebase Authentication | Future optional customer Google sign-in | **Not integrated yet** |
| Firebase Storage | Not part of the chosen current storage design | Do not enable as a substitute without reviewing Blaze billing and access rules |

The owner login is separate from the planned customer identity provider. When Firebase Authentication is added, Pages Functions must verify Firebase ID tokens server-side. A customer identity must never be treated as an owner role.

The API detects when the R2 `MEDIA` binding is absent. Upload and file-retrieval operations return a clear `MEDIA_NOT_CONFIGURED` response. Other D1-backed flows can run without media storage. This change does not create a bucket, alter Firebase settings, upgrade a billing plan or deploy the application.

## Cloudflare configuration

Wrangler config points `main` to `./dist/worker/index.js`, generated from `functions/` by `npx wrangler pages functions build --outdir=./dist/worker`. The `[build]` command runs as part of `wrangler dev` and `wrangler deploy`. Workers Static Assets serves `site/`; `assets.run_worker_first` sends `/api` and `/api/*` requests through the compiled API router. `site/.assetsignore` excludes the Pages-only `_routes.json` file from public assets. D1 remains bound as `DB` to the existing database ID. The R2 binding is intentionally omitted until the requested Trash/Restore behavior is implemented and verified.

Before running migrations or deploying, compare the D1 ID in `wrangler.toml` with the intended database in the Cloudflare dashboard. Do not reset or recreate the existing production database.

### Required Worker secrets

Set these in the `sri-hash-jewellers` Worker under **Settings → Variables and Secrets**, in the production environment:

- `SESSION_SECRET`: long random secret used to sign owner sessions.
- `ADMIN_SETUP_TOKEN`: one-time token for creating the first owner account.
- `LOGIN_RATE_SALT`: optional independent salt for hashing source IPs in rate-limit records.
- Google Business Profile OAuth secrets are optional and required only for the review-import feature.

Never commit or paste secret values into public source files. After first-owner setup, remove the setup token from the production environment.

## Local development

Use a current Node.js LTS release.

1. Copy `.dev.vars.example` to `.dev.vars` and fill it with local-only values.
2. Confirm that the D1 binding points to the intended local/remote database.
3. Check migration status before applying anything:
   ```bash
   npx wrangler d1 migrations list sri-hash-jewellers
   npx wrangler d1 migrations apply sri-hash-jewellers --local
   ```
4. Start the Worker locally:
   ```bash
   npx wrangler dev --local
   ```

The Wrangler `[build]` command compiles the existing `functions/` handlers before local dev and deployment. The Workers Builds deploy command can therefore remain `npx wrangler deploy`; no separate dashboard build command is required for this repository configuration. Production deployment still requires the D1 binding and Worker secrets to be verified in the Cloudflare account.

## Database and testing

SQL migrations are in `migrations/`. They create the profile, reference catalogue, appointments, feedback, analytics, media metadata and gold-billing records. The current migration set includes the multi-photo gold-bill relation.

A previous setup session reported that migrations `0001` through `0005` were applied to remote D1. Re-check the migration list before applying anything again.

Run the gold-calculation tests with:

```bash
node --test scripts/gold-calculation.test.mjs
```

GitHub Actions runs three validation workflows:

- **Validate website and database** checks JavaScript syntax, runs gold-calculation tests, exercises API route/security behavior with a D1 test double (including booking validation, rate limits, origin checks, owner authentication and catalogue creation), and applies SQL migrations to an isolated SQLite database.
- **Responsive browser smoke tests** launches Chromium against a local static copy of the customer site and owner portal, supplies deterministic API fixtures, checks customer feature routing and browser history, saved-design/catalogue interactions, owner mobile More navigation, separate Gold calculator and Bill creation routes, and tests seven viewport widths (320, 360, 390, 768, 1024, 1280 and 1440 CSS pixels). Screenshots are uploaded as a short-lived workflow artifact.
- **Cloudflare Workers and local D1 integration smoke** applies all repository migrations to a disposable local D1 database, lets Wrangler compile the existing Functions handlers, starts the Worker with local D1 and static assets, and uses Chromium to navigate to the Booking and Feedback feature routes before submitting a customer appointment and private feedback, set up/sign in an owner, confirm the appointment, review feedback, create/edit a catalogue item and verify that the edited item is public.

The API regression tests execute the actual Pages Function handler with a D1 test double. The Worker integration workflow uses a real local D1 database and the compiled API router, but it does not connect to the deployed D1 database. It uses throwaway CI-only credentials and temporary test records. No production secrets, account credentials, live business records or remote D1 resources are used. The responsive workflow still uses fixture API responses. None of these workflows validates R2/Firebase services, payment flows, physical devices, landscape orientation, assistive technology or production deployment.

## Release boundaries

- The original high-resolution Sri Hash logo/wordmark is not present in the repository files available for this implementation. The UI therefore uses the business name as text and does not substitute an invented logo.
- Owner-approved product photographs are not present. Reference catalogue records must not be represented as verified stock.
- Customer Google sign-in and customer accounts are not implemented yet. Customer browsing and enquiry remain available without sign-in.
- R2 is not configured; product/gallery uploads, feedback-photo attachments and gold-bill photo uploads remain unavailable until the bucket and binding are tested.
- Google review import needs owner-authorised Google API access and OAuth secrets.
- No online payment, checkout, POS, inventory accounting or automated SMS/email sending is included.
- Appointment requests remain pending until the owner contacts the customer and confirms the appointment.
- The gold desk calculates from entered assumptions. It is not a purity test, hallmark verification, assay report or tax opinion. Have a qualified tax adviser verify registration, HSN, tax treatment and invoice particulars before issuing a tax invoice.
- Confirm every public phone number, email address, business hour, service description and service-area claim with the owner before launch.

## Privacy and security

- Owner sessions use a signed HttpOnly, Secure, SameSite=Strict cookie and are checked against the active admin record.
- Passwords use PBKDF2-HMAC-SHA-256.
- Admin routes require the owner session; public endpoints expose only public data.
- Public booking and feedback submissions have server-side validation and rate limits.
- Private feedback and bill media require owner authorisation when storage is enabled.
- Analytics are opt-in and use approximate browser-session identifiers, not verified people.
- Do not collect payment card details, UPI PINs or government identity documents through this website.

## Interview walkthrough

For the customer and owner workflows, Cloudflare architecture, database model, security boundaries, Gold Desk and interview questions, see [docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md).
