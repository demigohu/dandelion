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

/** Claims 1,000 testUSD and 0.05 testBTC; shows the wait until the next claim. */
export function FaucetButton({ address }: { address: string }) {
  const { run, tx, mode, fixture } = useApp();
  const next = usePoll(`${address}:${mode ?? "chain"}`, async () => fixture?.nextClaim ?? nextClaim(address), 60_000);
  const now = useNow();
  const left = next.data === null || now === 0 ? null : next.data - now;
  const busy = tx?.phase === "wallet" || tx?.phase === "block";

  const claim = async () => {
    await run("Claim test tokens", (onSent) => execute(address, CONTRACTS.faucet, { claim: {} }, undefined, onSent));
    next.reload();
  };

  return (
    <button
      type="button"
      onClick={claim}
      disabled={left === null || left > 0 || busy}
      title="1,000 testUSD and 0.05 testBTC every 24 hours. Gas MEC comes from the ME Hub faucet."
      className="btn btn-sm btn-quiet"
    >
      {left === null ? "Test tokens" : left > 0 ? `Test tokens in ${wait(left)}` : "Claim test tokens"}
    </button>
  );
}
