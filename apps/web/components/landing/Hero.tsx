"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FlowerScene } from "../flower/scene";

export function Hero() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flower = useRef<FlowerScene | null>(null);
  const [ready, setReady] = useState(false);
  const [liquidated, setLiquidated] = useState(false);

  useEffect(() => {
    let scene: FlowerScene | null = null;
    let cancelled = false;
    // three.js only loads in the browser, after the page is interactive.
    import("../flower/scene").then(({ createFlowerScene }) => {
      if (cancelled || !canvas.current) return;
      scene = createFlowerScene(canvas.current, {
        reduceMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        onReady: () => setReady(true),
      });
      flower.current = scene;
    });
    return () => {
      cancelled = true;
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
    <section className="relative isolate min-h-[100dvh] overflow-hidden bg-[radial-gradient(90%_80%_at_68%_55%,#0a1a11_0%,#030805_70%)]">
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={`absolute inset-0 -z-10 h-full w-full touch-pan-y transition-opacity duration-[1400ms] ${ready ? "opacity-100" : "opacity-0"}`}
      />
      <div className="pointer-events-none mx-auto flex min-h-[100dvh] max-w-[1400px] flex-col justify-between gap-10 px-4 pb-10 pt-28 md:justify-center md:px-10 md:pb-24">
        <div className="max-w-xl">
          <h1 className="hero-rise font-display text-[2.6rem] font-medium leading-[1.04] tracking-[-0.01em] text-balance sm:text-6xl lg:text-7xl">
            Borrow against MEC. Your <em className="whitespace-nowrap text-pollen">ME ID</em> sets the limit.
          </h1>
          <p className="hero-rise mt-6 max-w-[38ch] text-base leading-relaxed text-mist [animation-delay:120ms] md:text-lg">
            A lending pool on ME Hub. Every borrow reads your ME ID on-chain, so limits follow the person, not the wallet.
          </p>
        </div>
        <div className="hero-rise flex flex-col items-start gap-4 [animation-delay:240ms] md:mt-10">
          <div className="pointer-events-auto flex flex-wrap gap-3">
            <Link
              href="/app"
              className="rounded-full bg-pollen px-6 py-3 text-sm font-semibold text-night transition-transform hover:-translate-y-px active:scale-[0.98]"
            >
              Open app
            </Link>
            <button
              type="button"
              onClick={toggle}
              disabled={!ready}
              className="rounded-full border border-hair bg-night/50 px-6 py-3 text-sm font-medium backdrop-blur-md transition-colors hover:bg-seed/10 active:scale-[0.98] disabled:opacity-50"
            >
              {liquidated ? "Regrow" : "See a liquidation"}
            </button>
          </div>
          <p aria-live="polite" className="min-h-[3em] max-w-[44ch] text-sm leading-relaxed text-mist">
            {liquidated
              ? "Health fell below 1.0. The collateral was sold to repay the debt, and Roots went back to 0."
              : ""}
          </p>
        </div>
      </div>
    </section>
  );
}
