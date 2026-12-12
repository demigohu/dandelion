"use client";

import { EXPLORER_TX } from "@/lib/config";
import { useApp } from "./state";

const PHASE = {
  wallet: "Confirm in Meta Earth Wallet…",
  block: "Sent. Waiting for the next block…",
  done: "Done.",
  error: "Failed.",
};

export function TxStatus() {
  const { tx, clearTx } = useApp();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-end">
      {tx && (
        <div
          className={`pointer-events-auto w-full max-w-sm rounded-2xl border bg-night-2 p-4 shadow-[0_18px_50px_rgb(0_0_0/0.45)] ${tx.phase === "error" ? "border-danger/50" : tx.phase === "done" ? "border-good/50" : "border-hair"}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{tx.label}</p>
              <p className={`mt-1 text-sm ${tx.phase === "error" ? "text-danger" : tx.phase === "done" ? "text-good" : "text-mist"}`}>
                {PHASE[tx.phase]} {tx.message}
              </p>
              {tx.hash && (
                <a href={EXPLORER_TX + tx.hash} target="_blank" rel="noreferrer" className="mt-2 inline-block font-mono text-xs text-pollen underline-offset-2 hover:underline">
                  View on explorer
                </a>
              )}
            </div>
            {(tx.phase === "done" || tx.phase === "error") && (
              <button type="button" onClick={clearTx} className="rounded-full px-2 text-sm text-mist hover:text-seed">
                Close
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
