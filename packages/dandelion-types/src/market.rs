use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::{Addr, Decimal256, Uint128};
use cw20::Cw20ReceiveMsg;
use dandelion_math::RateModel;

use crate::asset::AssetInfo;
use crate::identity::ProfileResponse;

/// Hard limit on listed reserves, so health checks stay bounded.
pub const MAX_RESERVES: u8 = 16;

#[cw_serde]
pub struct MarketParams {
    pub flash_loan_fee: Decimal256,
    pub flash_loan_protocol_share: Decimal256,
    /// Share of the liquidation bonus that goes to the treasury.
    pub liquidation_protocol_fee: Decimal256,
    pub close_factor: Decimal256,
    /// Below this health factor a position can be liquidated in full.
    pub full_close_hf: Decimal256,
    pub min_leftover_usd: Decimal256,
}

#[cw_serde]
#[derive(Copy, Eq)]
pub enum ReserveStatus {
    /// Everything allowed.
    Active,
    /// No new supply or borrow; repay, withdraw and liquidation still work.
    Frozen,
    /// Nothing allowed.
    Paused,
}

#[cw_serde]
pub struct ReserveParams {
    pub borrow_enabled: bool,
    pub flash_loan_enabled: bool,
    /// Puff's LTV; lower tiers get a share of it. Zero means "not collateral".
    pub max_ltv: Decimal256,
    pub liquidation_threshold: Decimal256,
    pub liquidation_bonus: Decimal256,
    pub reserve_factor: Decimal256,
    /// In base units of the asset.
    pub supply_cap: Option<Uint128>,
    pub borrow_cap: Option<Uint128>,
    /// Some ⇒ isolated collateral: the user's only collateral, backing at most this much debt.
    pub debt_ceiling_usd: Option<Decimal256>,
    /// Only USD stablecoins: isolated debt counts them at face value, with no oracle.
    pub borrowable_in_isolation: bool,
    pub rate_model: RateModel,
}

#[cw_serde]
pub struct ReserveConfig {
    pub asset: AssetInfo,
    pub decimals: u8,
    pub status: ReserveStatus,
    pub params: ReserveParams,
}

#[cw_serde]
pub struct ReserveState {
    pub liquidity_index: Decimal256,
    pub borrow_index: Decimal256,
    /// Per year.
    pub liquidity_rate: Decimal256,
    /// Per year.
    pub borrow_rate: Decimal256,
    pub last_update: u64,
    /// Includes `treasury_scaled`.
    pub total_supply_scaled: Uint128,
    pub total_debt_scaled: Uint128,
    /// Tokens held for this reserve, tracked internally (never read from balances).
    pub cash: Uint128,
    pub treasury_scaled: Uint128,
    /// Debt backed by this reserve while it is isolated collateral, at face value.
    pub isolation_debt_usd: Decimal256,
    /// Lifetime bad debt paid by the treasury, in base units.
    pub total_deficit_covered: Uint128,
    /// Lifetime bad debt shared by lenders, in base units.
    pub total_deficit_socialized: Uint128,
}

#[cw_serde]
pub struct InstantiateMsg {
    pub address_provider: String,
    pub params: MarketParams,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Send the native asset as funds.
    Supply {
        on_behalf_of: Option<String>,
    },
    /// `amount: None` withdraws everything.
    Withdraw {
        asset: AssetInfo,
        amount: Option<Uint128>,
        recipient: Option<String>,
    },
    Borrow {
        asset: AssetInfo,
        amount: Uint128,
        recipient: Option<String>,
    },
    /// Send the native asset as funds. Overpayment is refunded.
    Repay {
        on_behalf_of: Option<String>,
    },
    SetCollateral {
        asset: AssetInfo,
        enabled: bool,
    },
    /// Send the debt asset as funds; the unused part is refunded. `receive_shares` takes the
    /// seized collateral as a supply position instead of tokens.
    Liquidate {
        user: String,
        collateral_asset: AssetInfo,
        receive_shares: bool,
    },
    /// Lends `loans` to `receiver`, calls it with `FlashLoanReceiverMsg`, and reverts unless
    /// every amount plus fee is back by the end of the transaction.
    FlashLoan {
        loans: Vec<FlashLoanRequest>,
        receiver: String,
        msg: cosmwasm_std::Binary,
    },
    /// Internal step of a flash loan; only the market itself may call it.
    FlashLoanFinalize {},
    /// MRC-20 path: the token contract calls this; `msg` is a `ReceiveMsg`.
    Receive(Cw20ReceiveMsg),

    /// Owner only.
    InitReserve {
        asset: AssetInfo,
        decimals: u8,
        params: ReserveParams,
    },
    /// Risk admin only.
    UpdateReserve {
        asset: AssetInfo,
        params: ReserveParams,
    },
    /// Emergency admin may freeze or pause; risk admin may also activate.
    SetReserveStatus {
        asset: AssetInfo,
        status: ReserveStatus,
    },
    /// Owner only.
    UpdateParams {
        params: MarketParams,
    },
    /// Treasury address only.
    TreasuryWithdraw {
        asset: AssetInfo,
        amount: Uint128,
        recipient: String,
    },
}

/// Hook messages carried by an MRC-20 `Send`.
#[cw_serde]
pub enum ReceiveMsg {
    Supply {
        on_behalf_of: Option<String>,
    },
    Repay {
        on_behalf_of: Option<String>,
    },
    Liquidate {
        user: String,
        collateral_asset: AssetInfo,
        receive_shares: bool,
    },
}

#[cw_serde]
pub struct FlashLoanRequest {
    pub asset: AssetInfo,
    pub amount: Uint128,
}

#[cw_serde]
pub struct FlashLoan {
    pub asset: AssetInfo,
    pub amount: Uint128,
    pub fee: Uint128,
}

/// What the market calls on a flash-loan receiver. Repay with a plain bank send or MRC-20
/// `Transfer` (not `Send`): every other market action is locked until the loan is settled.
#[cw_serde]
pub enum FlashLoanReceiverMsg {
    DandelionFlashLoan {
        loans: Vec<FlashLoan>,
        msg: cosmwasm_std::Binary,
    },
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    #[returns(ConfigResponse)]
    Config {},
    /// State brought up to the current block.
    #[returns(ReserveResponse)]
    Reserve { asset: AssetInfo },
    #[returns(Vec<ReserveResponse>)]
    Reserves {},
    #[returns(UserPositionResponse)]
    UserPosition { address: String },
    /// Every address with a position, for bots and dashboards.
    #[returns(Vec<Addr>)]
    Users {
        start_after: Option<String>,
        limit: Option<u32>,
    },
}

#[cw_serde]
pub struct MigrateMsg {}

#[cw_serde]
pub struct ConfigResponse {
    pub address_provider: Addr,
    pub params: MarketParams,
}

#[cw_serde]
pub struct ReserveResponse {
    pub config: ReserveConfig,
    pub state: ReserveState,
    pub total_supplied: Uint128,
    pub total_borrowed: Uint128,
    pub treasury_balance: Uint128,
    pub utilization: Decimal256,
}

#[cw_serde]
pub struct UserReserveResponse {
    pub asset: AssetInfo,
    pub supplied: Uint128,
    pub borrowed: Uint128,
    pub collateral: bool,
}

#[cw_serde]
pub struct Valuation {
    pub collateral_usd: Decimal256,
    pub debt_usd: Decimal256,
    /// None when there is no debt.
    pub health_factor: Option<Decimal256>,
    /// Most total debt allowed for a new borrow, for this user's tier.
    pub borrow_capacity_usd: Decimal256,
    /// Most total debt allowed after a withdrawal (max LTV, any tier).
    pub withdraw_capacity_usd: Decimal256,
    /// Debt of the user's ME ID across all its addresses; None while one of those debts has no
    /// price.
    pub identity_debt_usd: Option<Decimal256>,
}

#[cw_serde]
pub struct UserPositionResponse {
    pub address: Addr,
    pub reserves: Vec<UserReserveResponse>,
    /// None when a price is unavailable.
    pub valuation: Option<Valuation>,
    /// None when the identity contract cannot read the ME ID right now.
    pub profile: Option<ProfileResponse>,
}
