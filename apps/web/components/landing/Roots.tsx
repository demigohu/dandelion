"use client";

import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useRef } from "react";
import { Reveal, Rise } from "./motion";

const RULES = [
  "A Root grows when your debt returns to zero after at least 7 days, with a peak of 20 USD or more.",
  "One loan cycle earns one Root, so small borrow and repay loops cannot farm them.",
  "Five Roots on Bloom KYC give Puff: the full LTV of every asset and a 500 USD debt limit.",
  "A liquidation resets Roots to 0, closes Puff for good, and pauses new Roots for 30 days.",
  "On testnet a cycle takes 2 minutes and the lockout 5, so you can walk the whole path in one sitting.",
];

// Cards sit at different heights in a five-column grid, like loose plates on a table.
const OFFSET = ["md:mt-0", "md:mt-40", "md:mt-16", "md:mt-56", "md:mt-24"];

/** Roots rules as numbered engraved cards; the meter fills as you scroll through them (§5.6). */
export function Roots() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.6", "end 0.9"] });

  return (
    <section id="roots" ref={ref} className="relative scroll-mt-16 bg-paper-2 py-28 md:py-40">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 mx-auto hidden max-w-[1440px] grid-cols-5 md:grid">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="border-l border-hair last:border-r" />
        ))}
      </div>
      <div className="relative mx-auto max-w-[1440px] px-4 md:px-12">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="font-display text-[clamp(2.5rem,5.5vw,4.5rem)] font-normal leading-[1.02] tracking-[-0.03em]">
            <Rise text="Repay cleanly and" italic="your Roots grow" />
          </h2>
          <Reveal delay={0.15}>
            <p className="mx-auto mt-6 max-w-[52ch] text-lg leading-relaxed text-ink-2">
              Roots is a repayment score from 0 to 5 that belongs to your ME ID. Five Roots and no liquidations move you to
              Puff, the best terms in the pool.
            </p>
            <div className="mx-auto mt-10 max-w-sm">
              <div className="flex gap-1.5" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Segment key={i} i={i} progress={scrollYProgress} still={!!reduce} />
                ))}
              </div>
            </div>
          </Reveal>
        </div>

        <ol className="mt-16 grid gap-6 md:grid-cols-5 md:gap-4">
          {RULES.map((r, i) => (
            <li key={r} className={OFFSET[i]}>
              <Reveal delay={i * 0.05} className="engraved bg-paper p-7 shadow-[0_12px_32px_rgb(31_46_38/0.10)]">
                <p className="text-right font-display text-sm italic text-ink-3">No {String(i + 1).padStart(2, "0")}</p>
                <p className="mt-4 font-display text-lg leading-snug">{r}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Segment({ i, progress, still }: { i: number; progress: MotionValue<number>; still: boolean }) {
  const fill = useTransform(progress, (p) => (still ? 1 : Math.min(1, Math.max(0, p * 5 - i))));
  return (
    <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink/10">
      <motion.span className="block h-full origin-left rounded-full bg-pollen" style={{ scaleX: fill }} />
    </span>
  );
}
