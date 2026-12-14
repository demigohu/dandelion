import { healthOf } from "./format";

const HEALTH = {
  safe: { text: "text-good", bar: "bg-good", label: "Safe" },
  careful: { text: "text-caution", bar: "bg-caution", label: "Be careful" },
  danger: { text: "text-danger", bar: "bg-danger", label: "Close to liquidation" },
  none: { text: "text-ink", bar: "bg-good", label: "No debt" },
};

export const healthStyle = (hf: number | null) => HEALTH[healthOf(hf)];

// Rounded down, so a position at 0.9999 never reads as a safe "1.00".
export const hfText = (hf: number | null) =>
  hf === null ? "∞" : hf > 99 ? "99+" : (Math.floor(hf * 100 + 1e-9) / 100).toFixed(2);
