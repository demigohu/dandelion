"use client";

import { Fragment, useState } from "react";
import { marketParams, position, users, type Position } from "@/lib/chain";
import { assetOf } from "@/lib/config";
import { formatUnits, parseUnits, shortAddress, unitsToInput, usd } from "@/lib/format";
import { usePoll } from "@/lib/usePoll";
import { sendToMarket } from "@/lib/wallet";
import { hfText } from "@/lib/health";
import { Empty, HeaderBand, TableBox, row, td, tdNum, th, thNum, wide } from "./ui";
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
    <>
      <HeaderBand
        title="Liquidations"
        line="Repay part of a debt below health 1.0 and receive that much collateral plus the asset's bonus. No ME ID needed."
        figures={data ? [{ label: "Below 1.0", value: `${data.length} ${data.length === 1 ? "position" : "positions"}`, tone: data.length ? "text-danger" : "" }] : []}
      />
      <div className="mx-auto max-w-[1440px] px-4 py-8 md:px-8">
        <section className="overflow-hidden rounded-2xl border border-hair">
          {data === null ? (
            <Empty>{error ? `Positions did not load (${error}). Retrying` : "Checking positions"}</Empty>
          ) : data.length === 0 ? (
            <Empty>Every position is above health 1.0 right now</Empty>
          ) : (
            <TableBox min={720}>
              <thead>
                <tr>
                  <th className={th}>Borrower</th>
                  <th className={thNum}>Health</th>
                  <th className={`${thNum} ${wide}`}>Debt</th>
                  <th className={`${thNum} ${wide}`}>Collateral</th>
                  <th className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.map((u) => (
                  <Fragment key={u.address}>
                    <tr className={row}>
                      <td className={`${td} font-mono`} title={u.address}>
                        {shortAddress(u.address)}
                        <span className="block text-xs text-ink-3 md:hidden">Debt {usd(u.position.valuation!.debt_usd)}</span>
                      </td>
                      <td className={`${tdNum} text-danger`}>{hfText(u.hf)}</td>
                      <td className={`${tdNum} ${wide}`}>{usd(u.position.valuation!.debt_usd)}</td>
                      <td className={`${tdNum} ${wide}`}>{usd(u.position.valuation!.collateral_usd)}</td>
                      <td className={`${td} text-right`}>
                        <button
                          type="button"
                          onClick={() => setTarget(target === u.address ? null : u.address)}
                          aria-expanded={target === u.address}
                          className="btn btn-sm btn-outline"
                        >
                          Liquidate
                        </button>
                      </td>
                    </tr>
                    {target === u.address && (
                      <tr className="bg-paper-2">
                        <td colSpan={5} className="px-5 pb-5 whitespace-normal">
                          <LiquidateForm user={u} onDone={() => setTarget(null)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </TableBox>
          )}
        </section>
      </div>
    </>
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
  if (!address) return <p className="mt-4 text-sm text-ink-3">Connect a wallet to liquidate</p>;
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

  const select = "rounded-lg border border-hair bg-paper px-3 py-2 text-sm";
  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 rounded-xl border border-hair bg-paper p-4 sm:grid-cols-2">
      <label className="grid gap-2 text-sm text-ink-3">
        Repay their
        <select value={debtKey} onChange={(e) => setDebtKey(e.target.value)} className={select}>
          {debts.map((r) => {
            const a = assetOf(r.asset)!;
            return <option key={a.key} value={a.key}>{a.symbol}</option>;
          })}
        </select>
      </label>
      <label className="grid gap-2 text-sm text-ink-3">
        Receive their
        <select value={collKey} onChange={(e) => setCollKey(e.target.value)} className={select}>
          {collaterals.map((r) => {
            const a = assetOf(r.asset)!;
            return <option key={a.key} value={a.key}>{a.symbol}</option>;
          })}
        </select>
      </label>
      <div className="grid gap-2 sm:col-span-2">
        <label htmlFor="liq-amount" className="text-sm text-ink-3">
          Amount to repay
        </label>
        <div className="flex items-center gap-2 rounded-lg border border-hair bg-paper px-4 focus-within:border-ink">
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
        <p id="liq-help" className={`text-xs ${tooMuch ? "text-danger" : "text-ink-3"}`}>
          {tooMuch
            ? `Your wallet holds ${formatUnits(wallet, debtMarket.asset.decimals)} ${debtMarket.asset.symbol}`
            : `You can repay up to ${formatUnits(maxRepay, debtMarket.asset.decimals)} ${debtMarket.asset.symbol} now`}
        </p>
      </div>
      <button
        type="submit"
        disabled={busy || !amount || tooMuch}
        className="btn bg-danger text-seed sm:col-span-2"
      >
        Liquidate
      </button>
    </form>
  );
}
