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

/** Claims 1,000 testUSD and 0.05 testBTC; shows the wait until the next claim. A row in the account menu. */
export function FaucetButton({ address, onClaim }: { address: string; onClaim(): void }) {
  const { run, tx, mode, fixture } = useApp();
  const next = usePoll(`${address}:${mode ?? "chain"}`, async () => fixture?.nextClaim ?? nextClaim(address), 60_000);
  const now = useNow();
  const left = next.data === null || now === 0 ? null : next.data - now;
  const busy = tx?.phase === "wallet" || tx?.phase === "block";

  const claim = async () => {
    onClaim();
    await run("Claim test tokens", (onSent) => execute(address, CONTRACTS.faucet, { claim: {} }, undefined, onSent));
    next.reload();
  };

  return (
    <button
      type="button"
      role="menuitem"
      onClick={claim}
      disabled={left === null || left > 0 || busy}
      className="grid w-full gap-0.5 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-paper-2 disabled:hover:bg-transparent"
    >
      <span className={left !== null && left <= 0 ? "text-ink" : "text-ink-3"}>
        {left === null ? "Test tokens" : left > 0 ? `Test tokens in ${wait(left)}` : "Claim test tokens"}
      </span>
      <span className="text-xs text-ink-3">1,000 testUSD and 0.05 testBTC every 24 hours</span>
    </button>
  );
}
