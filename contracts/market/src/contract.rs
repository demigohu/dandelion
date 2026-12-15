#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    from_json, to_json_binary, Addr, Binary, Decimal256, Deps, DepsMut, Env, MessageInfo, Order,
    Reply, Response, StdResult, SubMsgResult, Uint128,
};
use cw_storage_plus::Bound;
use dandelion_types::market::{
    ConfigResponse, ExecuteMsg, InstantiateMsg, MigrateMsg, QueryMsg, ReceiveMsg, ReserveResponse,
    UserPositionResponse, UserReserveResponse, Valuation,
};

use crate::admin;
use crate::error::ContractError;
use crate::flash_loan;
use crate::health::{health, identity_debt_usd, load_position, query_profile};
use crate::liquidation;
use crate::state::{load_reserve, Reserve, ADDRESS_PROVIDER, FLASH_LOCK, PARAMS, RESERVES, USERS};
use crate::user::{self, REPLY_IDENTITY};

const CONTRACT_NAME: &str = env!("CARGO_PKG_NAME");
const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    msg: InstantiateMsg,
) -> Result<Response, ContractError> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    admin::validate_market_params(&msg.params)?;
    ADDRESS_PROVIDER.save(
        deps.storage,
        &deps.api.addr_validate(&msg.address_provider)?,
    )?;
    PARAMS.save(deps.storage, &msg.params)?;
    Ok(Response::new().add_attribute("action", "instantiate"))
}

/// The one native coin sent with a payable message, as (reserve key, amount).
fn one_coin(info: &MessageInfo) -> Result<(String, Uint128), ContractError> {
    match info.funds.as_slice() {
        [coin] => Ok((format!("native:{}", coin.denom), coin.amount)),
        _ => Err(ContractError::InvalidFunds {
            reason: "send exactly one coin".to_string(),
        }),
    }
}

fn addr_or(deps: Deps, address: Option<String>, default: &Addr) -> StdResult<Addr> {
    address.map_or(Ok(default.clone()), |a| deps.api.addr_validate(&a))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    let sender = info.sender.clone();
    // While a flash loan is out, only its own settlement may run (threat T3).
    if FLASH_LOCK.exists(deps.storage) && !matches!(msg, ExecuteMsg::FlashLoanFinalize {}) {
        return Err(ContractError::FlashLoanInProgress {});
    }
    let payable = matches!(
        msg,
        ExecuteMsg::Supply { .. } | ExecuteMsg::Repay { .. } | ExecuteMsg::Liquidate { .. }
    );
    if !payable && !info.funds.is_empty() {
        // Funds sent here would not be tracked in any reserve and would be lost.
        return Err(ContractError::InvalidFunds {
            reason: "this message does not take funds".to_string(),
        });
    }
    match msg {
        ExecuteMsg::Supply { on_behalf_of } => {
            let (key, amount) = one_coin(&info)?;
            let on_behalf_of = addr_or(deps.as_ref(), on_behalf_of, &sender)?;
            user::supply(deps, env, key, amount, sender, on_behalf_of)
        }
        ExecuteMsg::Repay { on_behalf_of } => {
            let (key, amount) = one_coin(&info)?;
            let on_behalf_of = addr_or(deps.as_ref(), on_behalf_of, &sender)?;
            user::repay(deps, env, key, amount, sender, on_behalf_of)
        }
        ExecuteMsg::Receive(msg) => {
            // Only a listed reserve's token contract can credit deposits (threat T6).
            let key = format!("cw20:{}", info.sender);
            load_reserve(deps.storage, &key)?;
            let from = deps.api.addr_validate(&msg.sender)?;
            match from_json(&msg.msg)? {
                ReceiveMsg::Supply { on_behalf_of } => {
                    let on_behalf_of = addr_or(deps.as_ref(), on_behalf_of, &from)?;
                    user::supply(deps, env, key, msg.amount, from, on_behalf_of)
                }
                ReceiveMsg::Repay { on_behalf_of } => {
                    let on_behalf_of = addr_or(deps.as_ref(), on_behalf_of, &from)?;
                    user::repay(deps, env, key, msg.amount, from, on_behalf_of)
                }
                ReceiveMsg::Liquidate {
                    user,
                    collateral_asset,
                    receive_shares,
                } => {
                    let user = deps.api.addr_validate(&user)?;
                    let amount = msg.amount;
                    liquidation::liquidate(
                        deps,
                        env,
                        key,
                        amount,
                        from,
                        user,
                        collateral_asset,
                        receive_shares,
                    )
                }
            }
        }
        ExecuteMsg::Withdraw {
            asset,
            amount,
            recipient,
        } => {
            let recipient = addr_or(deps.as_ref(), recipient, &sender)?;
            user::withdraw(deps, env, sender, asset, amount, recipient)
        }
        ExecuteMsg::Borrow {
            asset,
            amount,
            recipient,
        } => {
            let recipient = addr_or(deps.as_ref(), recipient, &sender)?;
            user::borrow(deps, env, sender, asset, amount, recipient)
        }
        ExecuteMsg::SetCollateral { asset, enabled } => {
            user::set_collateral(deps, env, sender, asset, enabled)
        }
        ExecuteMsg::Liquidate {
            user,
            collateral_asset,
            receive_shares,
        } => {
            let (key, amount) = one_coin(&info)?;
            let user = deps.api.addr_validate(&user)?;
            liquidation::liquidate(
                deps,
                env,
                key,
                amount,
                sender,
                user,
                collateral_asset,
                receive_shares,
            )
        }
        ExecuteMsg::FlashLoan {
            loans,
            receiver,
            msg,
        } => {
            let receiver = deps.api.addr_validate(&receiver)?;
            flash_loan::flash_loan(deps, env, loans, receiver, msg)
        }
        ExecuteMsg::FlashLoanFinalize {} => flash_loan::finalize(deps, env, sender),
        ExecuteMsg::InitReserve {
            asset,
            decimals,
            params,
        } => admin::init_reserve(deps, env, sender, asset, decimals, params),
        ExecuteMsg::UpdateReserve { asset, params } => {
            admin::update_reserve(deps, env, sender, asset, params)
        }
        ExecuteMsg::SetReserveStatus { asset, status } => {
            admin::set_reserve_status(deps, sender, asset, status)
        }
        ExecuteMsg::UpdateParams { params } => admin::update_params(deps, sender, params),
        ExecuteMsg::TreasuryWithdraw {
            asset,
            amount,
            recipient,
        } => {
            let recipient = deps.api.addr_validate(&recipient)?;
            admin::treasury_withdraw(deps, env, sender, asset, amount, recipient)
        }
    }
}

/// Only identity callbacks reply, and only when they fail: log it and let the user's action stand.
#[cfg_attr(not(feature = "library"), entry_point)]
pub fn reply(_deps: DepsMut, _env: Env, msg: Reply) -> StdResult<Response> {
    let error = match (msg.id, msg.result) {
        (REPLY_IDENTITY, SubMsgResult::Err(e)) => e,
        (id, _) => {
            return Err(cosmwasm_std::StdError::generic_err(format!(
                "unexpected reply {id}"
            )))
        }
    };
    Ok(Response::new()
        .add_attribute("action", "identity_callback_failed")
        .add_attribute("error", error))
}

fn reserve_response(mut reserve: Reserve, now: u64) -> StdResult<ReserveResponse> {
    reserve.accrue(now)?;
    let total_borrowed = reserve.total_debt()?;
    Ok(ReserveResponse {
        total_supplied: reserve.total_supply()?,
        treasury_balance: reserve.supply_of(reserve.state.treasury_scaled)?,
        utilization: dandelion_math::utilization(reserve.state.cash, total_borrowed)?,
        total_borrowed,
        config: reserve.config,
        state: reserve.state,
    })
}

fn user_position(
    deps: Deps,
    now: u64,
    address: String,
) -> Result<UserPositionResponse, ContractError> {
    let user = deps.api.addr_validate(&address)?;
    let position = load_position(deps, &user, now)?;
    let reserves = position
        .iter()
        .map(|(r, e)| {
            Ok(UserReserveResponse {
                asset: r.config.asset.clone(),
                supplied: r.supply_of(e.supply_scaled)?,
                borrowed: r.debt_of(e.debt_scaled)?,
                collateral: e.collateral,
            })
        })
        .collect::<StdResult<Vec<_>>>()?;
    let profile = query_profile(deps, &user).ok();
    let multiplier = profile
        .as_ref()
        .map_or(Decimal256::zero(), |p| p.ltv_multiplier);
    let valuation = match health(deps, &position) {
        Ok(h) => Some(Valuation {
            health_factor: h.health_factor()?,
            borrow_capacity_usd: h.withdraw_capacity_usd.checked_mul(multiplier)?,
            collateral_usd: h.collateral_usd,
            debt_usd: h.debt_usd,
            withdraw_capacity_usd: h.withdraw_capacity_usd,
            identity_debt_usd: identity_debt_usd(deps, &user, now, &h).ok(),
        }),
        Err(_) => None,
    };
    Ok(UserPositionResponse {
        address: user,
        reserves,
        valuation,
        profile,
    })
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, env: Env, msg: QueryMsg) -> Result<Binary, ContractError> {
    let now = env.block.time.seconds();
    Ok(match msg {
        QueryMsg::Config {} => to_json_binary(&ConfigResponse {
            address_provider: ADDRESS_PROVIDER.load(deps.storage)?,
            params: PARAMS.load(deps.storage)?,
        })?,
        QueryMsg::Reserve { asset } => to_json_binary(&reserve_response(
            load_reserve(deps.storage, &asset.key())?,
            now,
        )?)?,
        QueryMsg::Reserves {} => to_json_binary(
            &RESERVES
                .range(deps.storage, None, None, Order::Ascending)
                .map(|item| reserve_response(item?.1, now))
                .collect::<StdResult<Vec<_>>>()?,
        )?,
        QueryMsg::UserPosition { address } => to_json_binary(&user_position(deps, now, address)?)?,
        QueryMsg::Users { start_after, limit } => {
            let start = start_after
                .map(|a| deps.api.addr_validate(&a))
                .transpose()?;
            let users = USERS
                .keys(
                    deps.storage,
                    start.as_ref().map(Bound::exclusive),
                    None,
                    Order::Ascending,
                )
                .take(limit.unwrap_or(30).min(100) as usize)
                .collect::<StdResult<Vec<_>>>()?;
            to_json_binary(&users)?
        }
    })
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: MigrateMsg) -> StdResult<Response> {
    // Rejects a different contract and any downgrade.
    let from = cw2::ensure_from_older_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new()
        .add_attribute("action", "migrate")
        .add_attribute("from_version", from.to_string())
        .add_attribute("to_version", CONTRACT_VERSION))
}
