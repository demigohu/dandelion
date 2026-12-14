# Dandelion — Architecture

| | |
|---|---|
| Status | Draft v0.2 |
| Last updated | 2026-12-11 |
| Product spec | [`PRD.md`](./PRD.md) |
| Target chain | ME Hub — wasmd v0.43.0, wasmvm v1.4.1, Cosmos SDK v0.47 (me-hub `v2.0.20`) |

This document says how Dandelion is built: which contracts exist, what each one stores and accepts, the math, and the threats it defends against. Product decisions (tiers, parameters, business model) live in the PRD; this document implements them.

---

## 1. System overview

```
                        ┌───────────────────────────┐
                        │     address-provider      │  contract registry + roles + treasury address
                        └─────────────┬─────────────┘
                                      │ (every contract resolves the others here)
      ┌───────────────────┬───────────┼───────────────────┬
      ▼                   ▼           ▼                   ▼
┌───────────┐     ┌──────────────┐  ┌──────────────┐   ┌─────────────┐
│  oracle   │◀────│    market    │─▶│   identity   │   │   faucet    │
│ prices +  │query│ reserves,    │  │ tiers, Roots │   │ (testnet)   │
│ safeguards│     │ positions,   │  │              │   │ mints test  │
└───────────┘     │ liquidation, │  └──────┬───────┘   │ tokens      │
                  │ flash loans, │         │ Stargate   └─────────────┘
                  │ treasury     │         ▼ query
                  │ shares       │  /metaearth.did.Query/Did  (ME Hub DID module)
                  └──────┬───────┘
                         ▼
               MEC (bank) · testUSD / testBTC (MRC-20) · ibc/… denoms

Off-chain:  apps/web (Next.js)  ·  scripts/deploy  ·  oracle feeder  ·  liquidator bot
```

### Design principles
1. **One job per contract.** The market never knows how a price or a tier is produced. The oracle and identity contracts can be replaced or migrated without touching positions.
2. **Fail closed on credit, fail open on exits.** If a price or an identity lookup fails, new borrowing stops. Repay and supply never depend on prices or on the identity contract, and withdraw never depends on identity (and needs prices only when the user has debt). A failing identity callback is caught and logged, never allowed to revert a repay or liquidation.
3. **Internal accounting, not balances.** The market tracks each reserve's cash itself and never derives share prices from its token balance, so tokens sent to it directly cannot move prices.
4. **Rounding always favors the protocol.** Shares minted round down, shares burned round up; debt created rounds up, debt repaid rounds down.
5. **Bounded loops.** At most 16 reserves. Health checks iterate over the user's reserves only, never over all users.
6. **Everything tunable is config,** and every config change is checked against safety rules before it is saved.

## 2. Repository layout

```
dandelion/
├── contracts/
│   ├── address-provider/
│   ├── oracle/
│   ├── identity/
│   ├── market/
│   ├── faucet/                 testnet only
│   ├── test-token/             testnet only: cw20-base built from this repo (testUSD, testBTC)
│   └── flash-loan-example/     reference flash-loan receiver, used in tests and demos
├── packages/
│   ├── dandelion-types/        all messages and shared structs (one source of truth for every contract and the TS client)
│   ├── dandelion-math/         fixed-point math, interest model, index updates, rounding helpers
│   └── dandelion-testing/      unit-test helpers (mock address provider)
├── integration-tests/          cw-multi-test harness: full deployment, DID Stargate mock, scenario tests
├── apps/web/                   Next.js frontend (the current create-next-app moves here)
├── scripts/                    TypeScript: deploy, configure, oracle feeder, liquidator bot, seed data
├── deployments/testnet.json    code IDs, contract addresses, deploy tx hashes
└── docs/
```

testUSD and testBTC are instances of `test-token`, a four-line wrapper around the standard `cw20-base` contract (CosmWasm `cw-plus`, Apache-2.0) so the deployed bytecode is built by our own optimizer. The deployer mints seed liquidity once, then hands minting to the faucet for good (`UpdateMinter`).

## 3. Toolchain

| Item | Version | Why |
|---|---|---|
| Rust | 1.80.0, pinned in `rust-toolchain.toml` | ME docs recommend ≤ 1.80; newer compilers emit wasm features wasmvm 1.4 rejects |
| `cosmwasm-std` | 1.5.x, feature `stargate` only | Must not require capabilities newer than wasmvm 1.4.1 provides |
| `cosmwasm-check` | 1.4.x | Same validation rules as the chain's VM; every contract must pass before upload |
| `cw-storage-plus` | 1.2 | |
| `cw2`, `cw20`, `cw20-base`, `cw-utils` | 1.1 | |
| `cw-multi-test` | 0.20 | Supports a custom Stargate handler, used to mock the DID module |
| `proptest` | 1.x | Invariant tests |
| Optimizer | `cosmwasm/optimizer:0.16.1` (Docker) | Deterministic, size-optimized builds for deployment; output passes `cosmwasm-check` 1.4 |
| Client | `@cosmjs/cosmwasm-stargate` 0.32, gas price `0.02umec` | Matches the fee formula in ME's JS SDK (minimum fee 10,000 umec) |

## 4. Shared types (`dandelion-types`)

```rust
pub enum AssetInfo {
    Native { denom: String },   // "umec", "ibc/…"
    Cw20 { contract_addr: Addr },
}
// Storage key: "native:umec", "cw20:me1…"

pub enum Tier { Seed, Sprout, Bloom, Puff }

pub enum Role { RiskAdmin, EmergencyAdmin }

pub enum ReserveStatus {
    Active,   // everything allowed
    Frozen,   // no new supply or borrow; repay, withdraw, liquidate allowed
    Paused,   // nothing allowed (emergency)
}
```

Numbers: token amounts are `Uint128` in base units. Every fraction (prices, rates, indexes, USD values, LTVs, fees) is `Decimal256` (18 decimal places), so the code never converts between two decimal types. Time is block time in seconds.

## 5. Contracts

### 5.1 address-provider

The registry every other contract reads from. Roles are granted here, so a role change applies everywhere at once.

**State**
- `OWNER: Addr`, `PENDING_OWNER: Option<Addr>`
- `ADDRESSES: Map<&str, Addr>`: keys `market`, `oracle`, `identity`, `faucet`, and `treasury` (an account, not a contract: the developer key on testnet, the multisig on mainnet)
- `ROLES: Map<(u8 role, &Addr), Empty>`

**Execute**
| Message | Who |
|---|---|
| `SetAddress { key, address }` | owner |
| `GrantRole { role, address }` / `RevokeRole { role, address }` | owner |
| `ProposeOwner { new_owner }` → `AcceptOwnership {}` | owner → new owner (two-step) |

**Query:** `Config {}`, `Address { key }`, `Addresses {}`, `HasRole { role, address }`.

### 5.2 oracle

Gives the market a USD price for one whole unit of each asset, or an error.

**Per-asset source**
```rust
pub enum PriceSource {
    Fixed { price: Decimal256 },                 // testUSD = 1.00
    Feed {                                       // admin/bot-pushed
        price: Decimal256,
        updated_at: u64,
        max_staleness: u64,                      // seconds
        max_change: Decimal256,                     // per update, e.g. 0.20
    },
    // Twap { pool: Addr, window: u64 }          // Phase 3, once MEC has a pool
}
pub struct AssetPrice { source: PriceSource, paused: bool }
```

**Execute**
| Message | Who | Notes |
|---|---|---|
| `SetPrice { asset, price }` | feeder | Rejected if the change exceeds `max_change` |
| `ForcePrice { asset, price }` | risk admin | Bypasses `max_change`, for real large moves. Emits an event |
| `SetSource { asset, source }` | risk admin | |
| `Pause { asset }` | emergency admin | Feeders can still update a paused price |
| `Unpause { asset }` | risk admin | |
| `SetFeeders { add, remove }` | owner | |

**Query:** `Price { asset }`, `Prices { assets }` → `{ asset, price, updated_at }` per asset, or a `PriceUnavailable` error naming the asset and the reason (no price source, stale, paused). `Prices` fails if any one price is unavailable, so the market never acts on a partial set; it makes one `Prices` call per action. `Source { asset }` returns the raw source, update time and paused flag for dashboards.

### 5.3 identity

Turns an address into a tier, and keeps Roots per ME ID.

**Reading the ME ID (Stargate)**
- Path: `/metaearth.did.Query/Did`, on ME's accept list on testnet and mainnet.
- Request: protobuf `QueryDid { string address = 1; }`, encoded by hand: `0x0a`, varint length, address bytes. No protobuf dependency.
- Response: wasmd v0.43's `AcceptListStargateQuerier` re-encodes the result as **JSON** (`ConvertProtoToJSONMarshal`):
  ```json
  {"info":{"did":"2612094168838","address":"me1…","pubkey":"…",
           "status":"DID_STATUS_ACTIVE","regionId":"me_earth",
           "kycLevel":"KYC_LEVEL_TWO","sub_account":""}}
  ```
  Enums arrive as their names. A missing `status` or `kycLevel` means its zero value (INACTIVE, NONE), as in proto3. Any other value, or a body that does not parse, becomes `IdentityUnavailable`.
- An address with no ME ID makes the query **fail**. wasmd redacts query errors, so the contract does not see "DID not found" but `codespace: did, code: 111` (`ErrDidNotFound`). Only that exact error means "no ME ID". **Any other error becomes `IdentityUnavailable`**, and the market refuses to borrow.
- The decoder is isolated in `identity/src/me_did.rs`. The first testnet deployment checks it against all three test accounts and one address without an ME ID.

**Config (risk admin)**
```rust
pub struct TierParams { ltv_multiplier: Decimal256 }
pub struct Config {
    tiers: { sprout, bloom, puff: TierParams },   // Seed never borrows
    level_map: [Tier; 6],                         // kycLevel 0..=5 → tier; default [Seed, Sprout, Bloom, Bloom, Bloom, Bloom]
    roots: RootsParams,
}
pub struct RootsParams {
    max_score: u8,                // 5
    min_cycle_duration: u64,      // 7 days  (testnet demo: 120 s)
    min_cycle_value_usd: Decimal256, // 20
    liquidation_lockout: u64,     // 30 days (testnet demo: 300 s)
}
```
Defaults: Sprout ×0.6, Bloom ×0.8, Puff ×1.0. There is no per-identity dollar cap (removed in 0.2; `migrate` rewrites a 0.1 config that still has one).

**Tier rule:** `base = level_map[kycLevel]` if status is ACTIVE, otherwise Seed. If `base ≥ Bloom` and `score == max_score` and `!ever_liquidated`, the tier is Puff.

**State**
```rust
ROOTS: Map<&str /*did*/, RootsState>
pub struct RootsState {
    score: u8,
    ever_liquidated: bool,
    lockout_until: u64,
    cycle: Option<Cycle>,         // { opened_at, peak_debt_usd }
}
```

**Execute**
| Message | Who | Effect |
|---|---|---|
| `OnBorrow { did, debt_usd }` | market only | No cycle → open one at `now`. Cycle open → raise the peak to `debt_usd`. Sent only from borrow, where prices are already known |
| `OnDebtClosed { did }` | market only | The identity's debt reached 0. Close the cycle and award +1 if duration, peak value and lockout rules all pass. Needs no price, so repay never depends on the oracle |
| `OnLiquidation { did }` | market only | `score = 0`, `ever_liquidated = true`, `lockout_until = now + lockout`, close the cycle without a point |
| `UpdateConfig { … }` | risk admin | Validated: multipliers in (0, 1], limits non-decreasing from Sprout to Puff |

The market sends all three callbacks as sub-messages with `reply_on_error`. If identity fails, the market catches it, emits `identity_callback_failed`, and the user's action still succeeds. Roots may then miss one update; funds are never stuck.

**Query:** `Profile { address }` → `{ address, did, active, kyc_level, tier, ltv_multiplier, roots }`; `Roots { did }`; `Config {}`.

### 5.4 market

The core. Holds every reserve and position.

**Global config**
```rust
pub struct Config {
    address_provider: Addr,
    flash_loan_fee: Decimal256,            // 0.0009
    flash_loan_protocol_share: Decimal256, // 0.30
    liquidation_protocol_fee: Decimal256,  // 0.10 of the bonus
    close_factor: Decimal256,              // 0.50
    full_close_hf: Decimal256,             // 0.95
    min_leftover_usd: Decimal256,       // dust threshold, e.g. 1 USD on testnet
    max_reserves: u8,                   // 16
}
```

**Reserve**
```rust
pub struct ReserveConfig {
    asset: AssetInfo,
    decimals: u8,
    status: ReserveStatus,
    borrow_enabled: bool,
    flash_loan_enabled: bool,
    max_ltv: Decimal256,                 // Puff LTV; 0 = not collateral
    liquidation_threshold: Decimal256,
    liquidation_bonus: Decimal256,
    reserve_factor: Decimal256,
    supply_cap: Option<Uint128>,      // base units
    borrow_cap: Option<Uint128>,
    debt_ceiling_usd: Option<Decimal256>, // Some ⇒ isolated collateral
    borrowable_in_isolation: bool,
    rate_model: RateModel,            // { base, slope1, slope2, optimal_utilization }
}
pub struct ReserveState {
    liquidity_index: Decimal256,      // starts at 1
    borrow_index: Decimal256,         // starts at 1
    liquidity_rate: Decimal256,       // per year
    borrow_rate: Decimal256,          // per year
    last_update: u64,
    total_supply_scaled: Uint128,     // includes treasury_scaled
    total_debt_scaled: Uint128,
    cash: Uint128,                    // tokens held for this reserve, tracked internally
    treasury_scaled: Uint128,         // protocol revenue, as supply shares
    isolation_debt_usd: Decimal256,   // only for isolated collateral
    total_deficit_covered: Uint128,   // lifetime, for the dashboard
    total_deficit_socialized: Uint128,
}
```

**Positions**
```rust
USER_RESERVES: Map<(&Addr, &str /*asset key*/), UserReserve>
pub struct UserReserve { supply_scaled: Uint128, debt_scaled: Uint128, collateral: bool }

ADDRESS_DID: Map<&Addr, String>          // set on first borrow
DID_DEBT: Map<(&str /*did*/, &str /*asset*/), Uint128>   // scaled debt per identity
USERS: Map<&Addr, Empty>                 // paging for bots and the dashboard
FLASH_LOCK: Item<Option<FlashLoanState>>  // added with flash loans
```

**Execute — users**
| Message | Notes |
|---|---|
| `Supply { on_behalf_of? }` + native funds | MRC-20 path: `Receive(Cw20ReceiveMsg)` with hook `Supply { on_behalf_of? }` |
| `Withdraw { asset, amount?, recipient? }` | `amount: None` = everything |
| `Borrow { asset, amount, recipient? }` | Identity-gated |
| `Repay { on_behalf_of? }` + funds | MRC-20 path: hook `Repay`. Overpayment refunded |
| `Liquidate { user, collateral_asset, receive_shares }` + debt asset | MRC-20 path: hook `Liquidate` |
| `SetCollateral { asset, enabled }` | Isolation rules apply |
| `FlashLoan { assets: Vec<(AssetInfo, Uint128)>, receiver, msg }` | See §7. Rejects attached funds |
| `FlashLoanFinalize {}` | Only callable by the market itself |

**Execute — admin**
| Message | Who |
|---|---|
| `InitReserve { config }` | owner |
| `UpdateReserve { asset, params }` | risk admin |
| `SetReserveStatus { asset, status }` | emergency admin may Freeze or Pause; risk admin may also Activate |
| `UpdateConfig { … }` | owner |
| `TreasuryWithdraw { asset, amount, recipient }` | treasury address only |

Every reserve config is validated on save: `max_ltv < liquidation_threshold`, `liquidation_threshold × (1 + liquidation_bonus) < 1`, `0 < optimal_utilization < 1`, `reserve_factor < 1`, and `decimals ≤ 18`.

**Query**
| Query | Returns |
|---|---|
| `Config {}` | Global config |
| `Reserve { asset }` / `Reserves {}` | Config + state with indexes and rates brought up to the current block |
| `UserPosition { address }` | Per reserve: supplied, borrowed, collateral flag; totals in USD; health factor; borrow and withdraw capacity; identity profile (`None` if identity cannot be read, so the query itself never fails on it) |
| `Users { start_after, limit }` | Paging over all users with positions |

Every state change emits an event with `action`, `user`, `asset`, `amount`, the new indexes, and the user's health factor afterwards, so an indexer can rebuild history from events alone.

### 5.5 Treasury (an address, not a contract)

Protocol revenue never leaves the market as tokens. It accrues as `treasury_scaled` supply shares in each reserve and earns interest like any deposit. The `treasury` address in the address provider (the multisig on mainnet) is the only account that can call `TreasuryWithdraw`. The market's `Reserves` query reports each reserve's treasury balance for the dashboard.

A separate treasury contract would only forward one message, so it is left out. If revenue later needs streams or budgets, a contract can take over the `treasury` address with no market change.

Deficit coverage (§6.6) burns `treasury_scaled` inside the market directly, so it never waits for a treasury transaction.

### 5.6 faucet (testnet only)

| Message | Who | Effect |
|---|---|---|
| `Claim {}` | anyone | Mints 1,000 testUSD and 0.05 testBTC to the sender, at most once per 24 h |
| `UpdateConfig { drops, cooldown }` | owner | |

The faucet is the only minter of both `cw20-base` tokens, and their mint caps limit total supply.

### 5.7 flash-loan-example

A minimal receiver used by the tests and as a reference for integrators. The flash loan's `msg` picks its behavior: `Repay {}` returns every amount plus fee, `KeepFunds {}` keeps them (the whole transaction reverts), and `Reenter {}` calls the market mid-loan (refused by the lock).

## 6. Math (`dandelion-math`)

`YEAR = 31_536_000` seconds.

### 6.1 Interest rate
```
U = total_debt / (cash + total_debt)                         (0 if both are 0)
borrow_rate = base + slope1 × U / U*                         if U ≤ U*
            = base + slope1 + slope2 × (U − U*) / (1 − U*)   if U > U*
liquidity_rate = borrow_rate × U × (1 − reserve_factor)
```
Rates are recomputed at the end of every action that changes `cash` or `total_debt`.

### 6.2 Index update (on every touch of a reserve, before anything else)
```
dt = now − last_update
B' = B × (1 + borrow_rate × dt / YEAR)
interest = total_debt_scaled × (B' − B)
if total_supply_scaled > 0:
    L' = L + interest × (1 − reserve_factor) / total_supply_scaled
    treasury_scaled      += interest × reserve_factor / L'
    total_supply_scaled  += interest × reserve_factor / L'
```
Interest compounds on every update. The split keeps this identity exact (up to rounding dust):
```
total_supply_scaled × L  ==  cash + total_debt_scaled × B        (I1)
```

### 6.3 Scaled balances and rounding
| Action | Formula | Rounding |
|---|---|---|
| Supply `a` | `shares = a / L` | down |
| Withdraw `a` | `shares = a / L` | up |
| Borrow `a` | `debt_scaled = a / B` | up |
| Repay `a` | `debt_scaled = a / B` | down |
| Balance shown | `supply = shares × L`, `debt = debt_scaled × B` | down / up |

### 6.4 Value, health and capacity
```
value_usd(asset, amount) = amount × price / 10^decimals

collateral_i = supply_i  if collateral flag on and max_ltv_i > 0
HF                = Σ value(collateral_i) × LT_i / Σ value(debt_j)                  (∞ with no debt)
borrow_capacity   = Σ value(collateral_i) × max_ltv_i × tier.ltv_multiplier         (needs identity)
withdraw_capacity = Σ value(collateral_i) × max_ltv_i                               (no identity)
```

Three lines, each with one job:
- **Borrowing** must stay within `borrow_capacity`, which depends on the tier.
- **Withdrawing or disabling collateral** must keep debt within `withdraw_capacity`: the asset's max LTV, the same for everyone. It does not query identity, so a user whose ME ID lapsed can still exit. It is stricter than HF ≥ 1, so users cannot withdraw themselves to the edge of liquidation.
- **Liquidation** starts below `HF = 1`, set by the liquidation threshold.

### 6.5 Borrow checks (in order)
1. Not inside a flash loan; reserve Active; `borrow_enabled`.
2. Update the reserve's indexes.
3. `identity.Profile(sender)`: tier is not Seed, otherwise fail with the reason (`NoMeId`, `MeIdInactive`, `IdentityUnavailable`).
4. Prices for every asset the user holds are available.
5. `debt_value + amount_value ≤ capacity`.
6. `total_debt + amount ≤ borrow_cap`; `amount ≤ cash`.
7. Isolation: if the user's collateral is isolated, the asset must be `borrowable_in_isolation`, and `isolation_debt_usd + face_value(amount) ≤ debt_ceiling_usd`.
8. Write the position and `DID_DEBT` (still kept: Roots needs the identity's total debt to open and close loan cycles), move the tokens, update rates, send `identity.OnBorrow` (caught on error).

### 6.5b Repay, withdraw and collateral checks
- **Repay:** no price, no identity lookup. Reduce `debt_scaled`, `DID_DEBT` and `isolation_debt_usd` (the last at face value). If the identity's debt is now 0, send `identity.OnDebtClosed` (caught on error). Refund any overpayment.
- **Withdraw / `SetCollateral { enabled: false }`:** if the user has no debt, no price is needed. Otherwise all prices must be available, and debt must stay ≤ `withdraw_capacity` afterwards.
- **Supply:** no price, no identity. On a user's first supply of an asset with `max_ltv > 0`, the collateral flag turns on automatically, unless isolation rules forbid it (§6.7).

### 6.6 Liquidation
```
require HF < 1 (with fresh prices)
max_repay = debt_j × (HF < full_close_hf or debt_value ≤ 2 × min_leftover ? 1 : close_factor)
repay     = min(sent, max_repay)
seize     = value(repay) × (1 + bonus_i) / price_i           (in collateral units)
if seize > collateral_i:
    seize = collateral_i
    repay = value(seize) / (1 + bonus_i) / price_j
bonus_part   = seize − seize / (1 + bonus_i)
protocol_fee = bonus_part × liquidation_protocol_fee          → treasury_scaled
liquidator gets seize − protocol_fee                          (tokens, or shares if receive_shares)
refund sent − repay
```
- **Dust rule:** if debt *and* collateral both stay open after the liquidation, each must be worth at least `min_leftover_usd`; otherwise the liquidation is rejected and the liquidator must take more. If either side is fully closed there is nothing left to grief with, so the rule does not apply (an exhausted collateral with debt left goes to the deficit step).
- **Deficit:** if the user has no collateral left in any reserve and still has debt, for each debt reserve:
  1. Remove the user's debt: `deficit = debt`, `total_debt_scaled −= user.debt_scaled`.
  2. **Treasury covers first:** `burn = min(treasury_scaled, deficit / L)`; `treasury_scaled −= burn`, `total_supply_scaled −= burn`.
  3. **Lenders share the rest:** `L' = L − remaining / total_supply_scaled`.
  4. Add to `total_deficit_covered` / `total_deficit_socialized`, and emit a `deficit` event.
  
  This keeps (I1) true at the end of every liquidation, so no loss is ever left waiting for the last lender to withdraw.
- Afterwards: update `DID_DEBT` and `isolation_debt_usd`, send `identity.OnLiquidation` (caught on error), update rates.

### 6.7 Isolation (debt ceiling)
Assets with `debt_ceiling_usd` (MEC at launch) are **isolated collateral**:
- While a user has an isolated asset enabled as collateral, it is their **only** collateral. Enabling it fails if another collateral is on, and enabling another fails while it is on. On first supply, an isolated asset turns on as collateral only if the user has no other collateral; any asset supplied while in isolation stays off as collateral (it still earns interest).
- In isolation, the user can borrow only assets marked `borrowable_in_isolation` (testUSD).
- Each borrow adds its **face value** (amount ÷ 10^decimals) to the isolated asset's `isolation_debt_usd`; repay and liquidation subtract the repaid face value, never below 0. No oracle is involved, so repay never needs a price; this is why only USD stablecoins may be `borrowable_in_isolation`. Interest is not counted, so the ceiling tracks principal.

## 7. Flash loans

CosmWasm runs messages in order and reverts the whole transaction if any one fails. The flash loan uses that:

```
FlashLoan { assets, receiver, msg }        (one transaction)
 1. FLASH_LOCK must be empty; no attached funds; every asset is listed once, its reserve is Active, flash_loan_enabled is set, and amount ≤ cash. Fee = amount × flash_loan_fee, rounded up.
 2. Snapshot the market's real token balance of each asset; store it with the fees in FLASH_LOCK.
 3. Send each amount to `receiver`.
 4. Call receiver: ExecuteMsg::DandelionFlashLoan { assets, fees, msg }.
 5. Call self:     FlashLoanFinalize {}.
       for each asset: balance_now ≥ snapshot + fee, else error → whole tx reverts
       fee: 70% → L += fee_lp / total_supply_scaled, 30% → treasury_scaled
       clear FLASH_LOCK
```
- The receiver repays with a plain bank send or MRC-20 `Transfer`, not `Send`, so the market's hooks do not run.
- While `FLASH_LOCK` is set, **every** other execute message, including MRC-20 hooks, fails. This blocks reentrancy.
- `cash` is not changed by the loan, because the tokens are back by step 5. Only the fee is added.
- `receiver` cannot be the market itself.

## 8. Roles and upgrades

| Role | Held by (testnet) | Held by (mainnet) | Can |
|---|---|---|---|
| Owner | developer key | multisig (`cw3-fixed-multisig`) | Roles, addresses, reserve listing, contract migration |
| Treasury | developer key | multisig | `TreasuryWithdraw` only |
| Risk admin | developer key | multisig | Parameters, tiers, Roots rules, price sources, unfreeze/unpause |
| Emergency admin | developer key + a hot key | hot key held by operators | Freeze/pause reserves, pause prices. **Cannot** unpause |
| Oracle feeder | feeder bot key | feeder bot keys | `SetPrice` within `max_change` |

- Every contract stores its version with `cw2` and implements `migrate`, which rejects a different contract name or a lower version.
- The wasm admin of every contract is the owner, so only the owner can migrate.
- Mainnet adds a timelock in front of owner and risk-admin actions (Phase 2).

## 9. Launch configuration (testnet)

### Reserves
| | MEC | testUSD | testBTC |
|---|---|---|---|
| Asset | `native:umec` | `cw20:<testUSD>` | `cw20:<testBTC>` |
| Decimals | 8 | 6 | 8 |
| Borrow enabled | no | yes | yes |
| Flash loans | no | yes | yes |
| Max LTV (Puff) | 50% | 75% | 70% |
| Liquidation threshold | 60% | 82% | 78% |
| Liquidation bonus | 10% | 4.5% | 6% |
| Reserve factor | — | 10% | 20% |
| Supply cap | 10,000,000 MEC | 10,000,000 | 100 |
| Borrow cap | — | 8,000,000 | 50 |
| Debt ceiling | 50,000 USD (isolated) | — | — |
| Borrowable in isolation | — | yes | no |
| Rate model (base / slope1 / U\* / slope2) | — | 0 / 4% / 90% / 60% | 0 / 4% / 45% / 300% |

### Oracle
| Asset | Source |
|---|---|
| MEC | `Feed`, 0.10 USD reference, staleness 30 days on testnet (static reference; 24 h with a live feeder on mainnet), max change 20% |
| testUSD | `Fixed` 1.00 |
| testBTC | `Feed`, 90,000 USD reference, staleness 30 days on testnet, max change 20% |

### Identity
Tier defaults from §5.3. Roots durations use the demo values (120 s / 60 s / 300 s) on testnet, labeled in the UI.

## 10. Off-chain components

| Component | Tech | Job |
|---|---|---|
| `apps/web` | Next.js, CosmJS, Meta Earth Wallet extension | All screens in PRD §11. Reads via REST/RPC; history from tx events. ME Pass accounts are Ethereum-style addresses signing with `ethsecp256k1`, so the wallet must produce Ethermint signatures |
| Deployer / admin key | Cosmos-style account (`secp256k1`) | Signs deploys and admin txs from scripts with plain CosmJS. Needs MEC, not an ME ID |
| `scripts/deploy` | TypeScript, CosmJS | Upload, instantiate, wire up the address provider, list reserves, set prices. Writes `deployments/testnet.json`, with tx hashes |
| Oracle feeder | TypeScript, cron | Re-posts reference prices before they go stale |
| Liquidator bot | TypeScript | Pages `Users`, reads `UserPosition`, liquidates anything with HF < 1 |
| TS client | Generated from contract schemas (`ts-codegen`) | Typed messages for web and scripts |

**Meta Earth Wallet bridge (`window.meWallet`, read from extension v3.5.10; no public docs).**
- Methods: `connect`, `disconnect`, `getAccount`, `estimateGasFee`, `getStakingDetail`, `requestTransaction`, `on/off("accountsChanged", fn)`.
- Every method takes **one argument: a JSON string** (`paramsStr`). Anything that is not a string is dropped silently and the call only resolves after the bridge's 5-minute timeout. `connect` params must not contain `url`.
- `connect` resolves to `{ status: "success", addressList: [...] }` or an error object `{ status: "error", code, message }` (user rejection: `message: "cancelled"`).
- `requestTransaction` and `estimateGasFee` take `{ transactionType, initiatingAddress, ... }`. `initiatingAddress` must be one of the addresses granted by `connect`. The wallet builds, signs (`ethsecp256k1`) and broadcasts the transaction, and resolves to `{ txHash }` (or `{ codeId }` for a store-code).
- `ContractExecution` fields: `contractAddress` (string), `msg` (**a JSON string** of the execute message), `funds` (optional, **a JSON string** of `[{ denom, amount }]`). `estimateGasFee` resolves to `{ status: "success", gasFee, gasUsed }`.
- Other types: `Transfer` (`toAddress`, `amount`), `CrossChainTransaction` (`chainName`, `dest`, `amount`, `bridgeFee`, `unit`), `ContractStoreCode`, `ContractInit`, `ContractDeploy`, staking types.
- Tested on testnet (tx `EFF544C3…7141`): `requestTransaction` with `ContractExecution` simulates for real (gas wanted 405,665, used 212,904) and signs with `ethsecp256k1`. `estimateGasFee` does **not** run the contract (it returned 10,858 gas for a call the contract would reject), so the UI never relies on it; pre-checks come from the market's `UserPosition` query.
- `requestTransaction` resolves with the `txHash` as soon as the transaction is **broadcast, before it is in a block**. A second transaction that depends on the first (supply, then borrow) and is requested right away is simulated against the old state; the wallet then shows "estimated gas failed". The frontend therefore waits for each hash to appear on chain (`/cosmos/tx/v1beta1/txs/{hash}`) and checks its `code` before enabling the next action. Seen on testnet: supply `F373F8CC…`, then borrow `BC581050…` (858,751 gas: DID query, oracle, identity callback).
- The frontend wraps this in one small adapter; reads go through CosmJS `CosmWasmClient` with no keys.

**Cross-chain deposits (Phase 3).** ME Hub runs packet-forward-middleware, so assets can be routed through intermediate chains. It does not run ibc-hooks, so a deposit from another chain is two steps: an MBC transfer to the user's ME address, then `Supply`. The frontend can chain both.

## 11. Testing

| Layer | What |
|---|---|
| `dandelion-math` unit tests | Rate curve at and around the kink, index growth, rounding direction, decimal normalization (6 vs 8 decimals) |
| Contract unit tests | Every execute path and every error, per contract |
| Integration (`integration-tests`) | Full deployment in `cw-multi-test`. The DID Stargate path is mocked so it returns the exact JSON the chain returns, including the `DID not found` error |
| Scenarios | Lender/borrower lifecycle; tier limits per kycLevel; Roots up to Puff and reset on liquidation; isolation and debt ceiling; caps; frozen/paused reserves; stale and paused prices; liquidation with bonus and protocol fee; dust rule; deficit covered by treasury and then socialized; flash loan repaid, not repaid, and reentry attempt |
| Invariants (`proptest`, `integration-tests/tests/invariants.rs`) | Random sequences of supply/withdraw/borrow/repay/liquidate/flash loans/price moves (half of them crashes)/time jumps across three users, checking after every step. 48 sequences by default; `PROPTEST_CASES=1000` for a deep run (verified: 249 successful liquidations, all invariants held): |

Invariants:
- **I1** `total_supply_scaled × L ≤ cash + total_debt_scaled × B`, strictly; the gap is rounding dust the pool keeps (1–2 base units per interest update or flash loan).
- **I2** `B` never decreases. `L` decreases only in a deficit-socialization event.
- **I3** The market's real token balance ≥ `cash` for every reserve.
- **I4** A successful borrow never leaves debt above `withdraw_capacity`, and a successful withdraw never lowers capacity below the debt. (Withdrawing a non-collateral asset does not change capacity, so it stays allowed while a price crash has the position underwater.)
- **I4b** Repay and supply succeed with the oracle paused and with the identity contract failing.
- **I5** For every identity, `DID_DEBT` equals the sum of its addresses' debt.
- **I6** `isolation_debt_usd ≤ debt_ceiling_usd` after every borrow.
- **I7** `FLASH_LOCK` is empty at the end of every transaction.

On testnet, the first deployment is checked by querying `identity.Profile` for the three test accounts and one address without an ME ID, before the market is instantiated.

## 12. Threat model

| # | Threat | Defense |
|---|---|---|
| T1 | Oracle key stolen or misused to set a fake price | `max_change` per update; `ForcePrice` only for risk admin and always evented; staleness limit; per-asset pause; MEC collateral-only with a debt ceiling caps the damage |
| T2 | Stale price used for borrow or liquidation | Oracle rejects prices past `max_staleness`; market fails closed |
| T3 | Reentrancy through flash loans or token hooks | `FLASH_LOCK` blocks every other execute message; finalize checks real balances |
| T4 | Donation / share-inflation attack (sending tokens to skew share price) | Shares priced from indexes driven only by interest, never from token balance; `cash` tracked internally |
| T5 | Rounding exploits over many small actions | Protocol-favoring rounding on every conversion (§6.3); invariant tests |
| T6 | Spoofed MRC-20 deposit (`Receive` from an unlisted contract) | `info.sender` must be a listed reserve's token contract |
| T7 | Sybil borrowing with many wallets | Borrowing needs an ACTIVE ME ID; tier and Roots follow the identity, so extra wallets earn nothing |
| T8 | Identity module unavailable or returning junk | Only `DID not found` maps to Seed; every other error fails closed (no borrow) |
| T9 | Fake Roots (calling `OnBorrow` / `OnDebtClosed` directly) | Identity accepts these only from the market address in the address provider |
| T10 | Wash-farming Roots with tiny loans | Minimum cycle duration, minimum peak value, one point per cycle, lockout after liquidation |
| T11 | Bad debt left for the last lenders | Deficit removed during liquidation: treasury first, then shared across lenders (§6.6) |
| T12 | Liquidation griefing with dust positions | Dust rule forces full liquidation of near-empty positions |
| T13 | Unbounded gas from loops | `max_reserves = 16`; loops only over the user's own reserves |
| T14 | Admin key misuse | Split roles; emergency admin can stop but not restart; two-step ownership; multisig and timelock on mainnet |
| T15 | Bad migration corrupting state | `cw2` name and version checks in `migrate`; tested migrations; admin = owner only |
| T16 | Malicious or broken token listed | Listing is owner-only; standard `cw20-base` only for testnet tokens |
| T17 | Integer overflow | Checked math everywhere; `overflow-checks = true` in release builds |
| T18 | Identity contract bug or outage traps funds | Repay, supply and withdraw never query identity; identity callbacks are caught (`reply_on_error`); invariant I4b |
| T19 | Oracle outage traps funds | Repay and supply need no price; withdraw needs prices only with open debt |
| T20 | Collateral that liquidators cannot sell (MEC has no market) | MEC is isolated with a debt ceiling; mainnet launch is gated on a liquid MEC market (PRD §12) |
| T21 | Users withdrawing to the edge of liquidation | Withdraw is bounded by max LTV, not by HF ≥ 1 |

## 13. Build order

Each step leaves something that runs and can be shown.

| Day | Step | Done when |
|---|---|---|
| 1 | Workspace, `dandelion-types`, `dandelion-math`, address-provider | Math tests pass |
| 2 | oracle, identity (with `me_did.rs`); **deploy identity to testnet** | `Profile` returns Sprout/Bloom/Bloom/Seed for the 4 test addresses |
| 3–5 | market: reserves, supply, withdraw, borrow, repay, indexes, health, isolation, caps, identity hooks | Lifecycle scenarios pass |
| 6 | Liquidation, deficit, treasury shares, flash loans, flash-loan-example | Liquidation, deficit and flash-loan scenarios pass |
| 7 | Invariant tests, faucet, deploy everything to testnet, scripts | `deployments/testnet.json` complete; demo transactions on-chain |
| 8–9 | Frontend | Full user flow on testnet |
| 10 | Liquidator bot, oracle feeder, README, video | Submission ready |

## 14. Engineering workflow

Every code change follows the rules in [`/CLAUDE.md`](../CLAUDE.md): write with **ponytail**, review each change with **ponytail-review** before it is committed, and audit the repo with **ponytail-audit** at each milestone. The requirements in this document (validation, safety checks, tests, invariants) are part of the task, so ponytail's "smallest change" never removes them; it removes everything else.
