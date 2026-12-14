import { Eyebrow } from "../Eyebrow";

/** The wordmark set across the full width over the engraved ornament (§5.2). */
export function Hero() {
  return (
    <section className="relative isolate flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden px-4 pb-32 pt-24">
      <div aria-hidden="true" className="draw-in absolute -inset-x-[45%] top-[22%] bottom-[22%] -z-10 md:inset-x-0 md:top-[10%] md:bottom-[12%]">
        <div className="art h-full w-full text-ink/25 [--art:url(/art/hero.webp)]" />
      </div>
      <Eyebrow className="hero-in">Identity lending on ME Hub</Eyebrow>
      <h1 className="hero-in mt-6 w-full text-center font-display text-[clamp(3.25rem,14.5vw,13.5rem)] font-bold uppercase leading-[0.85] tracking-[-0.03em] text-forest [--d:120ms]">
        Dandelion
        <span className="sr-only">, identity-powered lending on ME Hub</span>
      </h1>
    </section>
  );
}
