use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::{Addr, QuerierWrapper, StdResult};

pub fn query_owner(querier: &QuerierWrapper, provider: &Addr) -> StdResult<Addr> {
    let config: ConfigResponse = querier.query_wasm_smart(provider, &QueryMsg::Config {})?;
    Ok(config.owner)
}

pub fn query_address(
    querier: &QuerierWrapper,
    provider: &Addr,
    key: AddressKey,
) -> StdResult<Addr> {
    querier.query_wasm_smart(provider, &QueryMsg::Address { key })
}

pub fn query_has_role(
    querier: &QuerierWrapper,
    provider: &Addr,
    role: Role,
    address: &Addr,
) -> StdResult<bool> {
    let msg = QueryMsg::HasRole {
        role,
        address: address.to_string(),
    };
    querier.query_wasm_smart(provider, &msg)
}

/// Contracts and accounts the protocol resolves through the address provider.
#[cw_serde]
#[derive(Copy, Eq)]
pub enum AddressKey {
    Market,
    Oracle,
    Identity,
    Faucet,
    /// An account, not a contract: the only one allowed to withdraw protocol revenue.
    Treasury,
}

impl AddressKey {
    pub fn as_str(&self) -> &'static str {
        match self {
            AddressKey::Market => "market",
            AddressKey::Oracle => "oracle",
            AddressKey::Identity => "identity",
            AddressKey::Faucet => "faucet",
            AddressKey::Treasury => "treasury",
        }
    }
}

#[cw_serde]
#[derive(Copy, Eq)]
pub enum Role {
    RiskAdmin,
    EmergencyAdmin,
}

impl Role {
    pub fn as_str(&self) -> &'static str {
        match self {
            Role::RiskAdmin => "risk_admin",
            Role::EmergencyAdmin => "emergency_admin",
        }
    }
}

#[cw_serde]
pub struct InstantiateMsg {
    pub owner: String,
}

#[cw_serde]
pub enum ExecuteMsg {
    SetAddress {
        key: AddressKey,
        address: String,
    },
    GrantRole {
        role: Role,
        address: String,
    },
    RevokeRole {
        role: Role,
        address: String,
    },
    /// Step 1 of an ownership transfer. Proposing again replaces the pending owner.
    ProposeOwner {
        new_owner: String,
    },
    /// Step 2, sent by the proposed owner.
    AcceptOwnership {},
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    #[returns(ConfigResponse)]
    Config {},
    #[returns(Addr)]
    Address { key: AddressKey },
    #[returns(Vec<AddressResponse>)]
    Addresses {},
    #[returns(bool)]
    HasRole { role: Role, address: String },
}

#[cw_serde]
pub struct MigrateMsg {}

#[cw_serde]
pub struct ConfigResponse {
    pub owner: Addr,
    pub pending_owner: Option<Addr>,
}

#[cw_serde]
pub struct AddressResponse {
    pub key: String,
    pub address: Addr,
}
