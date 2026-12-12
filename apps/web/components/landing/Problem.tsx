import { Reveal } from "../Reveal";

const facts = [
  {
    title: "MEC holders can only sell.",
    body: "There is no way to borrow stable liquidity against MEC on ME today. Selling is the only exit.",
  },
  {
    title: "ME Hub has no money market.",
    body: "The contracts on ME Hub are DEXs, launchpads, escrow and identity tools. None of them lends.",
  },
  {
    title: "Identity is already on-chain.",
    body: "Dandelion reads the borrower's ME ID inside the same transaction as the loan. No off-chain list to trust.",
  },
];

export function Problem() {
  return (
    <section className="mx-auto grid max-w-[1400px] gap-14 px-4 py-24 md:grid-cols-[1.1fr_1fr] md:gap-20 md:px-10 md:py-36">
      <Reveal className="md:sticky md:top-28 md:self-start">
        <h2 className="font-display text-4xl font-medium leading-[1.05] text-balance md:text-6xl">
          A thousand wallets look like a thousand strangers.
        </h2>
        <p className="mt-6 max-w-[52ch] text-base leading-relaxed text-mist md:text-lg">
          Lending on most chains sees only addresses, so every borrower gets the strictest terms. ME Hub knows who is
          borrowing.
        </p>
      </Reveal>
      <div className="border-t border-hair">
        {facts.map((f, i) => (
          <Reveal key={f.title} delay={i * 0.08} className="py-8 md:py-10">
            <h3 className="text-xl font-semibold md:text-2xl">{f.title}</h3>
            <p className="mt-3 max-w-[48ch] leading-relaxed text-mist">{f.body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
