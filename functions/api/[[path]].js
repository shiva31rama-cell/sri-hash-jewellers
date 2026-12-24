import { json, fail, readJson, text, nowIso, validPhone, normalisePhone, newId, isSameOrigin, safeEqual } from "../_lib/http.js";
import { hashPassword, verifyPassword, createSession, readSession, requireAdmin, clearSessionCookie } from "../_lib/auth.js";
import { calculateGoldBill, financialYearInfo } from "../_lib/gold.mjs";
import { normalizeGoldApiQuote, MARKET_METALS, isFreshMarketQuote, marketRefreshRetryAfterSeconds } from "../_lib/market-rates.mjs";

const PROFILE_DEFAULTS = {
  businessName: "SRI HASH Jewellers",
  tagline: "Thoughtful jewellery, personal service.",
  brandSubtitle: "JEWELLERS",
  description: "Explore jewellery ideas, discuss a custom design and connect directly with our team. Every final specification and price is confirmed with you before an order is accepted.",
  primaryPhone: "8500004309",
  secondaryPhone: "8309535451",
  whatsappNumber: "8500004309",
  email: "srihashjewellery@gmail.com",
  address: "Bhimavaram, Andhra Pradesh, India",
  hours: "Daily · 9:00 AM – 9:00 PM",
  mapUrl: "",
  googleReviewUrl: "",
  instagramUrl: "",
  facebookUrl: "",
  youtubeUrl: "",
  registeredBusinessName: "",
  tradeName: "",
  gstin: "",
  gstinPublic: false,
  gstRegistered: false,
  registeredAddress: "",
  businessState: "",
  businessStateCode: "",
  businessAddress: "",
  businessPincode: "",
  publicGoldEstimatorEnabled: false,
  goldRate24k999: "",
  goldRateUpdatedAt: "",
  hallmarkDisclosure: "",
  privacyNotice: "This website displays business-approved information and links to official communication channels. Do not send payment credentials or sensitive identity documents through social media.",
  brandLogoMediaId: "",
  brandLogoDarkMediaId: "",
  brandFaviconMediaId: "",
  brandOgImageMediaId: "",
  brandPrimaryColor: "#233b32",
  brandAccentColor: "#b79a62",
  marketRatesPublic: false
};
const PROFILE_FIELDS = Object.keys(PROFILE_DEFAULTS);

function isoToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function parseProfile(raw) {
  try {
    return { ...PROFILE_DEFAULTS, ...JSON.parse(raw || "{}") };
  } catch {
    return { ...PROFILE_DEFAULTS };
  }
}
async function getProfile(db) {
  const row = await db.prepare("SELECT value_json FROM settings WHERE key='profile'").first();
  return parseProfile(row?.value_json);
}
async function publicProfile(db, profile) {
  const result = { ...profile };
  if (!result.gstinPublic) {
    result.registeredBusinessName = "";
    result.tradeName = "";
    result.gstin = "";
    result.businessAddress = "";
    result.businessPincode = "";
  }
  // Gold rates and calculator configuration are owner-only in the current product scope.
  delete result.publicGoldEstimatorEnabled;
  delete result.goldRate24k999;
  delete result.goldRateUpdatedAt;
  delete result.gstinPublic;
  delete result.gstRegistered;
  delete result.registeredAddress;
  delete result.businessState;
  delete result.businessStateCode;
  delete result.marketRatesPublic;
  const brandAssets = [
    ["brandLogoMediaId","brandLogoUrl"],
    ["brandLogoDarkMediaId","brandLogoDarkUrl"],
    ["brandFaviconMediaId","brandFaviconUrl"],
    ["brandOgImageMediaId","brandOgImageUrl"]
  ];
  for (const [idField,urlField] of brandAssets) {
    const id=text(profile[idField],80);
    const media=id?await db.prepare("SELECT id FROM media WHERE id=? AND visibility='public' AND deleted_at IS NULL AND content_type LIKE 'image/%'").bind(id).first():null;
    result[urlField]=media?"/api/media/"+encodeURIComponent(media.id):"";
    delete result[idField];
  }
  return result;
}
function cleanProduct(row) {
  return {
    id: row.id, name: row.name, category: row.category, description: row.description,
    imageUrl: row.media_id ? `/api/media/${encodeURIComponent(row.media_id)}` : null, imageId: row.image_id || null,
    sortOrder: row.sort_order, published: Boolean(row.published), createdAt: row.created_at, updatedAt: row.updated_at
  };
}
function cleanService(row) {
  return { id: row.id, title: row.title, description: row.description, icon: row.icon, sortOrder: row.sort_order, published: Boolean(row.published) };
}
function cleanLocation(row) {
  return { id: row.id, title: row.title, address: row.address, mapUrl: row.map_url, phone: row.phone, hours: row.hours, sortOrder: row.sort_order, published: Boolean(row.published) };
}
async function rows(statement) {
  const result = await statement.all();
  return result.results || [];
}
async function getAdmin(request, env) {
  const result = await requireAdmin(request, env);
  if (result.response) return { response: result.response };
  return { admin: result.admin };
}
function jsonBodyError(message) {
  return fail(message, 400, "VALIDATION_ERROR");
}
function validOutboundUrl(value) {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function validateText(value, max, label, required = false) {
  const v = text(value, max);
  if (required && !v) {
    const error = new Error(`${label} is required.`);
    error.status = 400;
    error.code = "VALIDATION_ERROR";
    throw error;
  }
  return v;
}
function makePublicImageResponse(object, contentType, isPrivate = false) {
  return new Response(object.body, {
    headers: {
      "content-type": contentType || object.httpMetadata?.contentType || "application/octet-stream",
      "cache-control": isPrivate ? "private, no-store" : "public, max-age=86400, stale-while-revalidate=604800",
      "x-content-type-options": "nosniff"
    }
  });
}
async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
async function recordEvent(env, request, payload) {
  const allowed = new Set(["page_view", "product_interest", "google_review_click", "booking_cta", "contact_click"]);
  if (!allowed.has(payload.eventType)) return;
  const visitor = text(payload.visitorKey, 80);
  if (visitor.length < 12) return;
  const visitorKey = await sha256Hex(visitor);
  const path = text(payload.path || "/", 160).replace(/[^a-zA-Z0-9/_?=&.-]/g, "");
  const productId = text(payload.productId, 64);
  await env.DB.prepare(
    "INSERT INTO page_events(id, visitor_key, event_type, page_path, product_id, created_at) VALUES(?, ?, ?, ?, ?, ?)"
  ).bind(newId("evt"), visitorKey, payload.eventType, path || "/", productId || null, nowIso()).run();
}
async function checkLoginRate(env, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256Hex(`${env.LOGIN_RATE_SALT || env.SESSION_SECRET || "local"}:${ip}`);
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip_hash=? AND attempted_at>=? AND success=0").bind(ipHash, since).first();
  return { ipHash, blocked: Number(count?.n || 0) >= 8 };
}
async function saveLoginAttempt(env, ipHash, success) {
  await env.DB.prepare("INSERT INTO login_attempts(id, ip_hash, attempted_at, success) VALUES(?, ?, ?, ?)").bind(newId("la"), ipHash, nowIso(), success ? 1 : 0).run();
  await env.DB.prepare("DELETE FROM login_attempts WHERE attempted_at < ?").bind(new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()).run();
}
async function parseUpload(request, maxBytes = 18 * 1024 * 1024) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error("The upload is too large.");
  const form = await request.formData();
  const files = form.getAll("files").filter(item => item && typeof item === "object" && "arrayBuffer" in item && item.size > 0);
  const thumbnails = form.getAll("thumbnails").filter(item => item && typeof item === "object" && "arrayBuffer" in item && item.size > 0);
  const thumbnailIndexes = form.getAll("thumbnailIndexes").map(value => Number(value));
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const thumbnailTotal = thumbnails.reduce((sum, file) => sum + file.size, 0);
  if (total + thumbnailTotal > maxBytes) throw new Error("The upload is too large.");
  if (thumbnails.length !== thumbnailIndexes.length) throw new Error("The thumbnail upload is incomplete.");
  const thumbnailByIndex = new Map();
  thumbnailIndexes.forEach((index, position) => {
    if (!Number.isInteger(index) || index < 0 || index >= files.length || thumbnailByIndex.has(index)) {
      throw new Error("The thumbnail upload contains an invalid file index.");
    }
    thumbnailByIndex.set(index, thumbnails[position]);
  });
  return { form, files, thumbnailByIndex };
}
function safeFileName(name) {
  const base = text(name, 100).normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-");
  return base || "upload";
}
async function storeMedia(env, file, visibility = "public", thumbnailFile = null) {
  if (!env.MEDIA) throw new Error("Image storage is not connected yet. Configure the R2 bucket first.");
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "video/mp4", "video/webm"]);
  if (!allowed.has(file.type)) throw new Error("Use JPG, PNG, WEBP, AVIF, GIF, MP4 or WEBM files.");
  const max = file.type.startsWith("video/") ? 15 * 1024 * 1024 : 8 * 1024 * 1024;
  if (file.size > max) throw new Error(`Each ${file.type.startsWith("video/") ? "video" : "image"} must be under ${file.type.startsWith("video/") ? "15 MB" : "8 MB"}.`);
  if (thumbnailFile) {
    if (!file.type.startsWith("image/") || thumbnailFile.type !== "image/webp" || thumbnailFile.size > 512 * 1024) {
      throw new Error("A thumbnail must be a WebP image smaller than 512 KB.");
    }
    const signature = new Uint8Array(await thumbnailFile.slice(0, 12).arrayBuffer());
    if (signature.length < 12 || String.fromCharCode(...signature.slice(0,4)) !== "RIFF" || String.fromCharCode(...signature.slice(8,12)) !== "WEBP") {
      throw new Error("The thumbnail is not a valid WebP file.");
    }
  }
  const id = newId("med");
  const datePath = new Date().toISOString().slice(0, 10);
  const key = `${visibility}/${datePath}/${id}-${safeFileName(file.name)}`;
  const thumbnailKey = thumbnailFile ? `${visibility}/${datePath}/${id}-thumbnail.webp` : "";
  await env.MEDIA.put(key, file.stream(), {
    httpMetadata: { contentType: file.type, cacheControl: "public, max-age=86400" },
    customMetadata: { mediaId: id, originalName: safeFileName(file.name) }
  });
  try {
    if (thumbnailFile) {
      await env.MEDIA.put(thumbnailKey, thumbnailFile.stream(), {
        httpMetadata: { contentType: "image/webp", cacheControl: "public, max-age=86400" },
        customMetadata: { mediaId: id, derivative: "thumbnail" }
      });
    }
    await env.DB.prepare(
      "INSERT INTO media(id, object_key, file_name, content_type, size_bytes, visibility, created_at, thumbnail_object_key, thumbnail_size_bytes) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(id, key, safeFileName(file.name), file.type, file.size, visibility, nowIso(), thumbnailKey, thumbnailFile?.size || 0).run();
  } catch (error) {
    await Promise.allSettled([env.MEDIA.delete(key), ...(thumbnailKey ? [env.MEDIA.delete(thumbnailKey)] : [])]);
    throw error;
  }
  return { id, fileName: safeFileName(file.name), contentType: file.type, sizeBytes: file.size, thumbnailSizeBytes: thumbnailFile?.size || 0, visibility, url: `/api/media/${id}`, thumbnailUrl: thumbnailKey ? `/api/media/${id}/thumbnail` : "" };
}
async function mediaReferenceCount(env, mediaId) {
  const usage = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM products WHERE image_id=?) + (SELECT COUNT(*) FROM feedback_media WHERE media_id=?) + (SELECT COUNT(*) FROM gallery_items WHERE media_id=?) + (SELECT COUNT(*) FROM gold_bills WHERE image_media_id=?) + (SELECT COUNT(*) FROM gold_bill_media WHERE media_id=?) + (SELECT COUNT(*) FROM custom_orders WHERE image_media_id=? OR video_media_id=?) + (SELECT COUNT(*) FROM gold_bills WHERE json_extract(bill_json,'$.businessLogoMediaId')=?) + (SELECT COUNT(*) FROM settings WHERE key='profile' AND (json_extract(value_json,'$.brandLogoMediaId')=? OR json_extract(value_json,'$.brandLogoDarkMediaId')=? OR json_extract(value_json,'$.brandFaviconMediaId')=? OR json_extract(value_json,'$.brandOgImageMediaId')=?)) AS n"
  ).bind(mediaId,mediaId,mediaId,mediaId,mediaId,mediaId,mediaId,mediaId,mediaId,mediaId,mediaId,mediaId).first();
  return Number(usage?.n || 0);
}
async function moveMediaToTrash(env, mediaId) {
  const media = await env.DB.prepare("SELECT id,deleted_at FROM media WHERE id=?").bind(mediaId).first();
  if (!media) return false;
  if (media.deleted_at) return true;
  if (await mediaReferenceCount(env,mediaId)>0) {
    throw new Error("This file is still referenced by a product, gallery entry, feedback record or bill. Remove its references before moving it to Trash.");
  }
  await env.DB.prepare("UPDATE media SET deleted_at=? WHERE id=? AND deleted_at IS NULL").bind(nowIso(),mediaId).run();
  return true;
}
async function restoreMedia(env, mediaId) {
  const media = await env.DB.prepare("SELECT id,object_key,deleted_at FROM media WHERE id=?").bind(mediaId).first();
  if (!media || !media.deleted_at) return false;
  if (!env.MEDIA) throw new Error("R2 storage is not configured.");
  const object = await env.MEDIA.head(media.object_key);
  if (!object) throw new Error("The original R2 object is missing; this media item cannot be restored.");
  await env.DB.prepare("UPDATE media SET deleted_at=NULL WHERE id=? AND deleted_at IS NOT NULL").bind(mediaId).run();
  return true;
}
async function permanentlyDeleteMedia(env, mediaId) {
  const media = await env.DB.prepare("SELECT id,object_key,thumbnail_object_key,deleted_at FROM media WHERE id=?").bind(mediaId).first();
  if (!media) return false;
  if (!media.deleted_at) throw new Error("Move this media item to Trash before permanently deleting it.");
  if (await mediaReferenceCount(env,mediaId)>0) {
    throw new Error("This trashed file has active references and cannot be permanently deleted.");
  }
  if (!env.MEDIA) throw new Error("R2 storage is not configured.");
  if (media.thumbnail_object_key) await env.MEDIA.delete(media.thumbnail_object_key);
  await env.MEDIA.delete(media.object_key);
  await env.DB.prepare("DELETE FROM media WHERE id=? AND deleted_at IS NOT NULL").bind(mediaId).run();
  return true;
}
async function listMediaTrash(env) {
  return await rows(env.DB.prepare(
    "SELECT id,file_name,content_type,size_bytes,thumbnail_size_bytes,thumbnail_object_key,visibility,created_at,deleted_at FROM media WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 500"
  ));
}
async function getBillWithPayments(env, record) {
  const bill = JSON.parse(record.bill_json);
  const payments = await rows(env.DB.prepare(
    "SELECT id,method,amount,reference,note,received_at FROM gold_bill_payments WHERE bill_id=? ORDER BY received_at,id"
  ).bind(bill.id));
  const totals = {cash:0,upi:0,other:0};
  for (const payment of payments) {
    const method = payment.method === "cash" ? "cash" : payment.method === "upi" ? "upi" : "other";
    totals[method] = Number((totals[method]+Number(payment.amount)).toFixed(2));
  }
  const totalPaid = Number((totals.cash+totals.upi+totals.other).toFixed(2));
  const grandTotal = Number(bill.grandTotal||0);
  bill.payments = payments;
  bill.cashPaid = totals.cash;
  bill.upiPaid = totals.upi;
  bill.otherPaid = totals.other;
  bill.totalPaid = totalPaid;
  bill.balanceDue = Number((grandTotal-totalPaid).toFixed(2));
  bill.paymentStatus = totalPaid<=0?"unpaid":bill.balanceDue<=0?"paid":"partial";
  bill.upiReference = payments.filter(item=>item.method==="upi").at(-1)?.reference || bill.upiReference || "";
  return bill;
}

async function handleRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  if (!isSameOrigin(request)) return fail("Cross-origin requests are not accepted.", 403, "ORIGIN_REJECTED");

  if (path.startsWith("media/") && method === "GET") {
    const isThumbnail = path.endsWith("/thumbnail");
    const id = decodeURIComponent(path.slice(6, isThumbnail ? -"/thumbnail".length : undefined));
    const media = await env.DB.prepare("SELECT * FROM media WHERE id=? AND deleted_at IS NULL").bind(id).first();
    if (!media) return fail("File not found.", 404, "NOT_FOUND");
    if (!env.MEDIA) return fail("File storage is not configured yet.", 503, "MEDIA_NOT_CONFIGURED");
    if (media.visibility !== "public") {
      const auth = await getAdmin(request, env);
      if (auth.response) return auth.response;
    }
    if (isThumbnail && !media.content_type.startsWith("image/")) return fail("A thumbnail is not available for this file type.", 404, "NOT_FOUND");
    const objectKey = isThumbnail && media.thumbnail_object_key ? media.thumbnail_object_key : media.object_key;
    const object = await env.MEDIA?.get(objectKey);
    if (!object) return fail("File is missing from storage.", 404, "NOT_FOUND");
    return makePublicImageResponse(object, isThumbnail && media.thumbnail_object_key ? "image/webp" : media.content_type, media.visibility !== "public");
  }

  if (path === "health" && method === "GET") {
    try {
      await env.DB.prepare("SELECT 1 AS ready").first();
      return json({ status: "ok", service: "sri-hash-jewellers-api", database: true, mediaConfigured: Boolean(env.MEDIA), time: nowIso() });
    } catch {
      return json({ status: "degraded", service: "sri-hash-jewellers-api", database: false, mediaConfigured: Boolean(env.MEDIA), time: nowIso() }, 503);
    }
  }

  if (path === "public/profile" && method === "GET") {
    const profile = await getProfile(env.DB);
    return json({ profile: await publicProfile(env.DB,profile) }, 200, { "cache-control": "no-store" });
  }

  if (path === "public/products" && method === "GET") {
    const category = text(url.searchParams.get("category"), 60);
    const search = text(url.searchParams.get("q"), 80).toLowerCase();
    const data = await rows(env.DB.prepare(
      `SELECT p.*, m.id AS media_id FROM products p LEFT JOIN media m ON m.id=p.image_id AND m.visibility='public' AND m.deleted_at IS NULL
       WHERE p.published=1 AND (?='' OR p.category=?) AND (?='' OR lower(p.name || ' ' || p.category || ' ' || p.description) LIKE ?)
       ORDER BY p.sort_order ASC, p.created_at DESC LIMIT 100`
    ).bind(category, category, search, `%${search}%`));
    return json({ products: data.map(cleanProduct) }, 200, { "cache-control": "no-store" });
  }

  if (path === "public/services" && method === "GET") {
    const data = await rows(env.DB.prepare("SELECT * FROM services WHERE published=1 ORDER BY sort_order ASC, title ASC"));
    return json({ services: data.map(cleanService) }, 200, { "cache-control": "no-store" });
  }

  if (path === "public/locations" && method === "GET") {
    const data = await rows(env.DB.prepare("SELECT * FROM locations WHERE published=1 ORDER BY sort_order ASC, title ASC"));
    return json({ locations: data.map(cleanLocation) }, 200, { "cache-control": "no-store" });
  }

  if (path === "public/market-rates" && method === "GET") {
    const profile=await getProfile(env.DB);
    if(!profile.marketRatesPublic) return json({rates:[],enabled:false,updatedAt:""},200,{"cache-control":"no-store"});
    const data=await rows(env.DB.prepare("SELECT metal,spot_inr_per_gram,source,source_timestamp,fetched_at FROM metal_rates WHERE public_enabled=1 AND spot_inr_per_gram IS NOT NULL AND source='GoldAPI.dev spot' ORDER BY CASE metal WHEN 'gold' THEN 1 WHEN 'silver' THEN 2 WHEN 'platinum' THEN 3 ELSE 4 END"));
    const fresh=data.filter(item=>isFreshMarketQuote(item.source_timestamp));
    return json({enabled:true,rates:fresh.map(item=>({metal:item.metal,pricePerGram:Number(item.spot_inr_per_gram),currency:"INR",unit:"g",source:"GoldAPI.dev spot",sourceTimestamp:item.source_timestamp,fetchedAt:item.fetched_at})),updatedAt:fresh.reduce((latest,item)=>item.fetched_at>latest?item.fetched_at:latest,"")},200,{"cache-control":"no-store"});
  }

  if (path === "public/customer-stories" && method === "GET") {
    const [stats,data]=await Promise.all([
      env.DB.prepare("SELECT COUNT(DISTINCT customer_phone) AS customers,COUNT(*) AS completed_orders FROM custom_orders WHERE status='completed'").first(),
      rows(env.DB.prepare("SELECT o.id,o.customer_display_name,o.design_title,o.customer_feedback,o.created_at,im.id AS image_id,vm.id AS video_id,vm.content_type AS video_type FROM custom_orders o LEFT JOIN media im ON im.id=o.image_media_id AND im.visibility='public' AND im.deleted_at IS NULL LEFT JOIN media vm ON vm.id=o.video_media_id AND vm.visibility='public' AND vm.deleted_at IS NULL WHERE o.status='completed' AND o.public_consent=1 AND o.published=1 ORDER BY o.updated_at DESC LIMIT 24"))
    ]);
    return json({stats:{customers:Number(stats?.customers||0),completedOrders:Number(stats?.completed_orders||0),featuredStories:data.length},stories:data.map(item=>({id:item.id,customerLabel:item.customer_display_name,designTitle:item.design_title,feedback:item.customer_feedback,createdAt:item.created_at,imageUrl:item.image_id?"/api/media/"+item.image_id:"",videoUrl:item.video_id?"/api/media/"+item.video_id:"",videoType:item.video_type||""}))},200,{"cache-control":"no-store"});
  }

  if (path === "public/gallery" && method === "GET") {
    const data = await rows(env.DB.prepare(
      "SELECT g.id,g.title,g.caption,g.sort_order,m.id AS media_id,m.content_type FROM gallery_items g JOIN media m ON m.id=g.media_id WHERE g.published=1 AND m.visibility='public' AND m.deleted_at IS NULL ORDER BY g.sort_order ASC,g.created_at DESC LIMIT 30"
    ));
    return json({ gallery: data.map(item => ({ id:item.id,title:item.title,caption:item.caption,contentType:item.content_type,url:`/api/media/${item.media_id}` })) }, 200, { "cache-control":"no-store" });
  }

  if (path === "analytics" && method === "POST") {
    const data = await readJson(request, 4_000);
    await recordEvent(env, request, data);
    return json({ ok: true });
  }

  if (path === "bookings" && method === "POST") {
    return fail("Appointment booking is not available on this website. Please contact the business through WhatsApp or its official social channels.",410,"FEATURE_DISABLED");
  }
  if (path === "feedback" && method === "POST") {
    return fail("Website feedback submissions are disabled. Please use the business's official communication channels.",410,"FEATURE_DISABLED");
  }

  if (path === "admin/setup" && method === "POST") {
    if (!env.ADMIN_SETUP_TOKEN || !env.SESSION_SECRET || !env.PASSWORD_PEPPER) return fail("Admin setup secrets are not configured in Cloudflare.", 503, "SETUP_NOT_CONFIGURED");
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM admins").first();
    if (Number(count?.n || 0) > 0) return fail("Initial admin setup has already been completed.", 409, "ALREADY_SETUP");
    const data = await readJson(request, 4_000);
    if (!safeEqual(text(data.setupToken, 200), env.ADMIN_SETUP_TOKEN)) return fail("The setup token is not valid.", 403, "INVALID_SETUP_TOKEN");
    const email = text(data.email, 120).toLowerCase();
    const password = String(data.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonBodyError("Enter a valid admin email.");
    if (password.length < 12 || password.length > 128) return jsonBodyError("Use an admin password with at least 12 characters.");
    const id = newId("adm");
    const credentials = await hashPassword(password, undefined, env.PASSWORD_PEPPER);
    await env.DB.prepare(
      "INSERT INTO admins(id, email, password_hash, password_salt, active, created_at) VALUES(?, ?, ?, ?, 1, ?)"
    ).bind(id, email, credentials.hash, credentials.salt, nowIso()).run();
    const session = await createSession(id, env.SESSION_SECRET);
    return json({ ok: true, email, message: "Admin account created." }, 201, { "set-cookie": session.cookie });
  }

  if (path === "admin/login" && method === "POST") {
    if (!env.SESSION_SECRET || !env.PASSWORD_PEPPER) return fail("Admin authentication secrets are not configured.", 503, "AUTH_NOT_CONFIGURED");
    const limit = await checkLoginRate(env, request);
    if (limit.blocked) return fail("Too many attempts. Wait 15 minutes before trying again.", 429, "RATE_LIMITED");
    const data = await readJson(request, 4_000);
    const email = text(data.email, 120).toLowerCase();
    const password = String(data.password || "");
    const admin = await env.DB.prepare("SELECT id, email, password_hash, password_salt, active FROM admins WHERE email=? LIMIT 1").bind(email).first();
    const matched = Boolean(admin && admin.active && await verifyPassword(password, admin.password_salt, admin.password_hash, env.PASSWORD_PEPPER));
    await saveLoginAttempt(env, limit.ipHash, matched);
    if (!matched) return fail("Email or password is incorrect.", 401, "INVALID_CREDENTIALS");
    await env.DB.prepare("UPDATE admins SET last_login_at=? WHERE id=?").bind(nowIso(), admin.id).run();
    const session = await createSession(admin.id, env.SESSION_SECRET);
    return json({ ok: true, admin: { email: admin.email } }, 200, { "set-cookie": session.cookie });
  }

  if (path === "admin/logout" && method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
  }

  if (path === "admin/session" && method === "GET") {
    const auth = await getAdmin(request, env);
    if (auth.response) return auth.response;
    return json({ ok: true, admin: { email: auth.admin.email } });
  }

  if (path.startsWith("admin/")) {
    const auth = await getAdmin(request, env);
    if (auth.response) return auth.response;

    if (path === "admin/dashboard" && method === "GET") {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [views,visitors,products,gallery,bills,media,eventTotals,customOrders,completedCustomOrders,completedCustomCustomers,featuredCustomerStories] = await Promise.all([
        env.DB.prepare("SELECT COUNT(*) AS n FROM page_events WHERE event_type='page_view' AND created_at>=?").bind(since).first(),
        env.DB.prepare("SELECT COUNT(DISTINCT visitor_key) AS n FROM page_events WHERE event_type='page_view' AND created_at>=?").bind(since).first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM products WHERE published=1").first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM gallery_items WHERE published=1").first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM gold_bills").first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM media WHERE deleted_at IS NULL").first(),
        env.DB.prepare("SELECT event_type, COUNT(*) AS total FROM page_events WHERE created_at>=? GROUP BY event_type ORDER BY total DESC").bind(since).all(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM custom_orders").first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM custom_orders WHERE status='completed'").first(),
        env.DB.prepare("SELECT COUNT(DISTINCT customer_phone) AS n FROM custom_orders WHERE status='completed'").first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM custom_orders WHERE status='completed' AND public_consent=1 AND published=1").first()
      ]);
      return json({
        stats:{
          pageViews30d:Number(views?.n||0),
          uniqueVisitors30d:Number(visitors?.n||0),
          publishedProducts:Number(products?.n||0),
          publishedGallery:Number(gallery?.n||0),
          totalBills:Number(bills?.n||0),
          activeMedia:Number(media?.n||0),
          customOrders:Number(customOrders?.n||0),
          completedCustomOrders:Number(completedCustomOrders?.n||0),
          completedCustomCustomers:Number(completedCustomCustomers?.n||0),
          featuredCustomerStories:Number(featuredCustomerStories?.n||0)
        },
        eventTotals:eventTotals.results||[]
      });
    }

    if (path === "admin/market-rates" && method === "GET") {
      const [data,refresh]=await Promise.all([
        rows(env.DB.prepare("SELECT * FROM metal_rates ORDER BY CASE metal WHEN 'gold' THEN 1 WHEN 'silver' THEN 2 WHEN 'platinum' THEN 3 ELSE 4 END")),
        env.DB.prepare("SELECT last_attempt_at,last_success_at,last_status,last_error_code FROM market_refresh_guard WHERE id=1").first()
      ]);
      return json({
        rates:data.map(item=>({metal:item.metal,spotPrice:item.source==="GoldAPI.dev spot"&&item.spot_inr_per_gram!==null&&isFreshMarketQuote(item.source_timestamp)?Number(item.spot_inr_per_gram):null,businessRate:item.business_inr_per_gram===null?null:Number(item.business_inr_per_gram),source:item.source,sourceTimestamp:item.source_timestamp,fetchedAt:item.fetched_at,businessRateUpdatedAt:item.business_rate_updated_at,businessRateBasis:item.business_rate_basis,publicEnabled:Boolean(item.public_enabled)})),
        provider:"GoldAPI.dev",configured:Boolean(env.GOLDAPI_DEV_API_KEY),commercialUseEnabled:true,refreshCooldownMinutes:10,
        refresh:{lastAttemptAt:refresh?.last_attempt_at||"",lastSuccessAt:refresh?.last_success_at||"",lastStatus:refresh?.last_status||"never",lastErrorCode:refresh?.last_error_code||""}
      });
    }
    if (path === "admin/market-rates/refresh" && method === "POST") {
      if(!env.GOLDAPI_DEV_API_KEY) return fail("Add the GOLDAPI_DEV_API_KEY secret to enable live market-rate refresh.",503,"MARKET_PROVIDER_NOT_CONFIGURED");

      // Claim the refresh slot atomically before any external requests. The guard
      // applies to failed attempts too, and prevents concurrent owner clicks from
      // bypassing the 10-minute request budget.
      const attemptedAt=nowIso();
      const cooldownMs=10*60*1000;
      const cutoff=new Date(Date.now()-cooldownMs).toISOString();
      const claim=await env.DB.prepare(
        "UPDATE market_refresh_guard SET last_attempt_at=?,last_status='in_progress',last_error_code='',updated_at=? WHERE id=1 AND (last_attempt_at='' OR last_attempt_at<=?)"
      ).bind(attemptedAt,attemptedAt,cutoff).run();

      if(!claim.meta?.changes) {
        const guard=await env.DB.prepare("SELECT last_attempt_at FROM market_refresh_guard WHERE id=1").first();
        const retryAfterSeconds=Math.max(1,marketRefreshRetryAfterSeconds(guard?.last_attempt_at,Date.now(),cooldownMs));
        return new Response(JSON.stringify({ok:false,error:{code:"MARKET_REFRESH_COOLDOWN",message:"A market-rate refresh was attempted recently. Try again after the 10-minute refresh interval.",retryAfterSeconds}}),{
          status:429,
          headers:{"content-type":"application/json; charset=utf-8","retry-after":String(retryAfterSeconds),"cache-control":"no-store"}
        });
      }

      const recordFailure=async code=>{
        try {
          await env.DB.prepare("UPDATE market_refresh_guard SET last_status='failed',last_error_code=?,updated_at=? WHERE id=1")
            .bind(code,nowIso()).run();
        } catch {}
      };
      const symbols={gold:"XAU",silver:"XAG",platinum:"XPT",palladium:"XPD"};
      let quotes;
      try {
        quotes=await Promise.all(MARKET_METALS.map(async metal=>{
          const symbol=symbols[metal];
          const endpoint=new URL("https://goldapi.dev/api/v1/price/"+symbol+"/INR"+(metal==="gold"?"/24":""));
          const response=await fetch(endpoint.toString(),{
            headers:{accept:"application/json","X-API-Key":env.GOLDAPI_DEV_API_KEY},
            signal:AbortSignal.timeout(10000)
          });
          const payload=await response.json().catch(()=>null);
          if(!response.ok) {
            const error=new Error("GoldAPI.dev returned HTTP "+response.status+".");
            error.providerStatus=response.status;
            error.retryAfter=response.headers.get("retry-after")||"";
            throw error;
          }
          return normalizeGoldApiQuote(metal,payload);
        }));
      } catch(error) {
        const errorCode=error.providerStatus===429?"provider_rate_limit":(error.providerStatus===401||error.providerStatus===403?"provider_auth":"provider_unavailable");
        await recordFailure(errorCode);
        if(error.providerStatus===429) {
          const retryAfter=String(Math.max(cooldownMs/1000,Number(error.retryAfter)||0));
          return new Response(JSON.stringify({ok:false,error:{code:"MARKET_PROVIDER_RATE_LIMIT",message:"GoldAPI.dev hourly request limit was reached. Existing saved rates have not been changed.",retryAfterSeconds:Number(retryAfter)}}),{
            status:429,
            headers:{"content-type":"application/json; charset=utf-8","retry-after":retryAfter,"cache-control":"no-store"}
          });
        }
        if(error.providerStatus===401||error.providerStatus===403) return fail("GoldAPI.dev rejected the API key or account. Check the key and verify the provider account.",503,"MARKET_PROVIDER_AUTH");
        return fail("GoldAPI.dev could not return a complete, valid four-metal INR-per-gram snapshot. Existing saved rates have not been changed. This failed attempt still starts the 10-minute cooldown.",502,"MARKET_PROVIDER_UNAVAILABLE");
      }

      const fetchedAt=nowIso();
      const updates=quotes.map(quote=>env.DB.prepare(
        "UPDATE metal_rates SET spot_inr_per_gram=?,source='GoldAPI.dev spot',source_timestamp=?,fetched_at=?,updated_at=? WHERE metal=?"
      ).bind(quote.pricePerGram,quote.sourceTimestamp,fetchedAt,fetchedAt,quote.metal));
      await env.DB.batch(updates);
      await env.DB.prepare("UPDATE market_refresh_guard SET last_success_at=?,last_status='success',last_error_code='',updated_at=? WHERE id=1")
        .bind(fetchedAt,fetchedAt).run();
      return json({ok:true,provider:"GoldAPI.dev",currency:"INR",unit:"g",fetchedAt,rates:quotes,refreshCooldownMinutes:10});
    }
    if (path === "admin/market-rates" && method === "PUT") {
      const data=await readJson(request,4000),metal=text(data.metal,20).toLowerCase();
      if(!["gold","silver","platinum","palladium"].includes(metal)) return jsonBodyError("Select a supported precious metal.");
      const raw=data.businessRate,businessRate=raw===""||raw===null?null:Number(raw);
      if(businessRate!==null&&(!Number.isFinite(businessRate)||businessRate<=0||businessRate>100000000)) return jsonBodyError("Enter a valid business rate per gram.");
      if(typeof data.publicEnabled!=="boolean") return jsonBodyError("publicEnabled must be a boolean.");
      const basis=data.businessRateBasis||"24k999";
      if(!["24k999","selected_purity"].includes(basis)) return jsonBodyError("Choose a supported business-rate purity basis.");
      const publicEnabled=data.publicEnabled,now=nowIso();
      await env.DB.prepare("UPDATE metal_rates SET business_inr_per_gram=?,business_rate_basis=?,business_rate_updated_at=?,public_enabled=?,updated_at=? WHERE metal=?")
        .bind(businessRate,basis,businessRate===null?"":now,publicEnabled?1:0,now,metal).run();
      return json({ok:true,metal,businessRate,businessRateBasis:basis,publicEnabled});
    }

    if (path === "admin/analytics" && method === "GET") {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const daily = await rows(env.DB.prepare(
        "SELECT substr(created_at,1,10) AS day, COUNT(*) AS views, COUNT(DISTINCT visitor_key) AS visitors FROM page_events WHERE event_type='page_view' AND created_at>=? GROUP BY substr(created_at,1,10) ORDER BY day"
      ).bind(since));
      const events = await rows(env.DB.prepare(
        "SELECT event_type, COUNT(*) AS total FROM page_events WHERE created_at>=? GROUP BY event_type ORDER BY total DESC"
      ).bind(since));
      const products = await rows(env.DB.prepare(
        "SELECT p.id, p.name, p.category, COUNT(e.id) AS views FROM products p LEFT JOIN page_events e ON e.product_id=p.id AND e.event_type='product_interest' AND e.created_at>=? GROUP BY p.id ORDER BY views DESC LIMIT 20"
      ).bind(since));
      return json({ daily, events, products, rangeDays: 30 });
    }

    if (path === "admin/settings" && method === "GET") return json({ profile: await getProfile(env.DB) });
    if (path === "admin/settings" && method === "PUT") {
      const data = await readJson(request, 12_000);
      const input = data.profile || {};
      const current = await getProfile(env.DB);
      const next = { ...current };
      for (const key of PROFILE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(input, key)) {
          if (["gstinPublic","gstRegistered","publicGoldEstimatorEnabled","marketRatesPublic"].includes(key)) next[key] = input[key] === true;
          else if (key === "goldRate24k999") next[key] = input[key] === "" || input[key] === null ? "" : Number(input[key]);
          else next[key] = text(input[key], key === "description" || key === "privacyNotice" ? 1800 : 500);
        }
      }
      next.primaryPhone = normalisePhone(next.primaryPhone);
      next.secondaryPhone = normalisePhone(next.secondaryPhone);
      next.whatsappNumber = normalisePhone(next.whatsappNumber);
      for (const key of ["mapUrl", "googleReviewUrl", "instagramUrl", "facebookUrl", "youtubeUrl"]) {
        if (!validOutboundUrl(next[key])) return jsonBodyError(`${key} must be a valid HTTP or HTTPS URL.`);
      }
      if (!validPhone(next.primaryPhone)) return jsonBodyError("Add a valid primary contact number.");
      if (next.gstin && !/^[0-9A-Z]{15}$/.test(next.gstin.toUpperCase())) return jsonBodyError("GSTIN should contain 15 letters and digits.");
      next.gstin = next.gstin.toUpperCase();
      if (next.businessPincode && !/^\d{6}$/.test(next.businessPincode)) return jsonBodyError("Business PIN code must contain six digits.");
      if (next.publicGoldEstimatorEnabled && (!Number.isFinite(Number(next.goldRate24k999)) || Number(next.goldRate24k999) <= 0)) return jsonBodyError("Enter a valid 24K / 999 rate before publishing it to the customer calculator.");
      if (next.publicGoldEstimatorEnabled && !/^\d{4}-\d{2}-\d{2}$/.test(String(next.goldRateUpdatedAt || ""))) return jsonBodyError("Enter the date when the published gold rate was last checked.");
      if (next.goldRate24k999 !== "" && (!Number.isFinite(Number(next.goldRate24k999)) || Number(next.goldRate24k999) < 0 || Number(next.goldRate24k999) > 100000000)) return jsonBodyError("Enter a valid positive 24K / 999 reference rate.");
      for (const key of ["brandPrimaryColor","brandAccentColor"]) {
        if (!/^#[0-9a-fA-F]{6}$/.test(String(next[key]||""))) return jsonBodyError(key+" must be a six-digit hexadecimal colour.");
      }
      for (const key of ["brandLogoMediaId","brandLogoDarkMediaId","brandFaviconMediaId","brandOgImageMediaId"]) {
        if (next[key]) {
          const asset=await env.DB.prepare("SELECT id FROM media WHERE id=? AND visibility='public' AND deleted_at IS NULL AND content_type LIKE 'image/%'").bind(next[key]).first();
          if(!asset) return jsonBodyError("Choose an active public image from the media library for "+key+".");
        }
      }
      if (next.gstRegistered) {
        if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(next.gstin)) return jsonBodyError("Enter a structurally valid GSTIN before confirming GST registration.");
        if (!next.registeredBusinessName || !next.registeredAddress || !next.businessState || !/^[0-9]{2}$/.test(next.businessStateCode)) return jsonBodyError("Complete the registered legal name, registered address, state and state code before confirming GST registration.");
      }
      await env.DB.prepare("INSERT INTO settings(key,value_json,updated_at) VALUES('profile',?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at")
        .bind(JSON.stringify(next), nowIso()).run();
      return json({ ok: true, profile: next });
    }

    if (path === "admin/custom-orders" && method === "GET") {
      const data=await rows(env.DB.prepare("SELECT o.*,im.file_name AS image_name,vm.file_name AS video_name FROM custom_orders o LEFT JOIN media im ON im.id=o.image_media_id LEFT JOIN media vm ON vm.id=o.video_media_id ORDER BY o.created_at DESC LIMIT 300"));
      return json({orders:data.map(item=>({...item,publicConsent:Boolean(item.public_consent),published:Boolean(item.published),imageUrl:item.image_media_id?"/api/media/"+item.image_media_id:"",videoUrl:item.video_media_id?"/api/media/"+item.video_media_id:""}))});
    }
    if (path === "admin/custom-orders" && method === "POST") {
      const data=await readJson(request,12000);
      const customerName=validateText(data.customerName,120,"Customer name",true),customerPhone=normalisePhone(validateText(data.customerPhone,20,"Customer phone",true));
      const designTitle=validateText(data.designTitle,160,"Design title",true);
      if(!validPhone(customerPhone)) return jsonBodyError("Enter a valid customer phone number.");
      const statusName=data.status;
      if(!["enquiry","accepted","in_progress","completed","cancelled"].includes(data.status)) return jsonBodyError("Select a valid custom-order status.");
      if(typeof data.publicConsent!=="boolean"||typeof data.published!=="boolean") return jsonBodyError("Customer consent and publication state must be explicit boolean values.");
      const publicConsent=data.publicConsent===true,published=data.published===true;
      if(published&&(!publicConsent||statusName!=="completed")) return jsonBodyError("A public customer story requires completed work and the customer's explicit permission.");
      const imageId=text(data.imageMediaId,80),videoId=text(data.videoMediaId,80);
      for(const [mediaId,type] of [[imageId,"image/"],[videoId,"video/"]]) if(mediaId) {
        const media=await env.DB.prepare("SELECT id FROM media WHERE id=? AND visibility='public' AND deleted_at IS NULL AND content_type LIKE ?").bind(mediaId,type+"%").first();
        if(!media) return jsonBodyError("Select an active public "+type.slice(0,-1)+" from the media library.");
      }
      const id=newId("ord"),now=nowIso();
      await env.DB.prepare("INSERT INTO custom_orders(id,customer_name,customer_phone,customer_display_name,design_title,design_notes,status,customer_feedback,image_media_id,video_media_id,public_consent,published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id,customerName,customerPhone,text(data.customerDisplayName,100)||"Customer",designTitle,text(data.designNotes,1200),statusName,text(data.customerFeedback,1200),imageId||null,videoId||null,publicConsent?1:0,published?1:0,now,now).run();
      return json({ok:true,id},201);
    }
    if (path.startsWith("admin/custom-orders/") && method === "PUT") {
      const id=decodeURIComponent(path.split("/")[2]||""),data=await readJson(request,12000);
      const customerName=validateText(data.customerName,120,"Customer name",true),customerPhone=normalisePhone(validateText(data.customerPhone,20,"Customer phone",true));
      const designTitle=validateText(data.designTitle,160,"Design title",true);
      if(!validPhone(customerPhone)) return jsonBodyError("Enter a valid customer phone number.");
      const statusName=data.status;
      if(!["enquiry","accepted","in_progress","completed","cancelled"].includes(data.status)) return jsonBodyError("Select a valid custom-order status.");
      if(typeof data.publicConsent!=="boolean"||typeof data.published!=="boolean") return jsonBodyError("Customer consent and publication state must be explicit boolean values.");
      const publicConsent=data.publicConsent===true,published=data.published===true;
      if(published&&(!publicConsent||statusName!=="completed")) return jsonBodyError("A public customer story requires completed work and the customer's explicit permission.");
      const imageId=text(data.imageMediaId,80),videoId=text(data.videoMediaId,80);
      for(const [mediaId,type] of [[imageId,"image/"],[videoId,"video/"]]) if(mediaId) {
        const media=await env.DB.prepare("SELECT id FROM media WHERE id=? AND visibility='public' AND deleted_at IS NULL AND content_type LIKE ?").bind(mediaId,type+"%").first();
        if(!media) return jsonBodyError("Select an active public "+type.slice(0,-1)+" from the media library.");
      }
      const updated=await env.DB.prepare("UPDATE custom_orders SET customer_name=?,customer_phone=?,customer_display_name=?,design_title=?,design_notes=?,status=?,customer_feedback=?,image_media_id=?,video_media_id=?,public_consent=?,published=?,updated_at=? WHERE id=?")
        .bind(customerName,customerPhone,text(data.customerDisplayName,100)||"Customer",designTitle,text(data.designNotes,1200),statusName,text(data.customerFeedback,1200),imageId||null,videoId||null,publicConsent?1:0,published?1:0,nowIso(),id).run();
      if(!updated.meta?.changes) return fail("Custom order not found.",404,"NOT_FOUND");
      return json({ok:true});
    }
    if (path.startsWith("admin/custom-orders/") && method === "DELETE") {
      const deleted=await env.DB.prepare("DELETE FROM custom_orders WHERE id=?").bind(decodeURIComponent(path.split("/")[2]||"")).run();
      if(!deleted.meta?.changes) return fail("Custom order not found.",404,"NOT_FOUND");
      return json({ok:true});
    }

    if (path === "admin/products" && method === "GET") {
      const data = await rows(env.DB.prepare("SELECT p.*,m.id AS media_id FROM products p LEFT JOIN media m ON m.id=p.image_id AND m.deleted_at IS NULL WHERE 1=1 ORDER BY p.sort_order,p.created_at DESC"));
      return json({ products: data.map(cleanProduct) });
    }
    if (path === "admin/products" && method === "POST") {
      const data = await readJson(request, 8_000);
      const name = validateText(data.name, 120, "Product name", true);
      const category = validateText(data.category, 60, "Category", true);
      const description = text(data.description, 800);
      const imageId = text(data.imageId, 80) || null;
      const id = newId("prd"), created = nowIso();
      await env.DB.prepare("INSERT INTO products(id,name,category,description,image_id,sort_order,published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(id, name, category, description, imageId, Number(data.sortOrder) || 0, data.published === false ? 0 : 1, created, created).run();
      return json({ ok: true, id }, 201);
    }
    if (path.startsWith("admin/products/") && method === "PUT") {
      const id = decodeURIComponent(path.split("/")[2] || "");
      const data = await readJson(request, 8_000);
      const name = validateText(data.name, 120, "Product name", true);
      const category = validateText(data.category, 60, "Category", true);
      await env.DB.prepare("UPDATE products SET name=?,category=?,description=?,image_id=?,sort_order=?,published=?,updated_at=? WHERE id=?")
        .bind(name, category, text(data.description,800), text(data.imageId,80) || null, Number(data.sortOrder)||0, data.published === false ? 0 : 1, nowIso(), id).run();
      return json({ ok: true });
    }
    if (path.startsWith("admin/products/") && method === "DELETE") {
      const id = decodeURIComponent(path.split("/")[2] || "");
      await env.DB.prepare("DELETE FROM products WHERE id=?").bind(id).run();
      return json({ ok: true });
    }

    if (path === "admin/services" && method === "GET") {
      const data = await rows(env.DB.prepare("SELECT * FROM services ORDER BY sort_order,title"));
      return json({ services: data.map(cleanService) });
    }
    if (path === "admin/services" && method === "POST") {
      const data = await readJson(request, 8_000);
      const title = validateText(data.title, 100, "Service title", true);
      const id = newId("svc"), now = nowIso();
      await env.DB.prepare("INSERT INTO services(id,title,description,icon,sort_order,published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
        .bind(id,title,text(data.description,800),text(data.icon,30)||"sparkles",Number(data.sortOrder)||0,data.published===false?0:1,now,now).run();
      return json({ ok: true, id }, 201);
    }
    if (path.startsWith("admin/services/") && method === "PUT") {
      const id = decodeURIComponent(path.split("/")[2] || ""), data = await readJson(request, 8_000);
      await env.DB.prepare("UPDATE services SET title=?,description=?,icon=?,sort_order=?,published=?,updated_at=? WHERE id=?")
        .bind(validateText(data.title,100,"Service title",true),text(data.description,800),text(data.icon,30)||"sparkles",Number(data.sortOrder)||0,data.published===false?0:1,nowIso(),id).run();
      return json({ ok: true });
    }
    if (path.startsWith("admin/services/") && method === "DELETE") {
      await env.DB.prepare("DELETE FROM services WHERE id=?").bind(decodeURIComponent(path.split("/")[2] || "")).run();
      return json({ ok: true });
    }

    if (path === "admin/locations" && method === "GET") {
      const data = await rows(env.DB.prepare("SELECT * FROM locations ORDER BY sort_order,title"));
      return json({ locations: data.map(cleanLocation) });
    }
    if (path === "admin/locations" && method === "POST") {
      const data = await readJson(request, 8_000);
      const title = validateText(data.title, 100, "Location title", true), id = newId("loc"), now = nowIso();
      if (!validOutboundUrl(text(data.mapUrl,500))) return jsonBodyError("Map directions must be a valid HTTP or HTTPS URL.");
      await env.DB.prepare("INSERT INTO locations(id,title,address,map_url,phone,hours,sort_order,published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
        .bind(id,title,text(data.address,300),text(data.mapUrl,500),text(data.phone,30),text(data.hours,120),Number(data.sortOrder)||0,data.published===false?0:1,now,now).run();
      return json({ ok: true, id }, 201);
    }
    if (path.startsWith("admin/locations/") && method === "PUT") {
      const id = decodeURIComponent(path.split("/")[2] || ""), data = await readJson(request, 8_000);
      if (!validOutboundUrl(text(data.mapUrl,500))) return jsonBodyError("Map directions must be a valid HTTP or HTTPS URL.");
      await env.DB.prepare("UPDATE locations SET title=?,address=?,map_url=?,phone=?,hours=?,sort_order=?,published=?,updated_at=? WHERE id=?")
        .bind(validateText(data.title,100,"Location title",true),text(data.address,300),text(data.mapUrl,500),text(data.phone,30),text(data.hours,120),Number(data.sortOrder)||0,data.published===false?0:1,nowIso(),id).run();
      return json({ ok: true });
    }
    if (path.startsWith("admin/locations/") && method === "DELETE") {
      await env.DB.prepare("DELETE FROM locations WHERE id=?").bind(decodeURIComponent(path.split("/")[2] || "")).run();
      return json({ ok: true });
    }

    if (path === "admin/bookings" && method === "GET") {
      const status = text(url.searchParams.get("status"), 20);
      const bookings = await rows(env.DB.prepare(
        "SELECT id,reference_code,customer_name,phone,email,service_name,appointment_date,appointment_time,message,status,admin_note,created_at,updated_at FROM bookings WHERE (?='' OR status=?) ORDER BY created_at DESC LIMIT 300"
      ).bind(status, status));
      return json({ bookings });
    }
    if (path.startsWith("admin/bookings/") && method === "PATCH") {
      const id = decodeURIComponent(path.split("/")[2] || ""), data = await readJson(request, 6_000);
      const status = text(data.status, 20);
      if (!["pending","confirmed","rejected","completed","cancelled"].includes(status)) return jsonBodyError("Choose a valid booking status.");
      const date = data.date ? text(data.date,10) : null;
      const time = data.time ? text(data.time,5) : null;
      if (date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonBodyError("Use a valid appointment date.");
        const parsedDate = new Date(date + "T00:00:00Z");
        if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return jsonBodyError("Use a real calendar date.");
      }
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return jsonBodyError("Use a valid appointment time.");
      try {
        await env.DB.prepare("UPDATE bookings SET status=?, appointment_date=COALESCE(?,appointment_date), appointment_time=COALESCE(?,appointment_time), admin_note=?, updated_at=? WHERE id=?")
          .bind(status,date,time,text(data.adminNote,700),nowIso(),id).run();
      } catch (error) {
        if (String(error).includes("UNIQUE constraint")) return fail("That appointment slot is already confirmed. Choose another time.",409,"SLOT_TAKEN");
        throw error;
      }
      return json({ ok: true });
    }

    if (path === "admin/feedback" && method === "GET") {
      const data = await rows(env.DB.prepare(
        "SELECT f.*, GROUP_CONCAT(fm.media_id) AS media_ids FROM feedback f LEFT JOIN feedback_media fm ON fm.feedback_id=f.id GROUP BY f.id ORDER BY f.created_at DESC LIMIT 300"
      ));
      return json({ feedback: data.map(item => ({ ...item, media: item.media_ids ? item.media_ids.split(",").map(id => ({ id, url: `/api/media/${id}` })) : [] })) });
    }
    if (path.startsWith("admin/feedback/") && method === "PATCH") {
      const id = decodeURIComponent(path.split("/")[2] || ""), data = await readJson(request, 3_000);
      const status = text(data.status,20);
      if (!["new","reviewed","archived"].includes(status)) return jsonBodyError("Choose a valid feedback status.");
      await env.DB.prepare("UPDATE feedback SET status=?, updated_at=? WHERE id=?").bind(status,nowIso(),id).run();
      return json({ ok: true });
    }
    if (path.startsWith("admin/feedback/") && method === "DELETE") {
      const id = decodeURIComponent(path.split("/")[2] || "");
      const mediaRows = await rows(env.DB.prepare("SELECT m.id,m.object_key,m.thumbnail_object_key FROM media m JOIN feedback_media fm ON fm.media_id=m.id WHERE fm.feedback_id=?").bind(id));
      if (mediaRows.length && !env.MEDIA) return fail("File storage is not configured yet; private feedback attachments cannot be removed safely.", 503, "MEDIA_NOT_CONFIGURED");
      for (const media of mediaRows) {
        if (media.thumbnail_object_key) await env.MEDIA?.delete(media.thumbnail_object_key);
        await env.MEDIA?.delete(media.object_key);
        await env.DB.prepare("DELETE FROM media WHERE id=?").bind(media.id).run();
      }
      await env.DB.prepare("DELETE FROM feedback WHERE id=?").bind(id).run();
      return json({ ok: true });
    }

    if (path.startsWith("admin/media/") && path.endsWith("/preview") && method === "GET") {
      const id=decodeURIComponent(path.slice("admin/media/".length,-"/preview".length));
      const media=await env.DB.prepare("SELECT object_key,content_type FROM media WHERE id=?").bind(id).first();
      if(!media)return fail("Media file not found.",404,"NOT_FOUND");
      if(!env.MEDIA)return fail("R2 storage is not configured.",503,"MEDIA_NOT_CONFIGURED");
      const object=await env.MEDIA.get(media.object_key);
      if(!object)return fail("The original R2 object is missing.",404,"NOT_FOUND");
      return makePublicImageResponse(object,media.content_type,true);
    }
    if (path === "admin/media/usage" && method === "GET") {
      const usage = await env.DB.prepare(
        "SELECT COUNT(*) AS media_count, COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END),0) AS active_count, COALESCE(SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END),0) AS trash_count, COALESCE(SUM(size_bytes+thumbnail_size_bytes),0) AS tracked_bytes, COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN size_bytes+thumbnail_size_bytes ELSE 0 END),0) AS active_bytes, COALESCE(SUM(CASE WHEN deleted_at IS NOT NULL THEN size_bytes+thumbnail_size_bytes ELSE 0 END),0) AS trash_bytes, COALESCE(SUM(CASE WHEN thumbnail_object_key<>'' THEN 1 ELSE 0 END),0) AS thumbnail_count FROM media"
      ).first();
      const referenceBytes = 10 * 1024 * 1024 * 1024;
      const configuredWarningBytes = Number(env.MEDIA_USAGE_WARNING_BYTES);
      const warningBytes = Number.isFinite(configuredWarningBytes) && configuredWarningBytes > 0 ? configuredWarningBytes : Math.round(referenceBytes * 0.7);
      const defaultCriticalBytes = Math.max(Math.round(referenceBytes * 0.9), warningBytes + 1);
      const configuredCriticalBytes = Number(env.MEDIA_USAGE_CRITICAL_BYTES);
      const criticalBytes = Number.isFinite(configuredCriticalBytes) && configuredCriticalBytes > warningBytes ? configuredCriticalBytes : defaultCriticalBytes;
      const trackedBytes = Number(usage?.tracked_bytes || 0);
      const status = trackedBytes >= criticalBytes ? "critical" : trackedBytes >= warningBytes ? "warning" : "ok";
      return json({
        mediaCount:Number(usage?.media_count||0),activeCount:Number(usage?.active_count||0),trashCount:Number(usage?.trash_count||0),
        thumbnailCount:Number(usage?.thumbnail_count||0),trackedBytes,activeBytes:Number(usage?.active_bytes||0),trashBytes:Number(usage?.trash_bytes||0),
        referenceBytes,warningBytes,criticalBytes,status,
        note:"This is the app-managed media footprint from D1 metadata, not a live account-wide R2 billing meter. It excludes objects uploaded outside this application."
      });
    }
    if (path === "admin/media" && method === "GET") {
      const data = await rows(env.DB.prepare(
        "SELECT m.id,m.file_name,m.content_type,m.size_bytes,m.thumbnail_size_bytes,m.thumbnail_object_key,m.visibility,m.created_at,"+
        "(SELECT COUNT(*) FROM products p WHERE p.image_id=m.id) + (SELECT COUNT(*) FROM feedback_media fm WHERE fm.media_id=m.id) + (SELECT COUNT(*) FROM gallery_items g WHERE g.media_id=m.id) + (SELECT COUNT(*) FROM gold_bills b WHERE b.image_media_id=m.id) + (SELECT COUNT(*) FROM gold_bill_media bm WHERE bm.media_id=m.id) + (SELECT COUNT(*) FROM custom_orders o WHERE o.image_media_id=m.id OR o.video_media_id=m.id) + (SELECT COUNT(*) FROM gold_bills b WHERE json_extract(b.bill_json,'$.businessLogoMediaId')=m.id) + (SELECT COUNT(*) FROM settings s WHERE s.key='profile' AND (json_extract(s.value_json,'$.brandLogoMediaId')=m.id OR json_extract(s.value_json,'$.brandLogoDarkMediaId')=m.id OR json_extract(s.value_json,'$.brandFaviconMediaId')=m.id OR json_extract(s.value_json,'$.brandOgImageMediaId')=m.id)) AS reference_count "+
        "FROM media m WHERE m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 200"
      ));
      return json({ media: data.map(item => ({ ...item, url: `/api/media/${item.id}`, thumbnailUrl:item.thumbnail_object_key?`/api/media/${item.id}/thumbnail`:"" })) });
    }
    if (path.startsWith("admin/media/") && path.endsWith("/metadata") && method === "PATCH") {
      const id=decodeURIComponent(path.slice("admin/media/".length,-"/metadata".length));
      const media=await env.DB.prepare("SELECT id,visibility FROM media WHERE id=? AND deleted_at IS NULL").bind(id).first();
      if(!media)return fail("Media file not found.",404,"NOT_FOUND");
      const data=await readJson(request,4_000);
      const fileName=safeFileName(text(data.fileName,100));
      const visibility=text(data.visibility,10);
      if(!fileName || fileName==="upload") return jsonBodyError("Enter a valid media file name.");
      if(!["public","private"].includes(visibility)) return jsonBodyError("Choose public or private visibility.");
      if(visibility!==media.visibility && await mediaReferenceCount(env,id)>0) {
        return fail("Visibility cannot change while this file is referenced by a catalogue item, gallery, profile, customer story or bill. Remove the references first.",409,"MEDIA_IN_USE");
      }
      await env.DB.prepare("UPDATE media SET file_name=?,visibility=? WHERE id=?").bind(fileName,visibility,id).run();
      return json({ok:true,fileName,visibility,warning:media.visibility==="public"&&visibility==="private"?"Previously cached or downloaded public copies cannot be recalled.":""});
    }
    if (path === "admin/media/trash" && method === "GET") {
      const data = await listMediaTrash(env);
      return json({ media: data.map(item => ({ ...item, url: `/api/media/${item.id}` })) });
    }
    if (path === "admin/media/trash/empty" && method === "POST") {
      if (!env.MEDIA) return fail("R2 storage is not configured.",503,"MEDIA_NOT_CONFIGURED");
      let deleted = 0;
      // Process bounded batches so Empty Trash works even when the library has
      // more than one page of historical items.
      while (true) {
        const batch = await listMediaTrash(env);
        if (!batch.length) break;
        for (const item of batch) {
          await permanentlyDeleteMedia(env,item.id);
          deleted += 1;
        }
      }
      return json({ok:true,deleted});
    }
    if (path.startsWith("admin/media/") && path.endsWith("/restore") && method === "POST") {
      if (!env.MEDIA) return fail("R2 storage is not configured.",503,"MEDIA_NOT_CONFIGURED");
      const id=decodeURIComponent(path.slice("admin/media/".length,-"/restore".length));
      try {
        const restored=await restoreMedia(env,id);
        return restored?json({ok:true}):fail("Trashed media item not found.",404,"NOT_FOUND");
      } catch(error) { return fail(error.message,409,"MEDIA_RESTORE_FAILED"); }
    }
    if (path.startsWith("admin/media/") && path.endsWith("/permanent") && method === "DELETE") {
      if (!env.MEDIA) return fail("R2 storage is not configured.",503,"MEDIA_NOT_CONFIGURED");
      const id=decodeURIComponent(path.slice("admin/media/".length,-"/permanent".length));
      try {
        const deleted=await permanentlyDeleteMedia(env,id);
        return deleted?json({ok:true}):fail("Trashed media item not found.",404,"NOT_FOUND");
      } catch(error) { return fail(error.message,409,"MEDIA_PURGE_FAILED"); }
    }
    if (path === "admin/gallery" && method === "GET") {
      const data = await rows(env.DB.prepare("SELECT g.*,m.file_name,m.content_type,m.id AS media_id FROM gallery_items g JOIN media m ON m.id=g.media_id AND m.deleted_at IS NULL ORDER BY g.sort_order,g.created_at DESC"));
      return json({ gallery: data.map(item => ({id:item.id,mediaId:item.media_id,title:item.title,caption:item.caption,sortOrder:item.sort_order,published:Boolean(item.published),fileName:item.file_name,contentType:item.content_type,url:`/api/media/${item.media_id}`})) });
    }
    if (path === "admin/gallery" && method === "POST") {
      const data = await readJson(request,8_000);
      const mediaId = validateText(data.mediaId,80,"Media file",true);
      const media = await env.DB.prepare("SELECT id FROM media WHERE id=? AND visibility='public' AND deleted_at IS NULL").bind(mediaId).first();
      if (!media) return jsonBodyError("Choose a public file from the media library.");
      const id = newId("gal"), now = nowIso();
      await env.DB.prepare("INSERT INTO gallery_items(id,media_id,title,caption,sort_order,published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
        .bind(id,mediaId,text(data.title,120),text(data.caption,500),Number(data.sortOrder)||0,data.published===false?0:1,now,now).run();
      return json({ok:true,id},201);
    }
    if (path.startsWith("admin/gallery/") && method === "PUT") {
      const id = decodeURIComponent(path.split("/")[2] || ""), data = await readJson(request,8_000);
      const mediaId = validateText(data.mediaId,80,"Media file",true);
      const media = await env.DB.prepare("SELECT id FROM media WHERE id=? AND visibility='public'").bind(mediaId).first();
      if (!media) return jsonBodyError("Choose a public file from the media library.");
      await env.DB.prepare("UPDATE gallery_items SET media_id=?,title=?,caption=?,sort_order=?,published=?,updated_at=? WHERE id=?")
        .bind(mediaId,text(data.title,120),text(data.caption,500),Number(data.sortOrder)||0,data.published===false?0:1,nowIso(),id).run();
      return json({ok:true});
    }
    if (path.startsWith("admin/gallery/") && method === "DELETE") {
      await env.DB.prepare("DELETE FROM gallery_items WHERE id=?").bind(decodeURIComponent(path.split("/")[2] || "")).run();
      return json({ok:true});
    }
    if (path === "admin/media" && method === "POST") {
      if (!env.MEDIA) return fail("Media uploads are unavailable until the Cloudflare R2 MEDIA binding is configured.", 503, "MEDIA_NOT_CONFIGURED");
      const parsed = await parseUpload(request, 24 * 1024 * 1024);
      if (!parsed.files.length) return jsonBodyError("Choose at least one file to upload.");
      if (parsed.files.length > 8) return jsonBodyError("Upload up to eight files at a time.");
      const stored = [];
      for (let index=0;index<parsed.files.length;index++) stored.push(await storeMedia(env,parsed.files[index],"public",parsed.thumbnailByIndex.get(index)||null));
      return json({ ok: true, media: stored },201);
    }
    if (path.startsWith("admin/media/") && method === "DELETE") {
      const id=decodeURIComponent(path.slice("admin/media/".length));
      try {
        const moved=await moveMediaToTrash(env,id);
        return moved?json({ok:true,trashed:true}):fail("Media file not found.",404,"NOT_FOUND");
      } catch(error) { return fail(error.message,409,"MEDIA_IN_USE"); }
    }

    if (path === "admin/reviews" && method === "GET") {
      const clicks = await env.DB.prepare("SELECT COUNT(*) AS n FROM page_events WHERE event_type='google_review_click'").first();
      const required = ["GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN","GOOGLE_ACCOUNT_ID","GOOGLE_LOCATION_ID"];
      const configured = required.every(key => Boolean(env[key]));
      let connected = false;
      let connectionNote = configured
        ? "Google Business Profile credentials are configured. Use Sync now to verify the connection and refresh reviews."
        : "Connect a verified Google Business Profile, obtain API access and owner OAuth consent, then add the five GOOGLE_* secrets listed in the README. Google does not provide reviewer phone numbers or private contact details.";
      let averageRating = null;
      let totalReviewCount = null;
      let importedCount = null;
      let syncedAt = "";
      if (url.searchParams.get("sync") === "true") {
        if (!configured) {
          connectionNote = "Google review sync is not configured. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_ACCOUNT_ID and GOOGLE_LOCATION_ID after API approval and owner authorisation.";
        } else {
          try {
            const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
              method: "POST",
              headers: { "content-type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams({
                client_id: env.GOOGLE_CLIENT_ID,
                client_secret: env.GOOGLE_CLIENT_SECRET,
                refresh_token: env.GOOGLE_REFRESH_TOKEN,
                grant_type: "refresh_token"
              })
            });
            const tokenData = await tokenResponse.json().catch(() => ({}));
            if (!tokenResponse.ok || !tokenData.access_token) {
              connectionNote = "Google OAuth token refresh failed. Check the Cloudflare Google OAuth secrets and re-authorise the owner account if needed.";
            } else {
              const parent = "accounts/" + encodeURIComponent(env.GOOGLE_ACCOUNT_ID) + "/locations/" + encodeURIComponent(env.GOOGLE_LOCATION_ID);
              let pageToken = "";
              let imported = 0;
              let pages = 0;
              do {
                const reviewsUrl = new URL("https://mybusiness.googleapis.com/v4/" + parent + "/reviews");
                reviewsUrl.searchParams.set("pageSize", "50");
                reviewsUrl.searchParams.set("orderBy", "updateTime desc");
                if (pageToken) reviewsUrl.searchParams.set("pageToken", pageToken);
                const reviewResponse = await fetch(reviewsUrl, { headers: { Authorization: "Bearer " + tokenData.access_token } });
                const reviewData = await reviewResponse.json().catch(() => ({}));
                if (!reviewResponse.ok) {
                  connectionNote = reviewResponse.status === 403 || reviewResponse.status === 404
                    ? "Google could not return reviews for this location. Confirm the location is verified, API access is approved, and the account/location IDs are correct."
                    : "Google Business Profile review retrieval failed. Check API access and OAuth permissions, then try again.";
                  break;
                }
                if (pages === 0) {
                  averageRating = reviewData.averageRating ?? null;
                  totalReviewCount = Number(reviewData.totalReviewCount || 0);
                }
                const stamp = nowIso();
                const ratingMap = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
                for (const review of (reviewData.reviews || [])) {
                  const reviewId = String(review.reviewId || review.name || "");
                  if (!reviewId) continue;
                  const reviewer = review.reviewer || {};
                  await env.DB.prepare(
                    "INSERT INTO google_reviews(review_id,reviewer_name,reviewer_photo_url,rating,comment,created_at,updated_at,reply,media_json,synced_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(review_id) DO UPDATE SET reviewer_name=excluded.reviewer_name,reviewer_photo_url=excluded.reviewer_photo_url,rating=excluded.rating,comment=excluded.comment,created_at=excluded.created_at,updated_at=excluded.updated_at,reply=excluded.reply,media_json=excluded.media_json,synced_at=excluded.synced_at"
                  ).bind(
                    reviewId,
                    reviewer.isAnonymous ? "Anonymous Google user" : (reviewer.displayName || "Google reviewer"),
                    reviewer.isAnonymous ? "" : (reviewer.profilePhotoUrl || ""),
                    ratingMap[review.starRating] || 0,
                    String(review.comment || "").slice(0, 5000),
                    review.createTime || "",
                    review.updateTime || "",
                    String(review.reviewReply?.comment || "").slice(0, 5000),
                    JSON.stringify(review.reviewMediaItems || []),
                    stamp
                  ).run();
                  imported += 1;
                }
                pages += 1;
                pageToken = reviewData.nextPageToken || "";
              } while (pageToken && pages < 4);
              importedCount = imported;
              if (pages > 0 && !pageToken) {
                connected = true;
                syncedAt = nowIso();
                connectionNote = "Google reviews synced from the connected, verified location. Anonymous reviewers stay anonymous.";
              } else if (pages > 0 && pageToken && pages >= 4) {
                connected = true;
                syncedAt = nowIso();
                connectionNote = "The first 200 Google reviews were synced. Run Sync again to retrieve the next page set.";
              }
            }
          } catch (error) {
            connectionNote = "Google review sync could not complete. Check API approval, verified location and OAuth configuration.";
            console.error("Sri Hash Google review sync error:", String(error?.message || "unknown"));
          }
        }
      }
      const reviews = await rows(env.DB.prepare("SELECT * FROM google_reviews ORDER BY created_at DESC LIMIT 200"));
      const latestSync = await env.DB.prepare("SELECT MAX(synced_at) AS synced_at FROM google_reviews").first();
      return json({
        reviews,
        reviewLinkClicks: Number(clicks?.n || 0),
        connected,
        configured,
        averageRating,
        totalReviewCount,
        importedCount,
        syncedAt: syncedAt || latestSync?.synced_at || "",
        connectionNote
      });
    }
    if (path === "admin/gold-bill-photo" && method === "POST") {
      if (!env.MEDIA) return fail("Bill-photo uploads are unavailable until the Cloudflare R2 MEDIA binding is configured.", 503, "MEDIA_NOT_CONFIGURED");
      const parsed = await parseUpload(request, 52 * 1024 * 1024);
      if (!parsed.files.length) return jsonBodyError("Choose at least one jewellery photo.");
      if (parsed.files.length > 6) return jsonBodyError("A bill can contain up to six item photos.");
      const stored = [];
      for (let index=0;index<parsed.files.length;index++) {
        const file=parsed.files[index];
        if (!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)) return jsonBodyError("Gold bill photos must be JPG, PNG, WEBP or AVIF images.");
        stored.push(await storeMedia(env, file, "private", parsed.thumbnailByIndex.get(index)||null));
      }
      return json({ok:true, media:stored.map(media=>({mediaId:media.id,fileName:media.fileName,url:media.url,thumbnailUrl:media.thumbnailUrl}))}, 201);
    }

    if (path === "admin/gold-bills" && method === "GET") {
      const bills = await rows(env.DB.prepare(
        "SELECT b.id,b.bill_number,b.bill_type,b.document_kind,b.status,b.customer_name,b.customer_phone,b.item_name,b.metal_type,b.net_gold_weight,b.purity_label,b.grand_total,b.created_at,COALESCE((SELECT SUM(p.amount) FROM gold_bill_payments p WHERE p.bill_id=b.id),0) AS total_paid FROM gold_bills b ORDER BY b.created_at DESC LIMIT 200"
      ));
      return json({bills});
    }
    if (path === "admin/gold-bills" && method === "POST") {
      const input = await readJson(request, 20_000);
      const profile = await getProfile(env.DB);
      const calculated = calculateGoldBill(input, profile);
      const billType = calculated.gstEnabled ? "tax_invoice" : "estimate";
      const series = calculated.gstEnabled ? "INV" : calculated.documentKind==="customer_bill" ? "BILL" : "EST";
      const fy = financialYearInfo();
      const sequence = await env.DB.prepare(
        "INSERT INTO bill_sequences(series,financial_year,last_number) VALUES(?,?,1) ON CONFLICT(series,financial_year) DO UPDATE SET last_number=last_number+1 RETURNING last_number"
      ).bind(series, fy.label).first();
      const nextNumber = Number(sequence?.last_number || 0);
      if (!nextNumber || nextNumber > 99999) throw new Error("The financial-year bill series reached its five-digit limit. Contact the system administrator.");
      const billNumber = series + "/" + fy.label + "/" + String(nextNumber).padStart(5,"0");
      const billId = newId("bill");
      const requestedImageIds = Array.isArray(input.imageMediaIds) ? input.imageMediaIds.slice(0, 6).map(id => text(id, 80)).filter(Boolean) : [];
      if (input.imageMediaIds && (!Array.isArray(input.imageMediaIds) || input.imageMediaIds.length > 6)) return jsonBodyError("A bill can contain up to six item photos.");
      const imageMediaIds = [...new Set([...(calculated.imageMediaId ? [calculated.imageMediaId] : []), ...requestedImageIds])].slice(0, 6);
      if (imageMediaIds.length) {
        const placeholders = imageMediaIds.map(() => "?").join(",");
        const photos = await rows(env.DB.prepare("SELECT id FROM media WHERE visibility='private' AND deleted_at IS NULL AND id IN ("+placeholders+")").bind(...imageMediaIds));
        if (photos.length !== imageMediaIds.length) return jsonBodyError("One or more bill photos are missing or are not private active owner uploads.");
      }
      const created = nowIso();
      const paymentEntries = [
        {method:"cash",amount:calculated.cashPaid,reference:"",note:calculated.paymentNote||""},
        {method:"upi",amount:calculated.upiPaid,reference:calculated.upiReference||"",note:calculated.paymentNote||""},
        {method:"other",amount:calculated.otherPaid,reference:"",note:calculated.paymentNote||""}
      ].filter(item=>Number(item.amount)>0).map(item=>({...item,id:newId("pay"),billId,receivedAt:created,createdAt:created}));
      const snapshot = {
        ...calculated,
        id: billId,
        billNumber,
        billType,
        documentKind:calculated.documentKind,
        status:"issued",
        businessName:calculated.gstEnabled?profile.registeredBusinessName:profile.businessName,
        businessBrandSubtitle:profile.brandSubtitle||"JEWELLERS",
        businessBrandPrimaryColor:profile.brandPrimaryColor||"#233b32",
        businessBrandAccentColor:profile.brandAccentColor||"#b79a62",
        businessLogoMediaId:profile.brandLogoMediaId||null,
        businessLogoUrl:profile.brandLogoMediaId?"/api/media/"+encodeURIComponent(profile.brandLogoMediaId):"",
        businessAddress:calculated.gstEnabled?profile.registeredAddress:profile.address,
        businessPhone:profile.primaryPhone,
        businessEmail:profile.email,
        businessGSTIN:calculated.gstEnabled?profile.gstin:"",
        businessState:calculated.gstEnabled?profile.businessState:"",
        businessStateCode:calculated.gstEnabled?profile.businessStateCode:"",
        imageMediaId:imageMediaIds[0]||null,
        templateId:/^[a-z]{3,16}$/.test(String(input.billTemplate||"classic"))?String(input.billTemplate||"classic"):"classic",
        imageMediaIds,
        imageUrls:imageMediaIds.map(id=>"/api/media/"+id),
        imageUrl:imageMediaIds[0]?"/api/media/"+imageMediaIds[0]:"",
        payments:paymentEntries,
        createdAt:created,
        disclaimer:calculated.gstEnabled
          ?"Tax invoice data prepared from the business registration details configured by the owner. Confirm applicable HSN, invoice particulars and tax treatment with the business tax adviser before issue."
          :calculated.documentKind==="customer_bill"
            ?"CUSTOMER BILL. Verify item description, measured weight, purity, rate, charges and payments with the customer. This document is not a hallmark certificate or assay report."
            :"NON-TAX "+calculated.metalLabel.toUpperCase()+" VALUATION ESTIMATE. This is not a GST tax invoice, assay report or hallmark certificate. Actual weight, purity, market rate, making, wastage, stones, availability and final charges must be verified before sale."
      };
      const statements = [
        env.DB.prepare(
          "INSERT INTO gold_bills(id,bill_number,bill_type,document_kind,status,customer_name,customer_phone,item_name,metal_type,net_gold_weight,purity_label,fineness_ppt,rate_basis,rate_per_gram,base_gold_value,taxable_value,gst_amount,grand_total,image_media_id,bill_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(
          billId,billNumber,billType,calculated.documentKind,"issued",calculated.customerName,calculated.customerPhone,
          calculated.itemName,calculated.metalType,calculated.netMetalWeight,calculated.purityLabel,calculated.finenessPpt,calculated.rateBasis,
          calculated.ratePerGram,calculated.baseGoldValue,calculated.taxableValue,calculated.gstAmount,calculated.grandTotal,
          imageMediaIds[0]||null,JSON.stringify(snapshot),created
        )
      ];
      for(let index=0;index<imageMediaIds.length;index++){
        statements.push(env.DB.prepare("INSERT INTO gold_bill_media(bill_id,media_id,sort_order) VALUES(?,?,?)").bind(billId,imageMediaIds[index],index));
      }
      for(const payment of paymentEntries){
        statements.push(env.DB.prepare(
          "INSERT INTO gold_bill_payments(id,bill_id,method,amount,reference,note,received_at,created_at) VALUES(?,?,?,?,?,?,?,?)"
        ).bind(payment.id,billId,payment.method,payment.amount,payment.reference,payment.note,payment.receivedAt,payment.createdAt));
      }
      await env.DB.batch(statements);
      return json({ok:true,bill:snapshot},201);
    }
    if (path.startsWith("admin/gold-bills/") && path.endsWith("/payments") && method === "POST") {
      const id=decodeURIComponent(path.split("/")[2]||"");
      const input=await readJson(request,4_000);
      const methodName=text(input.method,24).toLowerCase();
      if(!["cash","upi","bank_transfer","card","other"].includes(methodName))return jsonBodyError("Choose cash, UPI, bank transfer, card or other as the payment method.");
      const amount=Number(input.amount);
      if(!Number.isFinite(amount)||amount<=0||amount>100000000)return jsonBodyError("Enter a payment amount greater than zero.");
      const record=await env.DB.prepare("SELECT id,status,bill_json FROM gold_bills WHERE id=?").bind(id).first();
      if(!record)return fail("Gold bill not found.",404,"NOT_FOUND");
      if(record.status!=="issued")return fail("Payments cannot be added to a void bill.",409,"BILL_VOID");
      const created=nowIso(),paymentId=newId("pay"),reference=text(input.reference,100),note=text(input.note,300);
      const result=await env.DB.prepare(
        "INSERT INTO gold_bill_payments(id,bill_id,method,amount,reference,note,received_at,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM gold_bills b WHERE b.id=? AND b.status='issued' AND ? <= b.grand_total-COALESCE((SELECT SUM(p.amount) FROM gold_bill_payments p WHERE p.bill_id=b.id),0))"
      ).bind(paymentId,id,methodName,amount,reference,note,created,created,id,amount).run();
      if(!result.meta?.changes) {
        const latest=await env.DB.prepare("SELECT grand_total,status FROM gold_bills WHERE id=?").bind(id).first();
        if(!latest)return fail("Gold bill not found.",404,"NOT_FOUND");
        if(latest.status!=="issued")return fail("Payments cannot be added to a void bill.",409,"BILL_VOID");
        const total=await env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM gold_bill_payments WHERE bill_id=?").bind(id).first();
        const balance=Math.max(0,Number(latest.grand_total)-Number(total?.n||0));
        return jsonBodyError("Payment cannot exceed the outstanding balance of "+balance.toFixed(2)+".");
      }
      return json({ok:true,payment:{id:paymentId,method:methodName,amount,reference,note,received_at:created}});
    }
    if (path.startsWith("admin/gold-bills/") && method === "GET") {
      const id=decodeURIComponent(path.split("/")[2]||"");
      const record=await env.DB.prepare("SELECT bill_json FROM gold_bills WHERE id=?").bind(id).first();
      if(!record)return fail("Gold bill not found.",404,"NOT_FOUND");
      return json({bill:await getBillWithPayments(env,record)});
    }
    if (path.startsWith("admin/gold-bills/") && method === "PATCH") {
      const id=decodeURIComponent(path.split("/")[2]||"");
      const input=await readJson(request,2_000);
      if(text(input.status,20)!=="void")return jsonBodyError("Issued bills are retained. Only the VOID status is supported.");
      const result=await env.DB.prepare("UPDATE gold_bills SET status='void' WHERE id=? AND status='issued'").bind(id).run();
      if(!result.meta?.changes)return fail("Bill not found or already void.",404,"NOT_FOUND");
      const record=await env.DB.prepare("SELECT bill_json FROM gold_bills WHERE id=?").bind(id).first();
      if(record){
        const snapshot=JSON.parse(record.bill_json);
        snapshot.status="void";
        await env.DB.prepare("UPDATE gold_bills SET bill_json=? WHERE id=?").bind(JSON.stringify(snapshot),id).run();
      }
      return json({ok:true});
    }
      }

  return fail("API route not found.", 404, "NOT_FOUND");
}

export async function onRequest(context) {
  try {
    return await handleRequest(context);
  } catch (error) {
    const message = String(error?.message || "Unexpected server error.");
    if (error?.status === 400) return fail(message, 400, error.code || "BAD_REQUEST");
    if (message.includes("Request is too large") || message.includes("upload is too large")) return fail(message,413,"PAYLOAD_TOO_LARGE");
    if (message.includes("UNIQUE constraint")) return fail("A record with those details already exists.",409,"CONFLICT");
    // Do not return SQL, credentials, or provider internals to the browser.
    console.error("Sri Hash API error:", message);
    return fail("The request could not be completed. Please try again.",500,"SERVER_ERROR");
  }
}
