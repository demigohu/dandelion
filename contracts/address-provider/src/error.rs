use cosmwasm_std::StdError;
use thiserror::Error;

#[derive(Error, Debug, PartialEq)]
pub enum ContractError {
    #[error("{0}")]
    Std(#[from] StdError),

    #[error("unauthorized")]
    Unauthorized {},

    #[error("no ownership transfer is pending")]
    NoPendingOwner {},

    #[error("address for {key} is not set")]
    AddressNotSet { key: String },
}
