"use client";

import { useEffect, useRef, useState } from "react";
import { CONTRACTS } from "@/lib/config";
import { apy, formatUnits, parseUnits, percent, unitsToInput, usd } from "@/lib/format";
import { healthStyle, hfText } from "@/lib/health";
import { toUsd } from "@/lib/market";
import { apply, holdingOf, limit, totals, type Action } from "@/lib/risk";
import { execute, sendToMarket } from "@/lib/wallet";
import { useApp } from "./state";

const VERB: Record<Action, string> = { supply: "Supply", withdraw: "Withdraw", borrow: "Borrow", repay: "Repay" };
const AVAILABLE: Record<Action, string> = { supply: "In wallet", withdraw: "Can withdraw", borrow: "Can borrow", repay: "To repay" };

/** Supply, withdraw, borrow and repay, in Aave's dialog layout (docs/DESIGN.md §8). */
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

  const phase = tx?.phase;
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
    const blocked = "blocked" in lim;
    const busy = phase === "wallet" || phase === "block";

    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!amount || tooMuch || blocked) return;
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

    // Like Aave, the button says what is missing before it says what it does.
    const cta = busy
      ? phase === "wallet" ? "Confirm in Meta Earth Wallet" : "Waiting for the block"
      : blocked ? "Not available"
      : invalid ? "Enter a number above 0"
      : !amount ? "Enter amount"
      : tooMuch ? "Amount above the limit"
      : `${VERB[action]} ${unitsToInput(amount, m.asset.decimals)} ${symbol}`;

    const rate = action === "supply" || action === "withdraw" ? m.reserve.state.liquidity_rate : m.reserve.state.borrow_rate;
    const firstSupply = action === "supply" && h.supplied === 0n;

    return (
      <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-display text-3xl tracking-[-0.01em]">
            {VERB[action]} {symbol}
          </h2>
          <button type="button" onClick={close} className="btn btn-sm btn-quiet">
            Close
          </button>
        </div>

        {blocked ? (
          <p role="alert" className="rounded-lg border border-caution/40 bg-paper-2 p-4 text-sm leading-relaxed">
            {lim.blocked}
          </p>
        ) : (
          <div className="grid gap-2">
            <label htmlFor="amount" className="label text-ink-3">
              Amount
            </label>
            <div className="rounded-lg border border-hair bg-paper-2 px-4 py-3 focus-within:border-ink">
              <div className="flex items-center gap-3">
                <input
                  id="amount"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={input}
                  onChange={(e) => setInput(e.target.value.replace(",", "."))}
                  aria-describedby="amount-help"
                  aria-invalid={tooMuch || invalid}
                  className="w-full min-w-0 flex-1 bg-transparent font-mono text-3xl tabular outline-none placeholder:text-ink-3 focus-visible:outline-none"
                />
                <span className="font-display text-lg">{symbol}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-3">
                <span className="font-mono tabular">{usd(amount ? toUsd(m, amount) : 0)}</span>
                <span>
                  {AVAILABLE[action]}: <span className="font-mono tabular text-ink">{formatUnits(lim.max, m.asset.decimals)}</span>
                  <button type="button" onClick={() => setInput(unitsToInput(lim.max, m.asset.decimals))} className="label ml-3 underline underline-offset-2 hover:text-ink">
                    Max
                  </button>
                </span>
              </div>
            </div>
            <p id="amount-help" className={`text-sm ${tooMuch || invalid ? "text-danger" : "text-ink-3"}`}>
              {tooMuch ? `At most ${formatUnits(lim.max, m.asset.decimals)} ${symbol}, set by ${lim.why}` : `The limit here is set by ${lim.why}`}
            </p>
          </div>
        )}

        <dl className="grid gap-3 border-t border-dashed border-ink/25 pt-5 text-sm">
          <Row k={action === "supply" || action === "withdraw" ? "Supply APY" : "Borrow APY"} v={percent(apy(rate))} />
          <div className="flex justify-between gap-4">
            <dt className="text-ink-2">Health factor</dt>
            {now.unpriced.length > 0 ? (
              <dd className="text-ink-3">Unknown while a price is missing</dd>
            ) : (
              <dd className="font-mono tabular">
                <span className={healthStyle(now.hf).text}>{hfText(now.hf)}</span>
                {next && (
                  <>
                    {" → "}
                    <span className={healthStyle(next.hf).text}>{hfText(next.hf)}</span>
                  </>
                )}
              </dd>
            )}
          </div>
          <Row
            k="Borrow limit left"
            v={`${usd(Math.max(0, now.borrowCapUsd - now.debtUsd))}${next ? ` → ${usd(Math.max(0, next.borrowCapUsd - next.debtUsd))}` : ""}`}
          />
          {firstSupply && <Row k="Counts as collateral" v={holdingOf(apply(holdings, action, m, 1n), m).collateral ? "Yes" : "No"} />}
        </dl>

        <button type="submit" disabled={busy || blocked || !amount || tooMuch} className="btn btn-primary h-12 w-full">
          {cta}
        </button>
        {phase === "error" && (
          <p role="alert" className="-mt-2 text-sm text-danger">
            {tx?.message}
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
      className="m-auto w-[min(100vw-2rem,30rem)] rounded-2xl border border-hair bg-paper p-6 text-ink backdrop:bg-forest-deep/50"
    >
      {body}
    </dialog>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-2">{k}</dt>
      <dd className="font-mono tabular">{v}</dd>
    </div>
  );
}
