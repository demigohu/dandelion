use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::{Addr, Uint128};

/// One MRC-20 token the faucet mints, and how much per claim.
#[cw_serde]
pub struct Drop {
    pub token: String,
    pub amount: Uint128,
}

#[cw_serde]
pub struct InstantiateMsg {
    pub address_provider: String,
    pub drops: Vec<Drop>,
    /// Seconds between two claims of the same address.
    pub cooldown: u64,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Mints every drop to the sender, at most once per cooldown.
    Claim {},
    /// Owner only. Fields left out keep their value.
    UpdateConfig {
        drops: Option<Vec<Drop>>,
        cooldown: Option<u64>,
    },
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    #[returns(ConfigResponse)]
    Config {},
    /// When `address` may claim next (0 if it never claimed).
    #[returns(u64)]
    NextClaim { address: String },
}

#[cw_serde]
pub struct MigrateMsg {}

#[cw_serde]
pub struct ConfigResponse {
    pub address_provider: Addr,
    pub drops: Vec<Drop>,
    pub cooldown: u64,
}
