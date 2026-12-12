// Client-side previews of the market's checks (docs/ARCHITECTURE.md §6.4–6.7), so the UI can
// say why an action is blocked before the wallet opens. The contract stays the authority;
// these numbers use floats and a small safety margin.
import type { Position, Profile } from "./chain";
import type { Market } from "./market";

export type Action = "supply" | "withdraw" | "borrow" | "repay";

export type Holding = { market: Market; supplied: bigint; borrowed: bigint; collateral: boolean };

export type Totals = {
  collateralUsd: number;
  debtUsd: number;
  /** null when there is no debt (health is infinite). */
  hf: number | null;
  borrowCapUsd: number;
  withdrawCapUsd: number;
  /** The isolated asset in use as collateral, if any. */
  isolated: Market | null;
  /** Assets the user holds that have no oracle price right now; health is unknown while any exist. */
  unpriced: Market[];
};

// Prices and interest move between this preview and the block; keep 0.5% of room.
const MARGIN = 0.995;

const n = (s: string | null) => Number(s ?? 0);
const units = (m: Market, a: bigint) => Number(a) / 10 ** m.asset.decimals;
const usdOf = (m: Market, a: bigint) => units(m, a) * (m.price ?? 0);
const toUnits = (m: Market, usd: number) =>
  usd <= 0 || !m.price ? 0n : BigInt(Math.floor((usd / m.price) * 10 ** m.asset.decimals));
const isIsolated = (m: Market) => m.reserve.config.params.debt_ceiling_usd !== null;
// Markets are re-fetched every few seconds, so compare them by asset, never by object.
const same = (a: Market, b: Market) => a.asset.key === b.asset.key;
const counts = (h: Holding) => h.collateral && n(h.market.reserve.config.params.max_ltv) > 0;

export function holdingOf(hs: Holding[], m: Market) {
  return hs.find((x) => same(x.market, m))!;
}

export function holdings(markets: Market[], position: Position | null): Holding[] {
  return markets.map((market) => {
    const r = position?.reserves.find((x) => JSON.stringify(x.asset) === JSON.stringify(market.asset.info));
    return { market, supplied: BigInt(r?.supplied ?? 0), borrowed: BigInt(r?.borrowed ?? 0), collateral: r?.collateral ?? false };
  });
}

export function totals(hs: Holding[], multiplier: number): Totals {
  let collateralUsd = 0, weighted = 0, debtUsd = 0, ltvUsd = 0;
  let isolated: Market | null = null;
  const unpriced: Market[] = [];
  for (const h of hs) {
    if (h.market.price === null && (h.supplied > 0n || h.borrowed > 0n)) unpriced.push(h.market);
    debtUsd += usdOf(h.market, h.borrowed);
    if (!counts(h)) continue;
    const v = usdOf(h.market, h.supplied);
    const p = h.market.reserve.config.params;
    collateralUsd += v;
    weighted += v * n(p.liquidation_threshold);
    ltvUsd += v * n(p.max_ltv);
    if (isIsolated(h.market)) isolated = h.market;
  }
  return {
    collateralUsd,
    debtUsd,
    hf: debtUsd > 0 ? weighted / debtUsd : null,
    borrowCapUsd: ltvUsd * multiplier,
    withdrawCapUsd: ltvUsd,
    isolated,
    unpriced,
  };
}

/** Whether a first supply of `m` turns on as collateral (§6.5b, §6.7). */
function autoCollateral(hs: Holding[], m: Market) {
  if (n(m.reserve.config.params.max_ltv) === 0) return false;
  const others = hs.filter((h) => !same(h.market, m) && counts(h));
  return isIsolated(m) ? others.length === 0 : !others.some((h) => isIsolated(h.market));
}

/** Holdings after the action, for the health preview. */
export function apply(hs: Holding[], action: Action, m: Market, amount: bigint): Holding[] {
  return hs.map((h) => {
    if (!same(h.market, m)) return h;
    switch (action) {
      case "supply":
        return { ...h, supplied: h.supplied + amount, collateral: h.supplied > 0n ? h.collateral : autoCollateral(hs, m) };
      case "withdraw":
        return { ...h, supplied: h.supplied > amount ? h.supplied - amount : 0n };
      case "borrow":
        return { ...h, borrowed: h.borrowed + amount };
      case "repay":
        return { ...h, borrowed: h.borrowed > amount ? h.borrowed - amount : 0n };
    }
  });
}

const pricePaused = (ms: Market[], what: string) =>
  `The oracle has no current price for ${ms.map((x) => x.asset.symbol).join(" and ")}. ${what} waits until it returns. Supply and repay still work.`;

export type Limit = { max: bigint; why: string } | { blocked: string };

const min = (...xs: { max: bigint; why: string }[]) => xs.reduce((a, b) => (b.max < a.max ? b : a));

/**
 * The most the user can do of `action` on `m`, and what sets that limit; or why the action is
 * blocked right now, written as the next step for the user.
 */
export function limit(
  action: Action,
  m: Market,
  hs: Holding[],
  ctx: { wallet: bigint; profile: Profile | null; identityDebtUsd: number },
): Limit {
  const h = holdingOf(hs, m);
  const p = m.reserve.config.params;
  const status = m.reserve.config.status;
  const t = totals(hs, n(ctx.profile?.ltv_multiplier ?? "0"));

  if (action === "supply") {
    if (status !== "active") return { blocked: `${m.asset.symbol} is ${status}. Supplying opens again when it is active.` };
    if (ctx.wallet <= 0n) return { blocked: `Your wallet holds no ${m.asset.symbol}. ${m.asset.symbol === "MEC" ? "Get testnet MEC from the ME Hub faucet." : "Claim some from the faucet."}` };
    const room = p.supply_cap ? BigInt(p.supply_cap) - BigInt(m.reserve.total_supplied) : ctx.wallet;
    if (room <= 0n) return { blocked: `${m.asset.symbol} has reached its supply cap.` };
    return min({ max: ctx.wallet, why: "your wallet balance" }, { max: room, why: "the pool's supply cap" });
  }

  if (action === "repay") {
    if (h.borrowed === 0n) return { blocked: `You have no ${m.asset.symbol} debt.` };
    if (ctx.wallet <= 0n) return { blocked: `Your wallet holds no ${m.asset.symbol} to repay with.` };
    // Interest accrues every second; send a little extra and the market refunds the rest.
    const all = h.borrowed + h.borrowed / 1000n + 1n;
    return min({ max: all, why: "your whole debt" }, { max: ctx.wallet, why: "your wallet balance" });
  }

  if (action === "withdraw") {
    if (h.supplied === 0n) return { blocked: `You have not supplied ${m.asset.symbol}.` };
    const cash = BigInt(m.reserve.state.cash);
    if (cash === 0n) return { blocked: `All ${m.asset.symbol} in the pool is lent out. Try again after borrowers repay.` };
    const opts = [{ max: h.supplied, why: "what you supplied" }, { max: cash, why: "the cash in the pool" }];
    if (t.unpriced.length && hs.some((x) => x.borrowed > 0n))
      return { blocked: pricePaused(t.unpriced, "Withdrawing while you have debt") };
    if (counts(h) && t.debtUsd > 0) {
      const freeUsd = (t.withdrawCapUsd * MARGIN - t.debtUsd) / n(p.max_ltv);
      if (freeUsd <= 0) return { blocked: `Your debt needs all of this collateral. Repay some debt first.` };
      opts.push({ max: toUnits(m, freeUsd), why: "the collateral your debt still needs" });
    }
    return min(...opts);
  }

  // borrow
  const prof = ctx.profile;
  if (!prof?.did) return { blocked: "You need an active ME ID to borrow. Get one in ME Pass." };
  if (!prof.active) return { blocked: "Your ME ID is not active. Borrowing opens again once ME Pass shows it as active." };
  if (prof.tier === "seed") return { blocked: "Your ME ID has no KYC level yet. Complete KYC in ME Pass to borrow." };
  if (!p.borrow_enabled) return { blocked: `${m.asset.symbol} is collateral only. Supply it, then borrow testUSD against it.` };
  if (status !== "active") return { blocked: `${m.asset.symbol} is ${status}. Borrowing opens again when it is active.` };
  const missing = m.price === null && !t.unpriced.includes(m) ? [...t.unpriced, m] : t.unpriced;
  if (missing.length) return { blocked: pricePaused(missing, "Borrowing") };
  if (t.collateralUsd === 0) return { blocked: "Supply collateral first. Your borrow limit is 0." };
  if (t.isolated && !p.borrowable_in_isolation)
    return { blocked: `${t.isolated.asset.symbol} collateral can only back testUSD loans.` };

  const opts = [
    { max: toUnits(m, (t.borrowCapUsd - t.debtUsd) * MARGIN), why: "your borrow limit" },
    { max: toUnits(m, (n(prof.debt_limit_usd) - ctx.identityDebtUsd) * MARGIN), why: "your ME ID's debt limit" },
    { max: BigInt(m.reserve.state.cash), why: "the cash in the pool" },
  ];
  if (p.borrow_cap) opts.push({ max: BigInt(p.borrow_cap) - BigInt(m.reserve.total_borrowed), why: "the pool's borrow cap" });
  if (t.isolated) {
    const ip = t.isolated.reserve;
    // The ceiling counts face value (amount ÷ 10^decimals), not the oracle price.
    const left = n(ip.config.params.debt_ceiling_usd) - n(ip.state.isolation_debt_usd);
    opts.push({ max: BigInt(Math.floor(left * 10 ** m.asset.decimals)), why: `the ${ip.config.params.debt_ceiling_usd} USD ceiling on ${t.isolated.asset.symbol}-backed debt` });
  }
  const best = min(...opts);
  if (best.max <= 0n) {
    return {
      blocked:
        best.why === "your ME ID's debt limit"
          ? `Your ME ID has reached its ${prof.debt_limit_usd} USD debt limit. Repay to borrow again.`
          : `You have reached ${best.why}. Repay or add collateral to borrow more.`,
    };
  }
  return best;
}
