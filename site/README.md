# Public storefront and owner workspace assets

This folder is served by Cloudflare Workers Static Assets.

## Customer storefront

- `index.html` — read-only customer website.
- `assets/site.css` — responsive public styles, themes, dynamic brand colours, market-rate cards and customer-story cards.
- `assets/site.js` — customer route navigation, public API reads, dynamic profile/logo/contact updates, market-rate rendering and consented customer stories.
- `assets/icons.svg` — reusable SVG icon sprite.
- `/favicon.svg` — default brand favicon, replaceable through the owner profile.
- Public customer pages do not include booking, appointment, feedback-submission, payment or gold-calculator forms.

## Owner portal

- `admin/index.html` — owner portal shell.
- `admin/admin.js` — authenticated navigation, overview, profile/brand editor, media library, market rates and custom-order/story management.
- `admin/gold-desk.js` — estimate-only calculator, saved customer bills, payment ledger, brand-snapshotted invoice preview and exports.
- `admin/admin.css` — responsive owner workspace styles.

## Data and security

- Static assets are not the security boundary. Every owner mutation is enforced by authenticated `/api/admin/*` Worker routes.
- Public APIs expose only published records and explicitly consented completed customer stories.
- Customer names, phone numbers and private custom-order notes are not returned by the public API.
- Public profile/content endpoints use no-store caching so fresh page loads reflect owner changes.
- Media bytes live in Cloudflare R2. D1 stores metadata, settings and media references.
- Never commit credentials, API keys, private customer records or real bill data in this directory.
