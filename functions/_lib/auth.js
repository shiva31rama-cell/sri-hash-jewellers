import { json, nowIso, safeEqual } from "./http.js";

const COOKIE = "shj_admin_session";
const SESSION_SECONDS = 60 * 60 * 12;

function b64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function unb64(value) {
  const normal = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normal + "=".repeat((4 - normal.length % 4) % 4));
  return Uint8Array.from(binary, ch => ch.charCodeAt(0));
}

async function hmac(value, secret) {
  if (!secret) throw new Error("SESSION_SECRET is not configured.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

// Cloudflare Workers production currently rejects PBKDF2 above 100,000 iterations.
// Keep this cap explicit: local workerd tests may not enforce the production limit.
const PASSWORD_ITERATIONS = 100_000;

export async function hashPassword(password, saltValue, pepper) {
  if (typeof pepper !== "string" || pepper.length < 32) {
    throw new Error("PASSWORD_PEPPER is not configured or is too short.");
  }
  const salt = saltValue ? unb64(saltValue) : crypto.getRandomValues(new Uint8Array(16));

  // Pre-hash with a separately stored Worker secret so a D1-only leak is insufficient
  // to validate guesses against these password hashes.
  const pepperKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const pepperedPassword = await crypto.subtle.sign(
    "HMAC",
    pepperKey,
    new TextEncoder().encode(password)
  );
  const key = await crypto.subtle.importKey("raw", pepperedPassword, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PASSWORD_ITERATIONS, hash: "SHA-256" },
    key,
    256
  );
  return { salt: b64(salt), hash: b64(new Uint8Array(bits)) };
}

export async function verifyPassword(password, salt, expectedHash, pepper) {
  const derived = await hashPassword(password, salt, pepper);
  return safeEqual(derived.hash, expectedHash);
}

export async function createSession(adminId, secret) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = b64(new TextEncoder().encode(`${adminId}|${expires}`));
  const signature = await hmac(payload, secret);
  return {
    cookie: `${COOKIE}=${payload}.${signature}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`,
    expiresAt: new Date(expires * 1000).toISOString(),
  };
}

export async function readSession(request, secret) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const token = cookieHeader.split(";").map(part => part.trim()).find(part => part.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = await hmac(payload, secret);
  if (!safeEqual(signature, expected)) return null;
  let decoded;
  try {
    decoded = new TextDecoder().decode(unb64(payload));
  } catch {
    return null;
  }
  const [adminId, expiryText] = decoded.split("|");
  const expiry = Number(expiryText);
  if (!adminId || !Number.isFinite(expiry) || expiry <= Math.floor(Date.now() / 1000)) return null;
  return { adminId, expiry };
}

export async function requireAdmin(request, env) {
  let session;
  try {
    session = await readSession(request, env.SESSION_SECRET);
  } catch {
    return { response: json({ error: { code: "AUTH_CONFIG", message: "Admin authentication is not configured." } }, 503) };
  }
  if (!session) return { response: json({ error: { code: "UNAUTHENTICATED", message: "Please sign in to continue." } }, 401) };
  const admin = await env.DB.prepare("SELECT id, email, active FROM admins WHERE id = ? LIMIT 1").bind(session.adminId).first();
  if (!admin || !admin.active) return { response: json({ error: { code: "UNAUTHENTICATED", message: "This admin account is inactive." } }, 401, { "set-cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` }) };
  return { admin };
}

export function clearSessionCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}
