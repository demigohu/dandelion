"use client";

import { usd } from "@/lib/format";
import { loadMarketsShared, toUsd } from "@/lib/market";
import { TIERS } from "@/lib/tiers";
import { usePoll } from "@/lib/usePoll";

const limits = TIERS.map((t) => t.debtLimit).filter((l) => l > 0);
const RANGE = `${usd(Math.min(...limits), 0)} to ${usd(Math.max(...limits), 0)}`;

/** Live figures under the hero, the way lending sites lead with their numbers. */
export function HeroStats() {
  const { data } = usePoll("markets", loadMarketsShared, 30_000);
  const supplied = data?.reduce((a, m) => a + (toUsd(m, m.reserve.total_supplied) ?? 0), 0);
  // An asset without an oracle price adds $0 above, so say which ones are left out.
  const unpriced = data?.filter((m) => m.price === null).map((m) => m.asset.symbol) ?? [];

  return (
    <dl className="hero-in mt-14 grid w-full max-w-2xl grid-cols-1 border-y border-hair text-center [--d:360ms] sm:grid-cols-2">
      <Stat
        label="Supplied on testnet"
        value={supplied === undefined ? null : usd(supplied)}
        note={unpriced.length ? `Excludes ${unpriced.join(" and ")}, ${unpriced.length === 1 ? "which has" : "which have"} no price right now` : undefined}
      />
      <Stat label="Debt limit per ME ID" value={RANGE} />
    </dl>
  );
}

function Stat({ label, value, note }: { label: string; value: string | null; note?: string }) {
  return (
    <div className="border-hair px-4 py-5 sm:border-l sm:first:border-l-0">
      <dt className="label text-ink-3">{label}</dt>
      <dd className="mt-2 min-h-8 font-mono text-2xl tabular">{value ?? <span className="text-ink-3">...</span>}</dd>
      {note && <dd className="mt-1 text-xs text-ink-3">{note}</dd>}
    </div>
  );
}
