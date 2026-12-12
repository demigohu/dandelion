"use client";

import type { Profile } from "@/lib/chain";
import { usd } from "@/lib/format";
import { TIERS, tierName } from "@/lib/tiers";
import { useNow } from "@/lib/useNow";
import { RootsMeter } from "../RootsMeter";
import { useApp } from "./state";

const duration = (s: number) => {
  const total = Math.ceil(s / 60), h = Math.floor(total / 60), m = total % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
};

function nextStep(p: Profile, now: number): string {
  if (!p.did) return "Create an ME ID in ME Pass to borrow. You can supply and earn without one.";
  if (!p.active) return "Your ME ID is not active. Activate it in ME Pass to borrow.";
  if (p.tier === "seed") return "Complete KYC in ME Pass to start borrowing as Sprout.";
  if (p.tier === "sprout") return "Reach KYC level 2 in ME Pass for Bloom: 80% of each asset's LTV and a 200 USD limit.";
  if (p.tier === "puff") return "You have the best terms in the pool. A liquidation would take them away.";
  const locked = now > 0 && p.roots.lockout_until > now;
  if (p.roots.ever_liquidated) {
    return locked
      ? `A past liquidation closed Puff for this ME ID. New Roots start again in ${duration(p.roots.lockout_until - now)}.`
      : "A past liquidation closed Puff for this ME ID. Bloom terms stay, and Roots still count.";
  }
  const left = 5 - p.roots.score;
  return `Earn ${left} more Root${left === 1 ? "" : "s"} for Puff: borrow at least 20 USD, then repay to zero after the cycle time (2 minutes on testnet).`;
}

export function IdentityCard() {
  const { address, profile, account } = useApp();
  const now = useNow(10_000);
  if (!address) return <TierGuide />;
  if (!profile || !account) {
    return <section aria-busy="true" aria-label="Loading your ME ID" className="h-80 rounded-2xl border border-hair bg-meadow" />;
  }

  const idDebtRaw = account.position.valuation?.identity_debt_usd;
  const idDebt = idDebtRaw == null ? null : Number(idDebtRaw);
  const limit = Number(profile.debt_limit_usd);
  const cycle = profile.roots.cycle;

  return (
    <section className="rounded-2xl border border-hair bg-meadow p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm text-mist">Your ME ID</h2>
        <span className="min-w-0 break-all font-mono text-xs text-dim">{profile.did ? `DID ${profile.did}` : "None"}</span>
      </div>
      <p className="mt-3 font-display text-5xl font-medium">{tierName(profile.tier)}</p>
      <p className="mt-1 text-sm text-mist">
        {profile.did ? `KYC level ${profile.kyc_level}` : "No ME ID"}
        {profile.tier !== "seed" && ` · ${Math.round(Number(profile.ltv_multiplier) * 100)}% of each asset's LTV`}
      </p>

      {profile.did && (
        <div className="mt-6">
          <div className="flex justify-between text-sm">
            <span className="text-mist">Roots</span>
            <span className="font-mono tabular">{profile.roots.score}/5</span>
          </div>
          <RootsMeter score={profile.roots.score} className="mt-2" />
          {cycle && <p className="mt-2 text-xs text-dim">Loan cycle open, peak {usd(cycle.peak_debt_usd)}</p>}
        </div>
      )}

      {profile.tier !== "seed" && (
        <div className="mt-6">
          <div className="flex justify-between gap-4 text-sm">
            <span className="text-mist">Debt limit for this ME ID</span>
            <span className={`shrink-0 whitespace-nowrap font-mono tabular ${idDebt !== null && idDebt > limit ? "text-danger" : ""}`}>
              {idDebt === null ? "Unavailable" : `${usd(idDebt)} / ${usd(limit, 0)}`}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-seed/10" role="presentation">
            <div
              className={`h-full origin-left rounded-full ${idDebt !== null && idDebt > limit ? "bg-danger" : "bg-seed/60"}`}
              style={{ transform: `scaleX(${Math.min((idDebt ?? 0) / limit, 1)})` }}
            />
          </div>
          <p className="mt-2 text-xs text-dim">
            {idDebt !== null && idDebt > limit
              ? "Interest pushed debt past the limit. Repay below it to borrow again"
              : "Counts debt from every wallet tied to this ME ID"}
          </p>
        </div>
      )}

      <p className="mt-6 border-t border-hair pt-4 text-sm leading-relaxed text-mist">{nextStep(profile, now)}</p>
    </section>
  );
}

function TierGuide() {
  return (
    <section className="rounded-2xl border border-hair bg-meadow p-6">
      <h2 className="text-lg font-medium">Your ME ID sets your limit</h2>
      <dl className="mt-4 grid gap-3 text-sm">
        {TIERS.map((t) => (
          <div key={t.id} className="grid grid-cols-[4.5rem_1fr] items-baseline gap-3">
            <dt className="font-display text-lg font-medium leading-tight">{t.name}</dt>
            <dd className="text-mist">
              {t.needs}. {t.id === "seed" ? "Supply and earn only." : `Up to ${usd(t.debtLimit, 0)} of debt.`}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
