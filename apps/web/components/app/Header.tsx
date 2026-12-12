"use client";

import Link from "next/link";
import { shortAddress } from "@/lib/format";
import { useApp } from "./state";

export function Header() {
  const { address, connect, disconnect } = useApp();
  return (
    <header className="sticky top-0 z-30 border-b border-hair/60 bg-night/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 md:px-8">
        <div className="flex items-center gap-4">
          <Link href="/" className="font-display text-2xl font-semibold tracking-tight">
            Dandelion
          </Link>
          <span className="rounded-full border border-hair px-3 py-1 font-mono text-xs text-mist">ME Hub testnet</span>
        </div>
        {address ? (
          <div className="flex items-center gap-2">
            <span className="hidden font-mono text-sm text-mist sm:inline" title={address}>
              {shortAddress(address)}
            </span>
            <button
              type="button"
              onClick={disconnect}
              className="rounded-full border border-hair px-4 py-2 text-sm transition-colors hover:bg-seed/10 active:scale-[0.98]"
            >
              Disconnect
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={connect}
            className="rounded-full bg-pollen px-5 py-2 text-sm font-semibold text-night transition-transform hover:-translate-y-px active:scale-[0.98]"
          >
            Connect wallet
          </button>
        )}
      </div>
    </header>
  );
}
