// Sizes the testUSD pool so its rates reflect real use on testnet: the risk admin sets slope1 to 7%
// and the deployer withdraws its seed supply down to TARGET total supplied. Safe to re-run.
// Same mnemonic setup as deploy.ts:
//   read -s DANDELION_MNEMONIC && export DANDELION_MNEMONIC && npm run tune
import { connect, execute, loadDeployments } from "./lib.ts";

const TARGET = 2_100_000_000n; // 2,100 testUSD (6 decimals)
const SLOPE1 = "0.07";

const ctx = await connect();
const d = loadDeployments();
const market = d.contracts.market.address;
const asset = { cw20: { contract_addr: d.contracts.testUSD.address } };
const query = (msg: unknown) => ctx.client.queryContractSmart(market, msg);

const { config } = await query({ reserve: { asset } });
if (config.params.rate_model.slope1 !== SLOPE1) {
  const params = { ...config.params, rate_model: { ...config.params.rate_model, slope1: SLOPE1 } };
  const r = await execute(ctx, market, { update_reserve: { asset, params } });
  console.log(`testUSD slope1 ${config.params.rate_model.slope1} -> ${SLOPE1} (${r.transactionHash})`);
}

const before = await query({ reserve: { asset } });
const { reserves } = await query({ user_position: { address: ctx.sender } });
const mine = BigInt(reserves.find((r: { asset: unknown }) => JSON.stringify(r.asset) === JSON.stringify(asset))?.supplied ?? 0);
const excess = BigInt(before.total_supplied) - TARGET;
const amount = excess < mine ? excess : mine;
if (amount > 0n) {
  const r = await execute(ctx, market, { withdraw: { asset, amount: amount.toString(), recipient: null } });
  console.log(`withdrew ${Number(amount) / 1e6} testUSD of seed supply (${r.transactionHash})`);
}

const after = await query({ reserve: { asset } });
console.log(
  `testUSD: supplied ${Number(after.total_supplied) / 1e6}, borrowed ${Number(after.total_borrowed) / 1e6}, ` +
    `utilization ${(Number(after.utilization) * 100).toFixed(1)}%, ` +
    `borrow ${(Number(after.state.borrow_rate) * 100).toFixed(2)}%, supply ${(Number(after.state.liquidity_rate) * 100).toFixed(2)}% (APR)`,
);
