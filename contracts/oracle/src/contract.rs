#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    to_json_binary, Binary, Decimal256, Deps, DepsMut, Empty, Env, MessageInfo, Response, StdResult,
};
use dandelion_types::address_provider::{query_has_role, query_owner, Role};
use dandelion_types::asset::AssetInfo;
use dandelion_types::oracle::{
    AssetPrice, ExecuteMsg, InstantiateMsg, MigrateMsg, PriceResponse, PriceSource, QueryMsg,
};

use crate::error::ContractError;
use crate::state::{ADDRESS_PROVIDER, FEEDERS, PRICES};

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
    let provider = deps.api.addr_validate(&msg.address_provider)?;
    ADDRESS_PROVIDER.save(deps.storage, &provider)?;
    Ok(Response::new()
        .add_attribute("action", "instantiate")
        .add_attribute("address_provider", provider))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    let now = env.block.time.seconds();
    match msg {
        ExecuteMsg::SetPrice { asset, price } => {
            if !FEEDERS.has(deps.storage, &info.sender) {
                return Err(ContractError::Unauthorized {});
            }
            set_feed_price(deps, asset, price, now, true)
        }
        ExecuteMsg::ForcePrice { asset, price } => {
            ensure_role(deps.as_ref(), &info, Role::RiskAdmin)?;
            set_feed_price(deps, asset, price, now, false)
        }
        ExecuteMsg::SetSource { asset, source } => {
            ensure_role(deps.as_ref(), &info, Role::RiskAdmin)?;
            validate_source(&source)?;
            let asset = asset.validated(deps.api)?;
            let key = asset.key();
            let paused = PRICES
                .may_load(deps.storage, &key)?
                .map_or(false, |p| p.paused);
            let stored = AssetPrice {
                asset,
                source,
                updated_at: now,
                paused,
            };
            PRICES.save(deps.storage, &key, &stored)?;
            Ok(Response::new()
                .add_attribute("action", "set_source")
                .add_attribute("asset", key))
        }
        ExecuteMsg::Pause { asset } => {
            ensure_role(deps.as_ref(), &info, Role::EmergencyAdmin)?;
            set_paused(deps, asset, true)
        }
        ExecuteMsg::Unpause { asset } => {
            ensure_role(deps.as_ref(), &info, Role::RiskAdmin)?;
            set_paused(deps, asset, false)
        }
        ExecuteMsg::SetFeeders { add, remove } => {
            let provider = ADDRESS_PROVIDER.load(deps.storage)?;
            if info.sender != query_owner(&deps.querier, &provider)? {
                return Err(ContractError::Unauthorized {});
            }
            for feeder in &add {
                FEEDERS.save(deps.storage, &deps.api.addr_validate(feeder)?, &Empty {})?;
            }
            for feeder in &remove {
                FEEDERS.remove(deps.storage, &deps.api.addr_validate(feeder)?);
            }
            // One attribute per feeder: the chain rejects attributes with empty values.
            Ok(Response::new()
                .add_attribute("action", "set_feeders")
                .add_attributes(add.iter().map(|a| ("add_feeder", a)))
                .add_attributes(remove.iter().map(|a| ("remove_feeder", a))))
        }
    }
}

fn ensure_role(deps: Deps, info: &MessageInfo, role: Role) -> Result<(), ContractError> {
    let provider = ADDRESS_PROVIDER.load(deps.storage)?;
    if !query_has_role(&deps.querier, &provider, role, &info.sender)? {
        return Err(ContractError::Unauthorized {});
    }
    Ok(())
}

fn validate_source(source: &PriceSource) -> Result<(), ContractError> {
    let invalid = |reason: &str| {
        Err(ContractError::InvalidSource {
            reason: reason.to_string(),
        })
    };
    match source {
        PriceSource::Fixed { price } if price.is_zero() => invalid("price must be above zero"),
        PriceSource::Feed { price, .. } if price.is_zero() => invalid("price must be above zero"),
        PriceSource::Feed {
            max_staleness: 0, ..
        } => invalid("max_staleness must be above zero"),
        PriceSource::Feed { max_change, .. }
            if max_change.is_zero() || *max_change > Decimal256::one() =>
        {
            invalid("max_change must be in (0, 1]")
        }
        _ => Ok(()),
    }
}

fn set_feed_price(
    deps: DepsMut,
    asset: AssetInfo,
    price: Decimal256,
    now: u64,
    bounded: bool,
) -> Result<Response, ContractError> {
    let key = asset.key();
    let mut stored = load(deps.as_ref(), &key)?;
    let PriceSource::Feed {
        price: current,
        max_change,
        ..
    } = &mut stored.source
    else {
        return Err(ContractError::NotAFeed { asset: key });
    };
    if price.is_zero() {
        return Err(ContractError::InvalidSource {
            reason: "price must be above zero".to_string(),
        });
    }
    let change = current.abs_diff(price);
    if bounded
        && change
            > current
                .checked_mul(*max_change)
                .map_err(cosmwasm_std::StdError::from)?
    {
        return Err(ContractError::PriceChangeTooLarge { asset: key });
    }
    *current = price;
    stored.updated_at = now;
    PRICES.save(deps.storage, &key, &stored)?;
    Ok(Response::new()
        .add_attribute("action", if bounded { "set_price" } else { "force_price" })
        .add_attribute("asset", key)
        .add_attribute("price", price.to_string()))
}

fn set_paused(deps: DepsMut, asset: AssetInfo, paused: bool) -> Result<Response, ContractError> {
    let key = asset.key();
    let mut stored = load(deps.as_ref(), &key)?;
    stored.paused = paused;
    PRICES.save(deps.storage, &key, &stored)?;
    Ok(Response::new()
        .add_attribute("action", if paused { "pause" } else { "unpause" })
        .add_attribute("asset", key))
}

fn load(deps: Deps, key: &str) -> Result<AssetPrice, ContractError> {
    PRICES
        .may_load(deps.storage, key)?
        .ok_or_else(|| ContractError::PriceUnavailable {
            asset: key.to_string(),
            reason: "no price source".to_string(),
        })
}

fn read_price(deps: Deps, asset: &AssetInfo, now: u64) -> Result<PriceResponse, ContractError> {
    let key = asset.key();
    let stored = load(deps, &key)?;
    let unavailable = |reason: &str| ContractError::PriceUnavailable {
        asset: key.clone(),
        reason: reason.to_string(),
    };
    if stored.paused {
        return Err(unavailable("paused"));
    }
    let price = match stored.source {
        PriceSource::Fixed { price } => price,
        PriceSource::Feed {
            price,
            max_staleness,
            ..
        } => {
            if now > stored.updated_at.saturating_add(max_staleness) {
                return Err(unavailable("stale"));
            }
            price
        }
    };
    Ok(PriceResponse {
        asset: stored.asset,
        price,
        updated_at: stored.updated_at,
    })
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, env: Env, msg: QueryMsg) -> Result<Binary, ContractError> {
    let now = env.block.time.seconds();
    Ok(match msg {
        QueryMsg::Price { asset } => to_json_binary(&read_price(deps, &asset, now)?)?,
        QueryMsg::Prices { assets } => to_json_binary(
            &assets
                .iter()
                .map(|asset| read_price(deps, asset, now))
                .collect::<Result<Vec<_>, _>>()?,
        )?,
        QueryMsg::Source { asset } => to_json_binary(&load(deps, &asset.key())?)?,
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

#[cfg(test)]
mod tests {
    use super::*;
    use cosmwasm_std::testing::{mock_dependencies, mock_env, mock_info, MockApi, MockStorage};
    use cosmwasm_std::{from_json, Addr, OwnedDeps, Timestamp};
    use dandelion_testing::{MockProvider, PROVIDER};
    use std::str::FromStr;

    type TestDeps = OwnedDeps<MockStorage, MockApi, cosmwasm_std::testing::MockQuerier>;

    const START: u64 = 1_000_000;

    fn dec(s: &str) -> Decimal256 {
        Decimal256::from_str(s).unwrap()
    }

    fn mec() -> AssetInfo {
        AssetInfo::Native {
            denom: "umec".to_string(),
        }
    }

    fn feed(price: &str) -> PriceSource {
        PriceSource::Feed {
            price: dec(price),
            max_staleness: 3_600,
            max_change: dec("0.2"),
        }
    }

    fn env_at(seconds: u64) -> Env {
        let mut env = mock_env();
        env.block.time = Timestamp::from_seconds(seconds);
        env
    }

    fn setup() -> TestDeps {
        let mut deps = mock_dependencies();
        MockProvider {
            owner: "owner".to_string(),
            roles: vec![
                (Role::RiskAdmin, "risk".to_string()),
                (Role::EmergencyAdmin, "guard".to_string()),
            ],
            ..Default::default()
        }
        .install(&mut deps.querier);
        let msg = InstantiateMsg {
            address_provider: PROVIDER.to_string(),
        };
        instantiate(
            deps.as_mut(),
            env_at(START),
            mock_info("deployer", &[]),
            msg,
        )
        .unwrap();
        exec(
            &mut deps,
            "owner",
            START,
            ExecuteMsg::SetFeeders {
                add: vec!["bot".to_string()],
                remove: vec![],
            },
        )
        .unwrap();
        exec(
            &mut deps,
            "risk",
            START,
            ExecuteMsg::SetSource {
                asset: mec(),
                source: feed("0.1"),
            },
        )
        .unwrap();
        deps
    }

    fn exec(
        deps: &mut TestDeps,
        sender: &str,
        at: u64,
        msg: ExecuteMsg,
    ) -> Result<Response, ContractError> {
        execute(deps.as_mut(), env_at(at), mock_info(sender, &[]), msg)
    }

    fn price_at(deps: &TestDeps, at: u64) -> Result<PriceResponse, ContractError> {
        query(deps.as_ref(), env_at(at), QueryMsg::Price { asset: mec() })
            .map(|bin| from_json(bin).unwrap())
    }

    fn set_price(
        deps: &mut TestDeps,
        sender: &str,
        price: &str,
    ) -> Result<Response, ContractError> {
        let msg = ExecuteMsg::SetPrice {
            asset: mec(),
            price: dec(price),
        };
        exec(deps, sender, START, msg)
    }

    #[test]
    fn only_feeders_set_prices_and_only_within_max_change() {
        let mut deps = setup();
        assert_eq!(
            set_price(&mut deps, "mallory", "0.11"),
            Err(ContractError::Unauthorized {})
        );
        // +20% exactly is allowed, +20% again from there too, but -21% is not.
        set_price(&mut deps, "bot", "0.12").unwrap();
        set_price(&mut deps, "bot", "0.144").unwrap();
        assert_eq!(
            set_price(&mut deps, "bot", "0.1137"),
            Err(ContractError::PriceChangeTooLarge {
                asset: "native:umec".to_string()
            })
        );
        assert_eq!(price_at(&deps, START).unwrap().price, dec("0.144"));
    }

    #[test]
    fn force_price_skips_the_bound_but_only_for_risk_admin() {
        let mut deps = setup();
        let crash = || ExecuteMsg::ForcePrice {
            asset: mec(),
            price: dec("0.03"),
        };
        assert_eq!(
            exec(&mut deps, "bot", START, crash()),
            Err(ContractError::Unauthorized {})
        );
        exec(&mut deps, "risk", START, crash()).unwrap();
        assert_eq!(price_at(&deps, START).unwrap().price, dec("0.03"));
    }

    #[test]
    fn feed_price_goes_stale_and_fixed_price_never_does() {
        let mut deps = setup();
        assert!(price_at(&deps, START + 3_600).is_ok());
        assert_eq!(
            price_at(&deps, START + 3_601),
            Err(ContractError::PriceUnavailable {
                asset: "native:umec".to_string(),
                reason: "stale".to_string()
            })
        );

        let usd = AssetInfo::Native {
            denom: "testusd".to_string(),
        };
        let fixed = ExecuteMsg::SetSource {
            asset: usd.clone(),
            source: PriceSource::Fixed { price: dec("1") },
        };
        exec(&mut deps, "risk", START, fixed).unwrap();
        let later = query(
            deps.as_ref(),
            env_at(START + 10_000_000),
            QueryMsg::Price { asset: usd },
        );
        assert!(later.is_ok());
        let both = QueryMsg::Prices {
            assets: vec![
                AssetInfo::Native {
                    denom: "testusd".to_string(),
                },
                mec(),
            ],
        };
        // One stale price fails the whole batch, so the market never acts on a partial set.
        assert!(query(deps.as_ref(), env_at(START + 3_601), both).is_err());
    }

    #[test]
    fn emergency_admin_pauses_and_only_risk_admin_unpauses() {
        let mut deps = setup();
        let pause = || ExecuteMsg::Pause { asset: mec() };
        let unpause = || ExecuteMsg::Unpause { asset: mec() };
        assert_eq!(
            exec(&mut deps, "risk", START, pause()),
            Err(ContractError::Unauthorized {})
        );
        exec(&mut deps, "guard", START, pause()).unwrap();
        assert!(price_at(&deps, START).is_err());

        // Feeders keep the price fresh while paused; changing the source keeps it paused.
        set_price(&mut deps, "bot", "0.11").unwrap();
        exec(
            &mut deps,
            "risk",
            START,
            ExecuteMsg::SetSource {
                asset: mec(),
                source: feed("0.11"),
            },
        )
        .unwrap();
        assert!(price_at(&deps, START).is_err());

        assert_eq!(
            exec(&mut deps, "guard", START, unpause()),
            Err(ContractError::Unauthorized {})
        );
        exec(&mut deps, "risk", START, unpause()).unwrap();
        assert_eq!(price_at(&deps, START).unwrap().price, dec("0.11"));
    }

    #[test]
    fn invalid_sources_and_wrong_callers_are_rejected() {
        let mut deps = setup();
        let bad = [
            PriceSource::Fixed { price: dec("0") },
            feed("0"),
            PriceSource::Feed {
                price: dec("1"),
                max_staleness: 0,
                max_change: dec("0.2"),
            },
            PriceSource::Feed {
                price: dec("1"),
                max_staleness: 60,
                max_change: dec("1.5"),
            },
        ];
        for source in bad {
            let msg = ExecuteMsg::SetSource {
                asset: mec(),
                source,
            };
            assert!(matches!(
                exec(&mut deps, "risk", START, msg),
                Err(ContractError::InvalidSource { .. })
            ));
        }
        let msg = ExecuteMsg::SetSource {
            asset: mec(),
            source: feed("1"),
        };
        assert_eq!(
            exec(&mut deps, "owner", START, msg),
            Err(ContractError::Unauthorized {})
        );
        let msg = ExecuteMsg::SetFeeders {
            add: vec!["mallory".to_string()],
            remove: vec![],
        };
        assert_eq!(
            exec(&mut deps, "risk", START, msg),
            Err(ContractError::Unauthorized {})
        );
        assert_eq!(
            set_price(&mut deps, "bot", "0"),
            Err(ContractError::InvalidSource {
                reason: "price must be above zero".to_string()
            })
        );
    }

    #[test]
    fn set_price_needs_a_feed_and_unknown_assets_are_unavailable() {
        let mut deps = setup();
        let usd = AssetInfo::Cw20 {
            contract_addr: Addr::unchecked("testusd"),
        };
        let fixed = ExecuteMsg::SetSource {
            asset: usd.clone(),
            source: PriceSource::Fixed { price: dec("1") },
        };
        exec(&mut deps, "risk", START, fixed).unwrap();
        let msg = ExecuteMsg::SetPrice {
            asset: usd,
            price: dec("1.01"),
        };
        assert_eq!(
            exec(&mut deps, "bot", START, msg),
            Err(ContractError::NotAFeed {
                asset: "cw20:testusd".to_string()
            })
        );
        let unknown = AssetInfo::Native {
            denom: "uatom".to_string(),
        };
        assert!(query(
            deps.as_ref(),
            env_at(START),
            QueryMsg::Price { asset: unknown }
        )
        .is_err());
    }
}
