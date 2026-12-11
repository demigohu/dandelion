use cosmwasm_schema::cw_serde;
use cosmwasm_std::{Addr, Empty, Order, StdResult, Storage, Uint128};
use cw_storage_plus::{Item, Map};
use dandelion_types::asset::AssetInfo;
use dandelion_types::market::{MarketParams, ReserveConfig, ReserveState};

use crate::error::ContractError;

#[cw_serde]
pub struct Reserve {
    pub config: ReserveConfig,
    pub state: ReserveState,
}

#[cw_serde]
#[derive(Default)]
pub struct UserReserve {
    pub supply_scaled: Uint128,
    pub debt_scaled: Uint128,
    pub collateral: bool,
}

pub const ADDRESS_PROVIDER: Item<Addr> = Item::new("address_provider");
pub const PARAMS: Item<MarketParams> = Item::new("params");
/// Keyed by `AssetInfo::key()`.
pub const RESERVES: Map<&str, Reserve> = Map::new("reserves");
pub const USER_RESERVES: Map<(&Addr, &str), UserReserve> = Map::new("user_reserves");
/// Every address with a position, for paging.
pub const USERS: Map<&Addr, Empty> = Map::new("users");
/// The ME ID an address borrowed under, recorded on its first borrow.
pub const ADDRESS_DID: Map<&Addr, String> = Map::new("address_did");
/// Scaled debt per (ME ID, asset key), so limits apply per person.
pub const DID_DEBT: Map<(&str, &str), Uint128> = Map::new("did_debt");

#[cw_serde]
pub struct LockedLoan {
    pub asset: AssetInfo,
    /// The market's real token balance before lending, to check repayment against.
    pub balance_before: Uint128,
    pub fee: Uint128,
}

/// Set only while a flash loan is out; every other execute message fails meanwhile.
pub const FLASH_LOCK: Item<Vec<LockedLoan>> = Item::new("flash_lock");

pub fn load_reserve(storage: &dyn Storage, key: &str) -> Result<Reserve, ContractError> {
    RESERVES
        .may_load(storage, key)?
        .ok_or_else(|| ContractError::UnknownReserve {
            asset: key.to_string(),
        })
}

pub fn load_user(storage: &dyn Storage, user: &Addr, key: &str) -> StdResult<UserReserve> {
    Ok(USER_RESERVES
        .may_load(storage, (user, key))?
        .unwrap_or_default())
}

/// Saves a user's position in one reserve, dropping empty entries so loops stay short.
pub fn save_user(
    storage: &mut dyn Storage,
    user: &Addr,
    key: &str,
    entry: &UserReserve,
) -> StdResult<()> {
    if !entry.supply_scaled.is_zero() || !entry.debt_scaled.is_zero() {
        USERS.save(storage, user, &Empty {})?;
        return USER_RESERVES.save(storage, (user, key), entry);
    }
    USER_RESERVES.remove(storage, (user, key));
    let empty = USER_RESERVES
        .prefix(user)
        .keys(storage, None, None, Order::Ascending)
        .next()
        .is_none();
    if empty {
        USERS.remove(storage, user);
    }
    Ok(())
}

/// Adds `add` and removes `sub` (never below zero) of an identity's scaled debt.
pub fn change_did_debt(
    storage: &mut dyn Storage,
    did: &str,
    key: &str,
    add: Uint128,
    sub: Uint128,
) -> StdResult<()> {
    let current = DID_DEBT.may_load(storage, (did, key))?.unwrap_or_default();
    let next = current.checked_add(add)?.saturating_sub(sub);
    if next.is_zero() {
        DID_DEBT.remove(storage, (did, key));
    } else {
        DID_DEBT.save(storage, (did, key), &next)?;
    }
    Ok(())
}

pub fn did_has_debt(storage: &dyn Storage, did: &str) -> bool {
    DID_DEBT
        .prefix(did)
        .keys(storage, None, None, Order::Ascending)
        .next()
        .is_some()
}
