"use client";

import { apy, formatUnits, percent, usd } from "@/lib/format";
import { toUsd } from "@/lib/market";
import { useApp } from "./state";

const num = "px-5 py-4 text-right font-mono tabular";
const head = "px-5 py-3 font-normal";

export function Markets() {
  const { markets, marketsError, profile, address, open, spendable } = useApp();
  const mult = Number(profile?.ltv_multiplier ?? 0);

  return (
    <section>
      <h2 className="font-display text-3xl font-medium tracking-[-0.01em]">Markets</h2>
      <div className="relative mt-4 overflow-x-auto rounded-2xl border border-hair">
        <table className="w-full min-w-[820px] whitespace-nowrap text-left text-sm">
          <thead className="text-mist">
            <tr className="border-b border-hair">
              <th className={head}>Asset</th>
              <th className={`${head} text-right`}>In the pool</th>
              <th className={`${head} text-right`}>Lenders earn</th>
              <th className={`${head} text-right`}>Borrowers pay</th>
              <th className={`${head} text-right`} title="The share of this asset's value you can borrow against, for your tier">
                Borrow up to
              </th>
              <th className={`${head} text-right`}>In wallet</th>
              <th className={head}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {markets === null && (
              <tr>
                <td colSpan={7} className="px-5 py-6 text-mist">
                  {marketsError ? `ME Hub testnet is not answering (${marketsError}). Retrying` : "Loading markets"}
                </td>
              </tr>
            )}
            {markets?.map((m) => {
              const p = m.reserve.config.params;
              const ltv = Number(p.max_ltv);
              const status = m.reserve.config.status;
              return (
                <tr key={m.asset.key} className="border-b border-hair last:border-0">
                  <td className="px-5 py-4">
                    <p className="font-medium">
                      {m.asset.symbol}
                      {status !== "active" && <span className="ml-2 text-xs font-normal text-caution">{status === "frozen" ? "Frozen" : "Paused"}</span>}
                    </p>
                    <p className={`font-mono text-xs ${m.price === null ? "text-caution" : "text-dim"}`}>{usd(m.price)}</p>
                  </td>
                  <td className={num}>
                    {usd(toUsd(m, m.reserve.total_supplied))}
                    <p className="text-xs text-dim">{percent(m.reserve.utilization, 1)} lent out</p>
                  </td>
                  <td className={num}>{percent(apy(m.reserve.state.liquidity_rate))}</td>
                  <td className={num}>
                    {p.borrow_enabled ? percent(apy(m.reserve.state.borrow_rate)) : <span className="font-sans text-mist">Collateral only</span>}
                  </td>
                  <td className={num}>
                    {ltv === 0
                      ? "None"
                      : !address || !profile
                        ? `up to ${percent(ltv, 0)}`
                        : profile.tier === "seed"
                          ? <span className="font-sans text-mist">Needs ME ID</span>
                          : percent(ltv * mult, 0)}
                    {p.debt_ceiling_usd && <p className="font-sans text-xs text-dim">Isolated</p>}
                  </td>
                  <td className={num}>{address ? formatUnits(spendable(m), m.asset.decimals) : <span className="text-dim">-</span>}</td>
                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-2">
                      <button type="button" className="btn btn-quiet btn-sm" disabled={!address} onClick={() => open("supply", m)}>
                        Supply
                      </button>
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm"
                        disabled={!address || !p.borrow_enabled}
                        onClick={() => open("borrow", m)}
                      >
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
