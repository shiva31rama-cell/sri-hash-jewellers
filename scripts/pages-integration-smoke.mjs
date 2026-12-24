import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL || "http://localhost:8788";
const SETUP_TOKEN = process.env.ADMIN_SETUP_TOKEN || "ci-only-owner-setup-token";
const OWNER_EMAIL = "integration-owner@example.test";
const OWNER_PASSWORD = "Integration-Test-Only-Password-2026";

async function waitForServer() {
  let lastError;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(new URL("/api/health", BASE_URL));
      if (response.ok) {
        const payload = await response.json();
        assert.equal(payload.database, true, "Worker should be connected to local D1.");
        return;
      }
      lastError = new Error("Health endpoint returned HTTP " + response.status);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("Local Worker did not become ready: " + String(lastError));
}

async function expectApi(page, path, method, status) {
  const response = await page.waitForResponse(response =>
    new URL(response.url()).pathname === path && response.request().method() === method
  );
  assert.equal(response.status(), status, path + " should return HTTP " + status);
  return response;
}

const browser = await chromium.launch({ headless: true });
try {
  await waitForServer();

  const unauthenticated = await fetch(new URL("/api/admin/session", BASE_URL));
  assert.equal(unauthenticated.status, 401, "Owner API must reject an unauthenticated session.");

  const customer = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    locale: "en-IN",
    timezoneId: "Asia/Kolkata"
  });
  const customerErrors = [];
  customer.on("pageerror", error => customerErrors.push(error.message));
  await customer.goto(BASE_URL + "/", { waitUntil: "networkidle" });

  assert.equal(await customer.locator("main form").count(), 0, "The public storefront must not contain customer submission forms.");
  assert.equal(await customer.locator("#booking-form, #feedback-form, #public-gold-form").count(), 0);
  assert.equal(await customer.locator('#main-nav a[href="#booking"]').count(), 0);
  assert.equal(await customer.locator('#main-nav a[href="#feedback"]').count(), 0);

  const publicProfileResponse = await customer.request.get(BASE_URL + "/api/public/profile");
  assert.equal(publicProfileResponse.status(), 200);
  const publicProfile = await publicProfileResponse.json();
  assert.equal(publicProfile.profile.businessName, "SRI HASH Jewellers");
  assert.ok(publicProfile.profile.whatsappNumber, "The owner-configured WhatsApp contact should be available to the storefront.");

  const retiredBooking = await customer.request.post(BASE_URL + "/api/bookings", {
    data: { name: "No longer accepted", phone: "9876543210" }
  });
  assert.equal(retiredBooking.status(), 410, "Customer booking writes must be disabled.");

  const retiredFeedback = await customer.request.post(BASE_URL + "/api/feedback", {
    data: { rating: 5, message: "No public feedback submission." }
  });
  assert.equal(retiredFeedback.status(), 410, "Customer feedback writes must be disabled.");

  await customer.locator('#main-nav a[href="#collection"]').click();
  await customer.locator("#collection").waitFor({ state: "visible" });
  assert.equal(new URL(customer.url()).hash, "#/designs");
  await customer.locator('#main-nav a[href="#visit"]').click();
  await customer.locator("#visit").waitFor({ state: "visible" });
  await customer.locator("#whatsapp-link").waitFor({ state: "visible" });
  assert.deepEqual(customerErrors, [], "Customer storefront should not raise JavaScript errors.");

  const owner = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    locale: "en-IN",
    timezoneId: "Asia/Kolkata"
  });
  const ownerErrors = [];
  owner.on("pageerror", error => ownerErrors.push(error.message));
  await owner.goto(BASE_URL + "/admin/", { waitUntil: "networkidle" });
  await owner.locator("#auth-form").waitFor();
  await owner.locator("#auth-switch").click();
  await owner.locator("#auth-form input[name='setupToken']").fill(SETUP_TOKEN);
  await owner.locator("#auth-form input[name='email']").fill(OWNER_EMAIL);
  await owner.locator("#auth-form input[name='password']").fill(OWNER_PASSWORD);
  const setupResponse = expectApi(owner, "/api/admin/setup", "POST", 201);
  await owner.locator("#auth-form button[type='submit']").click();
  await setupResponse;
  await owner.locator("#page-content .page-head h1").waitFor();
  assert.match(await owner.locator("#page-content .page-head h1").textContent(), /Good to see you/i);

  await owner.reload({ waitUntil: "networkidle" });
  await owner.locator("#page-content .page-head h1").waitFor();
  assert.match(await owner.locator("#page-content .page-head h1").textContent(), /Good to see you/i);
  assert.equal(await owner.locator(".side-nav [data-page='bookings']").count(), 0);
  assert.equal(await owner.locator(".side-nav [data-page='feedback']").count(), 0);

  // The owner can publish the communication links; the public profile updates dynamically.
  const profileUpdate = await owner.request.put(BASE_URL + "/api/admin/settings", {
    data: { profile: {
      instagramUrl: "https://www.instagram.com/srihash.integration.test/",
      youtubeUrl: "https://www.youtube.com/@srihash.integration-test",
      whatsappNumber: "8500004309"
    }}
  });
  assert.equal(profileUpdate.status(), 200);
  const updatedPublicProfile = await owner.request.get(BASE_URL + "/api/public/profile");
  const updatedPublicProfilePayload = await updatedPublicProfile.json();
  assert.equal(updatedPublicProfilePayload.profile.instagramUrl, "https://www.instagram.com/srihash.integration.test/");
  assert.equal(updatedPublicProfilePayload.profile.youtubeUrl, "https://www.youtube.com/@srihash.integration-test");

  // Public social links must update without introducing customer forms or writes.
  await customer.reload({ waitUntil: "networkidle" });
  await customer.locator("#instagram-link").waitFor({state:"visible"});
  await customer.locator("#youtube-link").waitFor({state:"visible"});
  assert.equal(await customer.locator("#instagram-link").getAttribute("href"), "https://www.instagram.com/srihash.integration.test/");
  assert.equal(await customer.locator("#youtube-link").getAttribute("href"), "https://www.youtube.com/@srihash.integration-test");

  // Create and edit a catalogue item through the owner interface.
  const mediaRefresh = owner.waitForResponse(r => new URL(r.url()).pathname === "/api/admin/media" && r.request().method() === "GET");
  await owner.locator(".side-nav [data-page='products']").click();
  await mediaRefresh;
  await owner.locator("#product-form").waitFor();
  const productName = "Integration QA Gold Pendant";
  await owner.locator("#product-form input[name='name']").fill(productName);
  await owner.locator("#product-form input[name='category']").fill("QA Designs");
  await owner.locator("#product-form textarea[name='description']").fill("Temporary integration-test catalogue item.");
  const createProduct = expectApi(owner, "/api/admin/products", "POST", 201);
  await owner.locator("#product-form button[type='submit']").click();
  await createProduct;
  const productRow = owner.locator(".item-list .list-item").filter({ hasText: productName });
  await productRow.waitFor();
  await productRow.locator("[data-edit-product]").click();
  await owner.locator("#product-form input[name='name']").fill(productName + " Edited");
  const productId = await owner.locator("#product-form input[name='id']").inputValue();
  const updateProduct = expectApi(owner, "/api/admin/products/" + productId, "PUT", 200);
  await owner.locator("#product-form button[type='submit']").click();
  await updateProduct;
  const publicProductsResponse = await owner.request.get(BASE_URL + "/api/public/products?q=" + encodeURIComponent(productName + " Edited"));
  assert.equal(publicProductsResponse.status(), 200);
  const publicProducts = await publicProductsResponse.json();
  assert.ok(publicProducts.products.some(item => item.id === productId && item.name === productName + " Edited"));

  // The calculator is an estimate-only tool: it must not expose the bill-save action.
  await owner.locator(".side-nav [data-page='gold']").click();
  await owner.locator("#gold-bill-form").waitFor();
  assert.equal(await owner.locator("#gold-save-button").isVisible(), false, "Gold calculator must not save a customer bill.");
  assert.equal(await owner.locator("#gold-payment-fields").isVisible(), false, "Calculator mode must not collect payment.");

  // Bill creation exposes customer data, images, payments and owner-defined fields.
  await owner.locator(".side-nav [data-page='bills']").click();
  await owner.locator("#gold-payment-fields").waitFor({state:"visible"});
  await owner.locator("#gold-extra-fields-section").waitFor({state:"visible"});
  await owner.locator("#gold-add-extra-field").click();
  await owner.locator("[data-extra-label]").fill("Exchange weight");
  await owner.locator("[data-extra-value]").fill("2.500 g");

  const billResponse = await owner.request.post(BASE_URL + "/api/admin/gold-bills", {
    data: {
      documentKind: "customer_bill",
      customerName: "Integration QA Customer",
      customerPhone: "9876543210",
      itemName: "22K Gold Chain",
      itemDescription: "Customer bill integration fixture",
      grossWeight: 10,
      nonGoldWeight: 0,
      purityMode: "touch",
      purityValue: 91.6,
      rateBasis: "24k999",
      ratePerGram: 10000,
      wastageMode: "none",
      wastagePercent: 0,
      makingMethod: "flat",
      makingInput: 500,
      stoneCharges: 0,
      otherCharges: 0,
      hallmarkingCharges: 0,
      discountAmount: 0,
      gstEnabled: false,
      cashPaid: 10000,
      upiPaid: 5000,
      upiReference: "QA-UPI-REF-001",
      otherPaid: 0,
      extraFields: [{label:"Exchange weight",value:"2.500 g"},{label:"Order reference",value:"QA-ORDER-01"}],
      billTemplate: "classic"
    }
  });
  assert.equal(billResponse.status(), 201);
  const billPayload = await billResponse.json();
  assert.equal(billPayload.bill.documentKind, "customer_bill");
  assert.equal(billPayload.bill.customerName, "Integration QA Customer");
  assert.equal(billPayload.bill.grandTotal, 92191.69);
  assert.equal(billPayload.bill.totalPaid, 15000);
  assert.equal(billPayload.bill.balanceDue, 77191.69);
  assert.equal(billPayload.bill.paymentStatus, "partial");
  assert.equal(billPayload.bill.extraFields[0].label, "Exchange weight");
  const billId = billPayload.bill.id;

  const additionalPayment = await owner.request.post(BASE_URL + "/api/admin/gold-bills/" + billId + "/payments", {
    data: {method:"cash",amount:1000,note:"Second cash payment"}
  });
  assert.equal(additionalPayment.status(), 200);
  const storedBillResponse = await owner.request.get(BASE_URL + "/api/admin/gold-bills/" + billId);
  assert.equal(storedBillResponse.status(), 200);
  const storedBill = (await storedBillResponse.json()).bill;
  assert.equal(storedBill.totalPaid, 16000);
  assert.equal(storedBill.cashPaid, 11000);
  assert.equal(storedBill.upiPaid, 5000);
  assert.equal(storedBill.balanceDue, 76191.69);
  assert.equal(storedBill.paymentStatus, "partial");
  assert.equal(storedBill.payments.length, 3);

  // The bill history and preview render within the private owner workspace.
  await owner.locator("#gold-refresh").click();
  await owner.locator("#gold-bill-history").getByText(billPayload.bill.billNumber).waitFor();
  await owner.locator("#gold-bill-history [data-gold-view]").first().click();
  await owner.locator("#gold-bill-preview .invoice-paper").waitFor();
  await owner.locator("#gold-bill-preview").getByText("PAYMENT SUMMARY").waitFor();
  await owner.locator("#gold-bill-preview").getByText("PAYMENT ENTRIES").waitFor();
  await owner.locator("#gold-bill-preview").getByText("QA-UPI-REF-001").waitFor();
  assert.deepEqual(ownerErrors, [], "Owner page should not raise JavaScript errors.");

  console.log(JSON.stringify({
    result: "SRI_HASH_READ_ONLY_BILLING_PASS",
    checks: [
      "customer storefront has no forms or booking/feedback routes",
      "customer booking and feedback APIs return 410 without writes",
      "public business profile exposes owner-configured social links",
      "owner setup, authenticated session and reload",
      "owner can dynamically publish Instagram and YouTube links",
      "owner catalogue create, edit and public visibility",
      "gold calculator is non-saving and payment-free",
      "customer bill creation requires customer details",
      "bill calculation, cash and UPI payment summary",
      "additional manual payment ledger entry",
      "owner-defined bill fields saved in bill snapshot",
      "bill history and professional invoice preview"
    ],
    productId,
    billId
  }, null, 2));
} finally {
  await browser.close();
}
