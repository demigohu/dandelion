"use client";

import { Fragment, useState } from "react";
import { apy, percent, usd } from "@/lib/format";
import { toUsd, type Market } from "@/lib/market";
import { useNow } from "@/lib/useNow";
import { AssetCell, Empty, HeaderBand, TableBox, ValuePair, row, td, tdNum, th, thNum, wide } from "./ui";
import { useApp } from "./state";

const ago = (s: number) =>
  s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`;

const sum = (ms: Market[], f: (m: Market) => bigint) => ms.reduce((a, m) => a + (toUsd(m, f(m)) ?? 0), 0);

export function MarketsPage() {
  const { markets, marketsError, address, profile, spendable, open } = useApp();
  const [query, setQuery] = useState("");
  const [inWallet, setInWallet] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const now = useNow(30_000);
  const mult = Number(profile?.ltv_multiplier ?? 0);

  // Without a wallet every balance is 0, so the filter would hide everything behind a disabled box.
  const walletOnly = inWallet && !!address;
  const shown = (markets ?? []).filter(
    (m) => m.asset.symbol.toLowerCase().includes(query.trim().toLowerCase()) && (!walletOnly || spendable(m) > 0n),
  );
  const all = markets ?? [];
  const unpriced = all.filter((m) => m.price === null);

  return (
    <>
      <HeaderBand
        title="Markets"
        line="Every pool on Dandelion, with rates that follow how much is lent out."
        figures={
          markets
            ? [
                { label: "Supplied", value: usd(sum(all, (m) => BigInt(m.reserve.total_supplied))) },
                { label: "Borrowed", value: usd(sum(all, (m) => BigInt(m.reserve.total_borrowed))) },
                { label: "Treasury", value: usd(sum(all, (m) => BigInt(m.reserve.treasury_balance))) },
                {
                  label: "Bad debt written off",
                  value: usd(sum(all, (m) => BigInt(m.reserve.state.total_deficit_covered) + BigInt(m.reserve.state.total_deficit_socialized))),
                },
              ]
            : []
        }
      />
      <div className="mx-auto grid max-w-[1440px] gap-4 px-4 py-8 md:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="w-full max-w-sm">
            <span className="sr-only">Search assets</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by symbol"
              className="h-11 w-full rounded-lg border border-hair bg-paper px-4 text-sm placeholder:text-ink-3 focus:border-ink focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={walletOnly} onChange={(e) => setInWallet(e.target.checked)} disabled={!address} className="size-4 accent-forest" />
            In wallet only
          </label>
        </div>
        {unpriced.length > 0 && (
          <p className="text-xs text-ink-3">Totals leave out {unpriced.map((m) => m.asset.symbol).join(" and ")} while {unpriced.length === 1 ? "it has" : "they have"} no price</p>
        )}

        <section className="overflow-hidden rounded-2xl border border-hair">
          {!markets ? (
            <Empty>{marketsError ? `ME Hub testnet is not answering (${marketsError}). Retrying` : "Loading markets"}</Empty>
          ) : shown.length === 0 ? (
            <Empty>No asset matches. Clear the search or the In wallet filter</Empty>
          ) : (
            <TableBox min={980}>
              <thead>
                <tr>
                  <th className={th}>Asset</th>
                  <th className={`${thNum} ${wide}`}>Total supplied</th>
                  <th className={thNum}>Supply APY</th>
                  <th className={`${thNum} ${wide}`}>Total borrowed</th>
                  <th className={`${thNum} ${wide}`}>Borrow APY</th>
                  <th className={`${thNum} ${wide}`}>Available</th>
                  <th className={`${thNum} ${wide}`} title="The share of this asset's value you can borrow against, for your tier">Borrow up to</th>
                  <th className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => {
                  const p = m.reserve.config.params;
                  const ltv = Number(p.max_ltv);
                  const status = m.reserve.config.status;
                  const open_ = detail === m.asset.key;
                  return (
                    <Fragment key={m.asset.key}>
                      <tr className={row}>
                        <td className={td}>
                          <AssetCell
                            m={m}
                            sub={
                              <>
                                <span className={m.price === null ? "text-caution" : ""}>{usd(m.price)}</span>
                                {status !== "active" && <span className="ml-2 text-caution">{status === "frozen" ? "Frozen" : "Paused"}</span>}
                              </>
                            }
                          />
                        </td>
                        <td className={`${tdNum} ${wide}`}><ValuePair m={m} amount={m.reserve.total_supplied} /></td>
                        <td className={tdNum}>{percent(apy(m.reserve.state.liquidity_rate))}</td>
                        <td className={`${tdNum} ${wide}`}>{p.borrow_enabled ? <ValuePair m={m} amount={m.reserve.total_borrowed} /> : <span className="font-sans text-ink-3">Collateral only</span>}</td>
                        <td className={`${tdNum} ${wide}`}>{p.borrow_enabled ? percent(apy(m.reserve.state.borrow_rate)) : "-"}</td>
                        <td className={`${tdNum} ${wide}`}>{p.borrow_enabled ? <ValuePair m={m} amount={m.reserve.state.cash} /> : "-"}</td>
                        <td className={`${tdNum} ${wide}`}>
                          {ltv === 0 ? "None" : !address || !profile ? `up to ${percent(ltv, 0)}` : profile.tier === "seed" ? <span className="font-sans text-ink-3">Needs ME ID</span> : percent(ltv * mult, 0)}
                          {p.debt_ceiling_usd && <span className="block font-sans text-xs text-ink-3">Isolated</span>}
                        </td>
                        <td className={`${td} text-right`}>
                          <div className="flex justify-end gap-2">
                            <button type="button" className="btn btn-sm btn-quiet hidden md:inline-flex" disabled={!address} onClick={() => open("supply", m)}>Supply</button>
                            <button type="button" className="btn btn-sm btn-outline" aria-expanded={open_} onClick={() => setDetail(open_ ? null : m.asset.key)}>
                              Details
                            </button>
                          </div>
                        </td>
                      </tr>
                      {open_ && (
                        <tr className="bg-paper-2">
                          <td colSpan={8} className="px-5 py-5">
                            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 text-sm md:grid-cols-4">
                              <Detail k="Total supplied" v={`${(Number(m.reserve.total_supplied) / 10 ** m.asset.decimals).toLocaleString("en-US")} ${m.asset.symbol}`} />
                              <Detail k="Borrow APY" v={p.borrow_enabled ? percent(apy(m.reserve.state.borrow_rate)) : "Collateral only"} />
                              <Detail k="Available to borrow" v={p.borrow_enabled ? `${(Number(m.reserve.state.cash) / 10 ** m.asset.decimals).toLocaleString("en-US")} ${m.asset.symbol}` : "None"} />
                              <Detail k="Oracle price" v={m.price === null ? "Stale or paused" : `${usd(m.price)}${m.priceUpdatedAt && now ? `, ${m.asset.symbol === "testUSD" ? "fixed" : `updated ${ago(now - m.priceUpdatedAt)}`}` : ""}`} />
                              <Detail k="Max LTV (Puff)" v={percent(ltv, 0)} />
                              <Detail k="Liquidation at" v={percent(p.liquidation_threshold, 0)} />
                              <Detail k="Liquidation bonus" v={percent(p.liquidation_bonus, 1)} />
                              <Detail k="Lent out" v={percent(m.reserve.utilization, 1)} />
                              <Detail k="Supply cap" v={p.supply_cap ? `${(Number(p.supply_cap) / 10 ** m.asset.decimals).toLocaleString("en-US")} ${m.asset.symbol}` : "None"} />
                              <Detail k="Debt ceiling" v={p.debt_ceiling_usd ? usd(p.debt_ceiling_usd, 0) : "None"} />
                              <Detail k="Borrowable in isolation" v={p.borrowable_in_isolation ? "Yes" : "No"} />
                            </dl>
                            <button type="button" className="btn btn-sm btn-quiet mt-5 md:hidden" disabled={!address} onClick={() => open("supply", m)}>
                              Supply {m.asset.symbol}
                            </button>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </TableBox>
          )}
        </section>
      </div>
    </>
  );
}

function Detail({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="label text-ink-3">{k}</dt>
      <dd className="mt-1 font-mono tabular">{v}</dd>
    </div>
  );
}
