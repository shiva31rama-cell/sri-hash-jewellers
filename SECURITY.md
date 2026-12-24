# Security policy

## Supported deployment

The maintained branch is `main`.

## Reporting a vulnerability

Do not publish credentials, API keys, customer information, private bill data or an exploitable vulnerability in a public issue.

Use GitHub's private vulnerability reporting for this repository when available. Include:
- Affected route/file and deployment context.
- Reproduction steps that do not expose real customer data.
- Impact and any safe mitigation.
- Whether the issue affects local testing or a deployed environment.

Do not send passwords, OTPs, Cloudflare tokens or API key values in issues or chat.

## Secrets

Secrets such as `SESSION_SECRET`, `PASSWORD_PEPPER`, `ADMIN_SETUP_TOKEN` and `GOLDAPI_DEV_API_KEY` belong in Cloudflare Worker secrets or local ignored `.dev.vars` only. Keep `PASSWORD_PEPPER` independent from `SESSION_SECRET` and stable; changing it requires resetting owner passwords. Rotate a secret immediately if it is exposed.
