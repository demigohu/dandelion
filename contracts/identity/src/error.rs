use cosmwasm_std::StdError;
use thiserror::Error;

#[derive(Error, Debug, PartialEq)]
pub enum ContractError {
    #[error("{0}")]
    Std(#[from] StdError),

    #[error("unauthorized")]
    Unauthorized {},

    /// The ME ID could not be read. Callers must treat this as "cannot borrow".
    #[error("identity unavailable: {reason}")]
    IdentityUnavailable { reason: String },

    #[error("invalid config: {reason}")]
    InvalidConfig { reason: String },
}
