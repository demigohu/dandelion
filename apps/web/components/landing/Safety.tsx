import { Reveal } from "../Reveal";

export function Safety() {
  return (
    <section id="safety" className="scroll-mt-16 bg-night-2 py-24 md:py-32">
      <div className="mx-auto max-w-[1400px] px-4 md:px-10">
        <Reveal className="max-w-3xl">
          <h2 className="font-display text-4xl font-medium leading-[1.05] tracking-[-0.02em] text-balance md:text-6xl">
            Who pays when MEC crashes?
          </h2>
        </Reveal>

        <div className="mt-12 grid gap-4 md:grid-cols-6">
          <Reveal className="rounded-2xl border border-hair bg-meadow p-6 md:col-span-4 md:row-span-2 md:p-10">
            <p className="font-mono text-6xl tabular tracking-[-0.03em] text-pollen md:text-8xl">50,000</p>
            <p className="mt-2 text-sm text-mist">USD ceiling on all debt backed by MEC</p>
            <h3 className="mt-12 text-2xl font-medium">MEC is isolated collateral</h3>
            <p className="mt-3 max-w-[48ch] leading-relaxed text-mist">
              MEC has no market price yet. It backs testUSD loans only, never sits alongside other collateral, and is
              liquidated at 60% with a 10% bonus.
            </p>
          </Reveal>
          <Reveal delay={0.05} className="rounded-2xl border border-hair p-6 md:col-span-2 md:p-8">
            <h3 className="text-lg font-medium">Liquidation starts below health 1.0</h3>
            <p className="mt-3 text-sm leading-relaxed text-mist">
              A liquidator repays up to half the debt at once, or all of it below 0.95, and earns the asset&apos;s bonus.
            </p>
          </Reveal>
          <Reveal delay={0.1} className="rounded-2xl border border-hair p-6 md:col-span-2 md:p-8">
            <h3 className="text-lg font-medium">Stale prices stop new loans</h3>
            <p className="mt-3 text-sm leading-relaxed text-mist">
              Every price has an age limit and may move at most 20% per update. While a price is paused, repayment stays
              open.
            </p>
          </Reveal>
          <Reveal delay={0.05} className="rounded-2xl border border-hair p-6 md:col-span-3 md:p-8">
            <h3 className="text-lg font-medium">Bad debt is paid in a fixed order</h3>
            <ol className="mt-5 grid gap-4 text-sm">
              <li className="grid grid-cols-[2rem_1fr] items-baseline gap-3">
                <span className="font-mono text-dim">1</span>
                <span className="text-mist">The treasury covers it from protocol revenue</span>
              </li>
              <li className="grid grid-cols-[2rem_1fr] items-baseline gap-3">
                <span className="font-mono text-dim">2</span>
                <span className="text-mist">
                  Anything left is shared by every lender at the same rate, so leaving first gains nobody anything
                </span>
              </li>
            </ol>
          </Reveal>
          <Reveal delay={0.1} className="rounded-2xl border border-hair p-6 md:col-span-3 md:p-8">
            <p className="font-mono text-4xl tabular">0.09%</p>
            <h3 className="mt-4 text-lg font-medium">Flash loans pay the pool</h3>
            <p className="mt-3 text-sm leading-relaxed text-mist">
              70% of the fee goes to lenders and 30% to the treasury. The loan is repaid inside the same transaction, so
              it needs no ME ID.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
