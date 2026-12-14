import { usd } from "@/lib/format";
import { TIERS } from "@/lib/tiers";
import { Reveal } from "./motion";

const TAGS: Record<string, string[]> = {
  seed: ["No ME ID", "Supply only"],
  sprout: ["KYC level 1", "60% of LTV"],
  bloom: ["KYC level 2+", "80% of LTV"],
  puff: ["5 Roots", "Full LTV"],
};

/** Tiers as full-width list rows: tags left, giant name centre, debt limit right (§5.5). */
export function Tiers() {
  return (
    <section aria-label="Tiers" className="border-t border-hair">
      {TIERS.map((t, i) => (
        <Reveal key={t.id} delay={i * 0.04}>
          <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 border-b border-hair px-4 py-6 md:grid-cols-[1fr_auto_1fr] md:px-12 md:py-8">
            <ul className="order-2 col-span-2 flex flex-wrap gap-2 md:order-none md:col-span-1">
              {TAGS[t.id].map((tag) => (
                <li key={tag} className="label rounded-full bg-paper-2 px-3 py-1.5 text-ink-2">
                  {tag}
                </li>
              ))}
            </ul>
            <h3 className="font-display text-[clamp(2.5rem,7vw,6rem)] font-bold uppercase leading-[0.9] tracking-[-0.03em] text-forest">
              {t.name}
            </h3>
            <p className="text-right">
              <span className="label block text-ink-3">Debt limit</span>
              <span className="font-mono text-xl tabular">{t.debtLimit ? usd(t.debtLimit, 0) : "None"}</span>
            </p>
          </div>
        </Reveal>
      ))}
    </section>
  );
}
