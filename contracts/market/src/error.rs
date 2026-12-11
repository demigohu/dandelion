use cosmwasm_std::{CheckedFromRatioError, OverflowError, StdError};
use thiserror::Error;

#[derive(Error, Debug, PartialEq)]
pub enum ContractError {
    #[error("{0}")]
    Std(#[from] StdError),

    #[error("{0}")]
    Overflow(#[from] OverflowError),

    #[error("{0}")]
    Ratio(#[from] CheckedFromRatioError),

    #[error("unauthorized")]
    Unauthorized {},

    #[error("no reserve for {asset}")]
    UnknownReserve { asset: String },

    #[error("reserve for {asset} already exists")]
    ReserveExists { asset: String },

    #[error("at most {max} reserves can be listed")]
    TooManyReserves { max: u8 },

    #[error("invalid params: {reason}")]
    InvalidParams { reason: String },

    #[error("reserve {asset} is not active")]
    ReserveNotActive { asset: String },

    #[error("reserve {asset} is paused")]
    ReservePaused { asset: String },

    #[error("borrowing {asset} is disabled")]
    BorrowDisabled { asset: String },

    #[error("invalid funds: {reason}")]
    InvalidFunds { reason: String },

    #[error("amount must be above zero")]
    ZeroAmount {},

    #[error("amount is too small to record")]
    AmountTooSmall {},

    #[error("supply cap reached")]
    SupplyCapExceeded {},

    #[error("borrow cap reached")]
    BorrowCapExceeded {},

    #[error("not enough liquidity in the reserve")]
    InsufficientLiquidity {},

    #[error("not enough supplied")]
    InsufficientSupply {},

    #[error("no debt to repay")]
    NoDebt {},

    #[error("an active ME ID is needed to borrow")]
    NoMeId {},

    #[error("this ME ID is not active, so it cannot borrow")]
    MeIdInactive {},

    #[error("this ME ID's KYC level does not allow borrowing")]
    TierCannotBorrow {},

    #[error("identity unavailable: {reason}")]
    IdentityUnavailable { reason: String },

    #[error("price unavailable: {reason}")]
    PriceUnavailable { reason: String },

    #[error("not enough collateral for this borrow at your tier")]
    BorrowCapacityExceeded {},

    #[error("this borrow would pass your identity's debt limit")]
    IdentityLimitExceeded {},

    #[error("this would leave the position above its maximum LTV")]
    WithdrawCapacityExceeded {},

    #[error("{asset} cannot be used as collateral")]
    NotCollateral { asset: String },

    #[error("isolated collateral cannot be combined with other collateral")]
    IsolationConflict {},

    #[error("{asset} cannot be borrowed against isolated collateral")]
    NotBorrowableInIsolation { asset: String },

    #[error("debt ceiling of the isolated collateral reached")]
    DebtCeilingExceeded {},

    #[error("position is healthy and cannot be liquidated")]
    NotLiquidatable {},

    #[error("this would leave a dust position; liquidate it fully")]
    MustLiquidateFully {},

    #[error("a flash loan is in progress")]
    FlashLoanInProgress {},

    #[error("flash loan of {asset} was not repaid with its fee")]
    FlashLoanNotRepaid { asset: String },

    #[error("invalid flash loan: {reason}")]
    InvalidFlashLoan { reason: String },
}
