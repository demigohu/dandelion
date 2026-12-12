"use client";

import { formatUnits, usd } from "@/lib/format";
import { toUsd } from "@/lib/market";
import { totals, type Holding } from "@/lib/risk";
import { execute } from "@/lib/wallet";
import { CONTRACTS } from "@/lib/config";
import { useApp } from "./state";

const btn =
  "rounded-full border border-hair px-4 py-1.5 text-sm transition-colors hover:bg-seed/10 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";

/** Why the collateral switch of `h` cannot flip right now, or null if it can. */
function collateralBlock(h: Holding, hs: Holding[]): string | null {
  const p = h.market.reserve.config.params;
  if (Number(p.max_ltv) === 0) return `${h.market.asset.symbol} cannot be collateral.`;
  const others = hs.filter((x) => x !== h && x.collateral && x.supplied > 0n);
  if (!h.collateral) {
    if (p.debt_ceiling_usd && others.length) return `${h.market.asset.symbol} is isolated: it must be your only collateral.`;
    if (others.some((x) => x.market.reserve.config.params.debt_ceiling_usd))
      return "Isolated collateral is on. Turn it off before adding other collateral.";
    return null;
  }
  const after = totals(hs.map((x) => (x === h ? { ...x, collateral: false } : x)), 1);
  if (after.debtUsd > 0 && after.debtUsd > after.withdrawCapUsd * 0.995) return "Your debt needs this collateral. Repay some first.";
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
      <div className="rounded-2xl border border-hair p-5">
        <h2 className="text-lg font-semibold">You supply</h2>
        {supplied.length === 0 ? (
          <p className="mt-3 text-sm text-mist">Nothing yet. Supply an asset to earn interest and to borrow against it.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hair/50">
            {supplied.map((h) => {
              const block = collateralBlock(h, holdings);
              return (
                <li key={h.market.asset.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-mono tabular">
                      {formatUnits(h.supplied, h.market.asset.decimals)} <span className="font-sans">{h.market.asset.symbol}</span>
                    </p>
                    <p className="font-mono text-xs text-mist">{usd(toUsd(h.market, h.supplied))}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-xs text-mist" title={block ?? undefined}>
                      <input
                        type="checkbox"
                        checked={h.collateral}
                        disabled={busy || block !== null}
                        onChange={() => toggle(h)}
                        className="size-4 accent-pollen"
                      />
                      Collateral
                    </label>
                    <button type="button" className={btn} onClick={() => open("withdraw", h.market)}>
                      Withdraw
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="rounded-2xl border border-hair p-5">
        <h2 className="text-lg font-semibold">You borrow</h2>
        {borrowed.length === 0 ? (
          <p className="mt-3 text-sm text-mist">No debt. Your borrow limit depends on your collateral and your ME ID tier.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hair/50">
            {borrowed.map((h) => (
              <li key={h.market.asset.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-mono tabular">
                    {formatUnits(h.borrowed, h.market.asset.decimals)} <span className="font-sans">{h.market.asset.symbol}</span>
                  </p>
                  <p className="font-mono text-xs text-mist">{usd(toUsd(h.market, h.borrowed))}</p>
                </div>
                <button type="button" className={btn} onClick={() => open("repay", h.market)}>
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
