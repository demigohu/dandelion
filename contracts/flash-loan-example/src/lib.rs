//! Reference flash-loan receiver for Dandelion (ARCHITECTURE §5.7).
//! An integrator's version replaces `Behavior` with its own logic between borrowing and repaying.

use cosmwasm_schema::cw_serde;
#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    from_json, to_json_binary, Addr, Binary, Deps, DepsMut, Empty, Env, MessageInfo, Response,
    StdError, StdResult, WasmMsg,
};
use cw_storage_plus::Item;
use dandelion_types::market::{ExecuteMsg as MarketMsg, FlashLoanReceiverMsg};

const MARKET: Item<Addr> = Item::new("market");
const CONTRACT_NAME: &str = env!("CARGO_PKG_NAME");
const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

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
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new())
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: Empty) -> StdResult<Response> {
    // The first testnet instance stored no cw2 version; any stored one must be this contract and not newer.
    if cw2::CONTRACT.may_load(deps.storage)?.is_some() {
        cw2::ensure_from_older_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    } else {
        cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    }
    Ok(Response::new().add_attribute("action", "migrate"))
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

#[cfg(test)]
mod tests {
    use super::*;
    use cosmwasm_std::testing::{mock_dependencies, mock_env};

    #[test]
    fn migrate_sets_a_missing_version_and_rejects_another_contract() {
        let mut deps = mock_dependencies();
        migrate(deps.as_mut(), mock_env(), Empty {}).unwrap();
        let v = cw2::get_contract_version(&deps.storage).unwrap();
        assert_eq!(
            (v.contract.as_str(), v.version.as_str()),
            (CONTRACT_NAME, CONTRACT_VERSION)
        );

        cw2::set_contract_version(&mut deps.storage, "market", "0.1.0").unwrap();
        assert!(migrate(deps.as_mut(), mock_env(), Empty {}).is_err());
    }
}
