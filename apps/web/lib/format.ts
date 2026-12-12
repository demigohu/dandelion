/** "12.5" with 6 decimals → 12500000n. Returns null for anything that is not a plain positive number. */
export function parseUnits(input: string, decimals: number): bigint | null {
  const m = input.trim().match(/^(\d*)(?:\.(\d*))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  const frac = (m[2] ?? "").slice(0, decimals).padEnd(decimals, "0");
  return BigInt((m[1] || "0") + frac);
}

/** Base units → a plain decimal string with no grouping, for input fields. */
export function unitsToInput(amount: bigint, decimals: number): string {
  const s = amount.toString().padStart(decimals + 1, "0");
  const frac = s.slice(-decimals).replace(/0+$/, "");
  return s.slice(0, -decimals) + (frac ? `.${frac}` : "");
}

/** Base units → display string, trimmed to a sensible number of decimals. */
export function formatUnits(amount: bigint | string, decimals: number, maxFrac = 4): string {
  const n = Number(BigInt(amount)) / 10 ** decimals;
  return n.toLocaleString("en-US", { maximumFractionDigits: n !== 0 && n < 0.01 ? decimals : maxFrac });
}

/**
 * USD: whole dollars from 1,000, cents below, and up to 3 significant digits under 1 cent so
 * a 0.0037 price never reads as $0.00. Null (no oracle price) reads as "No price".
 */
export function usd(n: number | string | null, frac?: number) {
  if (n === null) return "No price";
  const x = Number(n);
  if (frac === undefined && x !== 0 && Math.abs(x) < 0.01) {
    return x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 3 });
  }
  const f = frac ?? (Math.abs(x) >= 1000 ? 0 : 2);
  return x.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: f, maximumFractionDigits: f });
}

export function percent(n: number | string, frac = 2) {
  const x = Number(n) * 100;
  // A real but tiny rate should not read as zero.
  if (x > 0 && x < 10 ** -frac) return `<${(10 ** -frac).toFixed(frac)}%`;
  return `${x.toLocaleString("en-US", { minimumFractionDigits: frac, maximumFractionDigits: frac })}%`;
}

/** Rates are stored as a yearly simple rate; show the compounded yearly yield. */
export const apy = (rate: string) => Math.expm1(Number(rate));

export const shortAddress = (a: string) => `${a.slice(0, 8)}…${a.slice(-5)}`;

export type Health = "safe" | "careful" | "danger" | "none";
export function healthOf(hf: number | null): Health {
  if (hf === null) return "none";
  return hf >= 1.5 ? "safe" : hf >= 1.1 ? "careful" : "danger";
}
