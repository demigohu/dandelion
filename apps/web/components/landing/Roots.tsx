import Image from "next/image";
import { Reveal } from "../Reveal";
import { RootsMeter } from "../RootsMeter";

const rules = [
  "A Root grows when your debt returns to zero after at least 7 days, with a peak of 20 USD or more",
  "One loan cycle earns one Root, so small borrow and repay loops cannot farm them",
  "A liquidation resets Roots to 0, closes Puff for good, and pauses new Roots for 30 days",
];

export function Roots() {
  return (
    <section id="roots" className="mx-auto max-w-[1400px] scroll-mt-16 px-4 py-24 md:px-10 md:py-32">
      <Reveal className="max-w-3xl">
        <h2 className="font-display text-4xl font-medium leading-[1.05] tracking-[-0.02em] text-balance md:text-6xl">
          Repay cleanly and your Roots grow
        </h2>
        <p className="mt-6 max-w-[56ch] leading-relaxed text-mist md:text-lg">
          Roots is a repayment score from 0 to 5 that belongs to your ME ID. Five Roots and no liquidations move you to
          Puff, the best terms in the pool.
        </p>
      </Reveal>

      <div className="mt-16 grid gap-6 md:grid-cols-[1.3fr_1fr_1fr]">
        <Reveal className="relative min-h-[420px] overflow-hidden rounded-2xl border border-hair md:row-span-2">
          <Image
            src="/img/flower-full.jpg"
            alt="A dandelion seed head in full bloom against a dark meadow"
            fill
            sizes="(min-width: 768px) 40vw, 100vw"
            className="object-cover"
          />
        </Reveal>
        <Reveal delay={0.05} className="flex flex-col justify-between gap-6 rounded-2xl border border-hair bg-meadow p-6 md:p-8">
          <div>
            <div className="flex justify-between text-sm">
              <span className="text-mist">Roots</span>
              <span className="font-mono tabular">5/5</span>
            </div>
            <RootsMeter score={5} className="mt-3" />
          </div>
          <p className="leading-relaxed text-mist">
            Five Roots and Bloom KYC give Puff: the full LTV of every asset and a 500 USD debt limit.
          </p>
        </Reveal>
        <Reveal delay={0.1} className="relative min-h-[280px] overflow-hidden rounded-2xl border border-hair">
          <Image
            src="/img/flower-bald.jpg"
            alt="The same dandelion after a liquidation, its seeds gone and the bare head left on the stem"
            fill
            sizes="(min-width: 768px) 28vw, 100vw"
            className="object-cover object-[50%_35%]"
          />
        </Reveal>
        <Reveal delay={0.15} className="md:col-span-2">
          <ul className="grid gap-4 border-t border-hair pt-6 text-mist md:grid-cols-3">
            {rules.map((r) => (
              <li key={r} className="leading-relaxed">
                {r}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-dim">
            On testnet a cycle takes 2 minutes and the lockout 5, so you can walk the whole path in one sitting.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
