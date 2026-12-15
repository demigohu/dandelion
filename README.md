# Dandelion

Lending on ME Hub that knows who is borrowing.

Dandelion is a pooled money market on Meta Earth's ME Hub (CosmWasm). Lenders supply assets to shared pools and earn interest. Borrowers post collateral and borrow from those pools, and every borrow reads the borrower's **ME ID** on-chain, in the same transaction, through the ME Hub DID module. The KYC level and repayment record of that ME ID set how much of their collateral a borrower can use.

Built by team **UnderGround** for the HARBOR Hackathon, Track 1 (On-chain Finance and Trading). Live on ME Hub testnet `mechain_400-1` at **[dandelionfi.fun](https://dandelionfi.fun)**. Test assets have no value and the contracts are not audited.

![Dandelion landing page](docs/img/landing.jpg)

## Try it in two minutes

1. Install the Meta Earth Wallet extension and open [dandelionfi.fun/app](https://dandelionfi.fun/app). Connect your ME Pass account; the app reads its ME ID from the chain and shows your tier.
2. Open the address menu (top right) and claim test tokens: 1,000 testUSD and 0.05 testBTC. Gas is MEC from the ME Hub testnet faucet.
3. Supply testUSD or testBTC. Lending works with or without an ME ID.
4. With an active ME ID, borrow against your collateral. The dialog shows the limit, your health factor after the loan and the rate before you sign.

![Dashboard of a Bloom borrower](docs/img/dashboard.jpg)

## Who it is for

- **ME ID holders who borrow.** A verified KYC level and a clean repayment record earn a larger share of their collateral's value. That record (Roots) belongs to the ME ID, so it follows the person to any wallet.
- **Lenders.** Every borrower in the pool is a verified person with an active ME ID, and switching wallets cannot wipe a borrower's history. Lending itself needs no ME ID: anyone can supply and earn.
- **The ME ecosystem.** Dandelion is built to be the lending hub of ME Network. Today it runs on ME Hub with MEC, testUSD and testBTC. Next come assets from ME RollApps and other chains over MBC, and Roots that other ME apps can read as a credit record.
- **Liquidators and integrators**: liquidation and flash loans are open to any address.

## How borrowing works

Borrowing power works as in other pooled money markets: each collateral's value × that asset's max LTV. The borrower's tier sets how much of that LTV they get. There is no dollar cap per person; price risk is handled per asset through LTV, liquidation thresholds, supply and borrow caps, and isolation.

| Tier | Requirement | Share of each asset's LTV | MEC (max LTV 50%) | testBTC (70%) | testUSD (75%) |
|---|---|---|---|---|---|
| Seed | No ME ID, or ME ID not active | Cannot borrow | | | |
| Sprout | ME ID with `kycLevel` 1 | 60% | 30% | 42% | 45% |
| Bloom | `kycLevel` 2 or higher | 80% | 40% | 56% | 60% |
| Puff | Bloom + 5 Roots + never liquidated | 100% | 50% | 70% | 75% |

**Roots** is a repayment score from 0 to 5 stored per ME ID, not per wallet. A Root grows when the identity's debt returns to zero after a loan open for at least 7 days with a peak of 20 USD or more (2 minutes on testnet). A liquidation resets Roots to 0, closes Puff for good and pauses new Roots for 30 days (5 minutes on testnet). Because tier and Roots follow the identity, a fresh wallet earns nothing: it has no ME ID and cannot borrow.

The liquidation threshold is the same for every tier, so a tier change never makes an open position liquidatable.

## How it uses ME

- **ME ID on every borrow.** The identity contract queries `/metaearth.did.Query/Did` from inside the borrow transaction and reads `did`, `status` and `kycLevel`. ME confirmed the query is allowlisted on testnet and mainnet. Only "DID not found" maps to Seed; any other error fails closed and the borrow is refused.
- **Identity never blocks a way out.** Supply, withdraw and repay do not depend on the identity contract, and the market's callbacks to it are sent with `reply_on_error`.
- **MEC as native collateral.** MEC has no market price yet, so it uses an admin reference price, a 50% max LTV and isolation: it can back only testUSD loans, up to 50,000 USD across all borrowers.
- **Meta Earth Wallet.** The frontend signs through the Meta Earth Wallet extension, so ME Pass accounts (Ethereum-style `ethsecp256k1` keys) connect as they are.

### What happens in one borrow

```mermaid
sequenceDiagram
    participant W as Meta Earth Wallet
    participant M as market
    participant I as identity
    participant D as ME Hub DID module
    participant O as oracle
    W->>M: Borrow (signed by the ME Pass account)
    M->>I: Profile(address)
    I->>D: /metaearth.did.Query/Did
    D-->>I: did, status, kycLevel
    I-->>M: tier, share of LTV, Roots
    M->>O: prices of the position's assets
    M->>M: caps, cash, isolation, debt ≤ collateral × LTV × share
    M-->>W: testUSD sent
    M->>I: OnBorrow(did) for Roots, reply_on_error
```

All of this runs in the borrow transaction itself. If any check fails, nothing moves.

## Safety

- Interest follows utilization on a kinked rate curve per reserve. Share values come from interest indexes and internally tracked cash, never from token balances, so donating tokens cannot skew them. Every conversion rounds in the protocol's favour, with checked math throughout.
- Liquidation below health 1.0: a liquidator repays up to 50% of a debt, or all of it below 0.95, and receives collateral plus the asset's bonus. A dust rule stops positions from being left too small to liquidate.
- Bad debt is explicit: what the collateral cannot cover is paid from the treasury first, then shared equally across that reserve's lenders.
- Oracle prices are bounded per update, expire when stale and can be paused. Positions that need a missing price cannot borrow or withdraw collateral.
- Flash loans run under a lock that blocks re-entry into the market until the loan and its 0.09% fee are back.
- Supply caps, borrow caps, and freeze and pause per reserve, held by separate owner, risk-admin and emergency-admin roles in the address provider.

## Contracts

| Contract | Role |
|---|---|
| `address-provider` | Registry of contract addresses and roles |
| `identity` | Reads the ME ID, maps it to a tier, keeps Roots per identity |
| `oracle` | Fixed and fed prices with change bounds, staleness and pause |
| `market` | Reserves, supply, borrow, repay, withdraw, liquidation, deficit, flash loans |
| `faucet` | 1,000 testUSD and 0.05 testBTC per address every 24 hours |
| `test-token` | MRC-20 (`cw20-base`) used for testUSD and testBTC |
| `flash-loan-example` | Reference flash-loan receiver for integrators |

Shared messages live in `packages/dandelion-types` and all money math in `packages/dandelion-math`.

## Live on ME Hub testnet

Chain `mechain_400-1`. Each link is the latest instantiate or migrate transaction on the explorer.

| Contract | Address | Code ID |
|---|---|---|
| market | [`me10vfkeqwy8956knezgfxmpjehkf2rlfy9w8c2ez52ss5rd2935qvs9ve8g4`](https://www.explorer-testnet.me/en-US/tx/400447444DAA95392C99B0AA595601FCAC222CDE51BE5F03AEF56FB12B87E1B2) | 183 |
| identity | [`me1jw6edk3qe0erjcqkeetgmaan6d6d02gmyr5l0nskzgeekntmmv6q92gskr`](https://www.explorer-testnet.me/en-US/tx/E8B8284BFDFFF1C6B2786CC8D5E78321B50114E2C7BCF3BD35A62AA9CB55C582) | 182 |
| oracle | [`me1748m4qsrnvxfjyr8wpdz25857g0v35tmd6qcfjxy66e8cpdnapjswpvycm`](https://www.explorer-testnet.me/en-US/tx/08F988A53D094E79DC12D56F295D1AE5D870DFEA1071A63E75B9B8E88A2E2E5A) | 155 |
| address-provider | [`me10r56qjttw0lx6kkxtjm90pcprscnm9794zlrdl8274s8rtr24yusk47ckq`](https://www.explorer-testnet.me/en-US/tx/2CFF7DDDBC92E79DA7475BD678F7B6B62D0EB3449AFB4BAA1F4A14404099AA48) | 152 |
| faucet | [`me1f3v6zhmrcg5x64dd3u5zdzc9het0760zv5vta44nh3jkvxvl36pswmzurf`](https://www.explorer-testnet.me/en-US/tx/0B64E8188415B89A1340C2BD98C910242FFB385348A0098FE1C42CED54A2476C) | 159 |
| testUSD | [`me1d7lnpj23zv7wwr2r8dc8gdf8xffqjka03wu99vvh9awhhw6ttjgq0eevvw`](https://www.explorer-testnet.me/en-US/tx/AEE5C6F9B6492802E5E666358C1DDF6611A54D3A55A4F05B5EABFA572DAC8704) | 154 |
| testBTC | [`me1pvvggn5ysvmrzm8yh83tk53y3385mlefqp70cl2f50h4sk62azfsx94ulp`](https://www.explorer-testnet.me/en-US/tx/AF705A3F39985AD8F3EB645E278F6EC06F8CD9BBCC335ED61CC3EF10F4481F01) | 154 |
| flash-loan-example | [`me1v3uws30a3jscrllhsqj9wndshg9jw0az9j8yaz9hhyv3kpcrnayse4pg7w`](https://www.explorer-testnet.me/en-US/tx/0746953F6F967782B72436E007BD3B5DEBB33E91EE52E809FA42E92E6A39A291) | 163 |

Setup transactions (seed mints, oracle sources, faucet minter rights, seed liquidity) are recorded in [`deployments/testnet.json`](deployments/testnet.json).

### Transactions that show the ME ID at work

| What | Transaction | What to look for in its events |
|---|---|---|
| Borrow by an ME ID holder | [`8CFB40AF…`](https://www.explorer-testnet.me/en-US/tx/8CFB40AF4BD37C995248D917495859AD2B3DC772C9155E1EBFF80747A58E90C0) | market `borrow` carries `did: 2612091436785`; identity runs `on_borrow` for that DID |
| Repay to zero | [`23F12B6E…`](https://www.explorer-testnet.me/en-US/tx/23F12B6E814661546780E521617A5E35B4929FC213FABC6D8C43F8201424874E) | market `repay` with the DID, then identity `roots_earned`: the Root goes to the identity, not the wallet |
| Supply from a wallet with no ME ID | [`C4D8D5AB…`](https://www.explorer-testnet.me/en-US/tx/C4D8D5ABD44C117DBD296E1E5B59ABA0142F73864450E57440CFD60A6104CCF4) | market `supply` by `me1ushj9…fh52l`: lending needs no ME ID, while the same wallet's borrow is refused |
| Risk admin retunes a reserve | [`DCB66BC4…`](https://www.explorer-testnet.me/en-US/tx/DCB66BC43671D9DE41A1C113C82758FAD9108F2498A2C764241A0DB557FD70B2) | market `update_reserve` (testUSD rate curve) |
| Contract upgrade | [`40044744…`](https://www.explorer-testnet.me/en-US/tx/400447444DAA95392C99B0AA595601FCAC222CDE51BE5F03AEF56FB12B87E1B2) | market `migrate` to 0.2.1, same address, state kept |

## Run it

### Contracts

Rust 1.80.0 is pinned in `rust-toolchain.toml`, because ME Hub runs wasmvm 1.4.1.

52 Rust tests: unit tests per contract, integration tests over the full deployment, and property tests for the pool invariants.

```sh
cargo test                                   # unit, integration and proptest invariant tests
cargo clippy --all-targets -- -D warnings
```

Integration tests deploy every contract in `cw-multi-test`, with the DID query mocked to return the exact JSON the chain returns. The invariant suite runs random sequences of supply, withdraw, borrow, repay, liquidation, flash loans, price crashes and time jumps, and checks pool solvency and index rules after every step (`PROPTEST_CASES=1000` for a deep run).

Deployable wasm comes from the optimizer:

```sh
docker run --rm -e RUSTUP_TOOLCHAIN=1.81.0 -v "$(pwd)":/code \
  --mount type=volume,source=dandelion_cache,target=/target \
  --mount type=volume,source=registry_cache,target=/usr/local/cargo/registry \
  cosmwasm/optimizer:0.16.1
cosmwasm-check --available-capabilities iterator,staking,stargate,cosmwasm_1_1,cosmwasm_1_2,cosmwasm_1_3,cosmwasm_1_4 artifacts/*.wasm
```

### Frontend

```sh
cd apps/web
npm install
npm run dev        # http://localhost:3000
npm test
```

The app reads the testnet directly and signs with the Meta Earth Wallet extension.

### Scripts

The scripts sign with the deployer key. Load the mnemonic in your own terminal; never pass it on the command line.

```sh
cd scripts && npm install
read -s DANDELION_MNEMONIC && export DANDELION_MNEMONIC
npm run deploy               # deploy or migrate everything; finished steps are skipped
npm run check:identity       # tiers of the test accounts
npm run feed                 # refresh fed prices so they never go stale
npm run price -- MEC 0.05    # move a fed price as the risk admin (demo crash)
npm run liquidator           # liquidate every position below health 1.0, every 15 s (--once for one pass)
npm run tune                 # size the testUSD pool so its rates reflect real use
```

## Roadmap

1. **Testnet** (now): everything above, with test assets.
2. **Mainnet**: real MEC and a real stablecoin, after an external audit and a market price for MEC.
3. **Liquidity hub over MBC**: assets from ME RollApps and Cosmos chains, lenders anywhere with no ME ID.
4. **Backstop and receipts**: staked deposits as first loss for bad debt, deposit tokens other ME apps can use.
5. **Credit across ME**: RollApps read a borrower's Roots over MBC.
