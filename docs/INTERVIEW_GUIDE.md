# SRI HASH Jewellers — Project and Interview Guide

## 1. Explain it simply

This project combines a public jewellery website with a private owner workspace. Customers can browse reference designs, learn about services, request an appointment and send feedback. The owner can manage business content and review requests. A separate Gold Desk provides calculations and a bill/estimate creation workflow.

The application uses Cloudflare Workers/Static Assets and D1. It is not an online payment system, POS, live stock system or live gold-rate feed.

Interview introduction:

> “I built a jewellery business website with a separate authenticated owner workspace. The customer side is served as static assets, while the API runs through a Cloudflare Worker. D1 stores business records such as appointments, feedback metadata, catalogue/configuration and bill records. I separated public routes from owner-protected routes and added server-side validation, session checks and rate limiting. The Gold Desk calculates from user-entered assumptions rather than claiming a live market rate.”

## 2. Architecture

```text
Customer browser                         Owner browser
      |                                      |
      | static assets                        | /admin/
      v                                      v
Cloudflare Workers Static Assets       Owner UI + session cookie
      |                                      |
      +------------------+-------------------+
                         |
                  /api/* Worker routes
                         |
             authentication + validation
                         |
                         v
                     Cloudflare D1

Optional media path: Cloudflare R2
Current status: MEDIA binding is not configured.
```

The existing `functions/` handlers are compiled by Wrangler into the Worker bundle. Static files are served from `site/`. API paths are configured to run through the Worker first.

## 3. Main customer workflow

1. A visitor opens the public site and browses business information and reference designs.
2. The visitor submits an appointment request or private feedback form.
3. The API validates and rate-limits public submissions.
4. D1 stores the relevant request/feedback records.
5. The appointment remains pending until the owner confirms it; a submitted request is not an automatic booking confirmation.
6. Public design records are reference catalogue data, not proof of live stock, price, weight, purity or availability.

## 4. Owner workflow

1. The owner opens `/admin/` and signs in using the owner session.
2. Protected API requests validate the signed session and active owner record.
3. The owner uses workspace sections to review requests, catalogue, gallery/configuration, services, locations, feedback and reports.
4. The Gold Desk opens separate calculation and bill-creation workflows.
5. The calculator derives a value from entered weight, deductions, purity, rate basis, wastage and making-charge assumptions.
6. Bill creation supports branded layouts, calculation, saved history, print/PDF and image export.
7. Media upload/persistence remains unavailable until the Cloudflare R2 bucket and `MEDIA` binding are actually configured and tested.

## 5. Technology and roles

| Technology | Role |
| --- | --- |
| HTML, CSS, JavaScript | Customer and owner interfaces |
| Cloudflare Workers | Server-side API execution |
| Workers Static Assets | Static website delivery |
| Wrangler | Build, local development and deployment configuration |
| Cloudflare D1 / SQLite | Relational persistence for business records |
| SQL migrations | Versioned schema changes |
| PBKDF2-HMAC-SHA-256 | Owner password hashing |
| Signed HttpOnly cookie | Owner session transport |
| GitHub Actions | Syntax, regression, migration and browser smoke checks |

The project currently uses owner-managed reference values; it does not connect to a live gold market feed. Firebase Authentication is a future optional customer identity integration, not the current owner login.

## 6. Database and deployment workflow

- SQL migration files are in `migrations/`.
- Check migration status before applying changes.
- Verify that the configured D1 database ID is the intended database before remote deployment.
- Wrangler builds the file-based Functions handlers into the Worker bundle.
- Local development and test workflows use local/temporary databases and fixtures; CI does not prove that the deployed production D1, R2 or Google APIs are configured.
- Secrets such as `SESSION_SECRET` and the one-time `ADMIN_SETUP_TOKEN` belong in Cloudflare's secret settings, not in Git.

Use the repository README and `docs/DEPLOYMENT.md` for exact commands. Never reset or recreate an existing production database as a routine troubleshooting step.

## 7. Security and business boundaries

- Owner routes require an authenticated owner session.
- Public forms use server-side validation and rate limiting.
- Owner session cookies are signed and configured with secure attributes.
- Passwords are hashed; secrets are not committed.
- Customer browsing does not grant owner privileges.
- Appointment requests remain pending until confirmed.
- Gold calculations are estimates from entered values, not a purity test, assay certificate, hallmark verification or tax opinion.
- No online payment, checkout, POS, automated SMS/email or inventory accounting is included.
- R2 media upload is not available until its binding is configured.

## 8. Interview questions

**Why separate a public website and owner workspace?**  
Customers need simple public access, while business management actions must be authenticated and protected.

**What does D1 store?**  
The project's relational business records, using SQL tables and migrations. Explain a specific table only after checking its migration.

**Why use migrations?**  
They make schema changes versioned and repeatable, helping local/CI environments match the intended database structure.

**How does the owner session work?**  
The server issues a signed session cookie and verifies it on protected API requests. The browser should not be trusted to decide whether a user is an owner.

**Why not call the gold estimate a live rate?**  
Because the rate is entered/managed as a reference value in this implementation. A live rate requires a verified data provider and timestamp.

**What does the R2 limitation mean?**  
UI controls alone do not guarantee uploaded files can persist. The bucket, Worker binding and access policy must be configured and tested.

## 9. Suggested interview walkthrough

1. Show the customer home/catalogue and explain that designs are references.
2. Submit a sample appointment request and point out its pending status.
3. Explain how the API validates and stores a request in D1.
4. Sign in as owner and show the protected workspace.
5. Open the Gold Desk, enter sample values and explain each calculation input.
6. Explain why the output is an estimate, not a certified purity or tax document.
7. Show the migration directory and one security/test workflow.
8. Close with current integration gaps: R2, customer auth, Google review OAuth and no payment/POS.

## 10. Honest limitations

The CI suite covers local/test-double behavior and browser smoke scenarios, but does not prove the production deployment, remote D1, R2, Firebase or Google OAuth integrations. Confirm the Cloudflare account bindings, secrets, migration state and domain before describing the deployment as production-verified.
