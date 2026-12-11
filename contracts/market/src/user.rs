//! Supply, withdraw, borrow, repay and collateral switches (ARCHITECTURE §6.5, §6.5b, §6.7).

use cosmwasm_std::{
    coins, to_json_binary, Addr, BankMsg, CosmosMsg, Deps, DepsMut, Env, Response, StdResult,
    SubMsg, Uint128, WasmMsg,
};
use cw20::Cw20ExecuteMsg;
use dandelion_math::{to_scaled, Rounding};
use dandelion_types::address_provider::{query_address, AddressKey};
use dandelion_types::asset::AssetInfo;
use dandelion_types::identity::{ExecuteMsg as IdentityMsg, Tier};
use dandelion_types::market::ReserveStatus;

use crate::error::ContractError;
use crate::health::{
    can_enable_collateral, ensure_withdraw_capacity, health, isolated_collateral, load_position,
    query_profile,
};
use crate::reserve::face_value;
use crate::state::{
    change_did_debt, did_has_debt, load_reserve, load_user, save_user, Reserve, ADDRESS_DID,
    ADDRESS_PROVIDER, RESERVES,
};

pub const REPLY_IDENTITY: u64 = 1;

pub fn transfer(asset: &AssetInfo, amount: Uint128, to: &Addr) -> StdResult<CosmosMsg> {
    Ok(match asset {
        AssetInfo::Native { denom } => BankMsg::Send {
            to_address: to.to_string(),
            amount: coins(amount.u128(), denom),
        }
        .into(),
        AssetInfo::Cw20 { contract_addr } => WasmMsg::Execute {
            contract_addr: contract_addr.to_string(),
            msg: to_json_binary(&Cw20ExecuteMsg::Transfer {
                recipient: to.to_string(),
                amount,
            })?,
            funds: vec![],
        }
        .into(),
    })
}

fn ensure_status(reserve: &Reserve, allow_frozen: bool) -> Result<(), ContractError> {
    match reserve.config.status {
        ReserveStatus::Active => Ok(()),
        ReserveStatus::Frozen if allow_frozen => Ok(()),
        ReserveStatus::Frozen => Err(ContractError::ReserveNotActive {
            asset: reserve.key(),
        }),
        ReserveStatus::Paused => Err(ContractError::ReservePaused {
            asset: reserve.key(),
        }),
    }
}

/// A Roots update for the identity contract. Sent with reply_on_error so an identity failure can
/// never block the user's action; `None` if identity is not even registered.
fn identity_callback(deps: Deps, msg: &IdentityMsg) -> StdResult<Option<SubMsg>> {
    let provider = ADDRESS_PROVIDER.load(deps.storage)?;
    let Ok(identity) = query_address(&deps.querier, &provider, AddressKey::Identity) else {
        return Ok(None);
    };
    let exec = WasmMsg::Execute {
        contract_addr: identity.to_string(),
        msg: to_json_binary(msg)?,
        funds: vec![],
    };
    Ok(Some(SubMsg::reply_on_error(exec, REPLY_IDENTITY)))
}

pub fn supply(
    deps: DepsMut,
    env: Env,
    key: String,
    amount: Uint128,
    supplier: Addr,
    on_behalf_of: Addr,
) -> Result<Response, ContractError> {
    if amount.is_zero() {
        return Err(ContractError::ZeroAmount {});
    }
    let now = env.block.time.seconds();
    let mut reserve = load_reserve(deps.storage, &key)?;
    ensure_status(&reserve, false)?;
    reserve.accrue(now)?;
    if let Some(cap) = reserve.config.params.supply_cap {
        if reserve.total_supply()?.checked_add(amount)? > cap {
            return Err(ContractError::SupplyCapExceeded {});
        }
    }
    let shares = to_scaled(amount, reserve.state.liquidity_index, Rounding::Down)?;
    if shares.is_zero() {
        return Err(ContractError::AmountTooSmall {});
    }

    let mut entry = load_user(deps.storage, &on_behalf_of, &key)?;
    // Only the owner's own first supply turns collateral on; otherwise anyone could push a dust
    // deposit onto someone's position and block their isolated collateral.
    if entry.supply_scaled.is_zero() && reserve.is_collateral_asset() && supplier == on_behalf_of {
        let position = load_position(deps.as_ref(), &on_behalf_of, now)?;
        entry.collateral = can_enable_collateral(&position, &reserve);
    }
    entry.supply_scaled = entry.supply_scaled.checked_add(shares)?;
    reserve.state.total_supply_scaled = reserve.state.total_supply_scaled.checked_add(shares)?;
    reserve.state.cash = reserve.state.cash.checked_add(amount)?;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &key, &reserve)?;
    save_user(deps.storage, &on_behalf_of, &key, &entry)?;

    Ok(Response::new()
        .add_attribute("action", "supply")
        .add_attribute("user", on_behalf_of)
        .add_attribute("asset", key)
        .add_attribute("amount", amount)
        .add_attribute("collateral", entry.collateral.to_string())
        .add_attributes(reserve.attributes()))
}

pub fn withdraw(
    deps: DepsMut,
    env: Env,
    user: Addr,
    asset: AssetInfo,
    amount: Option<Uint128>,
    recipient: Addr,
) -> Result<Response, ContractError> {
    let now = env.block.time.seconds();
    let key = asset.key();
    let mut reserve = load_reserve(deps.storage, &key)?;
    ensure_status(&reserve, true)?;
    reserve.accrue(now)?;

    let mut entry = load_user(deps.storage, &user, &key)?;
    let balance = reserve.supply_of(entry.supply_scaled)?;
    let amount = amount.unwrap_or(balance);
    if amount.is_zero() {
        return Err(ContractError::ZeroAmount {});
    }
    if amount > balance {
        return Err(ContractError::InsufficientSupply {});
    }
    if amount > reserve.state.cash {
        return Err(ContractError::InsufficientLiquidity {});
    }
    let burn = if amount == balance {
        entry.supply_scaled
    } else {
        to_scaled(amount, reserve.state.liquidity_index, Rounding::Up)?.min(entry.supply_scaled)
    };
    let was_collateral = entry.collateral;
    entry.supply_scaled -= burn;
    if entry.supply_scaled.is_zero() {
        entry.collateral = false;
    }
    reserve.state.total_supply_scaled = reserve.state.total_supply_scaled.checked_sub(burn)?;
    reserve.state.cash -= amount;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &key, &reserve)?;
    save_user(deps.storage, &user, &key, &entry)?;
    if was_collateral {
        ensure_withdraw_capacity(deps.as_ref(), &user, now)?;
    }

    Ok(Response::new()
        .add_message(transfer(&asset, amount, &recipient)?)
        .add_attribute("action", "withdraw")
        .add_attribute("user", user)
        .add_attribute("asset", key)
        .add_attribute("amount", amount)
        .add_attributes(reserve.attributes()))
}

pub fn borrow(
    deps: DepsMut,
    env: Env,
    user: Addr,
    asset: AssetInfo,
    amount: Uint128,
    recipient: Addr,
) -> Result<Response, ContractError> {
    if amount.is_zero() {
        return Err(ContractError::ZeroAmount {});
    }
    let now = env.block.time.seconds();
    let key = asset.key();
    let mut reserve = load_reserve(deps.storage, &key)?;
    ensure_status(&reserve, false)?;
    if !reserve.config.params.borrow_enabled {
        return Err(ContractError::BorrowDisabled { asset: key });
    }
    reserve.accrue(now)?;

    let profile = query_profile(deps.as_ref(), &user)?;
    let did = match &profile.did {
        None => return Err(ContractError::NoMeId {}),
        Some(_) if !profile.active => return Err(ContractError::MeIdInactive {}),
        Some(_) if profile.tier == Tier::Seed => return Err(ContractError::TierCannotBorrow {}),
        Some(did) => did.clone(),
    };
    if let Some(cap) = reserve.config.params.borrow_cap {
        if reserve.total_debt()?.checked_add(amount)? > cap {
            return Err(ContractError::BorrowCapExceeded {});
        }
    }
    if amount > reserve.state.cash {
        return Err(ContractError::InsufficientLiquidity {});
    }

    let scaled = to_scaled(amount, reserve.state.borrow_index, Rounding::Up)?;
    let mut entry = load_user(deps.storage, &user, &key)?;
    entry.debt_scaled = entry.debt_scaled.checked_add(scaled)?;
    reserve.state.total_debt_scaled = reserve.state.total_debt_scaled.checked_add(scaled)?;
    reserve.state.cash -= amount;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &key, &reserve)?;
    save_user(deps.storage, &user, &key, &entry)?;
    ADDRESS_DID.save(deps.storage, &user, &did)?;
    change_did_debt(deps.storage, &did, &key, scaled, Uint128::zero())?;

    // State is written first; any failed check below reverts the whole transaction.
    let position = load_position(deps.as_ref(), &user, now)?;
    if let Some(iso_key) = isolated_collateral(&position) {
        if !reserve.config.params.borrowable_in_isolation {
            return Err(ContractError::NotBorrowableInIsolation { asset: key });
        }
        let mut iso = load_reserve(deps.storage, &iso_key)?;
        let added = face_value(amount, reserve.config.decimals)?;
        iso.state.isolation_debt_usd = iso.state.isolation_debt_usd.checked_add(added)?;
        if Some(iso.state.isolation_debt_usd) > iso.config.params.debt_ceiling_usd {
            return Err(ContractError::DebtCeilingExceeded {});
        }
        RESERVES.save(deps.storage, &iso_key, &iso)?;
    }
    let h = health(deps.as_ref(), &user, now, &position)?;
    if h.debt_usd
        > h.withdraw_capacity_usd
            .checked_mul(profile.ltv_multiplier)?
    {
        return Err(ContractError::BorrowCapacityExceeded {});
    }
    if h.identity_debt_usd > profile.debt_limit_usd {
        return Err(ContractError::IdentityLimitExceeded {});
    }

    let callback = IdentityMsg::OnBorrow {
        did: did.clone(),
        debt_usd: h.identity_debt_usd,
    };
    Ok(Response::new()
        .add_message(transfer(&asset, amount, &recipient)?)
        .add_submessages(identity_callback(deps.as_ref(), &callback)?)
        .add_attribute("action", "borrow")
        .add_attribute("user", user)
        .add_attribute("did", did)
        .add_attribute("asset", key)
        .add_attribute("amount", amount)
        .add_attributes(reserve.attributes()))
}

/// Needs no price and no identity lookup, so it works while the oracle or identity is down.
pub fn repay(
    deps: DepsMut,
    env: Env,
    key: String,
    amount: Uint128,
    payer: Addr,
    on_behalf_of: Addr,
) -> Result<Response, ContractError> {
    if amount.is_zero() {
        return Err(ContractError::ZeroAmount {});
    }
    let now = env.block.time.seconds();
    let mut reserve = load_reserve(deps.storage, &key)?;
    ensure_status(&reserve, true)?;
    reserve.accrue(now)?;

    let mut entry = load_user(deps.storage, &on_behalf_of, &key)?;
    let debt = reserve.debt_of(entry.debt_scaled)?;
    if debt.is_zero() {
        return Err(ContractError::NoDebt {});
    }
    let paid = amount.min(debt);
    let refund = amount - paid;
    let burn = if paid == debt {
        entry.debt_scaled
    } else {
        to_scaled(paid, reserve.state.borrow_index, Rounding::Down)?
    };
    entry.debt_scaled -= burn;
    reserve.state.total_debt_scaled = reserve.state.total_debt_scaled.saturating_sub(burn);
    reserve.state.cash = reserve.state.cash.checked_add(paid)?;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &key, &reserve)?;
    save_user(deps.storage, &on_behalf_of, &key, &entry)?;

    let did = ADDRESS_DID.load(deps.storage, &on_behalf_of)?;
    change_did_debt(deps.storage, &did, &key, Uint128::zero(), burn)?;
    if reserve.config.params.borrowable_in_isolation {
        let position = load_position(deps.as_ref(), &on_behalf_of, now)?;
        if let Some(iso_key) = isolated_collateral(&position) {
            let mut iso = load_reserve(deps.storage, &iso_key)?;
            let repaid = face_value(paid, reserve.config.decimals)?;
            iso.state.isolation_debt_usd = iso.state.isolation_debt_usd.saturating_sub(repaid);
            RESERVES.save(deps.storage, &iso_key, &iso)?;
        }
    }

    let mut response = Response::new()
        .add_attribute("action", "repay")
        .add_attribute("user", on_behalf_of)
        .add_attribute("did", did.clone())
        .add_attribute("asset", key)
        .add_attribute("amount", paid)
        .add_attributes(reserve.attributes());
    if !refund.is_zero() {
        response = response.add_message(transfer(&reserve.config.asset, refund, &payer)?);
    }
    if !did_has_debt(deps.storage, &did) {
        let callback = IdentityMsg::OnDebtClosed { did };
        response = response.add_submessages(identity_callback(deps.as_ref(), &callback)?);
    }
    Ok(response)
}

pub fn set_collateral(
    deps: DepsMut,
    env: Env,
    user: Addr,
    asset: AssetInfo,
    enabled: bool,
) -> Result<Response, ContractError> {
    let now = env.block.time.seconds();
    let key = asset.key();
    let reserve = load_reserve(deps.storage, &key)?;
    ensure_status(&reserve, true)?;
    let mut entry = load_user(deps.storage, &user, &key)?;
    if entry.supply_scaled.is_zero() {
        return Err(ContractError::InsufficientSupply {});
    }
    if enabled {
        if !reserve.is_collateral_asset() {
            return Err(ContractError::NotCollateral { asset: key });
        }
        let position = load_position(deps.as_ref(), &user, now)?;
        if !can_enable_collateral(&position, &reserve) {
            return Err(ContractError::IsolationConflict {});
        }
    }
    entry.collateral = enabled;
    save_user(deps.storage, &user, &key, &entry)?;
    if !enabled {
        ensure_withdraw_capacity(deps.as_ref(), &user, now)?;
    }
    Ok(Response::new()
        .add_attribute("action", "set_collateral")
        .add_attribute("user", user)
        .add_attribute("asset", key)
        .add_attribute("enabled", enabled.to_string()))
}
