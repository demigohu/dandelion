"use client";

import { formatUnits, usd } from "@/lib/format";
import { toUsd, type Market } from "@/lib/market";
import { useNow } from "@/lib/useNow";
import { useApp } from "./state";

const ago = (s: number) =>
  s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`;

/** Sum in USD across markets; assets without a price are left out and named instead. */
function sum(markets: Market[], amount: (m: Market) => bigint) {
  return markets.reduce((a, m) => a + (toUsd(m, amount(m)) ?? 0), 0);
}

export function ProtocolStats() {
  const { markets } = useApp();
  const now = useNow(30_000);
  if (!markets) return null;

  const unpriced = markets.filter((m) => m.price === null);
  const stats: [string, number][] = [
    ["Supplied", sum(markets, (m) => BigInt(m.reserve.total_supplied))],
    ["Borrowed", sum(markets, (m) => BigInt(m.reserve.total_borrowed))],
    ["Treasury", sum(markets, (m) => BigInt(m.reserve.treasury_balance))],
    ["Bad debt written off", sum(markets, (m) => BigInt(m.reserve.state.total_deficit_covered) + BigInt(m.reserve.state.total_deficit_socialized))],
  ];

  return (
    <section>
      <h2 className="font-display text-3xl font-medium tracking-[-0.01em]">Protocol</h2>
      <dl className="mt-4 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-hair bg-hair min-[420px]:grid-cols-2 md:grid-cols-4">
        {stats.map(([k, v]) => (
          <div key={k} className="min-w-0 bg-night p-5">
            <dt className="text-sm text-mist">{k}</dt>
            <dd className="mt-1 font-mono text-xl tabular">{usd(v)}</dd>
          </div>
        ))}
      </dl>
      {unpriced.length > 0 && (
        <p className="mt-3 text-xs text-dim">
          Totals leave out {unpriced.map((m) => m.asset.symbol).join(" and ")} while {unpriced.length === 1 ? "it has" : "they have"} no price
        </p>
      )}

      <h3 className="mt-8 text-lg font-medium">Oracle prices</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {markets.map((m) => {
          const age = m.priceUpdatedAt === null || now === 0 ? null : now - m.priceUpdatedAt;
          return (
            <li key={m.asset.key} className="rounded-2xl border border-hair p-4">
              <p className="text-sm text-mist">{m.asset.symbol}</p>
              <p className={`mt-1 font-mono text-lg tabular ${m.price === null ? "text-caution" : ""}`}>{usd(m.price)}</p>
              <p className="mt-1 text-xs text-dim">
                {m.price === null
                  ? "Stale or paused. Borrowing against it waits"
                  : m.asset.symbol === "testUSD"
                    ? "Fixed at 1.00"
                    : age === null
                      ? " "
                      : `Updated ${ago(age)}${m.asset.symbol === "MEC" ? ", reference price until MEC trades" : ""}`}
              </p>
              {BigInt(m.reserve.treasury_balance) > 0n && (
                <p className="mt-1 text-xs text-dim">
                  Treasury holds {formatUnits(m.reserve.treasury_balance, m.asset.decimals)} {m.asset.symbol}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
