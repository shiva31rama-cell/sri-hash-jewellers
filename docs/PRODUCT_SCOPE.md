# Current Product Scope — SRI HASH Jewellers

This document records the current business rules for implementation and future reviews.

## Public customer experience

The public website is a read-only showcase. Customers may:

- Read business-approved brand, profile, service and location information.
- Browse published jewellery reference designs and photographs.
- Search/filter the published catalogue and save favourites locally on their own device.
- View the published gallery and read-only gold/purity educational material.
- Open the owner-configured WhatsApp, Instagram and YouTube links.
- Start a WhatsApp message prefilled with the selected reference design when a valid WhatsApp number is configured.

Customers must not be able to create or edit business records through the public website. There are no appointment/booking forms, website-feedback forms, public bill tools or public gold calculators. Legacy booking/feedback tables remain for data continuity, but public POST endpoints are retired (HTTP 410).

## Private owner workspace

All business mutations require an authenticated active owner session under `/api/admin/*`. The owner can:

- Manage and publish catalogue designs.
- Manage gallery entries, services and locations.
- Update business profile information and social-channel URLs.
- Upload, list, preview, publish-use, move-to-Trash, restore and permanently delete media.
- Manage business reports and the admin-side Google Reviews integration surface.
- Use the gold calculator without saving a bill.
- Create customer bills and estimates from entered customer/item data.
- Select from the existing bill layouts and print/export the bill.
- Attach up to six private item images to a bill.
- Record initial and subsequent manual cash, UPI, bank-transfer, card or other payment entries.
- Add up to twelve owner-defined label/value fields per bill; these values appear in the saved bill snapshot and printed document.

## Gold calculator rules

The calculator is an estimate-only tool. It does not create a customer, bill number, invoice or payment record. Its result is based on entered gross/non-gold weight, purity, rate basis, wastage, making, stones, other charges, hallmarking, discount and configured tax inputs.

Net weight is gross weight less non-gold deductions. Purity determines the fine-gold fraction. A 24K/999 rate is purity-adjusted; a rate already entered for the selected purity is not adjusted a second time. The backend calculation is authoritative.

The calculator is not a purity test, assay report, hallmark certificate, market-rate feed, guaranteed selling price or tax opinion.

## Customer bill rules

A customer bill requires a customer name and records the item, calculation inputs and complete server-calculated breakdown. It can include private item photos and up to twelve additional fields.

Bill total, payment received and balance due are distinct values. Initial payments and later receipts are persisted in `gold_bill_payments`; the API rejects a payment above the current outstanding balance. Payment entries only record money received outside the website. No payment gateway is integrated.

The internal `document_kind` distinguishes `valuation_estimate` and `customer_bill`. The existing `bill_type` remains compatible with the original D1 schema's `estimate` / `tax_invoice` constraint. GST invoice mode is available only when the existing business-profile and tax-validation rules pass and must be verified by a qualified tax adviser before real tax invoices are issued.

## Media lifecycle

A normal media delete is a soft-delete into Trash. Trashed files are excluded from public media routes and published content queries. The owner can preview a trashed object through an authenticated private preview route and restore it if the original R2 object still exists.

Permanent delete and Empty Trash require the object to be trashed and to have no active product, feedback, gallery or bill references. R2 objects and D1 metadata are then removed. Copies already downloaded or cached outside the application cannot be recalled.

## Explicit exclusions

- Customer appointment and feedback submission forms.
- Customer login/Google sign-in.
- Online payments or checkout.
- POS integration and automatic stock/inventory accounting.
- Shipping, loyalty points or automated SMS/email/WhatsApp notifications.
- External live metal-rate provider (owner-entered rates remain the calculation input).
- Automated purity testing, assay certification or hallmark verification.

## Production readiness gates

Before the new code is used against the existing production database:

1. Apply additive migrations 0006, 0007 and 0008 to the intended D1 database.
2. Confirm Worker bindings: `DB` points to the existing D1 database and `MEDIA` points to bucket `srihashpictures`.
3. Set `SESSION_SECRET` and the one-time `ADMIN_SETUP_TOKEN` in Worker secrets; remove the setup token after first-owner setup.
4. Test the deployed public read-only experience, owner session, catalogue writes, R2 upload/trash/restore/permanent delete, bill photos, bill payment ledger, printing and exports.
5. Verify real invoice/tax rules with the business tax adviser.

Passing local/CI tests is not the same as verifying production bindings, data, secrets or tax compliance.
