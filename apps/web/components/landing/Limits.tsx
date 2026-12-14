"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { usd } from "@/lib/format";
import { TIERS } from "@/lib/tiers";
import { Reveal, Rise } from "./motion";

const COLLATERAL = [
  { symbol: "MEC", maxLtv: 0.5 },
  { symbol: "testBTC", maxLtv: 0.7 },
];

/** Borrowing power by tier as an engraved card (§5.4). */
export function Limits() {
  const reduce = useReducedMotion();
  const [asset, setAsset] = useState(COLLATERAL[0]);
  const [value, setValue] = useState(10_000);

  const rows = TIERS.filter((t) => t.id !== "seed").map((t) => ({ ...t, borrow: value * asset.maxLtv * t.multiplier }));
  const scale = Math.max(...rows.map((r) => r.borrow), 1);

  return (
    <section id="limits" className="mx-auto grid max-w-[1440px] scroll-mt-16 items-center gap-12 px-4 py-28 md:grid-cols-[1fr_1.1fr] md:gap-20 md:px-12 md:py-40">
      <div>
        <h2 className="font-display text-[clamp(2.5rem,5.5vw,4.5rem)] font-normal leading-[1.02] tracking-[-0.03em]">
          <Rise text="See how much you could borrow" />
        </h2>
        <Reveal delay={0.15}>
          <p className="mt-8 max-w-[44ch] text-lg leading-relaxed text-ink-2">
            Pick a collateral and a value. Your tier sets how much of that collateral you can borrow against. Supply more and
            you can borrow more, with no cap per person.
          </p>
        </Reveal>
      </div>

      <Reveal delay={0.1} className="engraved p-8 md:p-12">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <fieldset>
            <legend className="label mb-3 text-ink-3">Collateral</legend>
            <div className="flex gap-2">
              {COLLATERAL.map((c) => (
                <button
                  key={c.symbol}
                  type="button"
                  aria-pressed={asset === c}
                  onClick={() => setAsset(c)}
                  className={`btn btn-sm label ${asset === c ? "bg-ink text-paper" : "border border-hair hover:border-ink"}`}
                >
                  {c.symbol}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="grid min-w-56 flex-1 gap-3">
            <span className="label text-ink-3">
              Worth <span className="font-mono text-sm font-normal normal-case text-ink tabular">{usd(value, 0)}</span>
            </span>
            <input
              type="range"
              min={500}
              max={100_000}
              step={500}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              className="accent-forest"
            />
          </label>
        </div>

        <ul className="mt-12 grid gap-7">
          {rows.map((r) => (
            <li key={r.id}>
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-display text-2xl">{r.name}</span>
                <span className="font-mono text-xl tabular">{usd(r.borrow, 0)}</span>
              </div>
              <motion.div
                className={`mt-2 h-1.5 origin-left rounded-full ${r.id === "puff" ? "bg-pollen" : "bg-ink/30"}`}
                animate={{ scaleX: r.borrow / scale }}
                transition={{ duration: reduce ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
              />
              <p className="mt-2 text-sm text-ink-3">{Math.round(asset.maxLtv * r.multiplier * 100)}% of the collateral</p>
            </li>
          ))}
        </ul>
        {asset.symbol === "MEC" && (
          <p className="mt-8 border-t border-hair pt-6 text-sm leading-relaxed text-ink-3">
            MEC has no market price yet, so all MEC-backed loans together stop at 50,000 USD.
          </p>
        )}
      </Reveal>
    </section>
  );
}
