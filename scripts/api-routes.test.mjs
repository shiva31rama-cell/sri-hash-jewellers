import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/[[path]].js";
import { createSession } from "../functions/_lib/auth.js";

const SESSION_SECRET = "test-session-secret";

class MockStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql.replace(/\\s+/g, " ").trim();
    this.values = [];
  }
  bind(...values) {
    this.values = values;
    return this;
  }
  async first() {
    this.db.reads.push({ sql: this.sql, values: this.values });
    if (this.sql.startsWith("SELECT COUNT(*) AS n FROM public_submission_attempts")) {
      return { n: this.db.submissionCount };
    }
    if (this.sql.startsWith("SELECT id,title FROM services WHERE id=? AND published=1")) {
      return this.db.service;
    }
    if (this.sql.startsWith("SELECT id,customer_code,full_name,phone FROM business_customers WHERE id=?")) {
      return { id: "customer-1", customer_code: "CUS-TEST", full_name: "Exchange Customer", phone: "9876543210" };
    }
    if (this.sql.startsWith("SELECT id,metal_type,purity_ppt FROM business_metal_accounts WHERE id=?")) {
      return { id: "metal-1", metal_type: "gold", purity_ppt: 916 };
    }
    if (this.sql.startsWith("SELECT id,job_number,metal_account_id,metal_issued_mg,metal_returned_mg,wastage_mg,status FROM business_karigar_jobs WHERE id=?")) {
      return this.db.karigarJob;
    }
    if (this.sql.startsWith("SELECT id, email, active FROM admins WHERE id = ? LIMIT 1")) {
      return this.values[0] === "admin-1"
        ? { id: "admin-1", email: "owner@example.test", active: 1 }
        : null;
    }
    if (this.sql === "SELECT value_json FROM settings WHERE key='profile'") {
      return this.db.profile ? { value_json: JSON.stringify(this.db.profile) } : null;
    }
    return null;
  }
  async all() {
    this.db.reads.push({ sql: this.sql, values: this.values });
    return { results: [] };
  }
  async run() {
    this.db.writes.push({ sql: this.sql, values: this.values });
    return { success: true, meta: { changes: 1 } };
  }
}

class MockD1 {
  constructor({ submissionCount = 0, service = { id: "svc-consult", title: "Jewellery consultation" }, profile = null, karigarJob = { id: "job-1", job_number: "JOB-TEST", metal_account_id: "metal-1", metal_issued_mg: 10000, metal_returned_mg: 4000, wastage_mg: 500, status: "in_progress" } } = {}) {
    this.submissionCount = submissionCount;
    this.service = service;
    this.profile = profile;
    this.karigarJob = karigarJob;
    this.reads = [];
    this.writes = [];
  }
  prepare(sql) {
    return new MockStatement(this, sql);
  }
  async batch(statements) {
    const results=[];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
}

function makeRequest(path, { method = "GET", body, headers = {} } = {}) {
  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has("CF-Connecting-IP")) requestHeaders.set("CF-Connecting-IP", "192.0.2.10");
  if (body !== undefined && !requestHeaders.has("content-type")) {
    requestHeaders.set("content-type", "application/json");
  }
  return new Request("https://jeweller.test/api/" + path, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)
  });
}

async function call(path, options = {}, db = new MockD1()) {
  const response = await onRequest({
    request: makeRequest(path, options),
    env: { DB: db, SESSION_SECRET }
  });
  return { response, payload: await response.json(), db };
}

test("cross-origin requests are rejected before database access", async () => {
  const db = new MockD1();
  const { response, payload } = await call(
    "public/profile",
    { headers: { Origin: "https://attacker.example" } },
    db
  );
  assert.equal(response.status, 403);
  assert.equal(payload.error.code, "ORIGIN_REJECTED");
  assert.equal(db.reads.length + db.writes.length, 0);
});

test("owner endpoints reject requests without a valid session", async () => {
  const { response, payload } = await call("admin/settings");
  assert.equal(response.status, 401);
  assert.equal(payload.error.code, "UNAUTHENTICATED");
});

test("malformed owner settings JSON returns 400 instead of 500", async () => {
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/settings", {
    method: "PUT",
    headers: { Cookie: session.cookie },
    body: "{not-json"
  });
  assert.equal(response.status, 400);
  assert.equal(payload.error.code, "INVALID_JSON");
});

test("customer appointment submission endpoint is retired", async () => {
  const db = new MockD1();
  const { response, payload } = await call("bookings", {
    method: "POST",
    body: { name: "Test Customer", phone: "9876543210" }
  }, db);
  assert.equal(response.status, 410);
  assert.equal(payload.error.code, "FEATURE_DISABLED");
  assert.equal(db.writes.length, 0, "disabled appointment submissions must not write data");
});

test("customer feedback submission endpoint is retired", async () => {
  const db = new MockD1();
  const { response, payload } = await call("feedback", {
    method: "POST",
    body: { rating: 5, message: "No public feedback form is required." }
  }, db);
  assert.equal(response.status, 410);
  assert.equal(payload.error.code, "FEATURE_DISABLED");
  assert.equal(db.writes.length, 0, "disabled feedback submissions must not write data");
});

test("public customer profile is read-only", async () => {
  const db = new MockD1({profile:{businessName:"SRI HASH Jewellers",whatsappNumber:"8500004309",instagramUrl:"https://instagram.com/example",youtubeUrl:"https://youtube.com/@example"}});
  const {response,payload}=await call("public/profile",{},db);
  assert.equal(response.status,200);
  assert.equal(payload.profile.whatsappNumber,"8500004309");
  assert.equal(payload.profile.instagramUrl,"https://instagram.com/example");
  assert.equal(payload.profile.youtubeUrl,"https://youtube.com/@example");
  assert.equal("goldRate24k999" in payload.profile,false,"Owner-only gold reference rates must not be exposed publicly.");
  assert.equal("publicGoldEstimatorEnabled" in payload.profile,false);
  assert.equal(db.writes.length,0);
});

test("public profile does not expose private GST registration fields", async () => {
  const db = new MockD1({
    profile: {
      businessName: "SRI HASH Jewellers",
      gstin: "29ABCDE1234F1Z5",
      registeredBusinessName: "Private Legal Name",
      tradeName: "Private Trade Name",
      gstinPublic: false,
      gstRegistered: true,
      registeredAddress: "Private Registered Address",
      businessState: "Karnataka",
      businessStateCode: "29"
    }
  });
  const { response, payload } = await call("public/profile", {}, db);
  assert.equal(response.status, 200);
  assert.equal(payload.profile.gstin, "");
  assert.equal(payload.profile.registeredBusinessName, "");
  assert.equal(payload.profile.tradeName, "");
  assert.equal(payload.profile.registeredAddress, undefined);
  assert.equal(payload.profile.businessState, undefined);
  assert.equal(payload.profile.gstRegistered, undefined);
});



test("a signed owner session can create a catalogue product", async () => {
  const db = new MockD1();
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/products", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: {
      name: "Classic Gold Ring",
      category: "Rings",
      description: "Owner-approved reference design",
      sortOrder: 2,
      published: true
    }
  }, db);
  assert.equal(response.status, 201);
  assert.equal(payload.ok, true);
  const insert = db.writes.find(item => item.sql.startsWith("INSERT INTO products"));
  assert.ok(insert, "catalogue product should be inserted");
  assert.equal(insert.values[1], "Classic Gold Ring");
  assert.equal(insert.values[2], "Rings");
  assert.equal(insert.values[6], 1);
});

test("authenticated catalogue creation validates required fields", async () => {
  const db = new MockD1();
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/products", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: { name: " ", category: "Rings" }
  }, db);
  assert.equal(response.status, 400);
  assert.equal(payload.error.code, "VALIDATION_ERROR");
  assert.equal(db.writes.some(item => item.sql.startsWith("INSERT INTO products")), false);
});


test("business customer records are owner-authenticated and audited", async () => {
  const db = new MockD1();
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/business/customers", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: { name: "Business Customer", phone: "9876543210", email: "customer@example.test" }
  }, db);
  assert.equal(response.status, 201);
  assert.equal(payload.ok, true);
  assert.ok(db.writes.some(item => item.sql.startsWith("INSERT INTO business_customers")));
  assert.ok(db.writes.some(item => item.sql.startsWith("INSERT INTO business_audit_log")));
  const indiaDateCode = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()).slice(2).replace(/-/g, "");
  assert.match(payload.customerCode, new RegExp("^CUS-" + indiaDateCode + "-"), "Business record codes must use the India business date.");
});

test("business inventory endpoints reject unauthenticated requests", async () => {
  const db = new MockD1();
  const { response, payload } = await call("admin/business/inventory", { method: "POST", body: {
    sku: "SHJ-TEST-1", name: "Test Ring", category: "Rings", metalType: "gold"
  } }, db);
  assert.equal(response.status, 401);
  assert.equal(payload.error.code, "UNAUTHENTICATED");
  assert.equal(db.writes.length, 0);
});

test("business purchase rejects malformed decimal amounts with HTTP 400", async () => {
  const db = new MockD1();
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/business/purchases", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: {
      lines: [{
        sku: "SHJ-TEST-2", name: "Test Chain", category: "Chains", metalType: "gold",
        quantity: 1, grossWeight: "2.500", stoneWeight: "0.000", purityPpt: 916,
        unitCost: "not-a-price"
      }],
      discount: "0", tax: "0", paid: "0"
    }
  }, db);
  assert.equal(response.status, 400);
  assert.equal(payload.error.code, "VALIDATION_ERROR");
  assert.equal(db.writes.length, 0);
});

test("business POS rejects empty sales without writing financial records", async () => {
  const db = new MockD1();
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/business/sales", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: { lines: [] }
  }, db);
  assert.equal(response.status, 400);
  assert.equal(payload.error.code, "VALIDATION_ERROR");
  assert.equal(db.writes.length, 0);
});


test("karigar job returns accumulate wastage before completion reconciliation", async () => {
  const db = new MockD1({ karigarJob: {
    id: "job-1", job_number: "JOB-TEST", metal_account_id: "metal-1",
    metal_issued_mg: 10000, metal_returned_mg: 4000, wastage_mg: 500, status: "in_progress"
  }});
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/business/karigar-jobs/job-1/return", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: { returnedWeight: "5.000", wastageWeight: "0.500", status: "completed" }
  }, db);
  assert.equal(response.status, 200);
  assert.equal(payload.ok, true);
  const update = db.writes.find(item => item.sql.startsWith("UPDATE business_karigar_jobs SET metal_returned_mg"));
  assert.ok(update, "cumulative job return should be saved");
  assert.equal(update.values[0], 5000);
  assert.equal(update.values[1], 500);
  assert.match(update.sql, /wastage_mg=wastage_mg\+\?/);
});

test("karigar job rejects returned metal plus cumulative wastage above the issued weight", async () => {
  const db = new MockD1({ karigarJob: {
    id: "job-1", job_number: "JOB-TEST", metal_account_id: "metal-1",
    metal_issued_mg: 10000, metal_returned_mg: 4000, wastage_mg: 500, status: "in_progress"
  }});
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/business/karigar-jobs/job-1/return", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: { returnedWeight: "5.100", wastageWeight: "0.500", status: "in_progress" }
  }, db);
  assert.equal(response.status, 400);
  assert.equal(payload.error.code, "INVALID_METAL_RECONCILIATION");
  assert.equal(db.writes.length, 0, "invalid metal reconciliation must not post ledger entries");
});

test("old-gold exchange is owner-authenticated", async () => {
  const db = new MockD1();
  const { response, payload } = await call("admin/business/exchanges", { method: "POST", body: {
    customerId: "customer-1", metalAccountId: "metal-1", metalType: "gold",
    grossWeight: "10.000", stoneWeight: "0.500", purityPpt: 916,
    ratePerGram: "6500.00", deductions: "100.00", itemDescription: "Old gold chain",
    customerApproved: true
  } }, db);
  assert.equal(response.status, 401);
  assert.equal(payload.error.code, "UNAUTHENTICATED");
  assert.equal(db.writes.length, 0);
});

test("old-gold exchange requires explicit customer approval before database posting", async () => {
  const db = new MockD1();
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/business/exchanges", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: {
      customerId: "customer-1", metalAccountId: "metal-1", metalType: "gold",
      grossWeight: "10.000", stoneWeight: "0.500", purityPpt: 916,
      ratePerGram: "6500.00", deductions: "100.00", itemDescription: "Old gold chain",
      customerApproved: false
    }
  }, db);
  assert.equal(response.status, 400);
  assert.equal(payload.error.code, "CUSTOMER_APPROVAL_REQUIRED");
  assert.equal(db.writes.length, 0);
});

test("payment account endpoints require an owner session", async () => {
  const db = new MockD1();
  const { response, payload } = await call("admin/business/accounts");
  assert.equal(response.status, 401);
  assert.equal(payload.error.code, "UNAUTHENTICATED");
  assert.equal(db.writes.length, 0);
});


test("old-gold exchange computes net weight, fine weight and customer credit correctly", async () => {
  const db = new MockD1();
  const session = await createSession("admin-1", SESSION_SECRET);
  const { response, payload } = await call("admin/business/exchanges", {
    method: "POST",
    headers: { Cookie: session.cookie },
    body: {
      customerId: "customer-1", metalAccountId: "metal-1", metalType: "gold",
      grossWeight: "10.000", stoneWeight: "0.500", purityPpt: 916,
      ratePerGram: "6500.00", deductions: "100.00",
      itemDescription: "Old gold chain after purity test",
      customerApproved: true
    }
  }, db);
  assert.equal(response.status, 201);
  assert.equal(payload.netWeightGrams, 9.5);
  assert.equal(payload.fineWeightGrams, 8.702);
  assert.equal(payload.grossValue, 56563);
  assert.equal(payload.deductions, 100);
  assert.equal(payload.finalValue, 56463);
  assert.ok(db.writes.some(item => item.sql.includes("INSERT INTO business_exchanges")));
  assert.ok(db.writes.some(item => item.sql.includes("INSERT INTO business_metal_movements")));
  assert.ok(db.writes.some(item => item.sql.includes("INSERT INTO business_customer_ledger")));
});
