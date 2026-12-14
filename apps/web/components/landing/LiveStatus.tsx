"use client";

import { latestHeight } from "@/lib/chain";
import { usePoll } from "@/lib/usePoll";

/** "Live on ME Hub testnet, block N", refreshed every few seconds; a muted line while ME Hub is unreachable. */
export function LiveStatus() {
  const { data, error } = usePoll("height", latestHeight, 6_000);
  return (
    <p className="label flex items-center gap-2" aria-live="off">
      <span className={`size-2 rounded-full ${data ? "bg-pollen" : "bg-seed/30"}`} aria-hidden="true" />
      {data ? (
        <>
          Live on ME Hub testnet <span className="font-mono font-normal tabular text-seed/60">block {data.toLocaleString("en-US")}</span>
        </>
      ) : (
        <span className="text-seed/60">{error ? "ME Hub testnet is not answering" : "Connecting to ME Hub testnet"}</span>
      )}
    </p>
  );
}
