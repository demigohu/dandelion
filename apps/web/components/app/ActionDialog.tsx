"use client";

import { useEffect, useRef, useState } from "react";
import { CONTRACTS } from "@/lib/config";
import { formatUnits, healthOf, parseUnits, unitsToInput, usd } from "@/lib/format";
import { apply, holdingOf, limit, totals, type Action } from "@/lib/risk";
import { execute, sendToMarket } from "@/lib/wallet";
import { HEALTH, hfText } from "./PositionSummary";
import { useApp } from "./state";

const VERB: Record<Action, string> = { supply: "Supply", withdraw: "Withdraw", borrow: "Borrow", repay: "Repay" };

export function ActionDialog() {
  const { dialog, close, address, markets, holdings, profile, account, spendable, run, tx } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [input, setInput] = useState("");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (dialog && !d.open) { setInput(""); d.showModal(); }
    if (!dialog && d.open) d.close();
  }, [dialog]);

  const busy = tx?.phase === "wallet" || tx?.phase === "block";
  const body = (() => {
    // Use the latest copy of the market; the one in `dialog` may be a poll or two old.
    const m = markets?.find((x) => x.asset.key === dialog?.market.asset.key);
    if (!dialog || !address || !account || !m) return null;
    const { action } = dialog;
    const symbol = m.asset.symbol;
    const mult = Number(profile?.ltv_multiplier ?? 0);
    const lim = limit(action, m, holdings, {
      wallet: spendable(m),
      profile,
      identityDebtUsd: Number(account.position.valuation?.identity_debt_usd ?? 0),
    });
    const amount = parseUnits(input, m.asset.decimals);
    const now = totals(holdings, mult);
    const next = amount && amount > 0n ? totals(apply(holdings, action, m, amount), mult) : null;
    const tooMuch = "max" in lim && amount !== null && amount > lim.max;
    const invalid = input !== "" && (amount === null || amount === 0n);
    const h = holdingOf(holdings, m);

    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!amount || tooMuch || "blocked" in lim) return;
      const label = `${VERB[action]} ${unitsToInput(amount, m.asset.decimals)} ${symbol}`;
      const ok = await run(label, (onSent) => {
        if (action === "supply") return sendToMarket(address, m.asset, amount, { supply: {} }, onSent);
        if (action === "repay") return sendToMarket(address, m.asset, amount, { repay: {} }, onSent);
        // Withdrawing everything passes no amount, so interest earned up to the block comes out too.
        if (action === "withdraw") {
          const all = amount === h.supplied ? null : amount.toString();
          return execute(address, CONTRACTS.market, { withdraw: { asset: m.asset.info, amount: all } }, undefined, onSent);
        }
        return execute(address, CONTRACTS.market, { borrow: { asset: m.asset.info, amount: amount.toString() } }, undefined, onSent);
      });
      if (ok) close();
    };

    const hfRow = (label: string, a: number | null, b: number | null | undefined) => (
      <div className="flex justify-between gap-4">
        <dt className="text-mist">{label}</dt>
        <dd className="font-mono tabular">
          <span className={HEALTH[healthOf(a)].text}>{hfText(a)}</span>
          {b !== undefined && (
            <>
              {" → "}
              <span className={HEALTH[healthOf(b)].text}>{hfText(b)}</span>
            </>
          )}
        </dd>
      </div>
    );

    return (
      <form onSubmit={submit} className="grid gap-6">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-display text-3xl font-medium">
            {VERB[action]} {symbol}
          </h2>
          <button type="button" onClick={close} className="rounded-full px-3 py-1 text-sm text-mist hover:text-seed">
            Close
          </button>
        </div>

        {"blocked" in lim ? (
          <p role="alert" className="rounded-xl border border-caution/40 bg-caution/10 p-4 text-sm leading-relaxed">
            {lim.blocked}
          </p>
        ) : (
          <div className="grid gap-2">
            <label htmlFor="amount" className="text-sm text-mist">
              Amount
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-hair bg-night px-4 focus-within:border-pollen">
              <input
                id="amount"
                inputMode="decimal"
                autoComplete="off"
                value={input}
                onChange={(e) => setInput(e.target.value.replace(",", "."))}
                aria-describedby="amount-help"
                aria-invalid={tooMuch || invalid}
                className="min-w-0 flex-1 bg-transparent py-3 font-mono text-xl tabular outline-none"
              />
              <span className="text-sm text-mist">{symbol}</span>
              <button
                type="button"
                onClick={() => setInput(unitsToInput(lim.max, m.asset.decimals))}
                className="rounded-full border border-hair px-3 py-1 text-xs hover:bg-seed/10"
              >
                Max
              </button>
            </div>
            <p id="amount-help" className={`text-sm ${tooMuch || invalid ? "text-danger" : "text-mist"}`}>
              {invalid
                ? "Enter a number above 0."
                : tooMuch
                  ? `At most ${formatUnits(lim.max, m.asset.decimals)} ${symbol}, set by ${lim.why}.`
                  : `Up to ${formatUnits(lim.max, m.asset.decimals)} ${symbol}, set by ${lim.why}.`}
            </p>
          </div>
        )}

        <dl className="grid gap-2 rounded-xl border border-hair p-4 text-sm">
          {hfRow("Health factor", now.hf, next?.hf)}
          <div className="flex justify-between gap-4">
            <dt className="text-mist">Borrow limit left</dt>
            <dd className="font-mono tabular">
              {usd(Math.max(0, now.borrowCapUsd - now.debtUsd))}
              {next && ` → ${usd(Math.max(0, next.borrowCapUsd - next.debtUsd))}`}
            </dd>
          </div>
          {action === "supply" && h.supplied === 0n && next && (
            <p className="text-xs text-mist">
              {holdingOf(apply(holdings, action, m, 1n), m).collateral
                ? `${symbol} will count as collateral.`
                : `${symbol} will earn interest but will not count as collateral.`}
            </p>
          )}
        </dl>

        <button
          type="submit"
          disabled={busy || "blocked" in lim || !amount || tooMuch}
          className="rounded-full bg-pollen px-6 py-3 text-sm font-semibold text-night transition-transform hover:-translate-y-px active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
        >
          {busy ? "Waiting for the wallet…" : VERB[action]}
        </button>
        {tx?.phase === "error" && (
          <p role="alert" className="-mt-2 text-sm text-danger">
            {tx.message}
          </p>
        )}
      </form>
    );
  })();

  return (
    <dialog
      ref={ref}
      onClose={close}
      aria-label={dialog ? `${VERB[dialog.action]} ${dialog.market.asset.symbol}` : undefined}
      className="m-auto w-[min(100vw-2rem,30rem)] rounded-2xl border border-hair bg-night-2 p-6 text-seed backdrop:bg-night/70 backdrop:backdrop-blur-sm"
    >
      {body}
    </dialog>
  );
}
