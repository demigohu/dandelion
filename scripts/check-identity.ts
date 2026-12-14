// Reads identity.Profile for the testnet accounts and fails if a tier is not what the chain says.
// Usage: npm run check:identity
import { CosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { RPC, loadDeployments } from "./lib.ts";

const expected: Record<string, string> = {
  me13afzmvxxqqpfx003kz5zs3z6sg0vtcx86t2r8y: "bloom", // developer, kycLevel 2
  me1c7nv5293plg426wgd9dve4r2qs88j0a33s8cgu: "bloom", // user test 1, kycLevel 2
  me1g8p82v38fpfstpnahj077ph3r0lwca6hsnjn4a: "sprout", // user test 2, kycLevel 1
  me14akurksy4hmqn7txvr34gq8lkvkkrec47x5mz7: "seed", // no ME ID
};

const identity = loadDeployments().contracts.identity?.address;
if (!identity) throw new Error("identity is not deployed yet; run npm run deploy first.");

const client = await CosmWasmClient.connect(RPC);
let failures = 0;
for (const [address, tier] of Object.entries(expected)) {
  const p = await client.queryContractSmart(identity, { profile: { address } });
  const ok = p.tier === tier;
  if (!ok) failures++;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${address}  tier=${p.tier} (expected ${tier})  did=${p.did ?? "-"}  ` +
      `kyc=${p.kyc_level}  active=${p.active}  ltv_multiplier=${p.ltv_multiplier}`,
  );
}
process.exitCode = failures ? 1 : 0;
