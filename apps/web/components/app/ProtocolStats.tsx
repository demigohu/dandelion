"use client";

import { formatUnits, usd } from "@/lib/format";
import { toUsd } from "@/lib/market";
import { useNow } from "@/lib/useNow";
import { useApp } from "./state";

const ago = (s: number) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`);

export function ProtocolStats() {
  const { markets } = useApp();
  const now = useNow(30_000);
  if (!markets) return null;

  const supplied = markets.reduce((a, m) => a + toUsd(m, m.reserve.total_supplied), 0);
  const borrowed = markets.reduce((a, m) => a + toUsd(m, m.reserve.total_borrowed), 0);
  const treasury = markets.reduce((a, m) => a + toUsd(m, m.reserve.treasury_balance), 0);
  const deficit = markets.reduce(
    (a, m) => a + toUsd(m, BigInt(m.reserve.state.total_deficit_covered) + BigInt(m.reserve.state.total_deficit_socialized)),
    0,
  );

  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Protocol</h2>
      <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-hair bg-hair md:grid-cols-4">
        {[
          ["Supplied", usd(supplied)],
          ["Borrowed", usd(borrowed)],
          ["Treasury", usd(treasury)],
          ["Bad debt written off", usd(deficit)],
        ].map(([k, v]) => (
          <div key={k} className="bg-night p-5">
            <dt className="text-sm text-mist">{k}</dt>
            <dd className="mt-1 font-mono text-xl tabular">{v}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-8 text-lg font-semibold">Oracle prices</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {markets.map((m) => (
          <li key={m.asset.key} className="rounded-2xl border border-hair p-4">
            <p className="text-sm text-mist">{m.asset.symbol}</p>
            <p className="mt-1 font-mono text-lg tabular">{usd(m.price)}</p>
            <p className="mt-1 text-xs text-mist">
              {m.asset.symbol === "testUSD" ? "Fixed at 1.00" : now ? `Updated ${ago(now - m.priceUpdatedAt)}` : " "}
              {m.asset.symbol === "MEC" && ". Reference price until MEC trades"}
            </p>
            {BigInt(m.reserve.treasury_balance) > 0n && (
              <p className="mt-1 text-xs text-mist">
                Treasury holds {formatUnits(m.reserve.treasury_balance, m.asset.decimals)} {m.asset.symbol}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
