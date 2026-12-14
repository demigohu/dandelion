/** A forest field with the wordmark that lifts away once on load (§4). Pure CSS; hidden under reduced motion. */
export function Preloader() {
  return (
    <div aria-hidden="true" className="preloader pointer-events-none fixed inset-0 z-50 flex items-end justify-center bg-forest pb-10">
      <span className="font-display text-xl uppercase tracking-[0.2em] text-seed">Dandelion</span>
    </div>
  );
}
