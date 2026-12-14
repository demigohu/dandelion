// Run: node --test lib/risk.test.ts (Node 24 strips the types)
import assert from "node:assert/strict";
import { test } from "node:test";
import { apply, holdings, limit, totals } from "./risk.ts";
import type { Market } from "./market.ts";
import type { Profile, Reserve } from "./chain.ts";

const reserve = (o: Partial<Reserve["config"]["params"]>, cash = "1000000000000"): Reserve => ({
  config: {
    asset: { native: { denom: "x" } },
    decimals: 6,
    status: "active",
    params: {
      borrow_enabled: true, max_ltv: "0.75", liquidation_threshold: "0.82", liquidation_bonus: "0.045",
      supply_cap: null, borrow_cap: null, debt_ceiling_usd: null, borrowable_in_isolation: true, reserve_factor: "0.1",
      rate_model: { base: "0", slope1: "0.04", slope2: "0.6", optimal_utilization: "0.9" }, ...o,
    },
  },
  state: { liquidity_rate: "0", borrow_rate: "0", cash, isolation_debt_usd: "0", total_deficit_covered: "0", total_deficit_socialized: "0" },
  total_supplied: "0", total_borrowed: "0", treasury_balance: "0", utilization: "0",
});
const market = (symbol: string, decimals: number, price: number, o = {}): Market => ({
  asset: { key: symbol, symbol, decimals, info: { native: { denom: symbol } } },
  reserve: reserve(o),
  price,
  priceUpdatedAt: 0,
});

const usd = market("testUSD", 6, 1);
const mec = market("MEC", 8, 0.1, { borrow_enabled: false, max_ltv: "0.5", liquidation_threshold: "0.6", debt_ceiling_usd: "50000", borrowable_in_isolation: false });
const btc = market("testBTC", 8, 90000, { max_ltv: "0.7", liquidation_threshold: "0.78", borrowable_in_isolation: false });
const bloom: Profile = {
  did: "1", active: true, kyc_level: 2, tier: "bloom", ltv_multiplier: "0.8",
  roots: { score: 0, ever_liquidated: false, lockout_until: 0, cycle: null },
};
const empty = holdings([usd, mec, btc], null);
const ctx = { wallet: 10n ** 12n, profile: bloom };

test("first MEC supply turns on as isolated collateral", () => {
  const hs = apply(empty, "supply", mec, 1000n * 10n ** 8n); // 1,000 MEC = 100 USD
  const t = totals(hs, 0.8);
  assert.equal(t.isolated?.asset.key, "MEC");
  assert.ok(Math.abs(t.borrowCapUsd - 40) < 1e-9); // 100 × 0.5 × 0.8
});

test("MEC collateral borrows testUSD up to the tier LTV, and never testBTC", () => {
  const hs = apply(empty, "supply", mec, 1000n * 10n ** 8n);
  const l = limit("borrow", usd, hs, ctx);
  assert.ok("max" in l && l.why === "your borrow limit");
  assert.ok("max" in l && l.max === 39_800_000n); // 40 USD × 0.995
  assert.ok("blocked" in limit("borrow", btc, hs, ctx));
});

test("large collateral borrows large: the tier's share of LTV, with no dollar cap per identity", () => {
  const hs = apply(empty, "supply", btc, 10n ** 8n); // 1 BTC = 90,000 USD
  const l = limit("borrow", usd, hs, ctx);
  // 90,000 x 70% x 0.8 (Bloom) = 50,400 USD, less the 0.5% preview margin.
  assert.ok("max" in l && l.why === "your borrow limit" && l.max === 50_148_000_000n);
});

test("no ME ID cannot borrow but can supply", () => {
  const hs = apply(empty, "supply", btc, 10n ** 8n);
  const seed = { ...ctx, profile: { ...bloom, did: null, active: false, tier: "seed" as const, ltv_multiplier: "0" } };
  assert.deepEqual(limit("borrow", usd, hs, seed), { blocked: "You need an active ME ID to borrow. Get one in ME Pass." });
  assert.ok("max" in limit("supply", usd, hs, seed));
});

test("withdraw keeps the collateral the debt needs", () => {
  let hs = apply(empty, "supply", btc, 10n ** 8n);
  hs = apply(hs, "borrow", usd, 31_500n * 10n ** 6n); // half of the 63,000 USD withdraw capacity
  const l = limit("withdraw", btc, hs, ctx);
  assert.ok("max" in l && l.why === "the collateral your debt still needs");
  const t = totals(apply(hs, "withdraw", btc, (l as { max: bigint }).max), 0.8);
  assert.ok(t.debtUsd <= t.withdrawCapUsd);
});

test("a re-fetched market object still matches its holding", () => {
  const hs = apply(empty, "supply", mec, 1000n * 10n ** 8n);
  const fresh = { ...usd, reserve: { ...usd.reserve } };
  const t = totals(apply(hs, "borrow", fresh, 10n * 10n ** 6n), 0.8);
  assert.ok(Math.abs(t.debtUsd - 10) < 1e-9);
});

test("a held asset without a price blocks borrowing and debt-backed withdrawals, not supply or repay", () => {
  const paused = { ...mec, price: null };
  let hs = apply(holdings([usd, paused, btc], null), "supply", paused, 1000n * 10n ** 8n);
  hs = apply(hs, "borrow", usd, 10n * 10n ** 6n);
  assert.deepEqual(totals(hs, 0.8).unpriced.map((m) => m.asset.key), ["MEC"]);
  assert.match((limit("borrow", usd, hs, ctx) as { blocked: string }).blocked, /no current price for MEC/);
  assert.ok("blocked" in limit("withdraw", paused, hs, ctx));
  assert.ok("max" in limit("supply", usd, hs, ctx));
  assert.ok("max" in limit("repay", usd, hs, ctx));
});

test("lenders' rate at target follows the curve and the treasury share", async () => {
  const { lendRateAtTarget } = await import("./rates.ts");
  // testUSD on testnet: 4% borrow rate at 90% lent out, 10% to the treasury.
  const r = lendRateAtTarget(usd);
  assert.equal(r.utilization, 0.9);
  assert.ok(Math.abs(r.rate - 0.0324) < 1e-12);
});
