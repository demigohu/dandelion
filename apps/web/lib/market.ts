import { ASSETS, assetOf, type Asset } from "./config";
import { prices, reserves, type Reserve } from "./chain";

export type Market = { asset: Asset; reserve: Reserve; price: number; priceUpdatedAt: number };

/** Every listed reserve with its asset metadata and USD price, in the order of ASSETS. */
export async function loadMarkets(): Promise<Market[]> {
  const [rs, ps] = await Promise.all([reserves(), prices()]);
  return ASSETS.flatMap((asset) => {
    const reserve = rs.find((r) => assetOf(r.config.asset) === asset);
    const p = ps.find((x) => assetOf(x.asset) === asset);
    return reserve && p ? [{ asset, reserve, price: Number(p.price), priceUpdatedAt: p.updated_at }] : [];
  });
}

/** Base units → USD, for display and pre-checks only (the contract does exact math). */
export const toUsd = (m: Market, amount: bigint | string) => (Number(BigInt(amount)) / 10 ** m.asset.decimals) * m.price;
