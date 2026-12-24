# Public asset directory

This directory contains the customer-facing CSS, JavaScript, fonts/icons and static visual assets. The business logo, favicon, Open Graph image, catalogue photographs, gallery images and customer-story videos are uploaded by the owner and stored in Cloudflare R2; do not hard-code those dynamic assets here.

- `site.css` — public layout, responsive styles and theme variables.
- `site.js` — public route navigation and read-only API rendering.
- `icons.svg` — reusable local SVG sprite.
- `favicon.svg` — default site icon, overridden by the dynamic owner-managed favicon when configured.
- `gold-math.js` — legacy utility retained only if referenced by older static pages; the private owner calculator is implemented in `site/admin/gold-desk.js`.

Customer-visible media is selected from active public R2 records. Private bill photos are not stored in this public asset directory.
