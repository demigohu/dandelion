"use client";

import { apy, percent } from "@/lib/format";
import { loadMarketsShared } from "@/lib/market";
import { lendRateAtTarget } from "@/lib/rates";
import { usePoll } from "@/lib/usePoll";

/** What testUSD lenders earn now, and what they earn once the pool is lent out to its target. */
export function LendRates() {
  const { data } = usePoll("markets", loadMarketsShared, 30_000);
  const usdPool = data?.find((m) => m.asset.key === "usd");
  const target = usdPool && lendRateAtTarget(usdPool);

  return (
    <dl className="mt-8 grid grid-cols-2 gap-6 border-t border-hair pt-6">
      <div>
        <dt className="label text-ink-3">testUSD lenders earn now</dt>
        <dd className="mt-2 font-mono text-3xl tabular">{usdPool ? percent(apy(usdPool.reserve.state.liquidity_rate)) : "..."}</dd>
        <dd className="mt-1 text-xs text-ink-3">{usdPool ? `${percent(usdPool.reserve.utilization, 1)} of the pool lent out` : " "}</dd>
      </div>
      <div>
        <dt className="label text-ink-3">{target ? `At ${percent(target.utilization, 0)} lent out` : "At target"}</dt>
        <dd className="mt-2 font-mono text-3xl tabular text-forest">{target ? percent(apy(String(target.rate))) : "..."}</dd>
        <dd className="mt-1 text-xs text-ink-3">The rate rises as more of the pool is borrowed</dd>
      </div>
    </dl>
  );
}
