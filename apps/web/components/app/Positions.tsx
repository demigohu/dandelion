"use client";

import { formatUnits, usd } from "@/lib/format";
import { toUsd } from "@/lib/market";
import { totals, type Holding } from "@/lib/risk";
import { execute } from "@/lib/wallet";
import { CONTRACTS } from "@/lib/config";
import { useApp } from "./state";

/** Why the collateral switch of `h` cannot flip right now, or null if it can. */
function collateralBlock(h: Holding, hs: Holding[]): string | null {
  const p = h.market.reserve.config.params;
  if (Number(p.max_ltv) === 0) return `${h.market.asset.symbol} cannot be collateral`;
  const others = hs.filter((x) => x !== h && x.collateral && x.supplied > 0n);
  if (!h.collateral) {
    if (p.debt_ceiling_usd && others.length) return `${h.market.asset.symbol} is isolated, so it must be your only collateral`;
    if (others.some((x) => x.market.reserve.config.params.debt_ceiling_usd))
      return "Turn off isolated collateral before adding other collateral";
    return null;
  }
  const after = totals(hs.map((x) => (x === h ? { ...x, collateral: false } : x)), 1);
  if (after.debtUsd > 0 && after.debtUsd > after.withdrawCapUsd * 0.995) return "Your debt needs this collateral. Repay some debt to turn it off";
  return null;
}

export function Positions() {
  const { address, holdings, account, open, run, tx } = useApp();
  if (!address || !account) return null;

  const supplied = holdings.filter((h) => h.supplied > 0n);
  const borrowed = holdings.filter((h) => h.borrowed > 0n);
  const busy = tx?.phase === "wallet" || tx?.phase === "block";

  const toggle = (h: Holding) =>
    run(`${h.collateral ? "Stop using" : "Use"} ${h.market.asset.symbol} as collateral`, (onSent) =>
      execute(address, CONTRACTS.market, { set_collateral: { asset: h.market.asset.info, enabled: !h.collateral } }, undefined, onSent),
    );

  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="min-w-0 rounded-2xl border border-hair p-5">
        <h2 className="text-lg font-medium">You supply</h2>
        {supplied.length === 0 ? (
          <p className="mt-3 text-sm text-mist">Nothing supplied yet. Supply an asset to earn interest and to borrow against it.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hair">
            {supplied.map((h) => {
              const block = collateralBlock(h, holdings);
              return (
                <li key={h.market.asset.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-all font-mono tabular">
                      {formatUnits(h.supplied, h.market.asset.decimals)} <span className="font-sans">{h.market.asset.symbol}</span>
                    </p>
                    <p className="font-mono text-xs text-dim">{usd(toUsd(h.market, h.supplied))}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-xs text-mist">
                      <input
                        type="checkbox"
                        checked={h.collateral}
                        disabled={busy || block !== null}
                        onChange={() => toggle(h)}
                        className="size-4 accent-pollen"
                      />
                      Collateral
                    </label>
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => open("withdraw", h.market)}>
                      Withdraw
                    </button>
                  </div>
                  {block && <p className="w-full text-xs text-dim">{block}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="min-w-0 rounded-2xl border border-hair p-5">
        <h2 className="text-lg font-medium">You borrow</h2>
        {borrowed.length === 0 ? (
          <p className="mt-3 text-sm text-mist">No debt. Your borrow limit depends on your collateral and your ME ID tier.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hair">
            {borrowed.map((h) => (
              <li key={h.market.asset.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-mono tabular">
                    {formatUnits(h.borrowed, h.market.asset.decimals)} <span className="font-sans">{h.market.asset.symbol}</span>
                  </p>
                  <p className="font-mono text-xs text-dim">{usd(toUsd(h.market, h.borrowed))}</p>
                </div>
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => open("repay", h.market)}>
                  Repay
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
