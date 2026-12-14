import type { Market } from "./market";

/**
 * Yearly rate lenders earn when the pool is lent out to its target (the kink of the rate curve), before
 * compounding: (base + slope1) x target utilization x (1 - reserve factor), as dandelion-math computes it.
 */
export function lendRateAtTarget(m: Market): { utilization: number; rate: number } {
  const p = m.reserve.config.params;
  const u = Number(p.rate_model.optimal_utilization);
  const borrow = Number(p.rate_model.base) + Number(p.rate_model.slope1);
  return { utilization: u, rate: borrow * u * (1 - Number(p.reserve_factor)) };
}
