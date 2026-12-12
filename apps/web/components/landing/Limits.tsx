"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { TIERS } from "@/lib/tiers";
import { usd } from "@/lib/format";
import { Reveal } from "../Reveal";

const COLLATERAL = [
  { symbol: "MEC", maxLtv: 0.5 },
  { symbol: "testBTC", maxLtv: 0.7 },
];

export function Limits() {
  const reduce = useReducedMotion();
  const [asset, setAsset] = useState(COLLATERAL[0]);
  const [value, setValue] = useState(1000);

  const rows = TIERS.filter((t) => t.id !== "seed").map((t) => {
    const byLtv = value * asset.maxLtv * t.multiplier;
    return { ...t, byLtv, borrow: Math.min(byLtv, t.debtLimit), byLimit: t.debtLimit < byLtv };
  });
  const scale = Math.max(...rows.map((r) => r.byLtv), 1);

  return (
    <section id="limits" className="scroll-mt-16 bg-night-2 py-24 md:py-32">
      <div className="mx-auto grid max-w-[1400px] gap-12 px-4 md:grid-cols-[1fr_1.25fr] md:gap-20 md:px-10">
        <Reveal>
          <h2 className="font-display text-4xl font-medium leading-[1.05] tracking-[-0.02em] text-balance md:text-6xl">
            Two limits. The smaller one wins
          </h2>
          <p className="mt-6 max-w-[46ch] leading-relaxed text-mist md:text-lg">
            Your tier sets the share of your collateral you can borrow against. It also caps the total debt of your ME ID,
            whichever wallets it uses.
          </p>
          <dl className="mt-10 grid gap-4 text-sm">
            {TIERS.map((t) => (
              <div key={t.id} className="grid grid-cols-[6rem_1fr] items-baseline gap-4">
                <dt className="font-display text-xl font-medium">{t.name}</dt>
                <dd className="text-mist">{t.needs}</dd>
              </div>
            ))}
          </dl>
        </Reveal>

        <Reveal delay={0.05} className="rounded-2xl border border-hair bg-meadow p-6 md:p-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <fieldset>
              <legend className="mb-2 text-sm text-mist">Collateral</legend>
              <div className="flex gap-2">
                {COLLATERAL.map((c) => (
                  <button
                    key={c.symbol}
                    type="button"
                    aria-pressed={asset === c}
                    onClick={() => setAsset(c)}
                    className={`btn btn-sm border ${asset === c ? "border-seed/40 bg-seed/10 text-seed" : "border-hair text-mist hover:text-seed"}`}
                  >
                    {c.symbol}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="grid min-w-56 flex-1 gap-2 text-sm text-mist">
              <span>
                Worth <span className="font-mono text-seed tabular">{usd(value, 0)}</span>
              </span>
              <input
                type="range"
                min={50}
                max={2000}
                step={50}
                value={value}
                onChange={(e) => setValue(Number(e.target.value))}
                className="accent-pollen"
              />
            </label>
          </div>

          <ul className="mt-10 grid gap-6">
            {rows.map((r) => (
              <li key={r.id}>
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-display text-xl font-medium">{r.name}</span>
                  <span className="font-mono text-lg tabular">{usd(r.borrow, 0)}</span>
                </div>
                <motion.div
                  className={`mt-2 h-2 origin-left rounded-full ${r.id === "puff" ? "bg-pollen" : "bg-seed/35"}`}
                  animate={{ scaleX: r.borrow / scale }}
                  transition={{ duration: reduce ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                />
                <p className="mt-2 text-xs text-mist">
                  {r.byLimit
                    ? `Capped by the ${usd(r.debtLimit, 0)} debt limit`
                    : `Capped at ${Math.round(asset.maxLtv * r.multiplier * 100)}% of the collateral`}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-8 border-t border-hair pt-6 text-sm leading-relaxed text-mist">
            Without an ME ID you can still supply, earn interest, liquidate and take flash loans. None of those puts the
            pool at risk.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
