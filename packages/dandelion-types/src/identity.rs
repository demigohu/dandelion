use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::{Addr, Decimal256};

#[cw_serde]
#[derive(Copy, Eq)]
pub enum Tier {
    Seed,
    Sprout,
    Bloom,
    Puff,
}

#[cw_serde]
pub struct TierParams {
    /// Share of each collateral's max LTV this tier may borrow against, in (0, 1].
    pub ltv_multiplier: Decimal256,
    /// Total debt allowed per identity, across all assets and addresses.
    pub debt_limit_usd: Decimal256,
}

#[cw_serde]
pub struct Tiers {
    pub sprout: TierParams,
    pub bloom: TierParams,
    pub puff: TierParams,
}

#[cw_serde]
pub struct RootsParams {
    pub max_score: u8,
    pub min_cycle_duration: u64,
    pub min_cycle_value_usd: Decimal256,
    pub liquidation_lockout: u64,
}

#[cw_serde]
pub struct Config {
    pub address_provider: Addr,
    pub tiers: Tiers,
    /// kycLevel 0..=5 → tier. Only Seed, Sprout or Bloom; Puff is earned through Roots.
    pub level_map: [Tier; 6],
    pub roots: RootsParams,
}

#[cw_serde]
pub struct InstantiateMsg {
    pub address_provider: String,
    pub tiers: Tiers,
    pub level_map: [Tier; 6],
    pub roots: RootsParams,
}

#[cw_serde]
#[allow(clippy::large_enum_variant)] // parsed once per transaction; size does not matter
pub enum ExecuteMsg {
    /// Market only. Opens a loan cycle or raises its peak.
    OnBorrow { did: String, debt_usd: Decimal256 },
    /// Market only. The identity's debt reached zero.
    OnDebtClosed { did: String },
    /// Market only.
    OnLiquidation { did: String },
    /// Risk admin only. Fields left out keep their value.
    UpdateConfig {
        tiers: Option<Tiers>,
        level_map: Option<[Tier; 6]>,
        roots: Option<RootsParams>,
    },
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    /// Errors only if the ME ID cannot be read. An address without an ME ID is Seed.
    #[returns(ProfileResponse)]
    Profile { address: String },
    #[returns(RootsState)]
    Roots { did: String },
    #[returns(Config)]
    Config {},
}

#[cw_serde]
pub struct MigrateMsg {}

#[cw_serde]
#[derive(Default)]
pub struct RootsState {
    pub score: u8,
    pub ever_liquidated: bool,
    pub lockout_until: u64,
    pub cycle: Option<Cycle>,
}

#[cw_serde]
pub struct Cycle {
    pub opened_at: u64,
    pub peak_debt_usd: Decimal256,
}

#[cw_serde]
pub struct ProfileResponse {
    pub address: Addr,
    pub did: Option<String>,
    pub active: bool,
    pub kyc_level: u8,
    pub tier: Tier,
    pub ltv_multiplier: Decimal256,
    pub debt_limit_usd: Decimal256,
    pub roots: RootsState,
}
