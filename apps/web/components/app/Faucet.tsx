"use client";

import { nextClaim } from "@/lib/chain";
import { CONTRACTS } from "@/lib/config";
import { usePoll } from "@/lib/usePoll";
import { useNow } from "@/lib/useNow";
import { execute } from "@/lib/wallet";
import { useApp } from "./state";

const wait = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : m > 0 ? `${m} min` : `${s} s`;
};

export function Faucet() {
  const { address, run, tx, mode, fixture } = useApp();
  const next = usePoll(address && `${address}:${mode ?? "chain"}`, async () => fixture?.nextClaim ?? nextClaim(address!), 60_000);
  const now = useNow();
  if (!address) return null;

  const left = next.data === null || now === 0 ? null : next.data - now;
  const busy = tx?.phase === "wallet" || tx?.phase === "block";

  const claim = async () => {
    await run("Claim test tokens", (onSent) => execute(address, CONTRACTS.faucet, { claim: {} }, undefined, onSent));
    next.reload();
  };

  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hair px-5 py-4">
      <div className="min-w-0">
        <h2 className="font-medium">Test tokens</h2>
        <p className="mt-1 text-sm text-mist">1,000 testUSD and 0.05 testBTC every 24 hours. Gas MEC comes from the ME Hub faucet.</p>
      </div>
      <button type="button" onClick={claim} disabled={left === null || left > 0 || busy} className="btn btn-quiet">
        {left === null ? "Checking" : left > 0 ? `Next claim in ${wait(left)}` : "Claim test tokens"}
      </button>
    </section>
  );
}
