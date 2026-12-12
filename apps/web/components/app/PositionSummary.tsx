"use client";

import { healthOf, usd } from "@/lib/format";
import { useApp } from "./state";

export const HEALTH = {
  safe: { text: "text-good", bar: "bg-good", label: "Safe" },
  careful: { text: "text-caution", bar: "bg-caution", label: "Be careful" },
  danger: { text: "text-danger", bar: "bg-danger", label: "Close to liquidation" },
  none: { text: "text-seed", bar: "bg-good", label: "No debt" },
};

// Rounded down, so a position at 0.9999 never reads as a safe "1.00".
export const hfText = (hf: number | null) => (hf === null ? "∞" : hf > 99 ? "99+" : (Math.floor(hf * 100 + 1e-9) / 100).toFixed(2));

export function PositionSummary() {
  const { address, connect, walletError, totals } = useApp();

  if (!address) {
    return (
      <section className="rounded-2xl border border-hair bg-meadow p-6 md:p-8">
        <h1 className="font-display text-3xl font-medium tracking-[-0.01em] md:text-4xl">Connect to see your position</h1>
        <p className="mt-3 max-w-[56ch] leading-relaxed text-mist">
          Dandelion works with the Meta Earth Wallet extension. Your ME Pass account connects as it is, and the app reads
          your ME ID from the chain.
        </p>
        <button type="button" onClick={connect} className="btn btn-primary mt-6">
          Connect wallet
        </button>
        {walletError && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {walletError}
          </p>
        )}
      </section>
    );
  }

  if (!totals) {
    return <section aria-busy="true" aria-label="Loading your position" className="h-48 rounded-2xl border border-hair bg-meadow" />;
  }

  const unknown = totals.unpriced.length > 0;
  const h = HEALTH[healthOf(totals.hf)];
  const used = totals.borrowCapUsd > 0 ? totals.debtUsd / totals.borrowCapUsd : totals.debtUsd > 0 ? Infinity : 0;

  return (
    <section className="grid gap-6 rounded-2xl border border-hair bg-meadow p-6 md:grid-cols-[auto_minmax(0,1fr)] md:gap-12 md:p-8">
      <div>
        <h1 className="text-sm text-mist">Health factor</h1>
        {unknown ? (
          <>
            <p className="mt-1 font-mono text-5xl tabular text-mist md:text-6xl">?</p>
            <p className="mt-1 max-w-48 text-sm text-mist">
              Unknown while {totals.unpriced.map((m) => m.asset.symbol).join(" and ")} has no price
            </p>
          </>
        ) : (
          <>
            <p className={`mt-1 font-mono text-5xl tabular md:text-6xl ${h.text}`}>{hfText(totals.hf)}</p>
            <p className={`mt-1 text-sm ${h.text}`}>{h.label}</p>
          </>
        )}
      </div>
      <div className="grid content-between gap-6">
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-4">
          {[
            ["Collateral", totals.collateralUsd],
            ["Debt", totals.debtUsd],
            ["Borrow limit", totals.borrowCapUsd],
          ].map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-sm text-mist">{k}</dt>
              <dd className="mt-1 font-mono text-lg tabular sm:text-xl">{usd(v as number)}</dd>
            </div>
          ))}
        </dl>
        <div>
          <div className="flex justify-between text-sm text-mist">
            <span>Borrow limit used</span>
            <span className={`font-mono tabular ${used > 1 ? "text-danger" : ""}`}>
              {used === Infinity ? "Over" : `${Math.round(used * 100)}%`}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-seed/10" role="presentation">
            <div
              className={`h-full origin-left rounded-full transition-transform duration-500 ${used > 1 ? "bg-danger" : h.bar}`}
              style={{ transform: `scaleX(${Math.min(used, 1)})` }}
            />
          </div>
          {used > 1 && (
            <p className="mt-2 text-xs text-mist">Debt is above your borrow limit, so new loans are paused. Repay or add collateral</p>
          )}
        </div>
      </div>
    </section>
  );
}
