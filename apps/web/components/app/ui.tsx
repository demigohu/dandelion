import { formatUnits, usd } from "@/lib/format";
import { toUsd, type Market } from "@/lib/market";

// Shared table cells for every app table (docs/DESIGN.md §8).
export const th = "label px-3 py-3 text-left font-semibold text-ink-3 md:px-5";
export const thNum = `${th} text-right`;
export const td = "px-3 py-3.5 align-middle md:px-5";
export const tdNum = `${td} text-right font-mono tabular`;
export const row = "border-t border-hair";
/** Secondary columns drop on phones so the asset, the figure and the action always fit. */
export const wide = "hidden md:table-cell";

/** A paper panel with a 64px header row, like Aave's dashboard panels. */
export function Panel({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-hair bg-paper">
      <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-5 py-3">
        <h2 className="font-display text-xl">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** The table wrapper: scrolls sideways on narrow screens (relative, so sr-only labels stay inside). */
export function TableBox({ children, min = 560 }: { children: React.ReactNode; min?: number }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full whitespace-nowrap text-sm md:min-w-[var(--min)]" style={{ "--min": `${min}px` } as React.CSSProperties}>
        {children}
      </table>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="border-t border-hair px-5 py-6 text-sm text-ink-3">{children}</p>;
}

export function AssetCell({ m, sub }: { m: Market; sub?: React.ReactNode }) {
  return (
    <div>
      <p className="font-display text-base">{m.asset.symbol}</p>
      {sub && <p className="text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

/** Token units on top, USD below in muted text, as every amount in the app. */
export function ValuePair({ m, amount }: { m: Market; amount: bigint | string }) {
  return (
    <>
      <span className="block">{formatUnits(amount, m.asset.decimals)}</span>
      <span className="block text-xs text-ink-3">{usd(toUsd(m, amount))}</span>
    </>
  );
}

/** Full-width band under the bar: title and line left, key figures right. */
export function HeaderBand({ title, line, figures }: { title: string; line: string; figures: { label: string; value: React.ReactNode; tone?: string }[] }) {
  return (
    <div className="border-b border-hair bg-paper-2">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-end justify-between gap-8 px-4 py-10 md:px-8">
        <div>
          <h1 className="font-display text-4xl tracking-[-0.02em] md:text-5xl">{title}</h1>
          <p className="mt-2 text-ink-2">{line}</p>
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-4">
          {figures.map((f) => (
            <div key={f.label}>
              <dt className="label text-ink-3">{f.label}</dt>
              <dd className={`mt-1 text-2xl tabular md:text-3xl ${f.tone?.includes("font-") ? "" : "font-mono"} ${f.tone ?? ""}`}>{f.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
