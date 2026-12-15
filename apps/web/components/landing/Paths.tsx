import Link from "next/link";
import { LendRates } from "./LendRates";
import { Reveal } from "./motion";

/** Two readers, two doors: lenders need no ME ID, borrowers are where identity matters (§5.4). */
export function Paths() {
  return (
    <section id="how" className="mx-auto grid max-w-[1440px] scroll-mt-16 gap-4 px-4 py-28 md:grid-cols-[1fr_1.25fr] md:px-12 md:py-36">
      <Reveal className="engraved flex flex-col p-8 md:p-12">
        <p className="label text-ink-3">For lenders</p>
        <h2 className="mt-4 font-display text-5xl tracking-[-0.03em]">Lend</h2>
        <p className="mt-6 leading-relaxed text-ink-2">
          Supply testUSD or testBTC to a shared pool. Borrowers pay interest on what they take, and lenders receive it after a
          10 to 20% treasury share. Flash loans pay a 0.09% fee, and 70% of it goes to lenders.
        </p>
        <LendRates />
        <p className="mt-6 leading-relaxed text-ink-2">
          You need no ME ID to lend, and you can withdraw whatever cash the pool holds.
        </p>
        <p className="mb-10 mt-4 text-sm leading-relaxed text-ink-3">
          MEC can be supplied as collateral. It earns nothing until it has a market price and can be borrowed.
        </p>
        <Link href="/app/markets" className="btn btn-outline mt-auto w-fit text-sm normal-case">
          Lend
        </Link>
      </Reveal>
      <Reveal delay={0.08} className="engraved flex flex-col bg-paper-2 p-8 md:p-12">
        <p className="label text-ink-3">For borrowers</p>
        <h2 className="mt-4 font-display text-5xl tracking-[-0.03em] text-forest">Borrow</h2>
        <p className="mt-6 text-lg leading-relaxed text-ink">
          Supply collateral, then borrow testUSD or testBTC against it. Your ME ID tier decides how much of each
          asset&apos;s LTV you get: 60% for Sprout, 80% for Bloom, all of it for Puff.
        </p>
        <p className="mt-4 leading-relaxed text-ink-2">
          There is no cap per person. 100,000 USD of testBTC lets a Bloom borrower take up to 56,000 USD.
        </p>
        <p className="mb-10 mt-4 leading-relaxed text-ink-2">
          Repay a loan to zero and your ME ID earns a Root. Roots belong to the identity, so better terms follow you to any
          wallet.
        </p>
        <Link href="/app" className="btn btn-primary mt-auto w-fit">
          Borrow
        </Link>
      </Reveal>
    </section>
  );
}
