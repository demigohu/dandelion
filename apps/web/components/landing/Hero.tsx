import Link from "next/link";
import { HeroStats } from "./HeroStats";

/** What Dandelion is, in one line, with both doors open (§5.2). */
export function Hero() {
  return (
    <section className="relative isolate flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden px-4 pb-28 pt-28">
      <div aria-hidden="true" className="draw-in absolute -inset-x-[45%] top-[18%] bottom-[18%] -z-10 md:inset-x-0 md:top-[12%] md:bottom-[10%]">
        <div className="art h-full w-full text-ink/15 [--art:url(/art/hero.webp)]" />
      </div>
      <h1 className="hero-in max-w-5xl text-center font-display text-[clamp(2.75rem,7vw,6.5rem)] font-normal leading-[1] tracking-[-0.03em] text-balance">
        Lending on ME Hub that <span className="italic text-forest">knows who is borrowing</span>
      </h1>
      <p className="hero-in mt-8 max-w-[46ch] text-center text-lg leading-relaxed text-ink-2 [--d:120ms] md:text-xl">
        Lenders earn interest. Borrowers need an ME ID, and their KYC level and repayment record decide how much of their
        collateral they can borrow against.
      </p>
      <div className="hero-in mt-10 flex flex-wrap justify-center gap-3 [--d:240ms]">
        <Link href="/app/markets" className="btn btn-primary h-12 px-8">
          Lend
        </Link>
        <Link href="/app" className="btn btn-outline h-12 px-8 text-sm normal-case">
          Borrow
        </Link>
      </div>
      <HeroStats />
    </section>
  );
}
