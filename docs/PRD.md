# Dandelion — Product Requirements Document

> **Identity-powered lending on Meta Earth.**
> Borrow against MEC. Your ME ID, not your number of wallets, decides how much you can borrow.

| | |
|---|---|
| Status | Draft v0.3 |
| Last updated | 2026-12-11 |
| Network | ME Hub (CosmWasm). Phase 1 on testnet `mechain_400-1` |
| Related docs | [`ARCHITECTURE.md`](./ARCHITECTURE.md) (contracts, state, formulas, threat model) |

---

## 1. Summary

Dandelion is a pooled money market on ME Hub. Lenders supply assets to shared pools and earn interest. Borrowers post collateral and borrow from those pools. Interest rates follow utilization, and positions that become undercollateralized are liquidated.

What makes Dandelion different is that borrowing is tied to a person, not a wallet. Every borrowing decision reads the borrower's **ME ID** on-chain, in the same transaction, through the ME Hub DID module:

- Only people with an **active ME ID** can borrow.
- How much someone can borrow depends on their **KYC level** and **repayment history**.
- Debt limits apply **per identity**, not per address.
- Repayment history (**Roots**) belongs to the identity and unlocks better terms.

The pools stay open to everyone else. Lenders, liquidators and flash-loan users need no ME ID, because their actions carry no credit risk for the protocol.

**Vision.** Dandelion becomes the lending hub for every chain connected to ME Hub: ME RollApps, other ME chains, and the wider Cosmos ecosystem. Through MBC (Meta Earth's IBC-compatible protocol), lenders from any connected chain bring their assets to Dandelion with no identity required. Anyone who wants to borrow gets an ME ID first. Liquidity flows into ME Hub, and every borrower becomes an ME ID holder.

## 2. Problem

1. **MEC holders have no way to get stable liquidity.** On ME mainnet, millions of addresses hold MEC but only a few hundred hold USDT [^data]. Today the only way to get liquidity is to sell MEC.
2. **ME has no lending market.** The contracts deployed on ME Hub are DEXs, launchpads, escrow and identity tools. None of them is a money market.
3. **On-chain lending cannot tell people apart.** A lending protocol on a normal chain sees only addresses. One person with a thousand wallets looks like a thousand strangers, so every address must get the same strict terms. ME Hub has identity built into the chain, so a protocol can offer terms that fit the person.

[^data]: Figures from the ME mainnet explorer (`explorer.mec.me`). To be re-checked and dated before publishing.

## 3. Goals and non-goals

### Goals
- **G1.** A complete money market on ME Hub: supply, withdraw, borrow, repay, liquidate and flash loans, across multiple reserves.
- **G2.** ME ID read on-chain in every credit decision, never from an off-chain list.
- **G3.** Robust risk controls: per-asset risk parameters, supply and borrow caps, per-identity debt limits, freeze and pause, oracle safeguards, and explicit bad-debt (deficit) accounting.
- **G4.** Audit-ready engineering: modular, upgradeable contracts, role-based access control, unit, integration and invariant test suites, and a written threat model.
- **G5.** A first-time user can go from "connect wallet" to "borrowed" in under two minutes, in plain language.

### Non-goals (v1)
- Governance token, liquidity-mining rewards, or a protocol-issued stablecoin.
- Under-collateralized or credit-only loans. Identity raises limits but never removes the collateral requirement.
- Borrowing from ETH-derived sub-accounts (see §6.6).
- Listing MBC-bridged assets on testnet. ME Hub testnet has no MBC channels to other Cosmos chains yet, so v1 is built to accept them (§7.1) and Phase 3 lists them (§12).
- **E-mode** (higher LTV for correlated assets). It needs at least two correlated assets, such as two stablecoins, which only arrive with Phase 3.
- **Receipt tokens** for deposits (transferable tokens representing a deposit). Balances are tracked internally as shares, so receipt tokens can be added later without changing the core.
- **Backstop staking** (users stake their deposits to cover bad debt for extra yield). In v1 the treasury covers deficits (§7.6).

## 4. Users

| Role | Needs ME ID? | What they do | What they want |
|---|---|---|---|
| **Borrower** | Yes, ACTIVE | Supplies collateral, borrows, repays | Liquidity without selling MEC; clear limits; warning before liquidation |
| **Lender** | No | Supplies assets to earn interest | Yield; withdraw whenever the pool has liquidity |
| **Liquidator** | No | Repays unhealthy debt and receives collateral at a discount | Profitable, predictable liquidations |
| **Flash borrower** | No | Borrows and repays within one transaction | Cheap atomic liquidity for arbitrage and refinancing |
| **Risk admin** | n/a | Tunes risk parameters, caps and tier settings | Safe changes without redeploying |
| **Emergency admin** | n/a | Freezes or pauses reserves | A kill switch for emergencies |
| **Oracle feeder** | n/a | Pushes prices | Prices accepted within safety bounds |
| **Owner (multisig)** | n/a | Manages roles, upgrades and treasury | Control with a two-step handover |

## 5. User stories

### Borrower
- **B1.** I connect my wallet and immediately see my tier, Roots score and how much I can borrow.
- **B2.** I supply MEC as collateral and borrow testUSD in one flow.
- **B3.** Before I confirm, I see my new health factor and the MEC price at which I would be liquidated.
- **B4.** I can repay part or all of my debt at any time, even if prices or identity lookups are down. I can withdraw collateral as long as my debt stays within the collateral's maximum LTV.
- **B5.** A colored health indicator tells me when I am getting close to liquidation.
- **B6.** When I repay loans properly, my Roots score grows. At 5/5 I reach the Puff tier.
- **B7.** If my ME ID becomes inactive, I can still repay and withdraw. I just cannot borrow more.

### Lender
- **L1.** I see every market's supply APY, utilization and available liquidity.
- **L2.** I supply testUSD and watch my balance grow block by block.
- **L3.** I withdraw principal plus interest whenever the pool has liquidity.

### Liquidator
- **Q1.** I can list positions with a health factor below 1.
- **Q2.** I repay part of an unhealthy debt and receive the matching collateral plus a bonus, in one transaction.

### Flash borrower
- **F1.** I borrow any listed asset with no collateral, run my own logic, and return the amount plus fee in the same transaction. If I do not, the whole transaction reverts.

### Admin
- **A1.** The risk admin changes LTVs, caps, rate curves and tier settings with no redeploy.
- **A2.** The emergency admin freezes a reserve (no new positions) or pauses it (everything stops).
- **A3.** The owner withdraws the treasury and upgrades contracts.

## 6. Identity layer (ME ID)

### 6.1 Source of truth
On every credit decision, Dandelion queries the ME Hub DID module from inside its contract (`/metaearth.did.Query/Did`). ME confirmed this query is allowlisted on both mainnet and testnet. Fields used: `did`, `status`, `kycLevel`. An address without an ME ID returns no record and is treated as Seed.

### 6.2 Two limits on every borrow
Each borrow is checked against two limits. **The smaller one wins.**

1. **Borrowing power (LTV):** a percentage of your collateral's value. It depends on the asset and your tier.
2. **Debt limit:** a fixed USD amount per identity. It depends only on your tier.

### 6.3 Tiers

LTV is set per collateral asset. Assets that are borrow-only (none today) have no LTV.

| Tier | Requirement | LTV on MEC | LTV on testBTC | LTV on testUSD | Debt limit per identity |
|---|---|---|---|---|---|
| 🌱 **Seed** | No ME ID, or ME ID not ACTIVE | — | — | — | Cannot borrow (can supply, liquidate, flash loan) |
| 🌿 **Sprout** | `kycLevel` 1 | 30% | 42% | 45% | 50 USD |
| 🌼 **Bloom** | `kycLevel` 2 or higher | 40% | 56% | 60% | 200 USD |
| 🌕 **Puff** | Bloom + Roots 5/5 + never liquidated | 50% | 70% | 75% | 500 USD |

Puff gets each asset's highest LTV. Bloom gets 80% of it and Sprout 60%. That rule is how a newly listed asset gets its tier LTVs.

**Example.** You supply MEC worth 1,000 USD.

| Tier | Limit 1: LTV | Limit 2: debt limit | **You can borrow** |
|---|---|---|---|
| 🌿 Sprout | 30% → 300 USD | 50 USD | **50 USD** |
| 🌼 Bloom | 40% → 400 USD | 200 USD | **200 USD** |
| 🌕 Puff | 50% → 500 USD | 500 USD | **500 USD** |

With MEC worth only 100 USD, the LTV is the tighter limit: Sprout 30 USD, Bloom 40 USD, Puff 50 USD.

Rules:
- Tiers change only how much you can **borrow**. The **liquidation threshold is the same for everyone** (§7.2), so a tier downgrade never makes an existing position liquidatable.
- The `kycLevel → tier` mapping is config. Until ME defines `kycLevel` 3–5, they count as level 2.
- The debt limit covers the identity's total debt across all assets, in USD, checked on every borrow. Accrued interest can push debt above the limit. It is never cut back by force, but no new borrowing is allowed until debt is below the limit again.
- Limits start conservative because MEC has no market price yet and pools start small. The risk admin raises them as liquidity and price data grow.

**Why identity earns better terms.** Identity does not change how far MEC's price can fall. What it changes is **concentration risk**. Because each person's debt is capped, every liquidation stays small enough for a thin market to absorb, and an attacker cannot spread one large position across thousands of wallets. The per-identity limit is the main risk control. The higher LTV for better tiers rewards proven behavior inside that bound.

### 6.4 Roots (repayment reputation)
Roots is a score from 0 to 5, stored **per identity**.

- **+1 Roots** when a loan cycle closes properly. A cycle closes when the identity's debt goes from above 0 back to 0, and:
  - the cycle lasted at least `min_cycle_duration` (default 7 days),
  - the cycle's peak debt was at least `min_cycle_value` (default 20 USD).

  Each cycle earns at most one point and lasts at least 7 days, so points can never come faster than one a week.
- **Liquidation:** Roots resets to 0, the identity can never reach Puff, and it cannot earn Roots for `liquidation_lockout` (default 30 days).
- These rules stop farming Roots by borrowing and repaying tiny amounts in a loop. With the defaults, reaching Puff takes at least about five weeks.
- All durations are config. On testnet they can be shortened so the full journey can be tried in minutes, and the UI says so.

### 6.5 ME ID changes
- **ME ID becomes inactive:** the user drops to Seed. Borrowing is blocked; repay, withdraw and supply still work. No forced liquidation.
- **KYC level drops:** the new tier applies to new borrows only.

### 6.6 Sub-accounts
v1 reads the ME ID of the main (Cosmos) address only. An ETH-derived sub-account is treated as Seed. Supporting sub-accounts needs the `kyc` sub-account query on the chain's allowlist, which is not confirmed yet.

## 7. Markets

All values are initial proposals and live in config.

### 7.1 Assets

| Asset | Type | Decimals | Role |
|---|---|---|---|
| **MEC** | Native (`umec`) | 8 | Collateral only (borrowing disabled) |
| **testUSD** ("Test USD") | MRC-20 | 6 | Main borrow asset; also collateral |
| **testBTC** ("Test BTC") | MRC-20 | 8 | Second volatile collateral; borrowable |

- **MEC cannot be borrowed** while its price is admin-set. Otherwise users could short MEC against a price the protocol itself chooses. Borrowing can be switched on by config once MEC has a market price.
- **testUSD and testBTC are testnet stand-ins**, not Dandelion products. They have no value, are minted only by the testnet faucet (§10), and are never deployed to mainnet. On mainnet their place is taken by real assets bridged over MBC, such as USDC or USDT. **Dandelion does not issue a stablecoin.**
- Markets accept three kinds of asset: MEC, MRC-20 tokens, and native denoms, including `ibc/...` denoms bridged in over MBC. Each asset has its own decimals, price source and risk settings, so a bridged asset is listed through config with no code change. The UI shows where a bridged asset came from (its denom trace).

### 7.2 Risk parameters

| Asset | Borrowable | Max LTV (Puff) | Liquidation threshold | Liquidation bonus | Reserve factor | Debt ceiling |
|---|---|---|---|---|---|---|
| MEC | No | 50% | 60% | 10% | — | 50,000 USD |
| testBTC | Yes | 70% | 78% | 6% | 20% | — |
| testUSD | Yes | 75% | 82% | 4.5% | 10% | — |

- **Liquidation threshold:** when debt passes this share of collateral value, the position can be liquidated. It is the same for every tier.
- **Safety rule:** `liquidation_threshold × (1 + liquidation_bonus) < 100%` for every asset, otherwise liquidating a position would leave it worse off. Current values: MEC 66%, testBTC 82.7%, testUSD 85.7%. The contract rejects configs that break this rule.
- **Debt ceiling (isolated collateral):** the most total debt, across all borrowers, that can be backed by a given collateral. It applies to assets without a deep market. MEC-backed debt cannot go past 50,000 USD. To keep "MEC-backed" well defined, MEC is an **isolated** collateral: while a user has MEC enabled as collateral, it is their only collateral, and they can borrow only stablecoins (testUSD). Once MEC has a market, the ceiling is set from its liquidity (roughly 10–20% of the depth of MEC pools).
- **Supply cap and borrow cap** per reserve. Launch values are in `ARCHITECTURE.md`.
- **Liquidation protocol fee:** 10% of the liquidation bonus goes to the treasury.

### 7.3 Interest rates
Each reserve has a utilization curve with a kink:
- Below the optimal utilization U\*: `borrow_rate = base + slope1 × U / U*`
- Above it: `borrow_rate = base + slope1 + slope2 × (U − U*) / (1 − U*)`
- `supply_rate = borrow_rate × U × (1 − reserve_factor)`

Rates stay low while there is plenty of liquidity and rise sharply past U\*, which pulls in lenders and pushes borrowers to repay.

| Asset | Base | Slope 1 | Optimal U\* | Slope 2 |
|---|---|---|---|---|
| testBTC | 0% | 4% | 45% | 300% |
| testUSD | 0% | 4% | 90% | 60% |

MEC has no curve while it is collateral-only. Lenders earn interest on testBTC and testUSD; MEC deposits serve as collateral.

### 7.4 Health factor and liquidation
- `health_factor = Σ(collateral_value × liquidation_threshold) / total_debt_value`
- A position can be liquidated when `health_factor < 1`.
- **Close factor:** a liquidator can repay up to 50% of the debt at once. Up to 100% when `health_factor < 0.95`, or when what remains would be too small to liquidate profitably.
- **Deficit:** if a borrower's collateral runs out while debt remains, the remainder is recorded as a reserve deficit and shown publicly. It is never silently written off.

### 7.5 Flash loans
- Any borrowable asset (testUSD and testBTC today), up to available liquidity.
- **Fee 0.09%**: 70% goes to the reserve's lenders and 30% to the treasury.
- No ME ID required, because the loan is repaid in the same transaction.
- Protected by a reentrancy lock: other market actions cannot run in the middle of a flash loan.

### 7.6 Bad debt coverage
**Bad debt** is debt left after a borrower's collateral is gone. Example: a user borrows 40 USD against 100 USD of MEC. MEC drops 70% in one jump, faster than liquidators can act. The collateral is now worth 30 USD against 40 USD of debt. A liquidator takes all of it by repaying about 27 USD (because of the 10% bonus), and 13 USD of debt is left with nothing behind it.

Left alone, that gap means the pool holds less than lenders think. The last lenders to withdraw take the whole loss, which gives everyone a reason to rush for the exit. Dandelion handles it in layers:

1. **Prevention:** conservative LTVs and liquidation thresholds, debt ceilings, caps, and an oracle that rejects stale prices keep bad debt rare.
2. **Explicit accounting:** leftover debt is recorded as a reserve **deficit** and shown on the public dashboard. It is never hidden.
3. **Treasury first:** the treasury covers deficits from protocol revenue (reserve factor, liquidation fees, flash loan fees). Protocol revenue is the first loss.
4. **Shared loss as a last resort:** if the treasury cannot cover a deficit, the rest is spread across that reserve's lenders in proportion to their share, by lowering the reserve's supply index. Every lender takes the same percentage hit, and nobody gains by withdrawing first.

Backstop staking, where users stake deposits as first loss in exchange for extra yield, is planned for later (§12).

## 8. Oracle

- Each asset has a price source with safeguards:
  - **Staleness limit:** a price older than the limit is rejected, which blocks borrowing and liquidation for that asset.
  - **Maximum change per update** (default 20%).
  - **Pause** per asset.
- **MEC is not listed on any exchange yet.** Until it is, MEC uses an admin-set reference price (placeholder 0.10 USD on testnet), and the UI labels it clearly.
- testUSD is fixed at 1.00 USD on testnet. testBTC uses a reference value set at deploy time.
- Price sources are pluggable. Once MEC lists, its source can switch to a TWAP or an external feed without touching the market contract.

## 9. Business model

| Revenue | Mechanism | Goes to |
|---|---|---|
| Reserve factor | 10–20% of all borrower interest | Treasury |
| Liquidation protocol fee | 10% of each liquidation bonus | Treasury |
| Flash loan fee | 30% of the 0.09% fee | Treasury |
| ME contract-creator gas share | ME Hub's fee logic sends a share of gas from single-wasm-message transactions to the contract creator (`app/ante/fee_deduct.go`, me-hub `v2.0.20`) | Deployer |

**Verified on-chain (2026-12-11):** testnet tx `EFF544C3983F0D88969ECB4A48A636F5CB8AC9A112B3404097B100987B847141` (a contract call signed by Meta Earth Wallet) split its 10,604 umec fee as 40% contract creator, 30% global DAO fee pool, 20% KYC region owner, 10% dev operator (`fee_to_receivers` event). Because ME Hub's minimum fee is 10,000 umec, this is about 0.00004 MEC per transaction: a real but small income next to the reserve factor.

## 10. Testnet faucet
- Each address can claim **1,000 testUSD and 0.05 testBTC every 24 hours** from the Dandelion app.
- The faucet is the only minter of testUSD and testBTC, with a hard total supply cap.
- Gas is paid in testnet MEC from the official ME Hub faucet (2 MEC per address per day).

## 11. UX requirements

### Screens
1. **Connect**: the Meta Earth Wallet extension. ME Pass accounts use Ethereum-style addresses (keccak of the key at `m/44'/118'/0'/0/0`) and sign with `ethsecp256k1`, so a fallback wallet must support that. Plain Keplr derives a different, Cosmos-style address with no ME ID. Keplr with `eth-address-gen` / `eth-key-sign` is to be tested.
2. **Identity card**: tier badge, `Roots 3/5`, debt limit used and total, and what unlocks the next tier.
3. **Markets**: per asset, supply APY, borrow APY, utilization, liquidity, and the user's LTV for their tier.
4. **Supply / Withdraw** and **Borrow / Repay** dialogs, with a live preview of health factor and liquidation price.
5. **Position**: collateral, debt, health bar.
6. **Faucet** (testnet): claim testUSD and testBTC, with a countdown to the next claim.
7. **Liquidations**: list of unhealthy positions.
8. **Public dashboard**: total supplied, total borrowed, utilization, treasury, deficits, oracle prices with update time, recent transactions linked to the explorer.

### Health colors
| Health factor | Color | Message |
|---|---|---|
| 1.5 or more | 🟢 Green | Safe |
| 1.1 to 1.5 | 🟡 Yellow | Be careful |
| Below 1.1 | 🔴 Red | Close to liquidation |

### Writing rules
- Plain words first, DeFi terms second: "borrow limit" before "LTV" in main labels.
- Every blocked action says why and what to do next, for example *"You need an active ME ID to borrow. Get one in ME Pass."*

## 12. Roadmap

| Phase | Scope | Gate to start |
|---|---|---|
| **1. Testnet** | Everything in this document, on `mechain_400-1`, with test assets and a reference MEC price | — |
| **2. Mainnet** | Same contracts on ME Hub mainnet with real MEC and a real stablecoin | External audit; MEC market price source; a MEC market deep enough for liquidators to sell seized collateral; ME approval for mainnet deployment |
| **3. Liquidity hub over MBC** | List MBC-bridged assets as reserves: tokens from ME RollApps, stablecoins (such as USDC from Noble), ATOM, OSMO and other major Cosmos assets. Add **e-mode** for correlated assets such as stablecoin pairs. Enable MEC borrowing once MEC has a market price, using MEC pool TWAPs as a price source | MBC channels from ME Hub to those chains, with relayers; price sources for the new assets |
| **4. Safety and composability** | Backstop staking for bad debt; receipt tokens for deposits so other ME apps can build on them | Phase 2 live |
| **5. Credit for the ME ecosystem** | RollApps and other ME chains read an identity's Roots and borrowing status over MBC, which already supports cross-chain DID | Phase 2 live; demand from ecosystem apps |

**How Dandelion serves every connected chain from ME Hub.** It follows the same model as a Cosmos DEX hub: assets from other chains are transferred to the hub over IBC/MBC and used there. Lenders on any connected chain, whether an ME RollApp or another Cosmos chain, send assets to ME Hub and supply them, with no identity needed. Borrowers need an ME ID. The lending engine stays on ME Hub because that is where identity lives: a contract there reads the ME ID in the same transaction as the borrow. A lending market on another chain would have to fetch identity across chains, which is asynchronous and relayer-dependent, so it could act on stale data. MBC brings the **assets** to the identity, not the other way around.

**Why this matters to ME.** Every lender brings liquidity onto ME Hub, and every borrower must hold an ME ID. Dandelion turns Cosmos liquidity into ME Hub TVL and turns Cosmos users into ME ID holders.

**Testnet status (2026-12-11):** ME Hub testnet has MBC channels to ME DA and to one RollApp (`mecheckin_401-1`, whose token `urax` already exists on ME Hub as `ibc/E811…0380`). There are no channels to other Cosmos chains yet; opening those is an ME network decision.

## 13. Success metrics
- **Adoption:** number of distinct identities that borrow; share of borrowers that reach Bloom and Puff.
- **Liquidity:** total supplied and borrowed per reserve; utilization near the optimal point.
- **Safety:** zero unaccounted bad debt; deficits, if any, visible and covered by the treasury before any loss reaches lenders.
- **Credit quality:** repayment rate per tier; liquidation rate per tier, used to tune tier settings.
- **Revenue:** treasury income from reserve factor, liquidation fees and flash loan fees.

## 14. Risks and open questions

### Risks
| Risk | Mitigation |
|---|---|
| MEC has no market price | Admin reference price with safeguards; pluggable price source; conservative LTVs and limits |
| MEC price crashes and the market is thin | MEC collateral-only, low LTV, debt ceiling on MEC-backed debt, per-identity limits, oracle pause |
| Little stablecoin liquidity on ME | Yield gives holders a reason to bring stablecoins in; MBC-bridged assets in Phase 3 |
| No MBC channels to other Cosmos chains yet | v1 accepts `ibc/...` denoms already; channels are an ME network decision |
| Smart-contract bugs | Modular contracts, invariant tests, threat model, external audit before mainnet |
| Wallet extension compatibility (ME Pass accounts sign with `ethsecp256k1`) | Meta Earth Wallet extension first; test Keplr with Ethermint key settings as a fallback |

### Answered by ME dev support (2026-12-10)
- `/metaearth.did.Query/Did` is allowlisted in both the current mainnet code and the v2.0.20 testnet code.
- The official Hub faucet gives 2 test MEC per address per day.

### Still open (defaults in use until answered)
| Question | Default used |
|---|---|
| Official MEC reference price or price feed? | Admin reference price, labeled |
| What do `kycLevel` 3, 4 and 5 represent? | Treated as level 2 (config) |
| Can the `kyc` sub-account query be added to the allowlist? | Sub-accounts treated as Seed |
| Is WASM upload on mainnet permissionless? | Asked before Phase 2 |
| Can one ME ID be bound to more than one main address? | Limits keyed per identity either way |

## 15. Glossary
- **ME ID / DID:** Meta Earth's on-chain identity, issued after KYC in ME Pass.
- **kycLevel:** KYC level stored in the DID record (enum 0–5).
- **LTV (loan-to-value):** the most you can borrow, as a share of your collateral's value.
- **Liquidation threshold:** the share of collateral value at which a position can be liquidated.
- **Health factor:** collateral weighted by liquidation threshold, divided by debt. Below 1 means liquidatable.
- **Utilization:** borrowed amount divided by supplied amount, per reserve.
- **Reserve factor:** share of borrower interest kept by the protocol.
- **Debt ceiling:** the most total debt that can be backed by one collateral asset.
- **Deficit:** debt left over after a borrower's collateral is used up.
- **E-mode:** higher LTV for borrowing between assets whose prices move together.
- **Roots:** Dandelion's per-identity repayment score (0–5).
- **MRC-20:** ME's fungible token standard (CosmWasm cw20).
- **MBC:** Meta Earth's cross-chain communication protocol.
