import { Reveal } from "../Reveal";

export function Safety() {
  return (
    <section id="safety" className="scroll-mt-16 bg-night-2 py-24 md:py-36">
      <div className="mx-auto max-w-[1400px] px-4 md:px-10">
        <Reveal className="max-w-3xl">
          <h2 className="font-display text-4xl font-medium leading-[1.05] text-balance md:text-6xl">
            Lenders come first when prices fall.
          </h2>
        </Reveal>

        <div className="mt-14 grid gap-4 md:grid-cols-6">
          <Reveal className="rounded-2xl border border-hair bg-[radial-gradient(120%_120%_at_0%_100%,#1d3a28_0%,#0d1d14_55%,#0a1711_100%)] p-6 md:col-span-4 md:row-span-2 md:p-10">
            <p className="font-mono text-6xl tabular text-pollen md:text-8xl">50,000</p>
            <p className="mt-2 text-sm text-mist">USD ceiling on all debt backed by MEC</p>
            <h3 className="mt-12 text-2xl font-semibold">MEC is isolated collateral.</h3>
            <p className="mt-3 max-w-[48ch] leading-relaxed text-mist">
              MEC has no market price yet, so it backs testUSD loans only, can&apos;t be mixed with other collateral,
              and liquidates at 60% with a 10% bonus.
            </p>
          </Reveal>
          <Reveal delay={0.05} className="rounded-2xl border border-hair p-6 md:col-span-2 md:p-8">
            <h3 className="text-lg font-semibold">Liquidation starts below health 1.0.</h3>
            <p className="mt-3 text-sm leading-relaxed text-mist">
              A liquidator repays up to half the debt at once, or all of it below 0.95, and earns the asset&apos;s bonus.
            </p>
          </Reveal>
          <Reveal delay={0.1} className="rounded-2xl border border-hair p-6 md:col-span-2 md:p-8">
            <h3 className="text-lg font-semibold">Stale prices stop borrowing.</h3>
            <p className="mt-3 text-sm leading-relaxed text-mist">
              Every price has an age limit and may move at most 20% per update. A paused price blocks new risk, never
              repayment.
            </p>
          </Reveal>
          <Reveal delay={0.05} className="rounded-2xl border border-hair p-6 md:col-span-3 md:p-8">
            <h3 className="text-lg font-semibold">Bad debt is paid in a fixed order.</h3>
            <ol className="mt-5 grid gap-3 text-sm">
              <li className="flex items-center gap-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-pollen font-mono text-night">1</span>
                <span className="text-mist">The treasury covers it from protocol revenue.</span>
              </li>
              <li className="flex items-center gap-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-pollen/60 font-mono text-pollen">
                  2
                </span>
                <span className="text-mist">Anything left is shared by all lenders at the same rate, so nobody gains by leaving first.</span>
              </li>
            </ol>
          </Reveal>
          <Reveal delay={0.1} className="rounded-2xl border border-pollen/30 bg-pollen/[0.06] p-6 md:col-span-3 md:p-8">
            <p className="font-mono text-4xl tabular text-pollen">0.09%</p>
            <h3 className="mt-4 text-lg font-semibold">Flash loans pay the pool.</h3>
            <p className="mt-3 text-sm leading-relaxed text-mist">
              70% of the fee goes to lenders and 30% to the treasury. Repaid in the same transaction, so no ME ID needed.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
