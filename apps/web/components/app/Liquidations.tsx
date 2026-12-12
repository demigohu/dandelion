"use client";

import { useState } from "react";
import { marketParams, position, users, type Position } from "@/lib/chain";
import { assetOf } from "@/lib/config";
import { formatUnits, parseUnits, shortAddress, unitsToInput, usd } from "@/lib/format";
import { usePoll } from "@/lib/usePoll";
import { sendToMarket } from "@/lib/wallet";
import { hfText } from "./PositionSummary";
import { useApp } from "./state";

type Unhealthy = { address: string; position: Position; hf: number };

// shortcut: scans the first 100 borrowers in the browser; the liquidator bot pages through all of them.
async function loadUnhealthy(): Promise<Unhealthy[]> {
  const list = await users();
  const more = list.length === 30 ? await users(list[29]) : [];
  const all = [...list, ...more, ...(more.length === 30 ? await users(more[29]) : [])].slice(0, 100);
  const positions = await Promise.all(all.map((a) => position(a).then((p) => ({ address: a, position: p }))));
  return positions.flatMap((x) => {
    const hf = x.position.valuation?.health_factor;
    return hf != null && Number(hf) < 1 ? [{ ...x, hf: Number(hf) }] : [];
  });
}

export function Liquidations() {
  const { mode, fixture } = useApp();
  const { data, error } = usePoll(`unhealthy:${mode ?? "chain"}`, async () => fixture?.unhealthy ?? loadUnhealthy(), 30_000);
  const [target, setTarget] = useState<string | null>(null);

  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-3xl font-medium tracking-[-0.01em]">Liquidations</h2>
        {data && data.length > 0 && (
          <span className="font-mono text-sm text-dim">
            {data.length} {data.length === 1 ? "position" : "positions"} below 1.0
          </span>
        )}
      </div>
      <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-mist">
        Anyone can repay part of a debt below health 1.0 and receive that much collateral plus the asset&apos;s bonus.
        You need no ME ID for it.
      </p>
      <div className="mt-4 rounded-2xl border border-hair">
        {data === null ? (
          <p className="p-5 text-sm text-mist">{error ? `Positions did not load (${error}). Retrying` : "Checking positions"}</p>
        ) : data.length === 0 ? (
          <p className="p-5 text-sm text-mist">Every position is above health 1.0 right now</p>
        ) : (
          <ul className="divide-y divide-hair">
            {data.map((u) => (
              <li key={u.address} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-sm" title={u.address}>
                      {shortAddress(u.address)}
                    </p>
                    <p className="font-mono text-xs text-mist">
                      Health <span className="text-danger">{hfText(u.hf)}</span> · debt {usd(u.position.valuation!.debt_usd)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTarget(target === u.address ? null : u.address)}
                    aria-expanded={target === u.address}
                    className="btn btn-quiet btn-sm text-danger"
                  >
                    Liquidate
                  </button>
                </div>
                {target === u.address && <LiquidateForm user={u} onDone={() => setTarget(null)} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function LiquidateForm({ user, onDone }: { user: Unhealthy; onDone(): void }) {
  const { address, markets, spendable, run, tx } = useApp();
  const debts = user.position.reserves.filter((r) => BigInt(r.borrowed) > 0n);
  const collaterals = user.position.reserves.filter((r) => r.collateral && BigInt(r.supplied) > 0n);
  const [debtKey, setDebtKey] = useState(assetOf(debts[0]?.asset)?.key ?? "");
  const [collKey, setCollKey] = useState(assetOf(collaterals[0]?.asset)?.key ?? "");
  const [input, setInput] = useState("");
  const params = usePoll("market-params", marketParams, 300_000).data;

  const debtMarket = markets?.find((m) => m.asset.key === debtKey);
  const collMarket = markets?.find((m) => m.asset.key === collKey);
  const debt = BigInt(debts.find((r) => assetOf(r.asset)?.key === debtKey)?.borrowed ?? 0);
  if (!address) return <p className="mt-4 text-sm text-mist">Connect a wallet to liquidate</p>;
  if (!debtMarket || !collMarket || !params) return null;

  // Same rule as the market (§6.6): all of the debt below `full_close_hf` or when the position is
  // too small to split, otherwise `close_factor` of it. The market refunds any excess.
  const full =
    user.hf < Number(params.full_close_hf) ||
    Number(user.position.valuation!.debt_usd) <= 2 * Number(params.min_leftover_usd);
  const maxRepay = full ? debt : (debt * BigInt(Math.round(Number(params.close_factor) * 10_000))) / 10_000n;
  const wallet = spendable(debtMarket);
  const amount = parseUnits(input, debtMarket.asset.decimals);
  const tooMuch = amount !== null && amount > wallet;
  const busy = tx?.phase === "wallet" || tx?.phase === "block";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || tooMuch) return;
    const ok = await run(`Liquidate ${shortAddress(user.address)}`, (onSent) =>
      sendToMarket(address, debtMarket.asset, amount, {
        liquidate: { user: user.address, collateral_asset: collMarket.asset.info, receive_shares: false },
      }, onSent),
    );
    if (ok) onDone();
  };

  const select = "rounded-xl border border-hair bg-night px-3 py-2 text-sm";
  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 rounded-xl border border-hair bg-meadow p-4 sm:grid-cols-2">
      <label className="grid gap-2 text-sm text-mist">
        Repay their
        <select value={debtKey} onChange={(e) => setDebtKey(e.target.value)} className={select}>
          {debts.map((r) => {
            const a = assetOf(r.asset)!;
            return <option key={a.key} value={a.key}>{a.symbol}</option>;
          })}
        </select>
      </label>
      <label className="grid gap-2 text-sm text-mist">
        Receive their
        <select value={collKey} onChange={(e) => setCollKey(e.target.value)} className={select}>
          {collaterals.map((r) => {
            const a = assetOf(r.asset)!;
            return <option key={a.key} value={a.key}>{a.symbol}</option>;
          })}
        </select>
      </label>
      <div className="grid gap-2 sm:col-span-2">
        <label htmlFor="liq-amount" className="text-sm text-mist">
          Amount to repay
        </label>
        <div className="flex items-center gap-2 rounded-xl border border-hair bg-night px-4 focus-within:border-pollen">
          <input
            id="liq-amount"
            inputMode="decimal"
            autoComplete="off"
            value={input}
            onChange={(e) => setInput(e.target.value.replace(",", "."))}
            aria-describedby="liq-help"
            aria-invalid={tooMuch}
            className="min-w-0 flex-1 bg-transparent py-2.5 font-mono tabular outline-none"
          />
          <button
            type="button"
            onClick={() => setInput(unitsToInput(maxRepay < wallet ? maxRepay : wallet, debtMarket.asset.decimals))}
            className="rounded-lg border border-hair px-2.5 py-1 text-xs transition-colors hover:border-seed/20"
          >
            Max
          </button>
        </div>
        <p id="liq-help" className={`text-xs ${tooMuch ? "text-danger" : "text-mist"}`}>
          {tooMuch
            ? `Your wallet holds ${formatUnits(wallet, debtMarket.asset.decimals)} ${debtMarket.asset.symbol}`
            : `You can repay up to ${formatUnits(maxRepay, debtMarket.asset.decimals)} ${debtMarket.asset.symbol} now`}
        </p>
      </div>
      <button
        type="submit"
        disabled={busy || !amount || tooMuch}
        className="btn bg-danger text-night sm:col-span-2"
      >
        Liquidate
      </button>
    </form>
  );
}
