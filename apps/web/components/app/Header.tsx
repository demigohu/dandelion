"use client";

import Link from "next/link";
import { shortAddress } from "@/lib/format";
import { useApp } from "./state";

export function Header() {
  const { address, connect, disconnect } = useApp();
  return (
    <header className="sticky top-0 z-30 border-b border-hair bg-night">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 md:px-8">
        <div className="flex items-center gap-4">
          <Link href="/" className="font-display text-2xl font-medium">
            Dandelion
          </Link>
          <span className="hidden rounded-lg border border-hair px-2 py-1 font-mono text-xs text-dim sm:inline">ME Hub testnet</span>
        </div>
        {address ? (
          <div className="flex items-center gap-2">
            <span className="hidden font-mono text-sm text-dim sm:inline" title={address}>
              {shortAddress(address)}
            </span>
            <button type="button" onClick={disconnect} className="btn btn-quiet btn-sm">
              Disconnect
            </button>
          </div>
        ) : (
          <button type="button" onClick={connect} className="btn btn-quiet btn-sm">
            Connect wallet
          </button>
        )}
      </div>
    </header>
  );
}
