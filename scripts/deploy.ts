// Deploys (or upgrades) Dandelion on ME Hub testnet. Safe to re-run: finished steps are skipped.
// Build artifacts/ with the optimizer first. Then, in your own terminal (never paste the
// mnemonic on the command line or into an AI session; it would be stored or shared):
//   read -s DANDELION_MNEMONIC && export DANDELION_MNEMONIC && npm run deploy
// After a change to a contract's stored state, redeploy everything fresh instead of migrating:
//   DANDELION_FRESH=1 npm run deploy
import { connect, deploy, execute, loadDeployments, upload } from "./lib.ts";

const ctx = await connect();
const d = loadDeployments();
console.log(`deployer ${ctx.sender}, balance ${(await ctx.client.getBalance(ctx.sender, "umec")).amount} umec`);

const provider = await deploy(ctx, d, "address_provider", await upload(ctx, d, "address_provider"), {
  owner: ctx.sender,
});

for (const role of ["risk_admin", "emergency_admin"]) {
  const has = await ctx.client.queryContractSmart(provider, { has_role: { role, address: ctx.sender } });
  if (!has) {
    const r = await execute(ctx, provider, { grant_role: { role, address: ctx.sender } });
    console.log(`granted ${role} (${r.transactionHash})`);
  }
}

// Roots durations are shortened for the testnet demo (PRD §6.4): 2 minutes per cycle, 5 minute lockout.
const identity = await deploy(ctx, d, "identity", await upload(ctx, d, "identity"), {
  address_provider: provider,
  tiers: {
    sprout: { ltv_multiplier: "0.6", debt_limit_usd: "50" },
    bloom: { ltv_multiplier: "0.8", debt_limit_usd: "200" },
    puff: { ltv_multiplier: "1", debt_limit_usd: "500" },
  },
  level_map: ["seed", "sprout", "bloom", "bloom", "bloom", "bloom"],
  roots: { max_score: 5, min_cycle_duration: 120, min_cycle_value_usd: "20", liquidation_lockout: 300 },
});

const registered = await ctx.client
  .queryContractSmart(provider, { address: { key: "identity" } })
  .catch(() => null);
if (registered !== identity) {
  const r = await execute(ctx, provider, { set_address: { key: "identity", address: identity } });
  console.log(`registered identity in address provider (${r.transactionHash})`);
}

console.log("done. deployments/testnet.json is up to date.");
