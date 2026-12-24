const METAL_API_SYMBOLS = Object.freeze({
  gold: "XAU",
  silver: "XAG",
  platinum: "XPT",
  palladium: "XPD"
});

export function normalizeGoldApiQuote(metal, payload) {
  const symbol = METAL_API_SYMBOLS[metal];
  if (!symbol) throw new Error("Unsupported market metal.");
  if (!payload || typeof payload !== "object") throw new Error("The provider response is not a JSON object.");
  if (payload.symbol !== symbol) throw new Error("The provider returned the wrong metal symbol.");
  if (String(payload.currency || "").toUpperCase() !== "INR") throw new Error("The provider did not return the requested INR currency.");
  if (typeof payload.updatedAt !== "string" || !Number.isFinite(Date.parse(payload.updatedAt))) {
    throw new Error("The provider timestamp is missing or invalid.");
  }
  const pricePerGram = Number(payload.gram);
  if (!Number.isFinite(pricePerGram) || pricePerGram <= 0 || pricePerGram > 100000000) {
    throw new Error("The provider returned an invalid per-gram metal price.");
  }
  if (metal === "gold" && Number(payload.karat) !== 24) {
    throw new Error("The provider did not return the requested 24K gold reference.");
  }
  if (typeof payload.unit !== "string" || !payload.unit) throw new Error("The provider unit is missing.");
  return { metal, symbol, pricePerGram, sourceTimestamp: payload.updatedAt };
}

export const MARKET_METALS = Object.freeze(Object.keys(METAL_API_SYMBOLS));

export function isFreshMarketQuote(value, now = Date.now(), maxAgeMs = 30 * 60 * 1000) {
  const timestamp = Date.parse(value || "");
  if (!Number.isFinite(timestamp)) return false;
  const age = now - timestamp;
  return age >= -2 * 60 * 1000 && age <= maxAgeMs;
}

export function marketRefreshRetryAfterSeconds(
  lastAttemptAt,
  now = Date.now(),
  cooldownMs = 10 * 60 * 1000
) {
  const timestamp = Date.parse(lastAttemptAt || "");
  if (!Number.isFinite(timestamp) || !Number.isFinite(now) || cooldownMs <= 0) return 0;
  const remainingMs = timestamp + cooldownMs - now;
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}
