//! Testnet faucet for testUSD / testBTC (PRD §10). It is the tokens' only minter, so the tokens'
//! mint caps bound total supply. Never deployed to mainnet.

#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    to_json_binary, Addr, Binary, Deps, DepsMut, Env, MessageInfo, Response, StdError, StdResult,
    WasmMsg,
};
use cw20::Cw20ExecuteMsg;
use cw_storage_plus::{Item, Map};
use dandelion_types::address_provider::query_owner;
use dandelion_types::faucet::{
    ConfigResponse, Drop, ExecuteMsg, InstantiateMsg, MigrateMsg, QueryMsg,
};
use thiserror::Error;

const CONTRACT_NAME: &str = env!("CARGO_PKG_NAME");
const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

const CONFIG: Item<ConfigResponse> = Item::new("config");
const LAST_CLAIM: Map<&Addr, u64> = Map::new("last_claim");

#[derive(Error, Debug, PartialEq)]
pub enum ContractError {
    #[error("{0}")]
    Std(#[from] StdError),
    #[error("unauthorized")]
    Unauthorized {},
    #[error("already claimed; next claim at {next}")]
    TooSoon { next: u64 },
}

fn validated(deps: Deps, drops: Vec<Drop>) -> StdResult<Vec<Drop>> {
    drops
        .into_iter()
        .map(|d| {
            Ok(Drop {
                token: deps.api.addr_validate(&d.token)?.to_string(),
                amount: d.amount,
            })
        })
        .collect()
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    msg: InstantiateMsg,
) -> StdResult<Response> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    let config = ConfigResponse {
        address_provider: deps.api.addr_validate(&msg.address_provider)?,
        drops: validated(deps.as_ref(), msg.drops)?,
        cooldown: msg.cooldown,
    };
    CONFIG.save(deps.storage, &config)?;
    Ok(Response::new().add_attribute("action", "instantiate"))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    let mut config = CONFIG.load(deps.storage)?;
    match msg {
        ExecuteMsg::Claim {} => {
            let now = env.block.time.seconds();
            if let Some(last) = LAST_CLAIM.may_load(deps.storage, &info.sender)? {
                let next = last.saturating_add(config.cooldown);
                if now < next {
                    return Err(ContractError::TooSoon { next });
                }
            }
            LAST_CLAIM.save(deps.storage, &info.sender, &now)?;
            let mints = config
                .drops
                .iter()
                .map(|d| {
                    let mint = Cw20ExecuteMsg::Mint {
                        recipient: info.sender.to_string(),
                        amount: d.amount,
                    };
                    Ok(WasmMsg::Execute {
                        contract_addr: d.token.clone(),
                        msg: to_json_binary(&mint)?,
                        funds: vec![],
                    })
                })
                .collect::<StdResult<Vec<_>>>()?;
            Ok(Response::new()
                .add_messages(mints)
                .add_attribute("action", "claim")
                .add_attribute("user", info.sender))
        }
        ExecuteMsg::UpdateConfig { drops, cooldown } => {
            if info.sender != query_owner(&deps.querier, &config.address_provider)? {
                return Err(ContractError::Unauthorized {});
            }
            if let Some(drops) = drops {
                config.drops = validated(deps.as_ref(), drops)?;
            }
            config.cooldown = cooldown.unwrap_or(config.cooldown);
            CONFIG.save(deps.storage, &config)?;
            Ok(Response::new().add_attribute("action", "update_config"))
        }
    }
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::Config {} => to_json_binary(&CONFIG.load(deps.storage)?),
        QueryMsg::NextClaim { address } => {
            let address = deps.api.addr_validate(&address)?;
            let cooldown = CONFIG.load(deps.storage)?.cooldown;
            let next = LAST_CLAIM
                .may_load(deps.storage, &address)?
                .map_or(0, |last| last.saturating_add(cooldown));
            to_json_binary(&next)
        }
    }
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: MigrateMsg) -> StdResult<Response> {
    // Rejects a different contract and any downgrade.
    let from = cw2::ensure_from_older_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new()
        .add_attribute("action", "migrate")
        .add_attribute("from_version", from.to_string()))
}
