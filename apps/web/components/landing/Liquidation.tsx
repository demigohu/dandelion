"use client";

import { useEffect, useRef, useState } from "react";
import type { FlowerScene } from "../flower/scene";
import { Eyebrow } from "../Eyebrow";
import { Reveal, Rise } from "./motion";

const ORDER = [
  { title: "The borrower's collateral", body: "Below health 1.0 a liquidator repays up to half the debt, or all of it below 0.95, and takes collateral plus a bonus." },
  { title: "The treasury", body: "Debt left after the collateral is gone is covered from protocol revenue first." },
  { title: "Every lender, equally", body: "Only what the treasury cannot cover is shared across lenders, and every lender takes the same percentage hit, whenever they withdraw." },
];

/** The one place the 3D flower lives: its seed head blows away on a liquidation (§5.7). */
export function Liquidation() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flower = useRef<FlowerScene | null>(null);
  const [ready, setReady] = useState(false);
  const [liquidated, setLiquidated] = useState(false);

  useEffect(() => {
    let scene: FlowerScene | null = null;
    let cancelled = false;
    const el = canvas.current;
    if (!el) return;
    // three.js and the models (about 2 MB) load only when the panel comes within 800px of view.
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        import("../flower/scene").then(({ createFlowerScene }) => {
          if (cancelled) return;
          scene = createFlowerScene(el, {
            reduceMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
            onReady: () => setReady(true),
          });
          flower.current = scene;
        });
      },
      { rootMargin: "800px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      scene?.dispose();
      flower.current = null;
    };
  }, []);

  const toggle = () => {
    if (liquidated) flower.current?.regrow();
    else flower.current?.liquidate();
    setLiquidated(!liquidated);
  };

  return (
    <section id="liquidation" className="scroll-mt-16 px-3 pb-3">
      <div className="relative isolate min-h-[760px] overflow-hidden rounded-2xl bg-forest-deep text-seed">
        <canvas
          ref={canvas}
          aria-hidden="true"
          className={`absolute inset-x-0 top-0 -z-10 h-[420px] w-full touch-pan-y transition-opacity duration-1000 md:inset-0 md:h-full ${ready ? "opacity-100" : "opacity-0"}`}
        />
        {/* On phones the flower takes the top 420px and the copy sits below it; side by side from md. */}
        <div className="pointer-events-none flex min-h-[760px] max-w-2xl flex-col justify-between gap-10 p-8 pt-[440px] md:p-16">
          <div>
            <Eyebrow tone="pollen" className="justify-start text-seed">
              When MEC crashes
            </Eyebrow>
            <h2 className="mt-8 font-display text-[clamp(2.5rem,5vw,4.25rem)] font-normal leading-[1.02] tracking-[-0.03em]">
              <Rise text="Who pays when prices fall" />
            </h2>
          </div>
          <ol className="grid gap-6">
            {ORDER.map((o, i) => (
              <Reveal key={o.title} delay={i * 0.06} className="grid grid-cols-[2.5rem_1fr] gap-3">
                <span className="font-display text-lg italic text-pollen">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3 className="font-display text-xl">{o.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-seed/75">{o.body}</p>
                </div>
              </Reveal>
            ))}
          </ol>
          <div className="pointer-events-auto">
            <button type="button" onClick={toggle} disabled={!ready} className="btn btn-sm border border-seed/40 text-seed hover:bg-seed/10">
              {liquidated ? "Regrow" : "See a liquidation"}
            </button>
            <p aria-live="polite" className="mt-3 min-h-10 max-w-[44ch] text-sm leading-relaxed text-seed/75">
              {liquidated && "Health fell below 1.0. A liquidator repaid the debt and took the collateral plus a bonus. Roots went back to 0."}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
