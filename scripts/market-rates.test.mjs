import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGoldApiQuote, MARKET_METALS, isFreshMarketQuote, marketRefreshRetryAfterSeconds } from "../functions/_lib/market-rates.mjs";

const timestamp = "2026-12-24T10:00:00+00:00";

test("all four precious metals are part of the provider snapshot", () => {
  assert.deepEqual(MARKET_METALS, ["gold","silver","platinum","palladium"]);
});

test("normalizes a 24K gold response to INR per gram", () => {
  const quote = normalizeGoldApiQuote("gold", {
    symbol:"XAU",name:"Gold",currency:"INR",unit:"oz",
    price:333205.88,gram:10712.8099,karat:24,updatedAt:timestamp
  });
  assert.equal(quote.metal,"gold");
  assert.equal(quote.pricePerGram,10712.8099);
  assert.equal(quote.sourceTimestamp,timestamp);
});

test("normalizes silver, platinum and palladium using the provider gram field", () => {
  const symbols={silver:"XAG",platinum:"XPT",palladium:"XPD"};
  for(const metal of Object.keys(symbols)){
    const quote=normalizeGoldApiQuote(metal,{
      symbol:symbols[metal],name:metal,currency:"INR",unit:"oz",
      price:3000,gram:96.46,updatedAt:timestamp
    });
    assert.equal(quote.metal,metal);
    assert.equal(quote.symbol,symbols[metal]);
    assert.equal(quote.pricePerGram,96.46);
  }
});

test("rejects a quote for the wrong metal", () => {
  assert.throws(()=>normalizeGoldApiQuote("silver",{
    symbol:"XAU",currency:"INR",unit:"oz",gram:100,updatedAt:timestamp
  }),/wrong metal symbol/i);
});

test("rejects wrong currency, missing timestamp and invalid gram value", () => {
  const base={symbol:"XAG",currency:"INR",unit:"oz",gram:100,updatedAt:timestamp};
  assert.throws(()=>normalizeGoldApiQuote("silver",{...base,currency:"USD"}),/INR currency/i);
  assert.throws(()=>normalizeGoldApiQuote("silver",{...base,updatedAt:"not-a-date"}),/timestamp/i);
  assert.throws(()=>normalizeGoldApiQuote("silver",{...base,gram:0}),/invalid per-gram/i);
});

test("gold endpoint must return 24K, not an accidental karat quote", () => {
  assert.throws(()=>normalizeGoldApiQuote("gold",{
    symbol:"XAU",currency:"INR",unit:"oz",gram:9000,karat:22,updatedAt:timestamp
  }),/24K gold reference/i);
});

test("a market quote is fresh for 30 minutes and allows small clock skew", () => {
  const now = Date.parse("2026-12-24T10:30:00Z");
  assert.equal(isFreshMarketQuote("2026-12-24T10:10:00Z",now),true);
  assert.equal(isFreshMarketQuote("2026-12-24T10:29:00Z",now),true);
  assert.equal(isFreshMarketQuote("2026-12-24T09:59:00Z",now),false);
  assert.equal(isFreshMarketQuote("2026-12-24T10:32:00Z",now),true);
  assert.equal(isFreshMarketQuote("2026-12-24T10:33:00Z",now),false);
  assert.equal(isFreshMarketQuote("not-a-time",now),false);
});

test("the refresh cooldown applies to every attempt and reports Retry-After seconds", () => {
  const now = Date.parse("2026-12-24T10:10:00Z");
  assert.equal(marketRefreshRetryAfterSeconds("2026-12-24T10:00:00Z",now),0);
  assert.equal(marketRefreshRetryAfterSeconds("2026-12-24T10:00:01Z",now),1);
  assert.equal(marketRefreshRetryAfterSeconds("2026-12-24T10:05:00Z",now),300);
  assert.equal(marketRefreshRetryAfterSeconds("2026-12-24T10:10:00Z",now),600);
  assert.equal(marketRefreshRetryAfterSeconds("",now),0);
  assert.equal(marketRefreshRetryAfterSeconds("invalid",now),0);
});
