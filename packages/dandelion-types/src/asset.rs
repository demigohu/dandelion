use cosmwasm_schema::cw_serde;
use cosmwasm_std::{Addr, Api, StdError, StdResult};

#[cw_serde]
#[derive(Eq)]
pub enum AssetInfo {
    /// Bank denom: "umec", or "ibc/…" for assets bridged in over MBC.
    Native { denom: String },
    /// MRC-20 token contract.
    Cw20 { contract_addr: Addr },
}

impl AssetInfo {
    /// Storage key, e.g. "native:umec" or "cw20:me1…".
    pub fn key(&self) -> String {
        match self {
            AssetInfo::Native { denom } => format!("native:{denom}"),
            AssetInfo::Cw20 { contract_addr } => format!("cw20:{contract_addr}"),
        }
    }

    /// serde does not check an `Addr` inside a message, so call this before storing an asset.
    pub fn validated(&self, api: &dyn Api) -> StdResult<AssetInfo> {
        match self {
            AssetInfo::Native { denom } if denom.is_empty() => {
                Err(StdError::generic_err("denom must not be empty"))
            }
            AssetInfo::Native { .. } => Ok(self.clone()),
            AssetInfo::Cw20 { contract_addr } => Ok(AssetInfo::Cw20 {
                contract_addr: api.addr_validate(contract_addr.as_str())?,
            }),
        }
    }
}
