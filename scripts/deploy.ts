// Deploys (or upgrades) Dandelion on ME Hub testnet. Safe to re-run: finished steps are skipped.
// Build artifacts/ with the optimizer first. Then, in your own terminal (never paste the
// mnemonic on the command line or into an AI session; it would be stored or shared):
//   read -s DANDELION_MNEMONIC && export DANDELION_MNEMONIC && npm run deploy
// After a change to a contract's stored state, redeploy everything fresh instead of migrating:
//   DANDELION_FRESH=1 npm run deploy
// Parameters follow docs/ARCHITECTURE.md §9.
import { connect, deploy, execute, loadDeployments, once, sendMsg, upload } from "./lib.ts";

const ctx = await connect();
const d = loadDeployments();
const me = ctx.sender;
const query = (contract: string, msg: unknown) => ctx.client.queryContractSmart(contract, msg);
console.log(`deployer ${me}, balance ${(await ctx.client.getBalance(me, "umec")).amount} umec`);

// Registry, roles, identity.
const provider = await deploy(ctx, d, "address_provider", await upload(ctx, d, "address_provider"), { owner: me });
for (const role of ["risk_admin", "emergency_admin"]) {
  if (!(await query(provider, { has_role: { role, address: me } }))) {
    const r = await execute(ctx, provider, { grant_role: { role, address: me } });
    console.log(`granted ${role} (${r.transactionHash})`);
  }
}
const register = async (key: string, address: string) => {
  const current = await query(provider, { address: { key } }).catch(() => null);
  if (current === address) return;
  const r = await execute(ctx, provider, { set_address: { key, address } });
  console.log(`registered ${key} (${r.transactionHash})`);
};

// Roots durations are shortened for the testnet demo (PRD §6.4): 2-minute cycles, 5-minute lockout.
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
await register("identity", identity);
await register("treasury", me);

// Test tokens: the deployer mints seed liquidity, then hands minting to the faucet for good.
const tokenCode = await upload(ctx, d, "test_token");
const token = (name: string, symbol: string, decimals: number, cap: string) =>
  deploy(ctx, d, symbol, tokenCode, {
    name,
    symbol,
    decimals,
    initial_balances: [],
    mint: { minter: me, cap },
    marketing: null,
  });
const testUsd = await token("Test USD", "testUSD", 6, "1000000000000000"); // 1e9 testUSD
const testBtc = await token("Test BTC", "testBTC", 8, "100000000000"); // 1,000 testBTC
await once(d, "seed_mint_usd", () => execute(ctx, testUsd, { mint: { recipient: me, amount: "100000000000" } }));
await once(d, "seed_mint_btc", () => execute(ctx, testBtc, { mint: { recipient: me, amount: "1000000000" } }));

const MEC = { native: { denom: "umec" } };
const USD = { cw20: { contract_addr: testUsd } };
const BTC = { cw20: { contract_addr: testBtc } };

// Oracle: the deployer feeds prices. MEC is not listed anywhere yet; 0.10 is a labeled reference.
// Testnet reference prices are static, so they stay valid for 30 days: judges must never meet a
// stale price. Mainnet uses 24 h with a running feeder (ARCHITECTURE §9).
const oracle = await deploy(ctx, d, "oracle", await upload(ctx, d, "oracle"), { address_provider: provider });
await register("oracle", oracle);
await once(d, "oracle_feeders", () => execute(ctx, oracle, { set_feeders: { add: [me], remove: [] } }));
const feed = (price: string) => ({ feed: { price, max_staleness: 30 * 86400, max_change: "0.2" } });
for (const [name, asset, source] of [
  ["oracle_source_mec", MEC, feed("0.1")],
  ["oracle_source_usd", USD, { fixed: { price: "1" } }],
  ["oracle_source_btc", BTC, feed("90000")],
] as const) {
  await once(d, name, () => execute(ctx, oracle, { set_source: { asset, source } }));
}

// Market and its reserves.
const market = await deploy(ctx, d, "market", await upload(ctx, d, "market"), {
  address_provider: provider,
  params: {
    flash_loan_fee: "0.0009",
    flash_loan_protocol_share: "0.3",
    liquidation_protocol_fee: "0.1",
    close_factor: "0.5",
    full_close_hf: "0.95",
    min_leftover_usd: "1",
  },
});
await register("market", market);
const curve = (slope1: string, optimal: string, slope2: string) => ({
  base: "0",
  slope1,
  slope2,
  optimal_utilization: optimal,
});
const reserves = [
  {
    asset: MEC,
    decimals: 8,
    params: {
      borrow_enabled: false,
      flash_loan_enabled: false,
      max_ltv: "0.5",
      liquidation_threshold: "0.6",
      liquidation_bonus: "0.1",
      reserve_factor: "0",
      supply_cap: "1000000000000000", // 10,000,000 MEC
      borrow_cap: null,
      debt_ceiling_usd: "50000",
      borrowable_in_isolation: false,
      rate_model: curve("0.07", "0.45", "3"),
    },
  },
  {
    asset: USD,
    decimals: 6,
    params: {
      borrow_enabled: true,
      flash_loan_enabled: true,
      max_ltv: "0.75",
      liquidation_threshold: "0.82",
      liquidation_bonus: "0.045",
      reserve_factor: "0.1",
      supply_cap: "10000000000000", // 10,000,000 testUSD
      borrow_cap: "8000000000000",
      debt_ceiling_usd: null,
      borrowable_in_isolation: true,
      rate_model: curve("0.04", "0.9", "0.6"),
    },
  },
  {
    asset: BTC,
    decimals: 8,
    params: {
      borrow_enabled: true,
      flash_loan_enabled: true,
      max_ltv: "0.7",
      liquidation_threshold: "0.78",
      liquidation_bonus: "0.06",
      reserve_factor: "0.2",
      supply_cap: "10000000000", // 100 testBTC
      borrow_cap: "5000000000",
      debt_ceiling_usd: null,
      borrowable_in_isolation: false,
      rate_model: curve("0.04", "0.45", "3"),
    },
  },
];
for (const reserve of reserves) {
  const listed = await query(market, { reserve: { asset: reserve.asset } }).then(
    () => true,
    () => false,
  );
  if (!listed) {
    const r = await execute(ctx, market, { init_reserve: reserve });
    console.log(`listed reserve ${JSON.stringify(reserve.asset)} (${r.transactionHash})`);
  }
}

// Faucet: 1,000 testUSD and 0.05 testBTC per address per day (PRD §10).
const faucet = await deploy(ctx, d, "faucet", await upload(ctx, d, "faucet"), {
  address_provider: provider,
  drops: [
    { token: testUsd, amount: "1000000000" },
    { token: testBtc, amount: "5000000" },
  ],
  cooldown: 86400,
});
await register("faucet", faucet);
for (const [name, tokenAddr] of [
  ["faucet_minter_usd", testUsd],
  ["faucet_minter_btc", testBtc],
] as const) {
  await once(d, name, () => execute(ctx, tokenAddr, { update_minter: { new_minter: faucet } }));
}

await deploy(ctx, d, "flash_loan_example", await upload(ctx, d, "flash_loan_example"), { market });

// Seed lending liquidity so borrowers have something to borrow on day one.
const supplyHook = { supply: { on_behalf_of: null } };
await once(d, "seed_supply_usd", () => execute(ctx, testUsd, sendMsg(market, "50000000000", supplyHook)));
await once(d, "seed_supply_btc", () => execute(ctx, testBtc, sendMsg(market, "500000000", supplyHook)));

for (const r of await query(market, { reserves: {} })) {
  console.log(
    `${JSON.stringify(r.config.asset)}: supplied ${r.total_supplied}, borrowed ${r.total_borrowed}, ` +
      `utilization ${r.utilization}`,
  );
}
console.log("done. deployments/testnet.json is up to date.");
