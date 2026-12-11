//! Listing and tuning reserves, roles, treasury withdrawals (ARCHITECTURE §5.4, §8).

use cosmwasm_std::{Addr, Decimal256, Deps, DepsMut, Env, Order, Response, Uint128};
use cw20::{Cw20QueryMsg, TokenInfoResponse};
use dandelion_math::{to_scaled, Rounding};
use dandelion_types::address_provider::{
    query_address, query_has_role, query_owner, AddressKey, Role,
};
use dandelion_types::asset::AssetInfo;
use dandelion_types::market::{
    MarketParams, ReserveConfig, ReserveParams, ReserveState, ReserveStatus, MAX_RESERVES,
};

use crate::error::ContractError;
use crate::state::{load_reserve, Reserve, ADDRESS_PROVIDER, PARAMS, RESERVES};

fn ensure_owner(deps: Deps, sender: &Addr) -> Result<(), ContractError> {
    let provider = ADDRESS_PROVIDER.load(deps.storage)?;
    if *sender != query_owner(&deps.querier, &provider)? {
        return Err(ContractError::Unauthorized {});
    }
    Ok(())
}

fn has_role(deps: Deps, sender: &Addr, role: Role) -> Result<bool, ContractError> {
    let provider = ADDRESS_PROVIDER.load(deps.storage)?;
    Ok(query_has_role(&deps.querier, &provider, role, sender)?)
}

fn invalid(reason: &str) -> ContractError {
    ContractError::InvalidParams {
        reason: reason.to_string(),
    }
}

pub fn validate_market_params(p: &MarketParams) -> Result<(), ContractError> {
    let one = Decimal256::one();
    if p.close_factor.is_zero() || p.close_factor > one {
        return Err(invalid("close_factor must be in (0, 1]"));
    }
    if p.full_close_hf.is_zero() || p.full_close_hf > one {
        return Err(invalid("full_close_hf must be in (0, 1]"));
    }
    if p.flash_loan_fee >= one
        || p.flash_loan_protocol_share > one
        || p.liquidation_protocol_fee > one
    {
        return Err(invalid("fees and shares must be below 1"));
    }
    Ok(())
}

pub fn validate_reserve_params(p: &ReserveParams) -> Result<(), ContractError> {
    let one = Decimal256::one();
    if !p.max_ltv.is_zero() && p.max_ltv >= p.liquidation_threshold {
        return Err(invalid("max_ltv must be below liquidation_threshold"));
    }
    // Otherwise liquidating a position would leave it worse off (ARCHITECTURE §5.4).
    if p.liquidation_threshold
        .checked_mul(one + p.liquidation_bonus)?
        >= one
    {
        return Err(invalid(
            "liquidation_threshold × (1 + liquidation_bonus) must be below 1",
        ));
    }
    if p.reserve_factor >= one {
        return Err(invalid("reserve_factor must be below 1"));
    }
    if p.debt_ceiling_usd.is_some() && p.max_ltv.is_zero() {
        return Err(invalid("a debt ceiling only applies to collateral"));
    }
    p.rate_model.validate()?;
    Ok(())
}

pub fn init_reserve(
    deps: DepsMut,
    env: Env,
    sender: Addr,
    asset: AssetInfo,
    decimals: u8,
    params: ReserveParams,
) -> Result<Response, ContractError> {
    ensure_owner(deps.as_ref(), &sender)?;
    let asset = asset.validated(deps.api)?;
    let key = asset.key();
    if RESERVES.has(deps.storage, &key) {
        return Err(ContractError::ReserveExists { asset: key });
    }
    let listed = RESERVES
        .keys(deps.storage, None, None, Order::Ascending)
        .count();
    if listed >= MAX_RESERVES as usize {
        return Err(ContractError::TooManyReserves { max: MAX_RESERVES });
    }
    if decimals > 18 {
        return Err(invalid("decimals must be at most 18"));
    }
    // Wrong decimals misprice every position, so check them against the token itself.
    if let AssetInfo::Cw20 { contract_addr } = &asset {
        let info: TokenInfoResponse = deps
            .querier
            .query_wasm_smart(contract_addr, &Cw20QueryMsg::TokenInfo {})?;
        if info.decimals != decimals {
            return Err(invalid("decimals do not match the token"));
        }
    }
    validate_reserve_params(&params)?;
    let mut reserve = Reserve {
        config: ReserveConfig {
            asset,
            decimals,
            status: ReserveStatus::Active,
            params,
        },
        state: ReserveState {
            liquidity_index: Decimal256::one(),
            borrow_index: Decimal256::one(),
            liquidity_rate: Decimal256::zero(),
            borrow_rate: Decimal256::zero(),
            last_update: env.block.time.seconds(),
            total_supply_scaled: Uint128::zero(),
            total_debt_scaled: Uint128::zero(),
            cash: Uint128::zero(),
            treasury_scaled: Uint128::zero(),
            isolation_debt_usd: Decimal256::zero(),
            total_deficit_covered: Uint128::zero(),
            total_deficit_socialized: Uint128::zero(),
        },
    };
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &key, &reserve)?;
    Ok(Response::new()
        .add_attribute("action", "init_reserve")
        .add_attribute("asset", key))
}

pub fn update_reserve(
    deps: DepsMut,
    env: Env,
    sender: Addr,
    asset: AssetInfo,
    params: ReserveParams,
) -> Result<Response, ContractError> {
    if !has_role(deps.as_ref(), &sender, Role::RiskAdmin)? {
        return Err(ContractError::Unauthorized {});
    }
    validate_reserve_params(&params)?;
    let key = asset.key();
    let mut reserve = load_reserve(deps.storage, &key)?;
    // Interest up to now is charged at the old rates.
    reserve.accrue(env.block.time.seconds())?;
    reserve.config.params = params;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &key, &reserve)?;
    Ok(Response::new()
        .add_attribute("action", "update_reserve")
        .add_attribute("asset", key))
}

pub fn set_reserve_status(
    deps: DepsMut,
    sender: Addr,
    asset: AssetInfo,
    status: ReserveStatus,
) -> Result<Response, ContractError> {
    // The emergency admin can stop a reserve but never restart it.
    let allowed = has_role(deps.as_ref(), &sender, Role::RiskAdmin)?
        || (status != ReserveStatus::Active
            && has_role(deps.as_ref(), &sender, Role::EmergencyAdmin)?);
    if !allowed {
        return Err(ContractError::Unauthorized {});
    }
    let key = asset.key();
    let mut reserve = load_reserve(deps.storage, &key)?;
    reserve.config.status = status;
    RESERVES.save(deps.storage, &key, &reserve)?;
    Ok(Response::new()
        .add_attribute("action", "set_reserve_status")
        .add_attribute("asset", key)
        .add_attribute("status", format!("{status:?}").to_lowercase()))
}

pub fn update_params(
    deps: DepsMut,
    sender: Addr,
    params: MarketParams,
) -> Result<Response, ContractError> {
    ensure_owner(deps.as_ref(), &sender)?;
    validate_market_params(&params)?;
    PARAMS.save(deps.storage, &params)?;
    Ok(Response::new().add_attribute("action", "update_params"))
}

pub fn treasury_withdraw(
    deps: DepsMut,
    env: Env,
    sender: Addr,
    asset: AssetInfo,
    amount: Uint128,
    recipient: Addr,
) -> Result<Response, ContractError> {
    let provider = ADDRESS_PROVIDER.load(deps.storage)?;
    if sender != query_address(&deps.querier, &provider, AddressKey::Treasury)? {
        return Err(ContractError::Unauthorized {});
    }
    let key = asset.key();
    let mut reserve = load_reserve(deps.storage, &key)?;
    reserve.accrue(env.block.time.seconds())?;
    let balance = reserve.supply_of(reserve.state.treasury_scaled)?;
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
        reserve.state.treasury_scaled
    } else {
        to_scaled(amount, reserve.state.liquidity_index, Rounding::Up)?
            .min(reserve.state.treasury_scaled)
    };
    reserve.state.treasury_scaled -= burn;
    reserve.state.total_supply_scaled = reserve.state.total_supply_scaled.checked_sub(burn)?;
    reserve.state.cash -= amount;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &key, &reserve)?;
    Ok(Response::new()
        .add_message(reserve.config.asset.transfer_msg(amount, &recipient)?)
        .add_attribute("action", "treasury_withdraw")
        .add_attribute("asset", key)
        .add_attribute("amount", amount))
}
