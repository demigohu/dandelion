import { Eyebrow } from "../Eyebrow";
import { Reveal, Rise } from "./motion";

/** Forest inset panel: the thesis, centred, between two engraved plates (§5.3). */
export function Statement() {
  return (
    <section className="px-3 pb-3">
      <div className="relative overflow-hidden rounded-2xl bg-forest px-4 py-24 text-seed md:px-12 md:py-36">
        <div aria-hidden="true" className="art absolute -left-10 top-1/2 hidden h-[78%] w-[24%] -translate-y-1/2 text-seed/20 [--art:url(/art/head-full.webp)] lg:block" />
        <div aria-hidden="true" className="art absolute -right-6 top-[14%] hidden h-[62%] w-[18%] rotate-12 text-seed/20 [--art:url(/art/seed.svg)] lg:block" />
        <div className="relative mx-auto max-w-4xl text-center">
          <Eyebrow tone="pollen" className="text-seed">
            Why identity
          </Eyebrow>
          <h2 className="mt-8 font-display text-[clamp(2.5rem,6vw,4.75rem)] font-normal leading-[1.02] tracking-[-0.03em] text-balance">
            <Rise text="Lend and borrow on ME Hub." italic="Your ME ID sets the limit" />
          </h2>
          <Reveal delay={0.2}>
            <p className="mx-auto mt-8 max-w-[54ch] text-lg leading-relaxed text-seed/80">
              Supply assets to a shared pool and earn interest. Borrow against what you supply, up to one limit per ME ID that
              covers all your wallets.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
