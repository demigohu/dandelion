"use client";

import { useSyncExternalStore } from "react";
import { DATA_MODES, type DataMode } from "./fixtures";

const subscribe = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};
const read = () => new URLSearchParams(window.location.search).get("data");

/** `?data=worst|empty|one` swaps chain data for a fixture. Always null in production builds. */
export function useDataMode(): DataMode | null {
  const m = useSyncExternalStore(subscribe, read, () => null);
  if (process.env.NODE_ENV === "production") return null;
  return DATA_MODES.includes(m as DataMode) ? (m as DataMode) : null;
}
