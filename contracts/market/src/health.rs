//! Values a position in USD and checks it against its limits (ARCHITECTURE §6.4).

use std::collections::HashMap;

use cosmwasm_std::{Addr, Decimal256, Deps, Order, StdResult};
use dandelion_math::value_usd;
use dandelion_types::address_provider::{query_address, AddressKey};
use dandelion_types::asset::AssetInfo;
use dandelion_types::identity::{ProfileResponse, QueryMsg as IdentityQuery};
use dandelion_types::oracle::{PriceResponse, QueryMsg as OracleQuery};

use crate::error::ContractError;
use crate::state::{
    load_reserve, Reserve, UserReserve, ADDRESS_DID, ADDRESS_PROVIDER, DID_DEBT, USER_RESERVES,
};

/// The user's positions, each reserve brought up to `now` in memory.
pub fn load_position(
    deps: Deps,
    user: &Addr,
    now: u64,
) -> Result<Vec<(Reserve, UserReserve)>, ContractError> {
    USER_RESERVES
        .prefix(user)
        .range(deps.storage, None, None, Order::Ascending)
        .map(|item| {
            let (key, entry) = item?;
            let mut reserve = load_reserve(deps.storage, &key)?;
            reserve.accrue(now)?;
            Ok((reserve, entry))
        })
        .collect()
}

pub fn counts_as_collateral(reserve: &Reserve, entry: &UserReserve) -> bool {
    entry.collateral && !entry.supply_scaled.is_zero() && reserve.is_collateral_asset()
}

/// Key of the isolated collateral the user is in, if any.
pub fn isolated_collateral(position: &[(Reserve, UserReserve)]) -> Option<String> {
    position
        .iter()
        .find(|(r, e)| counts_as_collateral(r, e) && r.is_isolated())
        .map(|(r, _)| r.key())
}

/// Whether `reserve` may become collateral next to the user's current collateral.
pub fn can_enable_collateral(position: &[(Reserve, UserReserve)], reserve: &Reserve) -> bool {
    let key = reserve.key();
    let others: Vec<&Reserve> = position
        .iter()
        .filter(|(r, e)| r.key() != key && counts_as_collateral(r, e))
        .map(|(r, _)| r)
        .collect();
    if reserve.is_isolated() {
        others.is_empty()
    } else {
        others.iter().all(|r| !r.is_isolated())
    }
}

pub fn has_debt(position: &[(Reserve, UserReserve)]) -> bool {
    position.iter().any(|(_, e)| !e.debt_scaled.is_zero())
}

pub struct Health {
    pub collateral_usd: Decimal256,
    pub debt_usd: Decimal256,
    /// Σ collateral × liquidation threshold.
    pub liquidation_usd: Decimal256,
    /// Σ collateral × max LTV.
    pub withdraw_capacity_usd: Decimal256,
    /// Debt of the user's ME ID across all its addresses.
    pub identity_debt_usd: Decimal256,
    /// USD per whole token, by reserve key, for every asset valued above.
    pub prices: HashMap<String, Decimal256>,
}

impl Health {
    pub fn health_factor(&self) -> StdResult<Option<Decimal256>> {
        if self.debt_usd.is_zero() {
            return Ok(None);
        }
        Ok(Some(
            self.liquidation_usd
                .checked_div(self.debt_usd)
                .map_err(|e| cosmwasm_std::StdError::generic_err(e.to_string()))?,
        ))
    }
}

pub fn health(
    deps: Deps,
    user: &Addr,
    now: u64,
    position: &[(Reserve, UserReserve)],
) -> Result<Health, ContractError> {
    // Identity debt may sit in reserves this address never touched.
    let mut identity_debt: Vec<(Reserve, cosmwasm_std::Uint128)> = vec![];
    if let Some(did) = ADDRESS_DID.may_load(deps.storage, user)? {
        for item in DID_DEBT
            .prefix(&did)
            .range(deps.storage, None, None, Order::Ascending)
        {
            let (key, scaled) = item?;
            let reserve = match position.iter().find(|(r, _)| r.key() == key) {
                Some((r, _)) => r.clone(),
                None => {
                    let mut r = load_reserve(deps.storage, &key)?;
                    r.accrue(now)?;
                    r
                }
            };
            identity_debt.push((reserve, scaled));
        }
    }

    let mut assets: Vec<AssetInfo> = vec![];
    let needed = position
        .iter()
        .filter(|(r, e)| counts_as_collateral(r, e) || !e.debt_scaled.is_zero())
        .map(|(r, _)| r)
        .chain(identity_debt.iter().map(|(r, _)| r));
    for r in needed {
        if !assets.contains(&r.config.asset) {
            assets.push(r.config.asset.clone());
        }
    }
    let prices = query_prices(deps, assets)?;
    let price = |r: &Reserve| {
        prices
            .get(&r.key())
            .copied()
            .ok_or_else(|| ContractError::PriceUnavailable {
                reason: format!("oracle returned no price for {}", r.key()),
            })
    };

    let mut h = Health {
        collateral_usd: Decimal256::zero(),
        debt_usd: Decimal256::zero(),
        liquidation_usd: Decimal256::zero(),
        withdraw_capacity_usd: Decimal256::zero(),
        identity_debt_usd: Decimal256::zero(),
        prices: HashMap::new(),
    };
    for (r, e) in position {
        let decimals = r.config.decimals;
        if counts_as_collateral(r, e) {
            let value = value_usd(r.supply_of(e.supply_scaled)?, price(r)?, decimals)?;
            let p = &r.config.params;
            h.collateral_usd = h.collateral_usd.checked_add(value)?;
            h.liquidation_usd = h
                .liquidation_usd
                .checked_add(value.checked_mul(p.liquidation_threshold)?)?;
            h.withdraw_capacity_usd = h
                .withdraw_capacity_usd
                .checked_add(value.checked_mul(p.max_ltv)?)?;
        }
        if !e.debt_scaled.is_zero() {
            let value = value_usd(r.debt_of(e.debt_scaled)?, price(r)?, decimals)?;
            h.debt_usd = h.debt_usd.checked_add(value)?;
        }
    }
    for (r, scaled) in &identity_debt {
        let value = value_usd(r.debt_of(*scaled)?, price(r)?, r.config.decimals)?;
        h.identity_debt_usd = h.identity_debt_usd.checked_add(value)?;
    }
    h.prices = prices;
    Ok(h)
}

fn query_prices(
    deps: Deps,
    assets: Vec<AssetInfo>,
) -> Result<HashMap<String, Decimal256>, ContractError> {
    if assets.is_empty() {
        return Ok(HashMap::new());
    }
    let provider = ADDRESS_PROVIDER.load(deps.storage)?;
    let oracle = query_address(&deps.querier, &provider, AddressKey::Oracle)?;
    let prices: Vec<PriceResponse> = deps
        .querier
        .query_wasm_smart(oracle, &OracleQuery::Prices { assets })
        .map_err(|e| ContractError::PriceUnavailable {
            reason: e.to_string(),
        })?;
    Ok(prices
        .into_iter()
        .map(|p| (p.asset.key(), p.price))
        .collect())
}

/// The user's tier and limits. An identity outage is an error: callers that grant credit fail closed.
pub fn query_profile(deps: Deps, user: &Addr) -> Result<ProfileResponse, ContractError> {
    let provider = ADDRESS_PROVIDER.load(deps.storage)?;
    let identity = query_address(&deps.querier, &provider, AddressKey::Identity)?;
    let msg = IdentityQuery::Profile {
        address: user.to_string(),
    };
    deps.querier
        .query_wasm_smart(identity, &msg)
        .map_err(|e| ContractError::IdentityUnavailable {
            reason: e.to_string(),
        })
}

/// Fails unless the position's debt stays within its max-LTV capacity (withdraw, collateral off).
pub fn ensure_withdraw_capacity(deps: Deps, user: &Addr, now: u64) -> Result<(), ContractError> {
    let position = load_position(deps, user, now)?;
    if !has_debt(&position) {
        return Ok(());
    }
    let h = health(deps, user, now, &position)?;
    if h.debt_usd > h.withdraw_capacity_usd {
        return Err(ContractError::WithdrawCapacityExceeded {});
    }
    Ok(())
}
