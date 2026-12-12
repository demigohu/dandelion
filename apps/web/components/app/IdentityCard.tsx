"use client";

import type { Profile } from "@/lib/chain";
import { usd } from "@/lib/format";
import { TIERS, tierName } from "@/lib/tiers";
import { useNow } from "@/lib/useNow";
import { useApp } from "./state";

function nextStep(p: Profile, now: number): string {
  if (!p.did) return "Create an ME ID in ME Pass to borrow. You can supply and earn without one.";
  if (!p.active) return "Your ME ID is not active. Activate it in ME Pass to borrow.";
  if (p.tier === "seed") return "Complete KYC in ME Pass to start borrowing as Sprout.";
  if (p.tier === "sprout") return "Reach KYC level 2 in ME Pass for Bloom: 80% of each asset's LTV and a 200 USD limit.";
  if (p.tier === "puff") return "You have the best terms in the pool. A liquidation would take them away.";
  if (p.roots.ever_liquidated) return "A past liquidation closed Puff for this ME ID. Bloom terms stay.";
  if (p.roots.lockout_until > now && now > 0) {
    const min = Math.ceil((p.roots.lockout_until - now) / 60);
    return `Roots are paused for ${min} more minute${min === 1 ? "" : "s"} after a liquidation.`;
  }
  const left = 5 - p.roots.score;
  return `Earn ${left} more Root${left === 1 ? "" : "s"} for Puff: borrow at least 20 USD, then repay to zero after the cycle time (2 minutes on testnet).`;
}

export function IdentityCard() {
  const { address, profile, account } = useApp();
  const now = useNow(10_000);
  if (!address) return <TierGuide />;
  if (!profile || !account) {
    return <section aria-busy="true" className="h-[300px] animate-pulse rounded-2xl border border-hair bg-meadow/40" />;
  }

  const idDebt = Number(account.position.valuation?.identity_debt_usd ?? 0);
  const limit = Number(profile.debt_limit_usd);
  const cycle = profile.roots.cycle;

  return (
    <section className="rounded-2xl border border-hair bg-meadow/40 p-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-sm text-mist">Your ME ID</h2>
        <span className="font-mono text-xs text-mist">{profile.did ? `DID ${profile.did}` : "None"}</span>
      </div>
      <p className="mt-3 font-display text-5xl font-semibold">{tierName(profile.tier)}</p>
      <p className="mt-1 text-sm text-mist">
        {profile.did ? `KYC level ${profile.kyc_level}` : "No ME ID"}
        {profile.tier !== "seed" && ` · ${Math.round(Number(profile.ltv_multiplier) * 100)}% of each asset's LTV`}
      </p>

      <div className="mt-6">
        <div className="flex justify-between text-sm">
          <span className="text-mist">Roots</span>
          <span className="font-mono tabular">{profile.roots.score}/5</span>
        </div>
        <ol aria-label={`Roots ${profile.roots.score} of 5`} className="mt-2 flex gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n} className={`h-2 flex-1 rounded-full ${n <= profile.roots.score ? "bg-pollen" : "bg-seed/10"}`} />
          ))}
        </ol>
        {cycle && (
          <p className="mt-2 text-xs text-mist">Loan cycle open, peak {usd(cycle.peak_debt_usd)}.</p>
        )}
      </div>

      {profile.tier !== "seed" && (
        <div className="mt-6">
          <div className="flex justify-between text-sm">
            <span className="text-mist">Debt limit for this ME ID</span>
            <span className="font-mono tabular">
              {usd(idDebt)} / {usd(limit, 0)}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-seed/10" role="presentation">
            <div className="h-full origin-left rounded-full bg-pollen" style={{ transform: `scaleX(${Math.min(idDebt / limit, 1)})` }} />
          </div>
          <p className="mt-2 text-xs text-mist">Counts debt from every wallet tied to this ME ID.</p>
        </div>
      )}

      <p className="mt-6 border-t border-hair pt-4 text-sm leading-relaxed text-mist">{nextStep(profile, now)}</p>
    </section>
  );
}

function TierGuide() {
  return (
    <section className="rounded-2xl border border-hair bg-meadow/40 p-6">
      <h2 className="text-lg font-semibold">Your ME ID sets your limit</h2>
      <dl className="mt-4 grid gap-3 text-sm">
        {TIERS.map((t) => (
          <div key={t.id} className="grid grid-cols-[4.5rem_1fr] gap-3">
            <dt className="font-display text-lg font-semibold leading-tight">{t.name}</dt>
            <dd className="text-mist">
              {t.needs}.{" "}
              {t.id === "seed" ? "Supply and earn only." : `Up to ${usd(t.debtLimit, 0)} of debt.`}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
