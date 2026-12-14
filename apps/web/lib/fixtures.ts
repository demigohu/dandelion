// Dev-only datasets for the /app data toggle (break-ui). They enter through the same loaders as
// chain data, so the components are tested exactly as they run. Never used in production builds.
import type { Position, Profile, Reserve } from "./chain";
import { ASSETS } from "./config";
import type { Market } from "./market";

export type DataMode = "worst" | "empty" | "one";
export const DATA_MODES: DataMode[] = ["worst", "empty", "one"];

// An ETH-style ME Pass address, the longest shape the app shows.
export const FIXTURE_ADDRESS = "me1q8n4a3xw0x7k2kfj0e9m8l6u5r4t3y2w1q0p9o";

const [USD, BTC, MEC] = ASSETS;

function reserve(asset: (typeof ASSETS)[number], o: {
  params?: Partial<Reserve["config"]["params"]>;
  state?: Partial<Reserve["state"]>;
  status?: Reserve["config"]["status"];
  supplied?: string;
  borrowed?: string;
  treasury?: string;
  utilization?: string;
}): Reserve {
  return {
    config: {
      asset: asset.info,
      decimals: asset.decimals,
      status: o.status ?? "active",
      params: {
        borrow_enabled: true, max_ltv: "0.75", liquidation_threshold: "0.82", liquidation_bonus: "0.045",
        supply_cap: null, borrow_cap: null, debt_ceiling_usd: null, borrowable_in_isolation: true, reserve_factor: "0.1",
        rate_model: { base: "0", slope1: "0.04", slope2: "0.6", optimal_utilization: "0.9" }, ...o.params,
      },
    },
    state: {
      liquidity_rate: "0", borrow_rate: "0", cash: o.supplied ?? "0", isolation_debt_usd: "0",
      total_deficit_covered: "0", total_deficit_socialized: "0", ...o.state,
    },
    total_supplied: o.supplied ?? "0",
    total_borrowed: o.borrowed ?? "0",
    treasury_balance: o.treasury ?? "0",
    utilization: o.utilization ?? "0",
  };
}

const MEC_PARAMS = { borrow_enabled: false, max_ltv: "0.5", liquidation_threshold: "0.6", liquidation_bonus: "0.1", debt_ceiling_usd: "50000", borrowable_in_isolation: false };
const BTC_PARAMS = { max_ltv: "0.7", liquidation_threshold: "0.78", liquidation_bonus: "0.06", borrowable_in_isolation: false };

/** Markets as testnet has them today: small pools, near-zero rates. */
function calmMarkets(now: number): Market[] {
  return [
    { asset: USD, price: 1, priceUpdatedAt: now - 300, reserve: reserve(USD, { supplied: "50000000000", borrowed: "30001", utilization: "0.0000006", state: { liquidity_rate: "0.00000000000001", borrow_rate: "0.000000026" } }) },
    { asset: BTC, price: 90000, priceUpdatedAt: now - 79_000, reserve: reserve(BTC, { params: BTC_PARAMS, supplied: "500000000" }) },
    { asset: MEC, price: 0.1, priceUpdatedAt: now - 79_000, reserve: reserve(MEC, { params: MEC_PARAMS, supplied: "100000000" }) },
  ];
}

/**
 * Busy pools at their limits: 12.3M testUSD 97% lent out, a frozen testBTC market whose price is
 * paused, MEC at a sub-cent price and its isolation ceiling nearly full, and bad debt on record.
 */
function worstMarkets(now: number): Market[] {
  return [
    {
      asset: USD, price: 1, priceUpdatedAt: now - 12,
      reserve: reserve(USD, {
        supplied: "12345678901234", borrowed: "12013456789012", treasury: "1234567890", utilization: "0.973082",
        state: { liquidity_rate: "0.3829", borrow_rate: "0.4372", cash: "332222112222", total_deficit_covered: "98765432", total_deficit_socialized: "4321987" },
      }),
    },
    {
      asset: BTC, price: null, priceUpdatedAt: null,
      reserve: reserve(BTC, { status: "frozen", params: BTC_PARAMS, supplied: "8765432109", borrowed: "4999999999", utilization: "0.570422", state: { liquidity_rate: "1.2", borrow_rate: "3.4", cash: "3765432110" } }),
    },
    {
      asset: MEC, price: 0.0037, priceUpdatedAt: now - 29 * 86_400,
      reserve: reserve(MEC, { params: MEC_PARAMS, supplied: "12345678901234567", state: { isolation_debt_usd: "49999.98" } }),
    },
  ];
}

const profile = (o: Omit<Partial<Profile>, "roots"> & { roots?: Partial<Profile["roots"]> }): Profile => ({
  did: null, active: false, kyc_level: 0, tier: "seed", ltv_multiplier: "0", debt_limit_usd: "0", ...o,
  roots: { score: 0, ever_liquidated: false, lockout_until: 0, cycle: null, ...o.roots },
});

export type Fixture = {
  markets: Market[];
  position: Position;
  balances: Record<string, bigint>;
  unhealthy: { address: string; position: Position; hf: number }[];
  nextClaim: number;
};

export function fixture(mode: DataMode): Fixture {
  const now = Math.floor(Date.now() / 1000);

  if (mode === "worst") {
    // Bloom at KYC 5, liquidated once (Roots back to 0, still locked out), debt past both limits.
    return {
      markets: worstMarkets(now),
      position: {
        reserves: [
          { asset: USD.info, supplied: "9876543210987", borrowed: "199999999", collateral: false },
          { asset: MEC.info, supplied: "12345678901234", borrowed: "0", collateral: true },
        ],
        valuation: {
          collateral_usd: "456.790123", debt_usd: "199.999999", health_factor: "1.37037", borrow_capacity_usd: "182.716049",
          withdraw_capacity_usd: "228.395061", identity_debt_usd: "201.54",
        },
        profile: profile({
          did: "9007199254740993123", active: true, kyc_level: 5, tier: "bloom", ltv_multiplier: "0.8", debt_limit_usd: "200",
          roots: { score: 0, ever_liquidated: true, lockout_until: now + 86_340, cycle: { opened_at: now - 600, peak_debt_usd: "199.999999" } },
        }),
      },
      balances: { usd: 0n, btc: 123456789012n, mec: 1_990_000n },
      unhealthy: [
        { address: "me1z9y8x7w6v5u4t3s2r1q0p9o8n7m6l5k4j3h2g1", hf: 0.4123, position: unhealthyPosition("1234567890123", "4999999999", "0.4123") },
        { address: "me13afzmvxxqqpfx003kz5zs3z6sg0vtcx86t2r8y", hf: 0.9999, position: unhealthyPosition("1999999", "0", "0.9999") },
      ],
      nextClaim: now + 86_399,
    };
  }

  if (mode === "empty") {
    return {
      markets: calmMarkets(now),
      position: {
        reserves: [],
        valuation: { collateral_usd: "0", debt_usd: "0", health_factor: null, borrow_capacity_usd: "0", withdraw_capacity_usd: "0", identity_debt_usd: "0" },
        profile: profile({}),
      },
      balances: { usd: 0n, btc: 0n, mec: 0n },
      unhealthy: [],
      nextClaim: 0,
    };
  }

  // one: a single supply, a single Root, a single unhealthy borrower
  return {
    markets: calmMarkets(now),
    position: {
      reserves: [{ asset: MEC.info, supplied: "100000000", borrowed: "0", collateral: true }],
      valuation: { collateral_usd: "0.1", debt_usd: "0", health_factor: null, borrow_capacity_usd: "0.03", withdraw_capacity_usd: "0.05", identity_debt_usd: "0" },
      profile: profile({ did: "1", active: true, kyc_level: 1, tier: "sprout", ltv_multiplier: "0.6", debt_limit_usd: "50", roots: { score: 1 } }),
    },
    balances: { usd: 1_000_000n, btc: 1n, mec: 100_000_000n },
    unhealthy: [{ address: "me1t9w2k3x8c4v5b6n7m8l9k0j1h2g3f4d5s6a7p8", hf: 0.98, position: unhealthyPosition("1000000", "0", "0.98") }],
    nextClaim: now - 1,
  };
}

function unhealthyPosition(usdDebt: string, btcDebt: string, hf: string): Position {
  return {
    reserves: [
      { asset: USD.info, supplied: "0", borrowed: usdDebt, collateral: false },
      ...(btcDebt !== "0" ? [{ asset: BTC.info, supplied: "0", borrowed: btcDebt, collateral: false }] : []),
      { asset: MEC.info, supplied: "98765432109876", borrowed: "0", collateral: true },
    ],
    valuation: { collateral_usd: "3654.32", debt_usd: (Number(usdDebt) / 1e6).toFixed(2), health_factor: hf, borrow_capacity_usd: "0", withdraw_capacity_usd: "0", identity_debt_usd: "0" },
    profile: null,
  };
}
