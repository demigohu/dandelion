// Moves a feed price as the risk admin. ForcePrice skips max_change, so one call can stage the
// demo's MEC crash. testUSD has a fixed price and cannot be moved. Same mnemonic setup as deploy.ts:
//   npm run price -- MEC 0.02       crash
//   npm run price -- MEC 0.10       back to the reference price
import { connect, execute, loadDeployments } from "./lib.ts";

const [symbol, price] = process.argv.slice(2);
const d = loadDeployments();
const assets: Record<string, unknown> = {
  MEC: { native: { denom: "umec" } },
  testBTC: { cw20: { contract_addr: d.contracts.testBTC.address } },
};
const asset = assets[symbol];
if (!asset || !/^\d+(\.\d+)?$/.test(price ?? "") || Number(price) <= 0) {
  throw new Error("usage: npm run price -- <MEC|testBTC> <price above 0, e.g. 0.02>");
}

const ctx = await connect();
const oracle = d.contracts.oracle.address;
const before = await ctx.client.queryContractSmart(oracle, { source: { asset } });
const r = await execute(ctx, oracle, { force_price: { asset, price } });
console.log(`${symbol} ${before.source.feed?.price ?? "?"} -> ${price} (${r.transactionHash})`);
