# Contributing

The maintained branch is `main`. Coordinate changes before editing production data or deploying.

## Local checks

1. Install Node.js 22+ and npm dependencies.
2. Apply migrations to local D1 only.
3. Run gold calculation and API tests.
4. Run responsive browser checks.
5. Run the local Worker/D1 integration workflow where practical.

## Change rules

- Never reset or recreate production D1.
- Add additive, numbered migrations.
- Do not commit secrets or customer personal data.
- Keep customer APIs read-only; custom-order records are owner-entered.
- Require explicit consent before publishing customer media or feedback.
- Preserve the distinction between market spot prices and owner business rates.
- Do not claim a bill/payment action succeeded until the API confirms it.
- Add tests and update README/project documentation when behavior changes.
- Use additive migrations; the current schema is numbered through 0012.
- Keep the D1-tracked media usage display separate from Cloudflare account-wide billing metrics.
