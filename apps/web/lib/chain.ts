import { CONTRACTS, REST, type AssetInfo } from "./config";

// Response shapes of the Dandelion contracts (packages/dandelion-types). Decimals and
// Uint128 arrive as strings.
export type Tier = "seed" | "sprout" | "bloom" | "puff";

export type Reserve = {
  config: {
    asset: AssetInfo;
    decimals: number;
    status: "active" | "frozen" | "paused";
    params: {
      borrow_enabled: boolean;
      max_ltv: string;
      liquidation_threshold: string;
      liquidation_bonus: string;
      supply_cap: string | null;
      borrow_cap: string | null;
      debt_ceiling_usd: string | null;
      borrowable_in_isolation: boolean;
      reserve_factor: string;
      rate_model: { base: string; slope1: string; slope2: string; optimal_utilization: string };
    };
  };
  state: {
    liquidity_rate: string;
    borrow_rate: string;
    cash: string;
    isolation_debt_usd: string;
    total_deficit_covered: string;
    total_deficit_socialized: string;
  };
  total_supplied: string;
  total_borrowed: string;
  treasury_balance: string;
  utilization: string;
};

export type Profile = {
  did: string | null;
  active: boolean;
  kyc_level: number;
  tier: Tier;
  ltv_multiplier: string;
  debt_limit_usd: string;
  roots: {
    score: number;
    ever_liquidated: boolean;
    lockout_until: number;
    cycle: { opened_at: number; peak_debt_usd: string } | null;
  };
};

export type Position = {
  reserves: { asset: AssetInfo; supplied: string; borrowed: string; collateral: boolean }[];
  valuation: {
    collateral_usd: string;
    debt_usd: string;
    health_factor: string | null;
    borrow_capacity_usd: string;
    withdraw_capacity_usd: string;
    identity_debt_usd: string;
  } | null;
  profile: Profile | null;
};

export type Price = { asset: AssetInfo; price: string; updated_at: number };

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${REST}${path}`, { cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message ?? `ME Hub answered ${res.status}`);
  return body as T;
}

export async function query<T>(contract: string, msg: object): Promise<T> {
  const b64 = btoa(JSON.stringify(msg));
  return (await get<{ data: T }>(`/cosmwasm/wasm/v1/contract/${contract}/smart/${encodeURIComponent(b64)}`)).data;
}

export const reserves = () => query<Reserve[]>(CONTRACTS.market, { reserves: {} });
export const position = (address: string) => query<Position>(CONTRACTS.market, { user_position: { address } });
// One query per asset: the batch `prices` query fails whole when any single price is stale or paused.
export const price = (asset: AssetInfo) => query<Price>(CONTRACTS.oracle, { price: { asset } });
export type MarketParams = { close_factor: string; full_close_hf: string; min_leftover_usd: string };
export const marketParams = async () =>
  (await query<{ params: MarketParams }>(CONTRACTS.market, { config: {} })).params;
export const users = (start_after?: string) =>
  query<string[]>(CONTRACTS.market, { users: { start_after, limit: 30 } });
export const latestHeight = async () =>
  Number((await get<{ block: { header: { height: string } } }>("/cosmos/base/tendermint/v1beta1/blocks/latest")).block.header.height);
export const nextClaim = (address: string) => query<number>(CONTRACTS.faucet, { next_claim: { address } });

/** Wallet balance of one asset, in base units. */
export async function balance(address: string, info: AssetInfo): Promise<bigint> {
  if ("native" in info) {
    const r = await get<{ balance: { amount: string } }>(
      `/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=${encodeURIComponent(info.native.denom)}`,
    );
    return BigInt(r.balance?.amount ?? "0");
  }
  const r = await query<{ balance: string }>(info.cw20.contract_addr, { balance: { address } });
  return BigInt(r.balance);
}

/**
 * The wallet returns the hash as soon as it broadcasts, before the block. Wait until the
 * transaction is on chain, so the next action is simulated against the new state.
 */
export async function waitForTx(hash: string, timeoutMs = 60_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    // Only a transaction found on chain decides the outcome. A 404, a 5xx or a dropped
    // connection just means "not known yet": giving up would invite a second, duplicate send.
    const found = await fetch(`${REST}/cosmos/tx/v1beta1/txs/${hash}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
    if (found?.tx_response) {
      if (found.tx_response.code !== 0) throw new Error(cleanLog(found.tx_response.raw_log));
      return;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("The transaction did not reach a block within a minute. Check the explorer before retrying.");
}

// "failed to execute message; message index: 0: Borrow limit exceeded: execute wasm contract failed"
// → "Borrow limit exceeded"
export function cleanLog(log: string): string {
  const m = log.match(/message index: \d+: (.*?)(?:: execute wasm contract failed)?$/);
  return m?.[1] ?? log;
}
