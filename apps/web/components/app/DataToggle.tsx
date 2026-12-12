"use client";

import { useApp } from "./state";

const OPTIONS = [
  { mode: null, label: "Chain" },
  { mode: "worst", label: "Worst case" },
  { mode: "empty", label: "Empty" },
  { mode: "one", label: "One" },
] as const;

/** Dev-only switch between chain data and the break-ui fixtures. Never rendered in production. */
export function DataToggle() {
  const { mode } = useApp();
  if (process.env.NODE_ENV === "production") return null;
  return (
    <nav
      aria-label="Data source (dev only)"
      className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 gap-1 rounded-full bg-neutral-200 p-1 font-sans text-xs text-neutral-700"
    >
      {OPTIONS.map((o) => (
        <a
          key={o.label}
          href={o.mode ? `?data=${o.mode}` : "?"}
          aria-current={mode === o.mode ? "true" : undefined}
          className={`rounded-full px-3 py-1.5 ${mode === o.mode ? "bg-white text-neutral-900 shadow-sm" : ""}`}
        >
          {o.label}
        </a>
      ))}
    </nav>
  );
}
