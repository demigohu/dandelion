/** The signature detail: five seed segments that fill with pollen, one per Root. Used only where Roots show. */
export function RootsMeter({ score, className = "" }: { score: number; className?: string }) {
  return (
    <ol aria-label={`Roots ${score} of 5`} className={`flex gap-1.5 ${className}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <li key={n} className={`h-2 flex-1 rounded-full ${n <= score ? "bg-pollen" : "bg-seed/10"}`} />
      ))}
    </ol>
  );
}
