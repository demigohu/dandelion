"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { shortAddress } from "@/lib/format";
import { FaucetButton } from "./Faucet";
import { useApp } from "./state";

const TABS = [
  { href: "/app", label: "Dashboard" },
  { href: "/app/markets", label: "Markets" },
  { href: "/app/liquidations", label: "Liquidations" },
];

export function TopBar() {
  const path = usePathname();
  const { address, connect } = useApp();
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
            <AccountMenu address={address} />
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

/** The connected address as one button; its menu holds copy, test tokens and disconnect. */
function AccountMenu({ address }: { address: string }) {
  const { disconnect } = useApp();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const copy = async () => {
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
        className="btn btn-sm gap-2 border border-hair bg-paper-2 font-mono text-xs normal-case tracking-normal hover:border-ink"
      >
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-good" />
        {shortAddress(address)}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-hair bg-seed p-2 shadow-[0_8px_24px_rgb(31_46_38/0.12)]">
          <div className="px-3 pb-3 pt-2">
            <p className="label text-ink-3">Connected</p>
            <p className="mt-1 break-all font-mono text-xs text-ink">{address}</p>
          </div>
          <div className="grid border-t border-hair pt-1">
            <button type="button" role="menuitem" onClick={copy} className="rounded-lg px-3 py-2.5 text-left text-sm hover:bg-paper-2">
              {copied ? "Copied" : "Copy address"}
            </button>
            <FaucetButton address={address} onClaim={() => setOpen(false)} />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                disconnect();
              }}
              className="rounded-lg px-3 py-2.5 text-left text-sm text-danger hover:bg-paper-2"
            >
              Disconnect
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
