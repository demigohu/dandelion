"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** The one action, pinned bottom centre; it steps aside when the footer (which repeats it) is in view. */
export function PinnedCta() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer) return;
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting), { threshold: 0.05 });
    io.observe(footer);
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
