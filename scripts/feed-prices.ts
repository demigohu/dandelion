// Re-posts every feed price at its current value so it never goes stale (testnet limit: 30 days).
// Same mnemonic setup as deploy.ts.
//   read -s DANDELION_MNEMONIC && export DANDELION_MNEMONIC && npm run feed
import { connect, execute, loadDeployments } from "./lib.ts";

const ctx = await connect();
const d = loadDeployments();
const oracle = d.contracts.oracle?.address;
if (!oracle) throw new Error("oracle is not deployed yet; run npm run deploy first.");

const assets = [
  { native: { denom: "umec" } },
  { cw20: { contract_addr: d.contracts.testBTC.address } },
];
for (const asset of assets) {
  const { source } = await ctx.client.queryContractSmart(oracle, { source: { asset } });
  if (!source.feed) continue;
  const r = await execute(ctx, oracle, { set_price: { asset, price: source.feed.price } });
  console.log(`refreshed ${JSON.stringify(asset)} at ${source.feed.price} (${r.transactionHash})`);
}
