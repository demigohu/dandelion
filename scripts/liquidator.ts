// Liquidator bot (docs/ARCHITECTURE.md §6.6): pages the market's users and liquidates every position
// below health 1.0. It repays the borrower's largest debt and takes their largest collateral; the
// market caps the repay at the close factor and refunds the rest. Needs no ME ID, only the debt
// asset in the wallet. Same mnemonic setup as deploy.ts:
//   npm run liquidator             keeps watching, every 15 s
//   npm run liquidator -- --once   one pass, for the demo
import { connect, execute, loadDeployments, sendMsg } from "./lib.ts";

type AssetInfo = { native: { denom: string } } | { cw20: { contract_addr: string } };
type Entry = { asset: AssetInfo; supplied: string; borrowed: string; collateral: boolean };

const ctx = await connect();
const d = loadDeployments();
const market = d.contracts.market.address;
const oracle = d.contracts.oracle.address;
const query = (contract: string, msg: unknown) => ctx.client.queryContractSmart(contract, msg);
const key = (a: AssetInfo) => JSON.stringify(a);

const reserves: { config: { asset: AssetInfo; decimals: number } }[] = await query(market, { reserves: {} });
const decimals = new Map(reserves.map((r) => [key(r.config.asset), r.config.decimals]));

async function* users(): AsyncGenerator<string> {
  let start: string | undefined;
  for (;;) {
    const page: string[] = await query(market, { users: { start_after: start, limit: 30 } });
    yield* page;
    if (page.length < 30) return;
    start = page[page.length - 1];
  }
}

async function walletBalance(a: AssetInfo): Promise<bigint> {
  if ("native" in a) return BigInt((await ctx.client.getBalance(ctx.sender, a.native.denom)).amount);
  return BigInt((await query(a.cw20.contract_addr, { balance: { address: ctx.sender } })).balance);
}

/** The entry worth the most in USD by `field`, using live oracle prices. */
async function largest(list: Entry[], field: "supplied" | "borrowed"): Promise<Entry | undefined> {
  let best: Entry | undefined;
  let bestUsd = -1;
  for (const e of list) {
    const { price } = await query(oracle, { price: { asset: e.asset } });
    const usd = (Number(e[field]) / 10 ** decimals.get(key(e.asset))!) * Number(price);
    if (usd > bestUsd) [best, bestUsd] = [e, usd];
  }
  return best;
}

async function liquidate(user: string) {
  const pos = await query(market, { user_position: { address: user } });
  const hf = pos.valuation?.health_factor;
  if (hf == null || Number(hf) >= 1) return;

  const debt = await largest(pos.reserves.filter((r: Entry) => BigInt(r.borrowed) > 0n), "borrowed");
  const coll = await largest(pos.reserves.filter((r: Entry) => r.collateral && BigInt(r.supplied) > 0n), "supplied");
  if (!debt || !coll) return;

  // Interest accrues every second, so send a little more than the debt; the market refunds it.
  const owed = BigInt(debt.borrowed);
  const want = owed + owed / 1000n + 1n;
  const have = await walletBalance(debt.asset);
  const amount = want < have ? want : have;
  if (amount === 0n) {
    console.log(`skip ${user} at health ${Number(hf).toFixed(3)}: the wallet holds none of ${key(debt.asset)}`);
    return;
  }

  const hook = { liquidate: { user, collateral_asset: coll.asset, receive_shares: false } };
  const r =
    "native" in debt.asset
      ? await execute(ctx, market, hook, [{ denom: debt.asset.native.denom, amount: amount.toString() }])
      : await execute(ctx, debt.asset.cw20.contract_addr, sendMsg(market, amount.toString(), hook));
  console.log(`liquidated ${user} at health ${Number(hf).toFixed(3)} (${r.transactionHash})`);
}

async function pass() {
  for await (const user of users()) {
    // One bad position (a missing price, a dust-rule rejection) must not stop the rest.
    await liquidate(user).catch((e: Error) => console.log(`liquidation of ${user} failed: ${e.message}`));
  }
}

const once = process.argv.includes("--once");
console.log(`liquidator ${ctx.sender} watching ${market}`);
for (;;) {
  await pass().catch((e: Error) => console.log(`pass failed: ${e.message}`));
  if (once) break;
  await new Promise((r) => setTimeout(r, 15_000));
}
