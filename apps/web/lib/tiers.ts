import type { Tier } from "./chain";

// Launch defaults of the identity contract (docs/PRD.md §6.3). The app reads live values from
// the contract; the landing page explains with these.
export const TIERS: { id: Tier; name: string; needs: string; multiplier: number; debtLimit: number }[] = [
  { id: "seed", name: "Seed", needs: "No ME ID, or an inactive one", multiplier: 0, debtLimit: 0 },
  { id: "sprout", name: "Sprout", needs: "ME ID with KYC level 1", multiplier: 0.6, debtLimit: 50 },
  { id: "bloom", name: "Bloom", needs: "ME ID with KYC level 2 or higher", multiplier: 0.8, debtLimit: 200 },
  { id: "puff", name: "Puff", needs: "Bloom, 5 Roots, never liquidated", multiplier: 1, debtLimit: 500 },
];

export const tierName = (t: Tier) => TIERS.find((x) => x.id === t)!.name;
