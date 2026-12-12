"use client";

import { healthOf, usd } from "@/lib/format";
import { useApp } from "./state";

export const HEALTH = {
  safe: { text: "text-good", bar: "bg-good", label: "Safe" },
  careful: { text: "text-caution", bar: "bg-caution", label: "Be careful" },
  danger: { text: "text-danger", bar: "bg-danger", label: "Close to liquidation" },
  none: { text: "text-seed", bar: "bg-good", label: "No debt" },
};

export const hfText = (hf: number | null) => (hf === null ? "∞" : hf > 99 ? "99+" : hf.toFixed(2));

export function PositionSummary() {
  const { address, connect, walletError, totals } = useApp();

  if (!address) {
    return (
      <section className="rounded-2xl border border-hair bg-meadow/40 p-6 md:p-8">
        <h1 className="font-display text-3xl font-medium md:text-4xl">Connect to see your position.</h1>
        <p className="mt-3 max-w-[56ch] leading-relaxed text-mist">
          Dandelion uses the Meta Earth Wallet extension. Your ME Pass account works as it is, and your ME ID is read on
          chain.
        </p>
        <button
          type="button"
          onClick={connect}
          className="mt-6 rounded-full bg-pollen px-6 py-3 text-sm font-semibold text-night transition-transform hover:-translate-y-px active:scale-[0.98]"
        >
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
    return <section aria-busy="true" className="h-[188px] animate-pulse rounded-2xl border border-hair bg-meadow/40" />;
  }

  const h = HEALTH[healthOf(totals.hf)];
  const used = totals.borrowCapUsd > 0 ? totals.debtUsd / totals.borrowCapUsd : 0;

  return (
    <section className="grid gap-6 rounded-2xl border border-hair bg-meadow/40 p-6 md:grid-cols-[auto_1fr] md:gap-12 md:p-8">
      <div>
        <p className="text-sm text-mist">Health factor</p>
        <p className={`mt-1 font-mono text-5xl tabular md:text-6xl ${h.text}`}>{hfText(totals.hf)}</p>
        <p className={`mt-1 text-sm ${h.text}`}>{h.label}</p>
      </div>
      <div className="grid content-between gap-6">
        <dl className="grid grid-cols-3 gap-4">
          <div>
            <dt className="text-sm text-mist">Collateral</dt>
            <dd className="mt-1 font-mono text-xl tabular">{usd(totals.collateralUsd)}</dd>
          </div>
          <div>
            <dt className="text-sm text-mist">Debt</dt>
            <dd className="mt-1 font-mono text-xl tabular">{usd(totals.debtUsd)}</dd>
          </div>
          <div>
            <dt className="text-sm text-mist">Borrow limit</dt>
            <dd className="mt-1 font-mono text-xl tabular">{usd(totals.borrowCapUsd)}</dd>
          </div>
        </dl>
        <div>
          <div className="flex justify-between text-sm text-mist">
            <span>Borrow limit used</span>
            <span className="font-mono tabular">{Math.round(used * 100)}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-seed/10" role="presentation">
            <div className={`h-full origin-left rounded-full transition-transform duration-500 ${h.bar}`} style={{ transform: `scaleX(${Math.min(used, 1)})` }} />
          </div>
        </div>
      </div>
    </section>
  );
}
