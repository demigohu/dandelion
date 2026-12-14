"use client";

import type { Profile } from "@/lib/chain";
import { apy, formatUnits, percent, usd } from "@/lib/format";
import { healthStyle, hfText } from "@/lib/health";
import { toUsd } from "@/lib/market";
import { limit, totals, type Holding } from "@/lib/risk";
import { tierName } from "@/lib/tiers";
import { useNow } from "@/lib/useNow";
import { CONTRACTS } from "@/lib/config";
import { execute } from "@/lib/wallet";
import { RootsMeter } from "../RootsMeter";
import { FaucetButton } from "./Faucet";
import { AssetCell, Empty, HeaderBand, Panel, TableBox, ValuePair, row, td, tdNum, th, thNum, wide } from "./ui";
import { useApp } from "./state";

export function Dashboard() {
  const { address, connect, walletError, totals: t, holdings, profile } = useApp();

  const netWorth = holdings.reduce((a, h) => a + (toUsd(h.market, h.supplied) ?? 0) - (toUsd(h.market, h.borrowed) ?? 0), 0);
  const used = t && t.borrowCapUsd > 0 ? t.debtUsd / t.borrowCapUsd : t && t.debtUsd > 0 ? Infinity : 0;
  const unknown = !!t?.unpriced.length;

  return (
    <>
      <HeaderBand
        title="Dashboard"
        line="Testnet pools on ME Hub. Test assets have no value."
        figures={
          t
            ? [
                { label: "Net worth", value: unknown ? "?" : usd(netWorth), tone: unknown ? "text-ink-3" : "" },
                { label: "Health factor", value: unknown ? "?" : hfText(t.hf), tone: unknown ? "text-ink-3" : healthStyle(t.hf).text },
                { label: "Borrow limit used", value: used === Infinity ? "Over" : `${Math.round(used * 100)}%`, tone: used > 1 ? "text-danger" : "" },
                { label: "Tier", value: profile ? tierName(profile.tier) : "-", tone: "font-display" },
              ]
            : []
        }
      />
      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-8 md:px-8">
        {!address ? (
          <section className="engraved flex flex-wrap items-center justify-between gap-6 p-8">
            <div>
              <h2 className="font-display text-3xl">Connect to see your positions</h2>
              <p className="mt-2 max-w-[60ch] text-ink-2">
                Dandelion works with the Meta Earth Wallet extension. Your ME Pass account connects as it is, and the app reads your
                ME ID from the chain.
              </p>
              {walletError && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {walletError}
                </p>
              )}
            </div>
            <button type="button" onClick={connect} className="btn btn-primary">
              Connect wallet
            </button>
          </section>
        ) : (
          <IdentityStrip />
        )}
        {unknown && (
          <p role="status" className="rounded-xl border border-caution/40 bg-paper-2 px-5 py-3 text-sm">
            Health is unknown while {t!.unpriced.map((m) => m.asset.symbol).join(" and ")} has no oracle price. Supply and repay still work.
          </p>
        )}
        <div className="grid gap-6 xl:grid-cols-2">
          <YourSupplies />
          <YourBorrows />
          <AssetsToSupply />
          <AssetsToBorrow />
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------

function nextStep(p: Profile, now: number): string {
  if (!p.did) return "Create an ME ID in ME Pass to borrow. You can supply and earn without one.";
  if (!p.active) return "Your ME ID is not active. Activate it in ME Pass to borrow.";
  if (p.tier === "seed") return "Complete KYC in ME Pass to start borrowing as Sprout.";
  if (p.tier === "sprout") return "Reach KYC level 2 in ME Pass for Bloom: 80% of each asset's LTV and a 200 USD limit.";
  if (p.tier === "puff") return "You have the best terms in the pool. A liquidation would take them away.";
  if (p.roots.ever_liquidated) {
    const locked = now > 0 && p.roots.lockout_until > now;
    if (!locked) return "A past liquidation closed Puff for this ME ID. Bloom terms stay, and Roots still count.";
    const total = Math.ceil((p.roots.lockout_until - now) / 60), h = Math.floor(total / 60), m = total % 60;
    return `A past liquidation closed Puff for this ME ID. New Roots start again in ${h > 0 ? `${h} h ${m} min` : `${m} min`}.`;
  }
  const left = 5 - p.roots.score;
  return `Earn ${left} more Root${left === 1 ? "" : "s"} for Puff: borrow at least 20 USD, then repay to zero after the cycle time (2 minutes on testnet).`;
}

/** The ME ID card laid flat: the one strip that is not Aave (§8). */
function IdentityStrip() {
  const { profile, account } = useApp();
  const now = useNow(10_000);
  if (!profile || !account) return <section aria-busy="true" aria-label="Loading your ME ID" className="engraved h-36" />;

  const idDebtRaw = account.position.valuation?.identity_debt_usd;
  const idDebt = idDebtRaw == null ? null : Number(idDebtRaw);
  const limitUsd = Number(profile.debt_limit_usd);
  const over = idDebt !== null && idDebt > limitUsd;

  return (
    <section className="engraved grid gap-6 p-6 md:grid-cols-[auto_1fr_1fr_1.4fr] md:items-center md:gap-10 md:p-8">
      <div>
        <p className="label text-ink-3">Your ME ID</p>
        <p className="mt-1 font-display text-4xl font-bold uppercase tracking-[-0.02em] text-forest">{tierName(profile.tier)}</p>
        <p className="mt-1 break-all font-mono text-xs text-ink-3">
          {profile.did ? `DID ${profile.did} · KYC level ${profile.kyc_level}` : "No ME ID"}
        </p>
      </div>
      {profile.did ? (
        <div>
          <div className="flex justify-between text-sm">
            <span className="label text-ink-3">Roots</span>
            <span className="font-mono tabular">{profile.roots.score}/5</span>
          </div>
          <RootsMeter score={profile.roots.score} className="mt-2" />
          {profile.roots.cycle && <p className="mt-2 text-xs text-ink-3">Loan cycle open, peak {usd(profile.roots.cycle.peak_debt_usd)}</p>}
        </div>
      ) : (
        <div />
      )}
      {profile.tier !== "seed" ? (
        <div>
          <div className="flex justify-between gap-3 text-sm">
            <span className="label text-ink-3">Debt limit</span>
            <span className={`whitespace-nowrap font-mono tabular ${over ? "text-danger" : ""}`}>
              {idDebt === null ? "Unavailable" : `${usd(idDebt)} / ${usd(limitUsd, 0)}`}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/10" role="presentation">
            <div className={`h-full origin-left rounded-full ${over ? "bg-danger" : "bg-forest"}`} style={{ transform: `scaleX(${Math.min((idDebt ?? 0) / limitUsd, 1)})` }} />
          </div>
          <p className="mt-2 text-xs text-ink-3">{over ? "Interest pushed debt past the limit. Repay below it to borrow again" : "Across every wallet tied to this ME ID"}</p>
        </div>
      ) : (
        <div />
      )}
      <p className="text-sm leading-relaxed text-ink-2 md:border-l md:border-hair md:pl-8">{nextStep(profile, now)}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------

/** Why the collateral switch of `h` cannot flip right now, or null if it can. */
function collateralBlock(h: Holding, hs: Holding[]): string | null {
  const p = h.market.reserve.config.params;
  if (Number(p.max_ltv) === 0) return `${h.market.asset.symbol} cannot be collateral`;
  const others = hs.filter((x) => x !== h && x.collateral && x.supplied > 0n);
  if (!h.collateral) {
    if (p.debt_ceiling_usd && others.length) return `${h.market.asset.symbol} is isolated, so it must be your only collateral`;
    if (others.some((x) => x.market.reserve.config.params.debt_ceiling_usd)) return "Turn off isolated collateral before adding other collateral";
    return null;
  }
  const after = totals(hs.map((x) => (x === h ? { ...x, collateral: false } : x)), 1);
  if (after.debtUsd > 0 && after.debtUsd > after.withdrawCapUsd * 0.995) return "Your debt needs this collateral";
  return null;
}

function YourSupplies() {
  const { address, holdings, account, open, run, tx } = useApp();
  const rows = holdings.filter((h) => h.supplied > 0n);
  const busy = tx?.phase === "wallet" || tx?.phase === "block";
  const toggle = (h: Holding) =>
    run(`${h.collateral ? "Stop using" : "Use"} ${h.market.asset.symbol} as collateral`, (onSent) =>
      execute(address!, CONTRACTS.market, { set_collateral: { asset: h.market.asset.info, enabled: !h.collateral } }, undefined, onSent),
    );

  return (
    <Panel title="Your supplies">
      {!address || !account ? (
        <Empty>{address ? "Loading" : "Connect a wallet to see what you supply"}</Empty>
      ) : rows.length === 0 ? (
        <Empty>Nothing supplied yet</Empty>
      ) : (
        <TableBox>
          <thead>
            <tr>
              <th className={th}>Asset</th>
              <th className={thNum}>Balance</th>
              <th className={`${thNum} ${wide}`}>APY</th>
              <th className={`${th} ${wide}`}>Collateral</th>
              <th className={th}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => {
              const block = collateralBlock(h, holdings);
              return (
                <tr key={h.market.asset.key} className={row}>
                  <td className={td}>
                    <AssetCell m={h.market} />
                    <label className="mt-1 flex items-center gap-1.5 text-xs text-ink-3 md:hidden">
                      <input type="checkbox" checked={h.collateral} disabled={busy || block !== null} onChange={() => toggle(h)} className="size-3.5 accent-forest" />
                      Collateral
                    </label>
                  </td>
                  <td className={tdNum}><ValuePair m={h.market} amount={h.supplied} /></td>
                  <td className={`${tdNum} ${wide}`}>{percent(apy(h.market.reserve.state.liquidity_rate))}</td>
                  <td className={`${td} ${wide} whitespace-normal md:min-w-52`}>
                    <label className="flex items-start gap-2">
                      <input type="checkbox" checked={h.collateral} disabled={busy || block !== null} onChange={() => toggle(h)} className="mt-0.5 size-4 shrink-0 accent-forest" />
                      <span className="text-xs leading-snug text-ink-3">
                        {block ?? (h.collateral ? "On" : "Off")}
                      </span>
                    </label>
                  </td>
                  <td className={`${td} text-right`}>
                    <button type="button" className="btn btn-sm btn-quiet" onClick={() => open("withdraw", h.market)}>Withdraw</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableBox>
      )}
    </Panel>
  );
}

function YourBorrows() {
  const { address, holdings, account, totals: t, open } = useApp();
  const rows = holdings.filter((h) => h.borrowed > 0n);
  return (
    <Panel
      title="Your borrows"
      aside={t?.isolated && <span className="label rounded-full bg-paper-2 px-3 py-1.5 text-ink-2">Isolated: {t.isolated.asset.symbol}</span>}
    >
      {!address || !account ? (
        <Empty>{address ? "Loading" : "Connect a wallet to see what you borrow"}</Empty>
      ) : rows.length === 0 ? (
        <Empty>Nothing borrowed yet</Empty>
      ) : (
        <TableBox>
          <thead>
            <tr>
              <th className={th}>Asset</th>
              <th className={thNum}>Debt</th>
              <th className={`${thNum} ${wide}`}>APY</th>
              <th className={th}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => (
              <tr key={h.market.asset.key} className={row}>
                <td className={td}><AssetCell m={h.market} /></td>
                <td className={tdNum}><ValuePair m={h.market} amount={h.borrowed} /></td>
                <td className={`${tdNum} ${wide}`}>{percent(apy(h.market.reserve.state.borrow_rate))}</td>
                <td className={`${td} text-right`}>
                  <button type="button" className="btn btn-sm btn-quiet" onClick={() => open("repay", h.market)}>Repay</button>
                </td>
              </tr>
            ))}
          </tbody>
        </TableBox>
      )}
    </Panel>
  );
}

function AssetsToSupply() {
  const { address, markets, marketsError, spendable, open } = useApp();
  return (
    <Panel title="Assets to supply" aside={address && <FaucetButton address={address} />}>
      {!markets ? (
        <Empty>{marketsError ? `ME Hub testnet is not answering (${marketsError}). Retrying` : "Loading markets"}</Empty>
      ) : (
        <TableBox>
          <thead>
            <tr>
              <th className={th}>Asset</th>
              <th className={thNum}>In wallet</th>
              <th className={thNum}>APY</th>
              <th className={`${th} ${wide}`}>Can be collateral</th>
              <th className={th}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {markets.map((m) => {
              const p = m.reserve.config.params;
              return (
                <tr key={m.asset.key} className={row}>
                  <td className={td}><AssetCell m={m} sub={usd(m.price)} /></td>
                  <td className={tdNum}>{address ? formatUnits(spendable(m), m.asset.decimals) : "-"}</td>
                  <td className={tdNum}>{percent(apy(m.reserve.state.liquidity_rate))}</td>
                  <td className={`${td} ${wide}`}>
                    {Number(p.max_ltv) === 0 ? "No" : p.debt_ceiling_usd ? <span className="label rounded-full bg-paper-2 px-2.5 py-1 text-ink-2">Isolated</span> : "Yes"}
                  </td>
                  <td className={`${td} text-right`}>
                    <button type="button" className="btn btn-sm btn-quiet" disabled={!address} onClick={() => open("supply", m)}>Supply</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableBox>
      )}
    </Panel>
  );
}

function AssetsToBorrow() {
  const { address, markets, holdings, profile, account, spendable, open } = useApp();
  const borrowable = markets?.filter((m) => m.reserve.config.params.borrow_enabled) ?? [];
  return (
    <Panel title="Assets to borrow">
      {!markets ? (
        <Empty>Loading markets</Empty>
      ) : (
        <TableBox>
          <thead>
            <tr>
              <th className={th}>Asset</th>
              <th className={thNum}>Available to you</th>
              <th className={`${thNum} ${wide}`}>APY</th>
              <th className={th}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {borrowable.map((m) => {
              const lim =
                address && account
                  ? limit("borrow", m, holdings, { wallet: spendable(m), profile, identityDebtUsd: Number(account.position.valuation?.identity_debt_usd ?? 0) })
                  : null;
              return (
                <tr key={m.asset.key} className={row}>
                  <td className={td}>
                    <AssetCell
                      m={m}
                      sub={
                        <>
                          <span className="hidden md:inline">{usd(m.price)}</span>
                          <span className="md:hidden">APY {percent(apy(m.reserve.state.borrow_rate))}</span>
                        </>
                      }
                    />
                  </td>
                  <td className={tdNum}>
                    {lim && "max" in lim ? <ValuePair m={m} amount={lim.max} /> : <span className="font-sans text-ink-3" title={lim && "blocked" in lim ? lim.blocked : undefined}>None</span>}
                  </td>
                  <td className={`${tdNum} ${wide}`}>{percent(apy(m.reserve.state.borrow_rate))}</td>
                  <td className={`${td} text-right`}>
                    <button type="button" className="btn btn-sm btn-quiet" disabled={!address} onClick={() => open("borrow", m)}>Borrow</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableBox>
      )}
    </Panel>
  );
}
