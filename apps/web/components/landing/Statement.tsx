import { Eyebrow } from "../Eyebrow";
import { Reveal, Rise } from "./motion";

/** The problem, as the founder's opinion, on a forest inset panel (§5.3). */
export function Statement() {
  return (
    <section className="px-3 pb-3">
      <div className="relative overflow-hidden rounded-2xl bg-forest px-4 py-24 text-seed md:px-12 md:py-32">
        <div aria-hidden="true" className="art absolute -left-10 top-1/2 hidden h-[78%] w-[24%] -translate-y-1/2 text-seed/15 [--art:url(/art/head-full.webp)] lg:block" />
        <div aria-hidden="true" className="art absolute -right-6 top-[12%] hidden h-[60%] w-[18%] rotate-12 text-seed/15 [--art:url(/art/seed.svg)] lg:block" />
        <div className="relative mx-auto max-w-4xl text-center">
          <Eyebrow tone="pollen" className="text-seed">
            Why identity
          </Eyebrow>
          <h2 className="mt-8 font-display text-[clamp(2.25rem,5vw,4rem)] font-normal leading-[1.05] tracking-[-0.03em] text-balance">
            <Rise text="Overcollateralized lending treats every borrower as a stranger" />
          </h2>
          <Reveal delay={0.15}>
            <p className="mx-auto mt-6 max-w-[40ch] text-xl leading-relaxed text-seed/85">
              On a chain that already knows who you are, that wastes information.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
