"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { shortAddress } from "@/lib/format";
import { useApp } from "./state";

const TABS = [
  { href: "/app", label: "Dashboard" },
  { href: "/app/markets", label: "Markets" },
  { href: "/app/liquidations", label: "Liquidations" },
];

export function TopBar() {
  const path = usePathname();
  const { address, connect, disconnect } = useApp();
  return (
    <header className="sticky top-0 z-30 border-b border-hair bg-paper">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 px-4 md:h-16 md:flex-nowrap md:gap-10 md:px-8">
        <Link href="/" className="flex h-14 items-center font-display text-2xl uppercase tracking-[0.06em] md:h-auto">
          Dandelion
        </Link>
        <nav aria-label="App" className="order-last flex h-11 w-full gap-6 overflow-x-auto md:order-none md:h-full md:w-auto">
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              aria-current={path === t.href ? "page" : undefined}
              className={`label flex h-full items-center border-b-2 transition-colors ${path === t.href ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="label hidden rounded-full border border-hair px-3 py-1.5 text-ink-3 lg:inline">ME Hub testnet</span>
          {address ? (
            <>
              <span className="hidden rounded-full bg-paper-2 px-3 py-2 font-mono text-xs sm:inline" title={address}>
                {shortAddress(address)}
              </span>
              <button type="button" onClick={disconnect} className="btn btn-sm btn-outline">
                Disconnect
              </button>
            </>
          ) : (
            <button type="button" onClick={connect} className="btn btn-sm btn-primary">
              Connect wallet
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
