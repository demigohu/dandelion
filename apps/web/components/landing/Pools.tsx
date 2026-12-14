"use client";

import { apy, percent, usd } from "@/lib/format";
import { loadMarketsShared, toUsd } from "@/lib/market";
import { usePoll } from "@/lib/usePoll";
import { Rise } from "./motion";

/** Live pools as list rows: serif name, tags, figures right (§5.8). */
export function Pools() {
  const { data, error } = usePoll("markets", loadMarketsShared, 30_000);

  return (
    <section id="pools" className="mx-auto max-w-[1440px] scroll-mt-16 px-4 py-28 md:px-12 md:py-40">
      <h2 className="font-display text-[clamp(2.5rem,5.5vw,4.5rem)] font-normal leading-[1.02] tracking-[-0.03em]">
        <Rise text="Live pools on ME Hub testnet" />
      </h2>
      <div className="mt-14 border-t border-ink">
        {data === null && (
          <p role="status" className="border-b border-hair py-8 text-ink-3">
            {error ? `ME Hub testnet is not answering right now (${error}). The pools appear as soon as it does.` : "Loading the pools"}
          </p>
        )}
        {data?.map((m) => {
          const p = m.reserve.config.params;
          return (
            <div key={m.asset.key} className="grid grid-cols-2 items-end gap-x-6 gap-y-4 border-b border-hair py-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
              <div className="col-span-2 md:col-span-1">
                <h3 className="font-display text-5xl font-bold tracking-[-0.03em]">{m.asset.symbol}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  <li className="label rounded-full bg-paper-2 px-3 py-1.5 text-ink-2">{usd(m.price)}</li>
                  {!p.borrow_enabled && <li className="label rounded-full bg-paper-2 px-3 py-1.5 text-ink-2">Collateral only</li>}
                  {p.debt_ceiling_usd && <li className="label rounded-full bg-paper-2 px-3 py-1.5 text-ink-2">Isolated</li>}
                </ul>
              </div>
              <Figure label="Supplied" value={usd(toUsd(m, m.reserve.total_supplied))} />
              <Figure label="Lenders earn" value={percent(apy(m.reserve.state.liquidity_rate))} />
              <Figure label="Borrowers pay" value={p.borrow_enabled ? percent(apy(m.reserve.state.borrow_rate)) : "None"} />
            </div>
          );
        })}
      </div>
      <p className="mt-6 text-sm text-ink-3">MEC uses a fixed reference price until it trades on a market</p>
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="label block text-ink-3">{label}</span>
      <span className="mt-1 block font-mono text-2xl tabular">{value}</span>
    </p>
  );
}
