import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL || "http://localhost:8788";
const TEST_PHONE_A = ["9","0","0","0","0","0","0","0","0","1"].join("");
const TEST_PHONE_B = ["9","0","0","0","0","0","0","0","0","2"].join("");
const TEST_PHONE_C = ["9","0","0","0","0","0","0","0","0","3"].join("");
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

  assert.equal(await customer.locator("#google-reviews, #google-review-link").count(), 0, "Google Reviews UI must be removed from the public storefront.");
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
    data: { name: "No longer accepted", phone: TEST_PHONE_A }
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
  await customer.goto(BASE_URL + "/#/stories", {waitUntil:"networkidle"});
  await customer.locator("#customer-story-grid .empty-state").waitFor();
  assert.equal(await customer.locator("#customer-story-grid .customer-story-card").count(), 0);
  await customer.goto(BASE_URL + "/#/visit", {waitUntil:"networkidle"});
  assert.deepEqual(customerErrors, [], "Customer storefront should not raise JavaScript errors.");

  const owner = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    locale: "en-IN",
    timezoneId: "Asia/Kolkata"
  });
  // Stub the PDF libraries in this isolated browser test; production loads the real libraries on demand.
  await owner.addInitScript(() => {
    window.__downloadedPdf = "";
    window.html2canvas = async element => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = Math.max(1400, element.scrollHeight || 1400);
      return canvas;
    };
    window.jspdf = {
      jsPDF: class {
        setProperties() {}
        addPage() {}
        addImage() {}
        save(filename) { window.__downloadedPdf = filename; }
      }
    };
  });
  const ownerErrors = [];
  owner.on("pageerror", error => ownerErrors.push({url:owner.url(),message:error.message,stack:error.stack}));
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
  assert.match(await owner.locator("#page-content .page-head h1").textContent(), /Your business workspace/i);

  await owner.reload({ waitUntil: "networkidle" });
  await owner.locator("#page-content .page-head h1").waitFor();
  assert.match(await owner.locator("#page-content .page-head h1").textContent(), /Your business workspace/i);
  assert.equal(await owner.locator(".side-nav [data-page='bookings']").count(), 0);
  assert.equal(await owner.locator(".side-nav [data-page='feedback']").count(), 0);
  assert.equal(await owner.locator(".side-nav [data-page='reviews']").count(), 0, "Google Reviews must be removed from the owner navigation.");
  assert.equal((await owner.request.get(BASE_URL + "/api/admin/reviews")).status(), 404, "The Google review sync API must be removed.");


  // Exercise the new owner business workflows against the real local D1 database.
  const businessSuffix = Date.now().toString(36).toUpperCase();
  const businessApi = path => BASE_URL + "/api/admin/business/" + path;
  const customerCreate = await owner.request.post(businessApi("customers"), {
    data: { name: "Integration Customer " + businessSuffix, phone: TEST_PHONE_A, email: "business-" + businessSuffix.toLowerCase() + "@srihash.example" }
  });
  assert.equal(customerCreate.status(), 201, await customerCreate.text());
  const businessCustomer = await customerCreate.json();

  const supplierCreate = await owner.request.post(businessApi("suppliers"), {
    data: { name: "Integration Supplier " + businessSuffix, phone: TEST_PHONE_B, gstin: "" }
  });
  assert.equal(supplierCreate.status(), 201, await supplierCreate.text());
  const businessSupplier = await supplierCreate.json();

  const inventorySku = "QA-GOLD-" + businessSuffix;
  const inventoryCreate = await owner.request.post(businessApi("inventory"), {
    data: {
      sku: inventorySku, name: "Integration QA Gold Ring", category: "QA Rings", metalType: "gold",
      grossWeight: "2.500", stoneWeight: "0.100", purityPpt: 916, openingQuantity: 3,
      reorderLevel: 1, unitCost: "5000.00", unitSalePrice: "7000.00"
    }
  });
  assert.equal(inventoryCreate.status(), 201, await inventoryCreate.text());
  const inventoryItem = await inventoryCreate.json();
  let inventorySnapshot = await (await owner.request.get(businessApi("inventory") + "?q=" + encodeURIComponent(inventorySku))).json();
  assert.equal(inventorySnapshot.items[0].stockQuantity, 3);

  const secondInventorySku = "QA-GOLD-SECOND-" + businessSuffix;
  const secondInventoryCreate = await owner.request.post(businessApi("inventory"), {
    data: {
      sku: secondInventorySku, name: "Integration QA Gold Chain", category: "QA Chains", metalType: "gold",
      grossWeight: "4.000", stoneWeight: "0.000", purityPpt: 916, openingQuantity: 2,
      reorderLevel: 1, unitCost: "9000.00", unitSalePrice: "12000.00"
    }
  });
  assert.equal(secondInventoryCreate.status(), 201, await secondInventoryCreate.text());
  const secondInventoryItem = await secondInventoryCreate.json();

  const saleCreate = await owner.request.post(businessApi("sales"), {
    data: {
      customerId: businessCustomer.id, discount: "0", taxRateBps: 0, paid: "2000.00",
      paymentMethod: "cash", lines: [
        { itemId: inventoryItem.id, quantity: 1, unitPrice: "7000.00" },
        { itemId: secondInventoryItem.id, quantity: 1, unitPrice: "12000.00" }
      ]
    }
  });
  assert.equal(saleCreate.status(), 201, await saleCreate.text());
  const businessSale = await saleCreate.json();
  assert.equal(businessSale.total, 19000);
  assert.equal(businessSale.balance, 17000);
  inventorySnapshot = await (await owner.request.get(businessApi("inventory") + "?q=" + encodeURIComponent(inventorySku))).json();
  assert.equal(inventorySnapshot.items[0].stockQuantity, 2, "A posted sale must reduce item quantity.");
  const secondInventorySnapshot = await (await owner.request.get(businessApi("inventory") + "?q=" + encodeURIComponent(secondInventorySku))).json();
  assert.equal(secondInventorySnapshot.items[0].stockQuantity, 1, "A multi-line sale must reduce stock for every line.");

  const ledgerBeforeCollection = await (await owner.request.get(businessApi("customers/" + businessCustomer.id + "/ledger"))).json();
  assert.equal(ledgerBeforeCollection.balance, 17000);
  const saleCollection = await owner.request.post(businessApi("sales/" + businessSale.id + "/payments"), {
    data: { amount: "17000.00", method: "upi", reference: "QA-COLLECTION-" + businessSuffix }
  });
  assert.equal(saleCollection.status(), 200, await saleCollection.text());
  assert.equal((await saleCollection.json()).balance, 0);
  const ledgerAfterCollection = await (await owner.request.get(businessApi("customers/" + businessCustomer.id + "/ledger"))).json();
  assert.equal(ledgerAfterCollection.balance, 0);

  const purchaseSku = "QA-SILVER-" + businessSuffix;
  const purchaseCreate = await owner.request.post(businessApi("purchases"), {
    data: {
      supplierId: businessSupplier.id, supplierInvoiceNumber: "SUP-" + businessSuffix,
      discount: "0", tax: "0", paid: "500.00", paymentMethod: "cash",
      lines: [{
        sku: purchaseSku, name: "Integration QA Silver Anklet", category: "QA Anklets",
        metalType: "silver", quantity: 2, grossWeight: "5.000", stoneWeight: "0.500",
        purityPpt: 925, unitCost: "1000.00"
      }]
    }
  });
  assert.equal(purchaseCreate.status(), 201, await purchaseCreate.text());
  const businessPurchase = await purchaseCreate.json();
  assert.equal(businessPurchase.total, 2000);
  const purchasePayment = await owner.request.post(businessApi("purchases/" + businessPurchase.id + "/payments"), {
    data: { amount: "250.00", method: "upi", reference: "QA-SUPPLIER-" + businessSuffix }
  });
  assert.equal(purchasePayment.status(), 200, await purchasePayment.text());
  const purchasesSnapshot = await (await owner.request.get(businessApi("purchases"))).json();
  const savedPurchase = purchasesSnapshot.purchases.find(item => item.id === businessPurchase.id);
  assert.equal(savedPurchase.paid, 750);
  assert.equal(savedPurchase.balance, 1250);
  const purchasedItem = await (await owner.request.get(businessApi("inventory") + "?q=" + encodeURIComponent(purchaseSku))).json();
  assert.equal(purchasedItem.items[0].stockQuantity, 2, "A received purchase must increase item quantity.");

  const metalAccountCreate = await owner.request.post(businessApi("metal-stock"), {
    data: { metalType: "gold", purityPpt: 916, label: "QA " + businessSuffix, openingWeight: "0", note: "Integration workflow" }
  });
  assert.equal(metalAccountCreate.status(), 201, await metalAccountCreate.text());
  const metalAccount = await metalAccountCreate.json();

  const exchangeCreate = await owner.request.post(businessApi("exchanges"), {
    data: {
      customerId: businessCustomer.id, metalAccountId: metalAccount.id, metalType: "gold",
      grossWeight: "1.000", stoneWeight: "0.100", purityPpt: 916,
      ratePerGram: "6500.00", deductions: "0", itemDescription: "Integration old-gold chain",
      customerApproved: true
    }
  });
  assert.equal(exchangeCreate.status(), 201, await exchangeCreate.text());
  const exchange = await exchangeCreate.json();
  assert.equal(exchange.netWeightGrams, 0.9);
  assert.equal(exchange.fineWeightGrams, 0.824);
  assert.equal(exchange.finalValue, 5356);
  const exchangeLedger = await (await owner.request.get(businessApi("customers/" + businessCustomer.id + "/ledger"))).json();
  assert.equal(exchangeLedger.balance, -5356, "Exchange value must be posted as a customer ledger credit.");
  let metalAccounts = await (await owner.request.get(businessApi("metal-stock"))).json();
  assert.equal(metalAccounts.accounts.find(item => item.id === metalAccount.id).onHandGrams, 0.9);

  const expenseCreate = await owner.request.post(businessApi("expenses"), {
    data: { category: "Integration QA", description: "Temporary integration-test expense", amount: "250.50", paymentMethod: "cash", reference: "QA-" + businessSuffix }
  });
  assert.equal(expenseCreate.status(), 201, await expenseCreate.text());

  const accountOpening = await owner.request.post(businessApi("accounts/opening"), {
    data: { method: "cash", accountLabel: "QA cash drawer", openingBalance: "1000.00", effectiveFrom: new Date().toISOString().slice(0,10), notes: "Temporary integration test opening balance" }
  });
  assert.equal(accountOpening.status(), 200, await accountOpening.text());
  const accountSnapshot = await (await owner.request.get(businessApi("accounts"))).json();
  const cashAccount = accountSnapshot.accounts.find(item => item.method === "cash");
  assert.equal(cashAccount.openingConfigured, true);
  assert.equal(cashAccount.closingBalance, 2249.5);
  assert.equal(accountSnapshot.outstandingReceivables, 0);
  assert.equal(accountSnapshot.customerAdvanceCredits, 5356);

  const karigarCreate = await owner.request.post(businessApi("karigars"), {
    data: { name: "Integration Karigar " + businessSuffix, phone: TEST_PHONE_B, skill: "Goldsmith QA" }
  });
  assert.equal(karigarCreate.status(), 201, await karigarCreate.text());
  const businessKarigar = await karigarCreate.json();
  const karigarJobCreate = await owner.request.post(businessApi("karigar-jobs"), {
    data: {
      karigarId: businessKarigar.id, metalAccountId: metalAccount.id, description: "Integration test gold ring job",
      metalIssuedWeight: "0.500", makingCharge: "100.00", dueDate: new Date().toISOString().slice(0,10)
    }
  });
  assert.equal(karigarJobCreate.status(), 201, await karigarJobCreate.text());
  const karigarJob = await karigarJobCreate.json();
  const karigarReturn = await owner.request.post(businessApi("karigar-jobs/" + karigarJob.id + "/return"), {
    data: { returnedWeight: "0.450", wastageWeight: "0.050", status: "completed" }
  });
  assert.equal(karigarReturn.status(), 200, await karigarReturn.text());
  metalAccounts = await (await owner.request.get(businessApi("metal-stock"))).json();
  assert.equal(metalAccounts.accounts.find(item => item.id === metalAccount.id).onHandGrams, 0.85);

  const repairCreate = await owner.request.post(businessApi("repairs"), {
    data: {
      customerId: businessCustomer.id, itemDescription: "Integration repair test bracelet",
      receivedWeight: "2.000", repairCharge: "250.00", expectedDeliveryDate: new Date().toISOString().slice(0,10)
    }
  });
  assert.equal(repairCreate.status(), 201, await repairCreate.text());
  const businessRepair = await repairCreate.json();
  const repairReady = await owner.request.patch(businessApi("repairs/" + businessRepair.id), { data: { status: "ready" } });
  assert.equal(repairReady.status(), 200, await repairReady.text());
  const repairDelivered = await owner.request.patch(businessApi("repairs/" + businessRepair.id), { data: { status: "delivered" } });
  assert.equal(repairDelivered.status(), 200, await repairDelivered.text());

  const today = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
  const businessReport = await (await owner.request.get(businessApi("reports?from=" + today + "&to=" + today))).json();
  assert.equal(businessReport.sales.total, 19000);
  assert.equal(businessReport.purchases.total, 2000);
  assert.equal(businessReport.expenses.total, 250.5);
  assert.equal(businessReport.exchanges.total, 5356);

  // Verify every new owner page actually loads its data-backed form.
  const businessPages = [
    ["customers","#biz-customer-form"],["suppliers","#biz-supplier-form"],
    ["inventory","#biz-inventory-form"],["metal-stock","#biz-metal-form"],
    ["purchases","#biz-purchase-form"],["pos","#biz-pos-form"],
    ["expenses","#biz-expense-form"],["karigars","#biz-karigar-form"],
    ["jobs","#biz-job-form"],["repairs","#biz-repair-form"],
    ["exchanges","#biz-exchange-form"],["accounts","#biz-account-opening-form"],
    ["business-reports","#biz-report-filter"]
  ];
  for (const [pageId, formSelector] of businessPages) {
    await owner.locator(".side-nav [data-page='" + pageId + "']").evaluate(button => button.click());
    await owner.locator(formSelector).waitFor({ timeout: 15000 });
  }
  await owner.locator(".side-nav [data-page='dashboard']").evaluate(button => button.click());
  await owner.locator(".business-overview-panel").waitFor();
  await owner.locator(".business-overview-grid").waitFor();

  // Brand identity, contact details and social links are controlled by the owner profile.
  const brandUpload = await owner.request.post(BASE_URL + "/api/admin/media", {
    multipart: {
      files: { name: "integration-brand-logo.png", mimeType: "image/png", buffer: Buffer.from("brand-logo-bytes") },
      thumbnailIndexes: "0",
      thumbnails: { name: "integration-brand-logo.thumb.webp", mimeType: "image/webp", buffer: Buffer.from("RIFF1234WEBPthumbnail-bytes") }
    }
  });
  assert.equal(brandUpload.status(), 201);
  const brandUploadPayload = await brandUpload.json();
  const brandMediaId = brandUploadPayload.media[0].id;
  assert.equal(brandUploadPayload.media[0].thumbnailUrl, "/api/media/" + brandMediaId + "/thumbnail");
  const renameMedia = await owner.request.patch(BASE_URL + "/api/admin/media/" + brandMediaId + "/metadata", {
    data:{fileName:"integration-brand-logo-final.png",visibility:"public"}
  });
  assert.equal(renameMedia.status(),200);
  const renamedMediaList = await (await owner.request.get(BASE_URL + "/api/admin/media")).json();
  assert.equal(renamedMediaList.media.find(item=>item.id===brandMediaId).file_name,"integration-brand-logo-final.png");
  const initialMediaUsage = await (await owner.request.get(BASE_URL + "/api/admin/media/usage")).json();
  assert.equal(initialMediaUsage.mediaCount, 1);
  assert.equal(initialMediaUsage.thumbnailCount, 1);
  assert.ok(initialMediaUsage.trackedBytes > Buffer.from("brand-logo-bytes").length);
  const profileUpdate = await owner.request.put(BASE_URL + "/api/admin/settings", {
    data: { profile: {
      businessName: "SRI HASH Integration Jewellers",
      brandSubtitle: "JEWELLERY STUDIO",
      tagline: "Made with care and detail.",
      primaryPhone: TEST_PHONE_A,
      secondaryPhone: TEST_PHONE_B,
      email: "integration@srihash.example",
      brandLogoMediaId: brandMediaId,
      brandPrimaryColor: "#183b32",
      brandAccentColor: "#b79a62",
      instagramUrl: "https://www.instagram.com/srihash.integration.test/",
      facebookUrl: "https://www.facebook.com/srihash.integration.test/",
      youtubeUrl: "https://www.youtube.com/@srihash.integration-test",
      whatsappNumber: TEST_PHONE_A,
      marketRatesPublic: true
    }}
  });
  assert.equal(profileUpdate.status(), 200);
  const updatedPublicProfile = await owner.request.get(BASE_URL + "/api/public/profile");
  const updatedPublicProfilePayload = await updatedPublicProfile.json();
  assert.equal(updatedPublicProfilePayload.profile.instagramUrl, "https://www.instagram.com/srihash.integration.test/");
  assert.equal(updatedPublicProfilePayload.profile.facebookUrl, "https://www.facebook.com/srihash.integration.test/");
  assert.equal(updatedPublicProfilePayload.profile.youtubeUrl, "https://www.youtube.com/@srihash.integration-test");
  assert.equal(updatedPublicProfilePayload.profile.businessName, "SRI HASH Integration Jewellers");
  assert.equal(updatedPublicProfilePayload.profile.brandSubtitle, "JEWELLERY STUDIO");
  assert.equal(updatedPublicProfilePayload.profile.brandPrimaryColor, "#183b32");
  assert.equal(updatedPublicProfilePayload.profile.brandLogoUrl, "/api/media/" + brandMediaId);
  assert.equal("brandLogoMediaId" in updatedPublicProfilePayload.profile, false, "Public profile should expose the resolved asset URL, not the internal media ID.");
  const referencedMedia = (await (await owner.request.get(BASE_URL + "/api/admin/media")).json()).media.find(item=>item.id===brandMediaId);
  assert.ok(referencedMedia.reference_count>0,"Media list must expose reference counts for assets in use.");
  const denyVisibilityChange = await owner.request.patch(BASE_URL + "/api/admin/media/" + brandMediaId + "/metadata", {
    data:{fileName:"integration-brand-logo-final.png",visibility:"private"}
  });
  assert.equal(denyVisibilityChange.status(),409,"Referenced brand assets cannot be switched to private.");
  const publicThumbnail = await customer.request.get(BASE_URL + "/api/media/" + brandMediaId + "/thumbnail");
  assert.equal(publicThumbnail.status(), 200);
  assert.match(publicThumbnail.headers()["content-type"], /image\/webp/i);

  // Public social links must update without introducing customer forms or writes.
  await customer.reload({ waitUntil: "networkidle" });
  await customer.locator("#instagram-link").waitFor({state:"visible"});
  await customer.locator("#facebook-link").waitFor({state:"visible"});
  await customer.locator("#youtube-link").waitFor({state:"visible"});
  assert.equal(await customer.locator("#instagram-link").getAttribute("href"), "https://www.instagram.com/srihash.integration.test/");
  assert.equal(await customer.locator("#facebook-link").getAttribute("href"), "https://www.facebook.com/srihash.integration.test/");
  assert.equal(await customer.locator("#youtube-link").getAttribute("href"), "https://www.youtube.com/@srihash.integration-test");
  assert.equal(await customer.locator("#brand-name").textContent(), "SRI HASH INTEGRATION");
  assert.equal(await customer.locator("#brand-logo").getAttribute("src"), "/api/media/" + brandMediaId);
  assert.equal(await customer.locator("#primary-phone-link").getAttribute("href"), "tel:" + TEST_PHONE_A);
  assert.equal(await customer.locator("#email-link").getAttribute("href"), "mailto:integration@srihash.example");
  assert.equal(await customer.locator("#brand-subtitle").textContent(), "JEWELLERY STUDIO");
  assert.equal(await customer.locator("html").evaluate(el => getComputedStyle(el).getPropertyValue("--brand-primary").trim()), "#183b32");

  assert.equal(await customer.locator("#public-language-select").count(), 1, "Customer view must expose the language selector.");
  await customer.locator("#public-language-select").selectOption("te");
  assert.equal(await customer.locator("html").getAttribute("lang"), "te-IN");
  assert.match(await customer.locator(".main-nav a[href='#home']").textContent(), /హోమ్/);
  await customer.reload({ waitUntil: "networkidle" });
  assert.equal(await customer.locator("#public-language-select").inputValue(), "te", "Customer language choice must persist after reload.");
  await customer.locator("#public-language-select").selectOption("en");
  assert.equal(await customer.locator("html").getAttribute("lang"), "en-IN");
  for (const formId of ["#booking-form","#appointment-form","#request-form","#enquiry-form","#feedback-form"]) {
    assert.equal(await customer.locator(formId).count(), 0, "Public storefront must not expose " + formId);
  }

  // Create and edit a catalogue item through the owner interface.
  const mediaRefresh = owner.waitForResponse(r => new URL(r.url()).pathname === "/api/admin/media" && r.request().method() === "GET");
  await owner.locator(".side-nav [data-page='products']").evaluate(button => button.click());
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

  // Market rates are read-only for customers; refresh requires a server-side provider secret.
  const marketAdmin = await owner.request.get(BASE_URL + "/api/admin/market-rates");
  assert.equal(marketAdmin.status(), 200);
  const marketAdminPayload = await marketAdmin.json();
  assert.equal(marketAdminPayload.provider, "GoldAPI.dev");
  assert.equal(marketAdminPayload.refresh.lastStatus, "never");
  assert.equal(marketAdminPayload.refresh.lastAttemptAt, "");
  const marketRefresh = await owner.request.post(BASE_URL + "/api/admin/market-rates/refresh", {data:{}});
  assert.equal(marketRefresh.status(), 503, "Without GOLDAPI_DEV_API_KEY, refresh must fail clearly without saving invented data.");
  const afterMissingKey = await (await owner.request.get(BASE_URL + "/api/admin/market-rates")).json();
  assert.equal(afterMissingKey.refresh.lastStatus, "never", "Missing provider configuration must not consume a refresh slot.");
  const saveBusinessRate = await owner.request.put(BASE_URL + "/api/admin/market-rates", {
    data: {metal:"gold",businessRate:10000,businessRateBasis:"selected_purity",publicEnabled:true}
  });
  assert.equal(saveBusinessRate.status(), 200);
  const saveSilverBusinessRate = await owner.request.put(BASE_URL + "/api/admin/market-rates", {
    data: {metal:"silver",businessRate:95,businessRateBasis:"24k999",publicEnabled:true}
  });
  assert.equal(saveSilverBusinessRate.status(), 200);
  await owner.locator(".side-nav [data-page='market-rates']").evaluate(button => button.click());
  await owner.locator("#refresh-market-rates").waitFor();
  assert.equal(await owner.locator(".market-rate-card").count(), 4);
  await owner.locator(".side-nav [data-page='bills']").evaluate(button => button.click());
  await owner.locator("#gold-use-business-rate").waitFor();
  await owner.locator("#gold-use-business-rate").waitFor();
  assert.equal(await owner.locator("#gold-rate-basis-label").textContent(), "Gold rate basis");
  await owner.locator("#gold-use-business-rate").click();
  assert.equal(await owner.locator("#gold-bill-form input[name='ratePerGram']").inputValue(), "10000");
  assert.equal(await owner.locator("#gold-bill-form select[name='rateBasis']").inputValue(), "selected_purity",
    "The business rate must preserve its selected-purity basis when copied into a bill.");
  assert.match(await owner.locator("#gold-bill-form input[name='rateSourceNote']").inputValue(), /Owner-approved/);
  await owner.locator("#gold-metal-type").selectOption("silver");
  assert.equal(await owner.locator("#gold-rate-basis-label").textContent(), "Silver rate basis");
  assert.equal(await owner.locator("#gold-bill-form select[name='purityMode']").inputValue(), "fineness");
  assert.equal(await owner.locator("#gold-bill-form input[name='purityValue']").inputValue(), "999");
  await owner.locator("#gold-use-business-rate").click();
  assert.equal(await owner.locator("#gold-bill-form input[name='ratePerGram']").inputValue(), "95");
  assert.equal(await owner.locator("#gold-bill-form select[name='rateBasis']").inputValue(), "24k999");
  assert.match(await owner.locator("#gold-bill-form input[name='rateSourceNote']").inputValue(), /silver 999 business rate/i);
  assert.equal(await owner.locator("#gold-bill-form input[name='huid']").isVisible(), false,
    "HUID is a gold hallmark identifier and must not appear for silver.");
  await owner.locator("#gold-metal-type").selectOption("gold");
  const publicMarketRates = await customer.request.get(BASE_URL + "/api/public/market-rates");
  assert.equal(publicMarketRates.status(), 200);
  assert.equal((await publicMarketRates.json()).rates.length, 0, "Business rates must not be misrepresented as live spot prices.");

  // The owner records custom orders from in-store/WhatsApp conversations. No public order form is added.
  const storyImageUpload = await owner.request.post(BASE_URL + "/api/admin/media", {
    multipart: { files: { name: "customer-design.png", mimeType: "image/png", buffer: Buffer.from("customer-design-image") } }
  });
  assert.equal(storyImageUpload.status(), 201);
  const storyImageId = (await storyImageUpload.json()).media[0].id;
  const storyVideoUpload = await owner.request.post(BASE_URL + "/api/admin/media", {
    multipart: { files: { name: "customer-making.webm", mimeType: "video/webm", buffer: Buffer.from("customer-making-video") } }
  });
  assert.equal(storyVideoUpload.status(), 201);
  const storyVideoId = (await storyVideoUpload.json()).media[0].id;
  const deniedStory = await owner.request.post(BASE_URL + "/api/admin/custom-orders", {
    data: {
      customerName:"Consent Missing",
      customerPhone:TEST_PHONE_C,
      designTitle:"Story must remain private",
      status:"completed",
      publicConsent:false,
      published:true
    }
  });
  assert.equal(deniedStory.status(), 400, "Publishing without explicit consent must be rejected.");

  const createCustomOrder = await owner.request.post(BASE_URL + "/api/admin/custom-orders", {
    data: {
      customerName:"QA Internal Customer A",
      customerPhone:TEST_PHONE_A,
      customerDisplayName:"Customer from Bhimavaram",
      designTitle:"Custom Temple Necklace",
      designNotes:"QA internal design notes.",
      status:"completed",
      customerFeedback:"The finished custom necklace matched the approved design.",
      imageMediaId:storyImageId,
      videoMediaId:storyVideoId,
      publicConsent:true,
      published:true
    }
  });
  assert.equal(createCustomOrder.status(), 201);
  const publicStories = await customer.request.get(BASE_URL + "/api/public/customer-stories");
  assert.equal(publicStories.status(), 200);
  const publicStoriesPayload = await publicStories.json();
  assert.equal(publicStoriesPayload.stats.customers, 1);
  assert.equal(publicStoriesPayload.stats.completedOrders, 1);
  assert.equal(publicStoriesPayload.stats.featuredStories, 1);
  assert.equal(publicStoriesPayload.stories[0].customerLabel, "Customer from Bhimavaram");
  assert.equal(publicStoriesPayload.stories[0].imageUrl, "/api/media/" + storyImageId);
  assert.equal(publicStoriesPayload.stories[0].videoUrl, "/api/media/" + storyVideoId);
  assert.equal((await owner.request.delete(BASE_URL + "/api/admin/media/" + storyImageId)).status(), 409,
    "Media referenced by a customer story must not be moved to Trash.");
  assert.equal(JSON.stringify(publicStoriesPayload).includes("QA Internal Customer A"), false);
  assert.equal(JSON.stringify(publicStoriesPayload).includes(TEST_PHONE_A), false);
  const privateOrder = await owner.request.post(BASE_URL + "/api/admin/custom-orders", {
    data: {
      customerName:"QA Internal Customer B",
      customerPhone:TEST_PHONE_B,
      customerDisplayName:"Internal",
      designTitle:"QA Custom Bangle",
      status:"completed",
      publicConsent:false,
      published:false
    }
  });
  assert.equal(privateOrder.status(), 201);
  const afterPrivateOrder = await customer.request.get(BASE_URL + "/api/public/customer-stories");
  const afterPrivatePayload = await afterPrivateOrder.json();
  assert.equal(afterPrivatePayload.stats.customers, 2, "Aggregate customer count includes completed private orders.");
  assert.equal(afterPrivatePayload.stats.featuredStories, 1, "Non-consenting customer stories must not be published.");
  await customer.reload({waitUntil:"networkidle"});
  await customer.goto(BASE_URL + "/#/stories", {waitUntil:"networkidle"});
  await customer.locator("#customer-story-grid .customer-story-card").waitFor();
  assert.equal(await customer.locator("#customer-story-grid video").count(), 1);
  assert.equal(await customer.locator("#customer-story-grid").getByText("QA Internal Customer A").count(), 0);
  assert.equal((await owner.request.get(BASE_URL + "/api/admin/custom-orders")).status(), 200);
  const invalidStoryUpdate = await owner.request.put(BASE_URL + "/api/admin/custom-orders/" + (await createCustomOrder.json()).id, {
    data: {
      customerName:"QA Internal Customer A",customerPhone:TEST_PHONE_A,customerDisplayName:"Customer",
      designTitle:"Custom Temple Necklace",status:"completed",customerFeedback:"Still approved.",
      imageMediaId:storyImageId,videoMediaId:storyVideoId,publicConsent:false,published:true
    }
  });
  assert.equal(invalidStoryUpdate.status(), 400, "Updates must also enforce explicit customer consent.");
  await owner.locator(".side-nav [data-page='custom-orders']").evaluate(button => button.click());
  await owner.locator("#custom-order-form").waitFor();
  await owner.locator("#custom-order-form").getByText("Customer full name · private").waitFor();
  await owner.locator("#page-content").getByText("Custom Temple Necklace").waitFor();

  // The live-rate panel must explain the missing provider key instead of looking like a dead button.
  await owner.locator(".side-nav [data-page='market-rates']").evaluate(button => button.click());
  await owner.locator(".market-provider-setup").waitFor();
  assert.equal(await owner.locator(".market-provider-setup a[href='https://goldapi.dev/']").count(), 1);
  await owner.locator(".side-nav [data-page='bills']").evaluate(button => button.click());

  // The calculator is an estimate-only tool: it must not expose the bill-save action.
  await owner.locator(".side-nav [data-page='gold']").evaluate(button => button.click());
  await owner.locator("#gold-bill-form").waitFor();
  assert.equal(await owner.locator("#gold-save-button").isVisible(), false, "Gold calculator must not save a customer bill.");
  assert.equal(await owner.locator("#gold-payment-fields").isVisible(), false, "Calculator mode must not collect payment.");

  // Bill creation exposes customer data, images, payments and owner-defined fields.
  await owner.locator(".side-nav [data-page='bills']").evaluate(button => button.click());
  await owner.locator("#gold-payment-fields").waitFor({state:"visible"});
  await owner.locator("#gold-extra-fields-section").waitFor({state:"visible"});
  assert.equal(await owner.locator("#gold-extra-fields [data-extra-field]").count(),1,
    "Bill creation should show a ready-to-write owner custom detail row by default.");
  await owner.locator("#gold-add-extra-field").click();
  const addedBillDetail = owner.locator("#gold-extra-fields [data-extra-field]").nth(1);
  await addedBillDetail.locator("[data-extra-label]").fill("Exchange weight");
  await addedBillDetail.locator("[data-extra-value]").fill("2.500 g\nCustomer-approved exchange deduction");

  const billResponse = await owner.request.post(BASE_URL + "/api/admin/gold-bills", {
    data: {
      documentKind: "customer_bill",
      customerName: "QA Customer A",
      customerPhone: TEST_PHONE_A,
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
      customerNotes: "Please contact the customer before delivery.\nKeep the old-gold exchange receipt with this bill.",
      notes: "PRIVATE_INTERNAL_NOTE_MUST_NOT_PRINT",
      extraFields: [{label:"Exchange weight",value:"2.500 g\nCustomer-approved exchange deduction"},{label:"Order reference",value:"QA-ORDER-01"}],
      billTemplate: "classic"
    }
  });
  assert.equal(billResponse.status(), 201);
  const billPayload = await billResponse.json();
  assert.equal(billPayload.bill.documentKind, "customer_bill");
  assert.equal(billPayload.bill.customerName, "QA Customer A");
  assert.equal(billPayload.bill.grandTotal, 92191.69);
  assert.equal(billPayload.bill.totalPaid, 15000);
  assert.equal(billPayload.bill.balanceDue, 77191.69);
  assert.equal(billPayload.bill.paymentStatus, "partial");
  assert.equal(billPayload.bill.businessLogoMediaId, brandMediaId);
  assert.equal(billPayload.bill.businessLogoUrl, "/api/media/" + brandMediaId);
  assert.equal(billPayload.bill.businessBrandSubtitle, "JEWELLERY STUDIO");
  assert.equal(billPayload.bill.businessBrandPrimaryColor, "#183b32");
  assert.equal(billPayload.bill.extraFields[0].label, "Exchange weight");
  assert.equal(billPayload.bill.extraFields[0].value, "2.500 g\nCustomer-approved exchange deduction");
  assert.equal(billPayload.bill.customerNotes, "Please contact the customer before delivery.\nKeep the old-gold exchange receipt with this bill.");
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
  await owner.locator("#gold-bill-preview").getByText("QA-UPI-REF-001",{exact:true}).waitFor();
  assert.equal(await owner.locator("#gold-bill-preview .invoice-business-logo").getAttribute("src"), "/api/media/" + brandMediaId);
  assert.equal(await owner.locator("#gold-bill-preview .invoice-business-copy .eyebrow").textContent(), "JEWELLERY STUDIO");
  const invoiceText = await owner.locator("#gold-bill-preview .invoice-paper").textContent();
  assert.ok(invoiceText.includes("Customer-approved exchange deduction"), "Multiline custom bill details must print on the customer copy.");
  assert.ok(invoiceText.includes("Please contact the customer before delivery."), "Customer-facing notes must print on the customer copy.");
  assert.equal(invoiceText.includes("PRIVATE_INTERNAL_NOTE_MUST_NOT_PRINT"), false, "Private owner notes must never appear on the customer copy.");
  await owner.locator("#gold-pdf").click();
  await owner.waitForFunction(() => Boolean(window.__downloadedPdf && window.__downloadedPdf.endsWith(".pdf")));
  assert.match(await owner.evaluate(() => window.__downloadedPdf), /sri-hash-.*\.pdf$/i, "PDF export must produce a named downloadable PDF.");

  // The bill UI must upload six selected photos as private R2 objects and include them in the saved customer copy.
  await owner.locator("#gold-bill-form input[name='customerName']").fill("QA Photo Customer");
  await owner.locator("#gold-bill-form input[name='customerPhone']").fill(TEST_PHONE_B);
  await owner.locator("#gold-bill-form input[name='ratePerGram']").fill("10000");
  const pixelPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jxioAAAAASUVORK5CYII=", "base64");
  await owner.locator("#gold-bill-photos").setInputFiles(Array.from({length:6},(_,index)=>({
    name:"qa-bill-photo-"+(index+1)+".png",
    mimeType:"image/png",
    buffer:pixelPng
  })));
  assert.equal((await owner.locator("#gold-photo-count").textContent()).trim(),"6 / 6","The bill editor should accept six images.");
  const uiPhotoBillResponse = owner.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/admin/gold-bills" && response.request().method() === "POST"
  );
  await owner.locator("#gold-save-button").click();
  const uiPhotoBillHttp = await uiPhotoBillResponse;
  assert.equal(uiPhotoBillHttp.status(),201,"Bill creation with six photos must succeed.");
  const uiPhotoBill = (await uiPhotoBillHttp.json()).bill;
  assert.equal(uiPhotoBill.imageMediaIds.length,6,"All six bill photos must be attached to the saved bill.");
  assert.equal(uiPhotoBill.imageUrls.length,6,"All six private photo URLs must be present in the bill snapshot.");
  await owner.locator("#gold-bill-preview .invoice-photo-grid").waitFor({state:"visible"});
  assert.equal(await owner.locator("#gold-bill-preview .invoice-photo-grid img").count(),6,"All six photos must render in the customer bill.");
  await owner.locator("#gold-pdf").click();
  await owner.waitForFunction(() => Boolean(window.__downloadedPdf && window.__downloadedPdf.endsWith(".pdf")));
  assert.match(await owner.evaluate(() => window.__downloadedPdf), /sri-hash-.*\.pdf$/i);

  // Silver bills use the same saved workflow, but label and calculate the selected metal.
  const silverBillResponse = await owner.request.post(BASE_URL + "/api/admin/gold-bills", {
    data: {
      documentKind:"customer_bill",
      metalType:"silver",
      customerName:"QA Silver Customer",
      customerPhone:TEST_PHONE_B,
      itemName:"925 Silver Anklet",
      grossWeight:10,
      nonGoldWeight:0,
      purityMode:"fineness",
      purityValue:925,
      purityLabel:"925 Sterling Silver",
      rateBasis:"24k999",
      ratePerGram:100,
      wastageMode:"none",
      wastagePercent:0,
      makingMethod:"flat",
      makingInput:0,
      stoneCharges:0,
      otherCharges:0,
      hallmarkingCharges:0,
      discountAmount:0,
      gstEnabled:false,
      billTemplate:"classic"
    }
  });
  assert.equal(silverBillResponse.status(),201);
  const silverBillPayload=await silverBillResponse.json();
  assert.equal(silverBillPayload.bill.metalType,"silver");
  assert.equal(silverBillPayload.bill.metalLabel,"Silver");
  assert.equal(silverBillPayload.bill.finenessPpt,925);
  assert.equal(silverBillPayload.bill.baseMetalValue,925.93);
  assert.equal(silverBillPayload.bill.fineMetalContent,9.25);
  const storedSilverBillResponse=await owner.request.get(BASE_URL+"/api/admin/gold-bills/"+silverBillPayload.bill.id);
  assert.equal(storedSilverBillResponse.status(),200);
  assert.equal((await storedSilverBillResponse.json()).bill.metalType,"silver");
  const allBillsResponse=await owner.request.get(BASE_URL+"/api/admin/gold-bills");
  assert.equal((await allBillsResponse.json()).bills.some(item=>item.id===silverBillPayload.bill.id&&item.metal_type==="silver"),true);
  // Exercise the actual Business profile UI upload flow, not only the media API.
  await owner.locator(".side-nav [data-page='settings']").evaluate(button => button.click());
  await owner.locator("#settings-form").waitFor();
  const uiLogoBytes = await owner.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext("2d");
    context.fillStyle = "#b79a62";
    context.fillRect(0, 0, 32, 32);
    context.fillStyle = "#233b32";
    context.beginPath();
    context.arc(16, 16, 9, 0, Math.PI * 2);
    context.fill();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await owner.locator("#settings-form input[name='brandLogoFile']").setInputFiles({
    name: "integration-ui-logo.png",
    mimeType: "image/png",
    buffer: Buffer.from(uiLogoBytes)
  });
  await owner.locator('[data-selected-preview="brandLogoFile"]').waitFor({state:"visible"});
  const uiLogoUpload = owner.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/admin/media" && response.request().method() === "POST"
  );
  const uiProfileSave = owner.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/admin/settings" && response.request().method() === "PUT"
  );
  await owner.locator("#settings-form button[type='submit']").click();
  assert.equal((await uiLogoUpload).status(), 201, "Business profile logo must upload to R2.");
  assert.equal((await uiProfileSave).status(), 200, "Business profile must save the uploaded logo media ID.");
  const uiLogoPublicProfile = await owner.request.get(BASE_URL + "/api/public/profile");
  assert.equal(uiLogoPublicProfile.status(), 200);
  const uiLogoPublicPayload = await uiLogoPublicProfile.json();
  assert.ok(uiLogoPublicPayload.profile.brandLogoUrl, "Public profile must expose the saved logo URL.");
  assert.match(uiLogoPublicPayload.profile.brandLogoUrl, /^\/api\/media\//);
  const clearCurrentBrandLogo = await owner.request.put(BASE_URL + "/api/admin/settings", {data:{profile:{brandLogoMediaId:""}}});
  assert.equal(clearCurrentBrandLogo.status(), 200);
  const trashBillLogo = await owner.request.delete(BASE_URL + "/api/admin/media/" + brandMediaId);
  assert.equal(trashBillLogo.status(), 409, "A logo referenced by an issued bill snapshot must remain protected from Trash.");
  assert.deepEqual(ownerErrors, [], "Owner page should not raise JavaScript errors.");

  await owner.setViewportSize({width:390,height:844});
  assert.equal(await owner.locator("#topbar-logout").isVisible(), true, "Sign out must remain visible on mobile layouts.");
  await owner.locator("#topbar-logout").click();
  await owner.locator("#auth-form").waitFor();
  const signedOutSession = await owner.request.get(BASE_URL + "/api/admin/session");
  assert.equal(signedOutSession.status(), 401, "Sign out must invalidate the owner session.");

  console.log(JSON.stringify({
    result: "SRI_HASH_READ_ONLY_BILLING_PASS",
    checks: [
      "customer storefront has no forms or booking/feedback routes",
      "customer booking and feedback APIs return 410 without writes",
      "public business profile exposes owner-configured social links",
      "owner setup, authenticated session and reload",
      "business profile logo picker preview, R2 upload and public publishing",
      "visible mobile sign-out control and session invalidation",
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
