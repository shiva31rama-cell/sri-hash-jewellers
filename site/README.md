# Public storefront and owner workspace assets

This directory is served as public static assets by Cloudflare Workers Static Assets.

- `index.html` — read-only customer showcase.
- `assets/site.css` / `assets/site.js` — customer interface and public, read-only API integration.
- `assets/gold-math.js` — legacy/public math helper retained only if referenced by the site; owner Gold Desk calculation is authoritative.
- `admin/` — public static shell for the private owner workspace. Access control is enforced by authenticated `/api/admin/*` routes, not by hiding this folder.
- `_headers` — response security headers.
- `_routes.json` — legacy Pages routing file; excluded from Workers Static Assets using `.assetsignore`.

The customer website contains no appointment, feedback or gold-calculator form. Customers browse published content and use the owner-managed WhatsApp, Instagram and YouTube links. Do not store credentials, private customer information or secrets in this directory.
