//! Reference flash-loan receiver for Dandelion (ARCHITECTURE §5.7).
//! An integrator's version replaces `Behavior` with its own logic between borrowing and repaying.

use cosmwasm_schema::cw_serde;
#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    from_json, to_json_binary, Addr, Binary, Deps, DepsMut, Env, MessageInfo, Response, StdError,
    StdResult, WasmMsg,
};
use cw_storage_plus::Item;
use dandelion_types::market::{ExecuteMsg as MarketMsg, FlashLoanReceiverMsg};

const MARKET: Item<Addr> = Item::new("market");

#[cw_serde]
pub struct InstantiateMsg {
    pub market: String,
}

/// What to do with the loan; passed through the market as the flash loan's `msg`.
#[cw_serde]
pub enum Behavior {
    /// Return every amount plus its fee. The contract must already hold the fees.
    Repay {},
    /// Keep the funds: the market's check fails and the whole transaction reverts.
    KeepFunds {},
    /// Try to use the market mid-loan: refused by its flash-loan lock.
    Reenter {},
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    msg: InstantiateMsg,
) -> StdResult<Response> {
    MARKET.save(deps.storage, &deps.api.addr_validate(&msg.market)?)?;
    Ok(Response::new())
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    _env: Env,
    info: MessageInfo,
    msg: FlashLoanReceiverMsg,
) -> StdResult<Response> {
    let market = MARKET.load(deps.storage)?;
    if info.sender != market {
        return Err(StdError::generic_err("only the market can call this"));
    }
    let FlashLoanReceiverMsg::DandelionFlashLoan { loans, msg } = msg;
    let mut response = Response::new();
    match from_json(msg)? {
        Behavior::Repay {} => {
            for loan in loans {
                let owed = loan.amount.checked_add(loan.fee)?;
                response = response.add_message(loan.asset.transfer_msg(owed, &market)?);
            }
        }
        Behavior::KeepFunds {} => {}
        Behavior::Reenter {} => {
            let reenter = MarketMsg::SetCollateral {
                asset: loans[0].asset.clone(),
                enabled: false,
            };
            response = response.add_message(WasmMsg::Execute {
                contract_addr: market.to_string(),
                msg: to_json_binary(&reenter)?,
                funds: vec![],
            });
        }
    }
    Ok(response)
}

#[cw_serde]
pub enum QueryMsg {
    /// The market this receiver accepts loans from.
    Market {},
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::Market {} => to_json_binary(&MARKET.load(deps.storage)?),
    }
}
