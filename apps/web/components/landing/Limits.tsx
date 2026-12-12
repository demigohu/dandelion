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
    return { ...t, byLtv, borrow: Math.min(byLtv, t.debtLimit), boundByLimit: t.debtLimit < byLtv };
  });
  const scale = Math.max(...rows.map((r) => r.byLtv), 1);

  return (
    <section id="limits" className="scroll-mt-16 bg-night-2 py-24 md:py-36">
      <div className="mx-auto grid max-w-[1400px] gap-14 px-4 md:grid-cols-[1fr_1.25fr] md:gap-20 md:px-10">
        <Reveal>
          <h2 className="font-display text-4xl font-medium leading-[1.05] text-balance md:text-6xl">
            Two limits. The smaller one wins.
          </h2>
          <p className="mt-6 max-w-[46ch] leading-relaxed text-mist md:text-lg">
            Your tier sets how much of your collateral&apos;s value you can borrow, and a fixed debt limit for your whole
            identity, across every wallet.
          </p>
          <dl className="mt-10 grid gap-5 text-sm">
            {TIERS.map((t) => (
              <div key={t.id} className="grid grid-cols-[6rem_1fr] gap-4">
                <dt className="font-display text-xl font-semibold">{t.name}</dt>
                <dd className="pt-1 text-mist">{t.needs}</dd>
              </div>
            ))}
          </dl>
        </Reveal>

        <Reveal delay={0.1} className="rounded-2xl border border-hair bg-meadow/40 p-5 md:p-8">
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
                    className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${asset === c ? "border-pollen bg-pollen/15 text-pollen" : "border-hair text-mist hover:text-seed"}`}
                  >
                    {c.symbol}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="grid min-w-[14rem] flex-1 gap-2 text-sm text-mist">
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

          <ul className="mt-10 grid gap-7">
            {rows.map((r) => (
              <li key={r.id}>
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-display text-xl font-semibold">{r.name}</span>
                  <span className="font-mono text-lg tabular">{usd(r.borrow, 0)}</span>
                </div>
                <motion.div
                  className="mt-2 h-2 origin-left rounded-full bg-pollen"
                  animate={{ scaleX: r.borrow / scale }}
                  transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 22 }}
                />
                <p className="mt-2 text-xs text-mist">
                  {r.boundByLimit
                    ? `Debt limit ${usd(r.debtLimit, 0)} is the smaller one`
                    : `${Math.round(asset.maxLtv * r.multiplier * 100)}% of collateral is the smaller one`}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-8 border-t border-hair pt-5 text-sm text-mist">
            Seed can still supply, earn interest, liquidate and use flash loans. Lending carries no credit risk, so it
            needs no ME ID.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
