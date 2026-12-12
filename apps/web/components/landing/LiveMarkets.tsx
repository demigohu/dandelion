"use client";

import Link from "next/link";
import { loadMarkets, toUsd } from "@/lib/market";
import { apy, percent, usd } from "@/lib/format";
import { usePoll } from "@/lib/usePoll";
import { Reveal } from "../Reveal";

export function LiveMarkets() {
  const { data, error } = usePoll("markets", loadMarkets, 30_000);

  return (
    <section className="mx-auto max-w-[1400px] px-4 py-24 md:px-10 md:py-36">
      <Reveal className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-pollen">Live on ME Hub testnet</p>
          <h2 className="mt-4 font-display text-4xl font-medium leading-[1.05] md:text-6xl">The pools right now.</h2>
        </div>
        <Link
          href="/app"
          className="rounded-full bg-pollen px-6 py-3 text-sm font-semibold text-night transition-transform hover:-translate-y-px active:scale-[0.98]"
        >
          Open app
        </Link>
      </Reveal>

      <div className="mt-12 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead className="text-sm text-mist">
            <tr className="border-b border-hair">
              <th className="py-4 font-normal">Asset</th>
              <th className="py-4 font-normal">Supplied</th>
              <th className="py-4 font-normal">Borrowed</th>
              <th className="py-4 font-normal">Lenders earn</th>
              <th className="py-4 font-normal">Borrowers pay</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular">
            {data
              ? data.map((m) => (
                  <tr key={m.asset.key} className="border-b border-hair/50 last:border-0">
                    <td className="py-5 font-sans">
                      <span className="font-semibold">{m.asset.symbol}</span>
                      <span className="ml-3 text-sm text-mist">{usd(m.price)}</span>
                    </td>
                    <td className="py-5">{usd(toUsd(m, m.reserve.total_supplied))}</td>
                    <td className="py-5">{usd(toUsd(m, m.reserve.total_borrowed))}</td>
                    <td className="py-5">{percent(apy(m.reserve.state.liquidity_rate))}</td>
                    <td className="py-5">
                      {m.reserve.config.params.borrow_enabled ? (
                        percent(apy(m.reserve.state.borrow_rate))
                      ) : (
                        <span className="font-sans text-sm text-mist">Collateral only</span>
                      )}
                    </td>
                  </tr>
                ))
              : [0, 1, 2].map((i) => (
                  <tr key={i} className="border-b border-hair/50 last:border-0">
                    {[0, 1, 2, 3, 4].map((j) => (
                      <td key={j} className="py-5">
                        <span className="block h-4 w-20 animate-pulse rounded-full bg-seed/10" />
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {error && !data && (
        <p role="status" className="mt-6 text-sm text-mist">
          Could not reach ME Hub testnet right now ({error}). The numbers will appear when it answers.
        </p>
      )}
      <p className="mt-6 text-sm text-mist">MEC uses a fixed reference price until it trades on a market.</p>
    </section>
  );
}
