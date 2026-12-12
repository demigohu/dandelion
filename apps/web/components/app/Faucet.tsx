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
  const { address, run, tx } = useApp();
  const next = usePoll(address, () => nextClaim(address!), 60_000);
  const now = useNow();
  if (!address) return null;

  const left = next.data === null || now === 0 ? null : next.data - now;
  const busy = tx?.phase === "wallet" || tx?.phase === "block";

  const claim = async () => {
    await run("Claim test tokens", (onSent) => execute(address, CONTRACTS.faucet, { claim: {} }, undefined, onSent));
    next.reload();
  };

  return (
    <section className="rounded-2xl border border-hair p-6">
      <h2 className="text-lg font-semibold">Test tokens</h2>
      <p className="mt-2 text-sm leading-relaxed text-mist">
        1,000 testUSD and 0.05 testBTC every 24 hours. Gas is paid in MEC from the ME Hub faucet.
      </p>
      <button
        type="button"
        onClick={claim}
        disabled={left === null || left > 0 || busy}
        className="mt-5 w-full rounded-full border border-pollen/60 px-5 py-2.5 text-sm font-medium text-pollen transition-colors hover:bg-pollen/10 active:scale-[0.98] disabled:cursor-not-allowed disabled:border-hair disabled:text-mist"
      >
        {left === null ? "Checking…" : left > 0 ? `Next claim in ${wait(left)}` : "Claim"}
      </button>
    </section>
  );
}
