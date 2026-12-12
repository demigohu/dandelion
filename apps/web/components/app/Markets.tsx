"use client";

import { apy, formatUnits, percent, usd } from "@/lib/format";
import { toUsd } from "@/lib/market";
import { useApp } from "./state";

const btn =
  "rounded-full border border-hair px-4 py-1.5 text-sm transition-colors hover:bg-seed/10 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";

export function Markets() {
  const { markets, marketsError, profile, address, open, spendable } = useApp();
  const mult = Number(profile?.ltv_multiplier ?? 0);

  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Markets</h2>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-hair">
        <table className="w-full min-w-[760px] whitespace-nowrap text-left text-sm">
          <thead className="text-mist">
            <tr className="border-b border-hair">
              <th className="px-5 py-3 font-normal">Asset</th>
              <th className="px-5 py-3 font-normal">In the pool</th>
              <th className="px-5 py-3 font-normal">Lenders earn</th>
              <th className="px-5 py-3 font-normal">Borrowers pay</th>
              <th className="px-5 py-3 font-normal" title="How much of this asset's value you can borrow against, for your tier">
                Your borrow limit
              </th>
              <th className="px-5 py-3 font-normal">In wallet</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {markets === null && (
              <tr>
                <td colSpan={7} className="px-5 py-6 text-mist">
                  {marketsError ? `Could not reach ME Hub testnet (${marketsError}). Retrying…` : "Loading markets…"}
                </td>
              </tr>
            )}
            {markets?.map((m) => {
              const p = m.reserve.config.params;
              const ltv = Number(p.max_ltv);
              return (
                <tr key={m.asset.key} className="border-b border-hair/50 last:border-0">
                  <td className="px-5 py-4">
                    <p className="font-semibold">{m.asset.symbol}</p>
                    <p className="font-mono text-xs text-mist">{usd(m.price)}</p>
                  </td>
                  <td className="px-5 py-4 font-mono tabular">
                    {usd(toUsd(m, m.reserve.total_supplied))}
                    <p className="text-xs text-mist">{percent(m.reserve.utilization, 1)} lent out</p>
                  </td>
                  <td className="px-5 py-4 font-mono tabular">{percent(apy(m.reserve.state.liquidity_rate))}</td>
                  <td className="px-5 py-4 font-mono tabular">
                    {p.borrow_enabled ? percent(apy(m.reserve.state.borrow_rate)) : <span className="font-sans text-mist">Collateral only</span>}
                  </td>
                  <td className="px-5 py-4 font-mono tabular">
                    {ltv === 0 ? "None" : address && profile ? percent(ltv * mult, 0) : `up to ${percent(ltv, 0)}`}
                    {p.debt_ceiling_usd && <p className="font-sans text-xs text-mist">Isolated</p>}
                  </td>
                  <td className="px-5 py-4 font-mono tabular">
                    {address ? formatUnits(spendable(m), m.asset.decimals) : <span className="text-mist">-</span>}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-2">
                      <button type="button" className={btn} disabled={!address} onClick={() => open("supply", m)}>
                        Supply
                      </button>
                      <button type="button" className={btn} disabled={!address || !p.borrow_enabled} onClick={() => open("borrow", m)}>
                        Borrow
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
