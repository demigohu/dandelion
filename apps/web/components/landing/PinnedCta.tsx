"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** The one action, pinned bottom centre; it stays out of the way while the hero or the footer (both have it) is in view. */
export function PinnedCta() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const targets = [document.querySelector("main > section"), document.querySelector("footer")].filter((e): e is Element => !!e);
    const visible = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target);
          else visible.delete(e.target);
        }
        setHidden(visible.size > 0);
      },
      { threshold: 0.05 },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, []);
  return (
    // The entrance animation holds opacity and transform, so hiding happens on an inner layer.
    <div className="hero-in fixed inset-x-0 bottom-6 z-20 flex justify-center [--d:360ms]">
      <div className={`transition-[opacity,transform] duration-300 ${hidden ? "pointer-events-none translate-y-4 opacity-0" : ""}`}>
        <Link href="/app" className="btn btn-primary h-14 px-9 font-display text-lg font-normal">
          <span aria-hidden="true" className="size-1.5 rounded-full border border-seed" />
          Open app
          <span aria-hidden="true" className="size-1.5 rounded-full border border-seed" />
        </Link>
      </div>
    </div>
  );
}
