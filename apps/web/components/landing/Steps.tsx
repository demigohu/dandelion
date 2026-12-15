import { Reveal, Rise } from "./motion";

const STEPS = [
  {
    title: "Supply collateral",
    body: "testUSD, testBTC or MEC. MEC is isolated, so it can back only testUSD loans, up to 50,000 USD across all borrowers.",
  },
  {
    title: "Borrow against it",
    body: "Your tier sets how much of the collateral you can use, from 60% of its LTV for Sprout to all of it for Puff. The contract reads your ME ID again when you sign.",
  },
  {
    title: "Repay to zero, earn a Root",
    body: "A loan open for at least 7 days with a peak of 20 USD or more earns one Root when you repay it. On testnet the wait is 2 minutes.",
  },
];

/** How a loan works, in three numbered steps (§5.4). */
export function Steps() {
  return (
    <section className="border-t border-hair bg-paper-2">
      <div className="mx-auto max-w-[1440px] px-4 py-28 md:px-12 md:py-36">
        <h2 className="font-display text-[clamp(2.25rem,5vw,4rem)] font-normal leading-[1.05] tracking-[-0.03em]">
          <Rise text="How a loan works" />
        </h2>
        <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-12">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <Reveal delay={i * 0.06}>
                <p className="font-mono text-sm text-ink-3">0{i + 1}</p>
                <h3 className="mt-3 border-t border-ink pt-5 font-display text-2xl">{s.title}</h3>
                <p className="mt-3 max-w-[38ch] leading-relaxed text-ink-2">{s.body}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
