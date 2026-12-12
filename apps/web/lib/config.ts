// Testnet deployment. Source of truth: deployments/testnet.json at the repo root
// (outside this app's build root, so the addresses are copied here).
export const REST = "https://beta-hub-1317.explorer-testnet.me";
export const EXPLORER_TX = "https://www.explorer-testnet.me/en-US/tx/";

export const CONTRACTS = {
  market: "me10vfkeqwy8956knezgfxmpjehkf2rlfy9w8c2ez52ss5rd2935qvs9ve8g4",
  identity: "me1jw6edk3qe0erjcqkeetgmaan6d6d02gmyr5l0nskzgeekntmmv6q92gskr",
  oracle: "me1748m4qsrnvxfjyr8wpdz25857g0v35tmd6qcfjxy66e8cpdnapjswpvycm",
  faucet: "me1f3v6zhmrcg5x64dd3u5zdzc9het0760zv5vta44nh3jkvxvl36pswmzurf",
} as const;

export type AssetInfo = { native: { denom: string } } | { cw20: { contract_addr: string } };

export type Asset = {
  key: string;
  symbol: string;
  decimals: number;
  info: AssetInfo;
};

export const ASSETS: Asset[] = [
  {
    key: "usd",
    symbol: "testUSD",
    decimals: 6,
    info: { cw20: { contract_addr: "me1d7lnpj23zv7wwr2r8dc8gdf8xffqjka03wu99vvh9awhhw6ttjgq0eevvw" } },
  },
  {
    key: "btc",
    symbol: "testBTC",
    decimals: 8,
    info: { cw20: { contract_addr: "me1pvvggn5ysvmrzm8yh83tk53y3385mlefqp70cl2f50h4sk62azfsx94ulp" } },
  },
  { key: "mec", symbol: "MEC", decimals: 8, info: { native: { denom: "umec" } } },
];

// Kept in the wallet so the user can always pay gas (ME Hub minimum fee is 0.0001 MEC).
export const MEC_GAS_RESERVE = 2_000_000n;

export const sameAsset = (a: AssetInfo, b: AssetInfo) => JSON.stringify(a) === JSON.stringify(b);
export const assetOf = (info: AssetInfo) => ASSETS.find((a) => sameAsset(a.info, info));
