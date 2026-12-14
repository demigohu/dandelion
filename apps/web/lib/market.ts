import { ASSETS, assetOf, type Asset } from "./config";
import { price, reserves, type Reserve } from "./chain";

/** `price` is null while the oracle has no usable price (stale or paused). */
export type Market = { asset: Asset; reserve: Reserve; price: number | null; priceUpdatedAt: number | null };

/** Every listed reserve with its asset metadata and USD price, in the order of ASSETS. */
export async function loadMarkets(): Promise<Market[]> {
  const [rs, ps] = await Promise.all([reserves(), Promise.all(ASSETS.map((a) => price(a.info).catch(noPrice)))]);
  return ASSETS.flatMap((asset, i): Market[] => {
    const reserve = rs.find((r) => assetOf(r.config.asset) === asset);
    if (!reserve) return [];
    const p = ps[i];
    return p ? [{ asset, reserve, price: Number(p.price), priceUpdatedAt: p.updated_at }] : [{ asset, reserve, price: null, priceUpdatedAt: null }];
  });
}

// The oracle answers "price unavailable for <asset>: stale|paused|…" when it has no usable price.
// Anything else (a 5xx, a dropped connection) is rethrown, so the poll keeps the last good prices.
function noPrice(e: Error): null {
  if (/price unavailable/.test(e.message)) return null;
  throw e;
}

let shared: { at: number; markets: Promise<Market[]> } | null = null;

/** loadMarkets, shared for 10 s, so several components polling it on one page make one request. */
export function loadMarketsShared(): Promise<Market[]> {
  if (!shared || Date.now() - shared.at > 10_000) shared = { at: Date.now(), markets: loadMarkets() };
  return shared.markets;
}

/** Base units → USD, or null without a price. For display and pre-checks only. */
export const toUsd = (m: Market, amount: bigint | string) =>
  m.price === null ? null : (Number(BigInt(amount)) / 10 ** m.asset.decimals) * m.price;
