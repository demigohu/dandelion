use cosmwasm_std::StdError;
use thiserror::Error;

#[derive(Error, Debug, PartialEq)]
pub enum ContractError {
    #[error("{0}")]
    Std(#[from] StdError),

    #[error("unauthorized")]
    Unauthorized {},

    #[error("price unavailable for {asset}: {reason}")]
    PriceUnavailable { asset: String, reason: String },

    #[error("price change for {asset} is larger than one update allows")]
    PriceChangeTooLarge { asset: String },

    #[error("{asset} does not have a feed price source")]
    NotAFeed { asset: String },

    #[error("invalid price source: {reason}")]
    InvalidSource { reason: String },
}
