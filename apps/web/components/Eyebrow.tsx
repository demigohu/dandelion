/** A small uppercase label flanked by the seed glyph, as in docs/DESIGN.md §3. */
export function Eyebrow({ children, className = "", tone = "ink" }: { children: React.ReactNode; className?: string; tone?: "ink" | "pollen" }) {
  const glyph = `art h-4 w-[51px] shrink-0 [--art:url(/art/glyph.svg)] ${tone === "pollen" ? "text-pollen" : "text-ink"}`;
  return (
    <p className={`label flex items-center justify-center gap-3 ${className}`}>
      <span aria-hidden="true" className={glyph} />
      {children}
      <span aria-hidden="true" className={`${glyph} -scale-x-100`} />
    </p>
  );
}
