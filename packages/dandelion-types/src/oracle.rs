use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::Decimal256;

use crate::asset::AssetInfo;

#[cw_serde]
pub struct InstantiateMsg {
    pub address_provider: String,
}

/// Where an asset's price comes from. Prices are USD per one whole token.
#[cw_serde]
pub enum PriceSource {
    /// Always this price, never stale (testUSD on testnet).
    Fixed { price: Decimal256 },
    /// Pushed by feeders. Rejected once older than `max_staleness` seconds; a single update may
    /// move it by at most `max_change` (0.2 = 20%).
    Feed {
        price: Decimal256,
        max_staleness: u64,
        max_change: Decimal256,
    },
}

/// Stored per asset; also the answer to `QueryMsg::Source`.
#[cw_serde]
pub struct AssetPrice {
    pub asset: AssetInfo,
    pub source: PriceSource,
    pub updated_at: u64,
    pub paused: bool,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Feeders only, Feed sources only, bounded by `max_change`.
    SetPrice { asset: AssetInfo, price: Decimal256 },
    /// Risk admin only. Skips `max_change`, for real moves larger than one update allows.
    ForcePrice { asset: AssetInfo, price: Decimal256 },
    /// Risk admin only.
    SetSource {
        asset: AssetInfo,
        source: PriceSource,
    },
    /// Emergency admin only.
    Pause { asset: AssetInfo },
    /// Risk admin only.
    Unpause { asset: AssetInfo },
    /// Owner only.
    SetFeeders {
        add: Vec<String>,
        remove: Vec<String>,
    },
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    /// Errors if the price is missing, stale or paused.
    #[returns(PriceResponse)]
    Price { asset: AssetInfo },
    /// Errors if any one of the prices is unavailable.
    #[returns(Vec<PriceResponse>)]
    Prices { assets: Vec<AssetInfo> },
    /// Raw source and status, for dashboards. Never errors on a stale or paused price.
    #[returns(AssetPrice)]
    Source { asset: AssetInfo },
}

#[cw_serde]
pub struct MigrateMsg {}

#[cw_serde]
pub struct PriceResponse {
    pub asset: AssetInfo,
    pub price: Decimal256,
    pub updated_at: u64,
}
