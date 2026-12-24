import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const SITE = path.resolve(ROOT, "site");
const OUTPUT = path.resolve(ROOT, "artifacts", "responsive");
const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1440];
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

const productFixtures = [
  { id: "qa-ring-01", name: "Classic Gold Ring", category: "Rings", description: "A reference design for a classic everyday ring." },
  { id: "qa-chain-02", name: "Traditional Gold Chain", category: "Chains", description: "A reference design with a traditional finish." },
  { id: "qa-necklace-03", name: "Temple Necklace", category: "Necklaces", description: "A reference design for a festive necklace." },
];

function fixtureFor(url, method) {
  if (url.pathname === "/api/public/profile") return { profile: {
    businessName: "SRI HASH Jewellers",
    description: "Discover designs and speak with our team.",
    address: "Bhimavaram, Andhra Pradesh",
    hours: "By appointment",
    primaryPhone: "8309535451",
    whatsappNumber: "918309535451",
    email: "hello@example.test",
    brandSubtitle: "JEWELLERS",
    brandPrimaryColor: "#233b32",
    brandAccentColor: "#b79a62",
  } };
  if (url.pathname === "/api/public/products") return { products: productFixtures };
  if (url.pathname === "/api/public/services") return { services: [
    { id: "qa-service-01", title: "Custom design", description: "Discuss a design with the jewellery team.", icon: "gem", published: true },
    { id: "qa-service-02", title: "Jewellery consultation", description: "Get guidance before confirming your choice.", icon: "sparkles", published: true },
  ] };
  if (url.pathname === "/api/public/locations") return { locations: [] };
  if (url.pathname === "/api/public/gallery") return { gallery: [] };
  if (url.pathname === "/api/public/market-rates") return { enabled: true, rates: [
    { metal:"gold",pricePerGram:10712.81,currency:"INR",unit:"g",source:"GoldAPI.dev spot",sourceTimestamp:"2026-12-24T10:00:00+00:00",fetchedAt:"2026-12-24T10:00:01.000Z" }
  ], updatedAt:"2026-12-24T10:00:01.000Z" };
  if (url.pathname === "/api/public/customer-stories") return { stats: { customers: 0, completedOrders: 0, featuredStories: 0 }, stories: [] };
  if (url.pathname === "/api/admin/session") return { admin: { email: "owner@example.test" } };
  if (url.pathname === "/api/admin/dashboard") return { stats: {
    pageViews30d: 12, uniqueVisitors30d: 5, publishedProducts: 3, totalBills: 2,
    customOrders: 0, completedCustomOrders: 0, completedCustomCustomers: 0, featuredCustomerStories: 0,
  }, recentBookings: [], eventTotals: [] };
  if (url.pathname === "/api/admin/settings") return { profile: {
    businessName: "SRI HASH Jewellers", address: "Bhimavaram",
    primaryPhone: "8309535451", email: "owner@example.test",
  } };
  if (url.pathname === "/api/admin/products") return { products: productFixtures };
  if (url.pathname === "/api/admin/services") return { services: [
    { id: "qa-service-01", title: "Custom design", description: "Discuss a design with the jewellery team.", icon: "gem", published: true, sortOrder: 0 },
  ] };
  if (url.pathname === "/api/admin/locations") return { locations: [] };
  if (url.pathname === "/api/admin/custom-orders") return { orders: [] };
  if (url.pathname === "/api/admin/market-rates") return { rates: [
    {metal:"gold",spotPrice:7200,businessRate:7350,businessRateBasis:"24k999",source:"GoldAPI.dev spot",sourceTimestamp:"2026-12-24T00:00:00.000Z",fetchedAt:"2026-12-24T00:01:00.000Z",businessRateUpdatedAt:"2026-12-23T00:00:00.000Z",publicEnabled:true},
    {metal:"silver",spotPrice:85,businessRate:null,businessRateBasis:"24k999",source:"GoldAPI.dev spot",sourceTimestamp:"2026-12-24T00:00:00.000Z",fetchedAt:"2026-12-24T00:01:00.000Z",businessRateUpdatedAt:"",publicEnabled:true},
    {metal:"platinum",spotPrice:3100,businessRate:null,businessRateBasis:"24k999",source:"GoldAPI.dev spot",sourceTimestamp:"2026-12-24T00:00:00.000Z",fetchedAt:"2026-12-24T00:01:00.000Z",businessRateUpdatedAt:"",publicEnabled:true},
    {metal:"palladium",spotPrice:2800,businessRate:null,businessRateBasis:"24k999",source:"GoldAPI.dev spot",sourceTimestamp:"2026-12-24T00:00:00.000Z",fetchedAt:"2026-12-24T00:01:00.000Z",businessRateUpdatedAt:"",publicEnabled:false}
  ], configured: false, provider: "GoldAPI.dev" };
  if (url.pathname === "/api/admin/business/customers") return { customers: [
    {id:"qa-customer-1",customerCode:"CUS-QA-1",name:"Responsive Test Customer",phone:"9876543210",createdAt:"2026-12-24T10:00:00.000Z"}
  ] };
  if (url.pathname === "/api/admin/business/inventory") return { items: [
    {id:"qa-stock-1",sku:"QA-RING-001",name:"Responsive Test Ring",category:"Rings",metalType:"gold",grossWeight:2.5,stoneWeight:0,netWeight:2.5,purityPpt:916,unitSalePrice:12500,stockQuantity:4,reorderLevel:1,status:"active"}
  ] };
  if (url.pathname === "/api/admin/business/suppliers") return { suppliers: [] };
  if (url.pathname === "/api/admin/business/purchases") return { purchases: [] };
  if (url.pathname === "/api/admin/business/sales") return { sales: [] };
  if (url.pathname === "/api/admin/business/expenses") return { expenses: [] };
  if (url.pathname === "/api/admin/media") return { media: [] };
  if (url.pathname === "/api/admin/media/usage") return {
    mediaCount:0,activeCount:0,trashCount:0,thumbnailCount:0,trackedBytes:0,activeBytes:0,trashBytes:0,
    referenceBytes:10737418240,warningBytes:7516192768,criticalBytes:9663676416,status:"ok",
    note:"Tracked test fixture only."
  };
  if (url.pathname === "/api/admin/media/trash") return { media: [] };
  if (url.pathname === "/api/admin/gallery") return { gallery: [] };
  if (url.pathname === "/api/analytics" && method === "POST") return { accepted: true };
  return {};
}

async function attachApiFixtures(page) {
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const body = fixtureFor(url, request.method());
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(body),
    });
  });
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => {
    const root = document.documentElement;
    const body = document.body;
    const offenders = [...document.querySelectorAll("body *")].map(element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        tag: element.tagName.toLowerCase(),
        id: element.id || "",
        className: typeof element.className === "string" ? element.className.split(" ").slice(0, 2).join(".") : "",
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width),
        position: style.position,
        overflowX: style.overflowX,
      };
    }).filter(item => item.width > 0 && item.right > innerWidth + 2 && item.left < innerWidth &&
      !["hidden", "clip", "auto", "scroll"].includes(item.overflowX)).slice(0, 8);
    return {
      viewport: innerWidth,
      documentWidth: root.scrollWidth,
      bodyWidth: body.scrollWidth,
      offenders,
    };
  });
  assert.ok(
    metrics.documentWidth <= metrics.viewport + 1 && metrics.bodyWidth <= metrics.viewport + 1,
    label + ": horizontal overflow at " + metrics.viewport + "px: " + JSON.stringify(metrics),
  );
  return metrics;
}

async function saveScreenshot(page, name) {
  await fs.mkdir(OUTPUT, { recursive: true });
  await page.screenshot({ path: path.join(OUTPUT, name), fullPage: false, animations: "disabled" });
}

async function testCustomer(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await attachApiFixtures(page);
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
  await page.locator("#market-rates").waitFor({state:"visible"});
  assert.equal(await page.locator("#market-rates-note a[href='https://goldapi.dev/']").count(),1,
    "Customer-visible market prices must show the attribution link required by the provider's Free plan.");
  await page.locator("#mobile-quick-nav a[href='#collection']").click();
  await page.locator(".product-card-open").first().waitFor();
  await page.locator("#menu-toggle").click();
  await page.locator("#public-language-select").selectOption("te");
  assert.equal((await page.locator("#category-list [data-category='All']").textContent()).trim(),"అన్ని డిజైన్లు");
  assert.equal((await page.locator(".save-design").first().textContent()).trim(),"సేవ్");
  await page.locator("#public-language-select").selectOption("en");
  assert.equal((await page.locator("#category-list [data-category='All']").textContent()).trim(),"All designs");
  await page.locator("#menu-toggle").click();

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator(".hero-quick-links").evaluate(el => getComputedStyle(el).display), "grid");
  await page.locator("#menu-toggle").click();
  assert.equal(await page.locator("#menu-toggle").getAttribute("aria-expanded"), "true");
  assert.equal(await page.locator("#main-nav").evaluate(el => getComputedStyle(el).display), "flex");
  await page.locator("#main-nav a[href='#collection']").click();
  assert.equal(await page.locator("#menu-toggle").getAttribute("aria-expanded"), "false");
  assert.equal(new URL(page.url()).hash, "#/designs");
  await page.goBack();
  assert.equal(new URL(page.url()).hash, "#/home");
  assert.equal(await page.locator(".hero").isVisible(), true);
  await page.locator("#mobile-quick-nav a[href='#collection']").click();

  await page.locator(".save-design").first().click();
  assert.equal(await page.locator("#saved-count").textContent(), "1");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("#saved-count").textContent(), "1");
  await page.locator("#saved-filter").click();
  assert.equal(await page.locator(".product-card").count(), 1);
  assert.match(await page.locator("#catalog-count").textContent(), /1 saved design/);
  await page.locator("#saved-filter").click();

  await page.locator("[data-category='Rings']").click();
  assert.equal(await page.locator(".product-card").count(), 1);
  await page.locator("#catalog-search").fill("no matching design");
  assert.equal(await page.locator("#product-grid .empty-state").count(), 1);
  await page.locator("#catalog-search").fill("");
  await page.locator("[data-category='All']").click();

  await page.locator(".product-card-open").nth(1).click();
  const dialog = page.locator("#design-dialog");
  await dialog.waitFor({ state: "visible" });
  assert.equal(await dialog.evaluate(el => el.open), true);
  assert.match(await dialog.locator("h2").textContent(), /Traditional Gold Chain/);
  await dialog.locator("#design-detail-save").click();
  assert.equal(await dialog.locator("#design-detail-save").getAttribute("aria-pressed"), "true");
  await page.locator("#design-dialog-close").click();
  assert.equal(await dialog.evaluate(el => el.open), false);

  assert.equal(await page.locator("#gold-estimator, #public-gold-form").count(), 0,
    "The customer storefront must not expose the private owner gold calculator.");
  assert.equal(await page.locator("#gold-quality").count(), 1,
    "Read-only gold and purity information remains available in the customer document.");
  await page.locator("#mobile-quick-nav a[href='#customer-stories']").click();
  assert.equal(new URL(page.url()).hash, "#/stories");
  assert.equal(await page.locator("#customer-stories").isVisible(), true);
  await page.locator("#mobile-quick-nav a[href='#visit']").click();
  assert.equal(new URL(page.url()).hash, "#/visit");

  const mobileNav = page.locator("#mobile-quick-nav");
  assert.equal(await mobileNav.evaluate(el => getComputedStyle(el).display !== "none"), true);
  const mobileNavBounds = await mobileNav.boundingBox();
  assert.ok(mobileNavBounds && mobileNavBounds.y + mobileNavBounds.height <= 844 + 1);
  const consentBanner = page.locator("#analytics-consent");
  if (await consentBanner.isVisible()) {
    const consentBounds = await consentBanner.boundingBox();
    assert.ok(consentBounds && consentBounds.y + consentBounds.height <= mobileNavBounds.y,
      "Analytics consent banner must sit above, not over, the mobile navigation.");
  }

  await page.locator("#mobile-quick-nav a[href='#home']").click();
  assert.equal(new URL(page.url()).hash, "#/home");
  const results = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    if (width <= 740) {
      await page.locator("#mobile-quick-nav a[href='#home']").click();
    } else if (width <= 1100) {
      await page.locator(".menu-toggle").click();
      await page.locator("#main-nav a[href='#home']").click();
    } else {
      await page.locator("#main-nav a[href='#home']").click();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    const quickLinksDisplay = await page.locator(".hero-quick-links").evaluate(el => getComputedStyle(el).display);
    assert.equal(quickLinksDisplay, "grid", "Customer quick links should remain available at " + width + "px.");
    const metrics = await assertNoHorizontalOverflow(page, "customer");
    if ([320, 390, 768, 1440].includes(width)) await saveScreenshot(page, "customer-" + width + ".png");
    results.push({ width, documentWidth: metrics.documentWidth });
  }
  assert.deepEqual(errors, [], "Customer page JavaScript errors: " + errors.join("; "));
  await page.close();
  return results;
}

async function testAdmin(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await attachApiFixtures(page);
  await page.goto("http://127.0.0.1:4173/admin/", { waitUntil: "networkidle" });
  await page.locator("#page-content .page-head h1").waitFor();

  assert.equal(await page.locator(".mobile-admin-nav").evaluate(el => getComputedStyle(el).display !== "none"), true);
  await page.locator("#admin-language-select").selectOption("te");
  assert.equal((await page.locator(".mobile-admin-nav [data-page='pos']").textContent()).trim(),"విక్రయాలు");
  await page.locator("#admin-language-select").selectOption("en");
  assert.equal((await page.locator(".mobile-admin-nav [data-page='pos']").textContent()).trim(),"POS & sales");
  await page.locator(".mobile-admin-nav").getByRole("button", { name: "POS & sales" }).click();
  await page.locator("#biz-pos-form").waitFor();
  assert.equal(await page.locator("#biz-pos-lines [data-pos-line]").count(), 1);
  await page.locator("#biz-pos-add-line").click();
  assert.equal(await page.locator("#biz-pos-lines [data-pos-line]").count(), 2, "POS must allow adding a second invoice item on mobile.");
  await page.locator("#biz-pos-lines [data-pos-line]").nth(1).locator("[data-pos-remove]").click();
  assert.equal(await page.locator("#biz-pos-lines [data-pos-line]").count(), 1, "POS must allow removing an invoice item.");
  const visibleLabels = await page.locator(".mobile-admin-nav button").allTextContents();
  assert.deepEqual(visibleLabels.map(x => x.trim()), ["Overview", "Inventory", "POS & sales", "Bill creation", "More"]);
  await page.locator("#mobile-more-toggle").click();
  assert.equal(await page.locator("#mobile-more-panel").evaluate(el => el.hidden), false);
  assert.equal(await page.locator("#mobile-more-panel [data-page='inventory']").count(), 0, "Inventory must appear only once in the mobile navigation.");
  const moreSheetBounds = await page.locator(".mobile-more-sheet").boundingBox();
  const adminNavBounds = await page.locator(".mobile-admin-nav").boundingBox();
  assert.ok(moreSheetBounds && adminNavBounds && moreSheetBounds.x >= 0 &&
    moreSheetBounds.x + moreSheetBounds.width <= 390 &&
    moreSheetBounds.y + moreSheetBounds.height <= adminNavBounds.y,
    "The admin More sheet must fit above the fixed mobile navigation.");
  await page.locator("#mobile-more-panel").getByRole("button", { name: "Market rates" }).click();
  assert.equal(new URL(page.url()).hash, "#/market-rates");
  await page.locator("#page-content .market-rate-card").first().waitFor();
  await page.locator("#mobile-more-toggle").click();
  await page.locator("#mobile-more-panel").getByRole("button", { name: "Custom orders & stories" }).click();
  assert.equal(new URL(page.url()).hash, "#/custom-orders");
  await page.locator("#custom-order-form").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  const orderFormBounds = await page.locator("#custom-order-form").boundingBox();
  assert.ok(orderFormBounds && orderFormBounds.x >= 0 && orderFormBounds.x + orderFormBounds.width <= 390,
    "Custom-order admin form must fit the mobile viewport.");
  await page.goBack();
  assert.equal(new URL(page.url()).hash, "#/market-rates");
  assert.equal((await page.locator("#page-content .page-head h1").textContent()).trim(), "Precious-metal rates");
  await page.goForward();
  assert.equal(new URL(page.url()).hash, "#/custom-orders");
  assert.equal((await page.locator("#page-content .page-head h1").textContent()).trim(), "Custom orders & stories");
  assert.equal(await page.locator("#mobile-more-panel").evaluate(el => el.hidden), true);
  assert.equal(await page.locator("#custom-order-form").count(), 1);

  await page.locator("#mobile-more-toggle").click();
  await page.locator("#mobile-more-panel").getByRole("button", { name: "Metal calculator" }).click();
  await page.locator("#page-content .page-head h1").waitFor();
  await page.locator("#gold-bill-form").waitFor();
  assert.equal((await page.locator("#page-content .page-head h1").textContent()).trim(), "Metal calculator");
  assert.equal(await page.locator("#gold-rate-basis-label").textContent(), "Gold rate basis");
  assert.equal(await page.locator("#gold-bill-form input[name='customerName']").isVisible(), false);
  assert.equal(await page.locator("#gold-save-button").isVisible(), false);
  await page.locator("#gold-metal-type").selectOption("silver");
  assert.equal(await page.locator("#gold-rate-basis-label").textContent(), "Silver rate basis");
  assert.equal(await page.locator("#gold-bill-form select[name='purityMode']").inputValue(), "fineness");
  assert.equal(await page.locator("#gold-bill-form input[name='purityValue']").inputValue(), "999");
  assert.equal(await page.locator("#gold-bill-form input[name='huid']").isVisible(), false);
  await page.locator("#gold-metal-type").selectOption("gold");
  assert.equal(await page.locator("#gold-bill-form select[name='purityMode']").inputValue(), "touch");

  await page.locator(".mobile-admin-nav").getByRole("button", { name: "Bill creation" }).click();
  await page.locator("#page-content .page-head h1").waitFor();
  await page.locator("#gold-bill-form").waitFor();
  assert.equal(new URL(page.url()).hash, "#/bills");
  assert.equal((await page.locator("#page-content .page-head h1").textContent()).trim(), "Create a bill");
  assert.equal(await page.locator("#gold-bill-form input[name='customerName']").isVisible(), true);
  assert.equal(await page.locator("#gold-bill-photos").isVisible(), true);
  assert.equal(await page.locator("#gold-bill-template option").count(), 10);

  const results = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const metrics = await assertNoHorizontalOverflow(page, "admin");
    if ([320, 390, 768, 1440].includes(width)) await saveScreenshot(page, "admin-" + width + ".png");
    if (width <= 740) {
      assert.equal(await page.locator(".mobile-admin-nav").evaluate(el => getComputedStyle(el).display !== "none"), true);
    } else {
      assert.equal(await page.locator(".sidebar").evaluate(el => getComputedStyle(el).display !== "none"), true);
      assert.equal(await page.locator(".mobile-admin-nav").evaluate(el => getComputedStyle(el).display === "none"), true);
    }
    results.push({ width, documentWidth: metrics.documentWidth });
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal(await page.locator(".side-nav [data-page='dashboard']").count(), 1);
  await page.evaluate(() => { location.hash = "#/media"; });
  await page.locator("#media-search").waitFor();
  await page.locator("#media-type-filter").waitFor();
  await page.locator("#media-visibility-filter").waitFor();
  await page.locator("#media-usage .media-usage-track").waitFor();
  await page.locator("#media-search").fill("sample");
  await page.locator("#media-type-filter").selectOption("image");
  await page.locator("#media-visibility-filter").selectOption("public");
  assert.deepEqual(errors, [], "Admin page JavaScript errors: " + errors.join("; "));
  await page.close();
  return results;
}

async function startStaticServer() {
  const server = http.createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url || "/", "http://127.0.0.1");
      let pathname = decodeURIComponent(requestUrl.pathname);
      if (pathname === "/") pathname = "/index.html";
      if (pathname.endsWith("/")) pathname += "index.html";
      const file = path.resolve(SITE, "." + pathname);
      assert.ok(file === SITE || file.startsWith(SITE + path.sep), "Invalid static path");
      const contents = await fs.readFile(file);
      response.writeHead(200, {
        "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store",
      });
      response.end(contents);
    } catch {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(4173, "127.0.0.1", resolve);
  });
  return server;
}

const server = await startStaticServer();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const customer = await testCustomer(browser);
  console.log("CUSTOMER RESPONSIVE PASS", JSON.stringify(customer));
  const admin = await testAdmin(browser);
  console.log("ADMIN RESPONSIVE PASS", JSON.stringify(admin));
  console.log("RESPONSIVE SMOKE TESTS PASSED");
} catch (error) {
  console.error("RESPONSIVE SMOKE TESTS FAILED");
  console.error(error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
