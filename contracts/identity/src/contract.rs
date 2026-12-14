#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    to_json_binary, Binary, Decimal256, Deps, DepsMut, Env, MessageInfo, Response, StdResult,
};
use dandelion_types::address_provider::{query_address, query_has_role, AddressKey, Role};
use dandelion_types::identity::{
    Config, Cycle, ExecuteMsg, InstantiateMsg, MigrateMsg, ProfileResponse, QueryMsg, RootsState,
    Tier, TierParams,
};

use crate::error::ContractError;
use crate::me_did::{query_did, DidRecord};
use crate::state::{CONFIG, ROOTS};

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
    let config = Config {
        address_provider: deps.api.addr_validate(&msg.address_provider)?,
        tiers: msg.tiers,
        level_map: msg.level_map,
        roots: msg.roots,
    };
    validate(&config)?;
    CONFIG.save(deps.storage, &config)?;
    Ok(Response::new().add_attribute("action", "instantiate"))
}

fn validate(config: &Config) -> Result<(), ContractError> {
    let invalid = |reason: &str| {
        Err(ContractError::InvalidConfig {
            reason: reason.to_string(),
        })
    };
    let t = &config.tiers;
    let order = [&t.sprout, &t.bloom, &t.puff];
    if order
        .iter()
        .any(|p| p.ltv_multiplier.is_zero() || p.ltv_multiplier > Decimal256::one())
    {
        return invalid("ltv_multiplier must be in (0, 1]");
    }
    if order
        .windows(2)
        .any(|w| w[0].ltv_multiplier > w[1].ltv_multiplier)
    {
        return invalid("tiers must not get worse from sprout to bloom to puff");
    }
    if config.level_map[0] != Tier::Seed {
        return invalid("kycLevel 0 must map to seed");
    }
    if config.level_map.contains(&Tier::Puff) {
        return invalid("puff is earned through Roots, not mapped from kycLevel");
    }
    if config.roots.max_score == 0 {
        return invalid("roots.max_score must be above zero");
    }
    Ok(())
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    let mut config = CONFIG.load(deps.storage)?;
    let now = env.block.time.seconds();

    if let ExecuteMsg::UpdateConfig {
        tiers,
        level_map,
        roots,
    } = msg
    {
        let allowed = query_has_role(
            &deps.querier,
            &config.address_provider,
            Role::RiskAdmin,
            &info.sender,
        )?;
        if !allowed {
            return Err(ContractError::Unauthorized {});
        }
        config.tiers = tiers.unwrap_or(config.tiers);
        config.level_map = level_map.unwrap_or(config.level_map);
        config.roots = roots.unwrap_or(config.roots);
        validate(&config)?;
        CONFIG.save(deps.storage, &config)?;
        return Ok(Response::new().add_attribute("action", "update_config"));
    }

    // Everything else is a Roots callback, which only the market may send.
    let market = query_address(&deps.querier, &config.address_provider, AddressKey::Market)?;
    if info.sender != market {
        return Err(ContractError::Unauthorized {});
    }
    let r = &config.roots;
    let (action, did) = match msg {
        ExecuteMsg::OnBorrow { did, debt_usd } => {
            let mut state = load_roots(deps.as_ref(), &did)?;
            match &mut state.cycle {
                Some(cycle) => cycle.peak_debt_usd = cycle.peak_debt_usd.max(debt_usd),
                None => {
                    state.cycle = Some(Cycle {
                        opened_at: now,
                        peak_debt_usd: debt_usd,
                    })
                }
            }
            ROOTS.save(deps.storage, &did, &state)?;
            ("on_borrow", did)
        }
        ExecuteMsg::OnDebtClosed { did } => {
            let mut state = load_roots(deps.as_ref(), &did)?;
            // One point per cycle, and a cycle lasts at least min_cycle_duration, so points
            // can never come faster than that.
            let earned = state.cycle.take().map_or(false, |cycle| {
                now.saturating_sub(cycle.opened_at) >= r.min_cycle_duration
                    && cycle.peak_debt_usd >= r.min_cycle_value_usd
                    && now >= state.lockout_until
                    && state.score < r.max_score
            });
            if earned {
                state.score += 1;
            }
            ROOTS.save(deps.storage, &did, &state)?;
            let action = if earned {
                "roots_earned"
            } else {
                "on_debt_closed"
            };
            (action, did)
        }
        ExecuteMsg::OnLiquidation { did } => {
            let mut state = load_roots(deps.as_ref(), &did)?;
            state.score = 0;
            state.ever_liquidated = true;
            state.lockout_until = now.saturating_add(r.liquidation_lockout);
            state.cycle = None;
            ROOTS.save(deps.storage, &did, &state)?;
            ("on_liquidation", did)
        }
        ExecuteMsg::UpdateConfig { .. } => unreachable!("handled above"),
    };
    Ok(Response::new()
        .add_attribute("action", action)
        .add_attribute("did", did))
}

fn load_roots(deps: Deps, did: &str) -> StdResult<RootsState> {
    Ok(ROOTS.may_load(deps.storage, did)?.unwrap_or_default())
}

fn tier(config: &Config, record: &Option<DidRecord>, roots: &RootsState) -> Tier {
    let base = match record {
        Some(r) if r.active => config.level_map[r.kyc_level as usize],
        _ => Tier::Seed,
    };
    let full_roots = roots.score >= config.roots.max_score && !roots.ever_liquidated;
    if base == Tier::Bloom && full_roots {
        Tier::Puff
    } else {
        base
    }
}

fn tier_params(config: &Config, tier: Tier) -> TierParams {
    match tier {
        Tier::Seed => TierParams {
            ltv_multiplier: Decimal256::zero(),
        },
        Tier::Sprout => config.tiers.sprout.clone(),
        Tier::Bloom => config.tiers.bloom.clone(),
        Tier::Puff => config.tiers.puff.clone(),
    }
}

fn profile(deps: Deps, address: &str) -> Result<ProfileResponse, ContractError> {
    let address = deps.api.addr_validate(address)?;
    let config = CONFIG.load(deps.storage)?;
    let record = query_did(&deps.querier, address.as_str())?;
    let roots = match &record {
        Some(r) => load_roots(deps, &r.did)?,
        None => RootsState::default(),
    };
    let tier = tier(&config, &record, &roots);
    let params = tier_params(&config, tier);
    Ok(ProfileResponse {
        address,
        active: record.as_ref().map_or(false, |r| r.active),
        kyc_level: record.as_ref().map_or(0, |r| r.kyc_level),
        did: record.map(|r| r.did),
        tier,
        ltv_multiplier: params.ltv_multiplier,
        roots,
    })
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> Result<Binary, ContractError> {
    Ok(match msg {
        QueryMsg::Profile { address } => to_json_binary(&profile(deps, &address)?)?,
        QueryMsg::Roots { did } => to_json_binary(&load_roots(deps, &did)?)?,
        QueryMsg::Config {} => to_json_binary(&CONFIG.load(deps.storage)?)?,
    })
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: MigrateMsg) -> StdResult<Response> {
    // Rejects a different contract and any downgrade.
    let from = cw2::ensure_from_older_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    // 0.1 kept a per-identity debt limit in each tier; 0.2 drops it. A stored config in the old
    // shape no longer loads (unknown fields are rejected), so rewrite it once.
    if let Ok(old) = legacy::CONFIG.load(deps.storage) {
        CONFIG.save(deps.storage, &old.into())?;
    }
    Ok(Response::new()
        .add_attribute("action", "migrate")
        .add_attribute("from_version", from.to_string())
        .add_attribute("to_version", CONTRACT_VERSION))
}

/// The 0.1 config shape, kept only so `migrate` can read it.
mod legacy {
    use cosmwasm_schema::cw_serde;
    use cosmwasm_std::{Addr, Decimal256};
    use cw_storage_plus::Item;
    use dandelion_types::identity::{Config, RootsParams, Tier, TierParams, Tiers};

    #[cw_serde]
    pub struct OldTier {
        pub ltv_multiplier: Decimal256,
        pub debt_limit_usd: Decimal256,
    }

    #[cw_serde]
    pub struct OldTiers {
        pub sprout: OldTier,
        pub bloom: OldTier,
        pub puff: OldTier,
    }

    #[cw_serde]
    pub struct OldConfig {
        pub address_provider: Addr,
        pub tiers: OldTiers,
        pub level_map: [Tier; 6],
        pub roots: RootsParams,
    }

    pub const CONFIG: Item<OldConfig> = Item::new("config");

    impl From<OldConfig> for Config {
        fn from(o: OldConfig) -> Self {
            let t = |x: OldTier| TierParams {
                ltv_multiplier: x.ltv_multiplier,
            };
            Config {
                address_provider: o.address_provider,
                tiers: Tiers {
                    sprout: t(o.tiers.sprout),
                    bloom: t(o.tiers.bloom),
                    puff: t(o.tiers.puff),
                },
                level_map: o.level_map,
                roots: o.roots,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::me_did::DID_QUERY_PATH;
    use cosmwasm_std::testing::{mock_env, mock_info, MockApi, MockQuerier, MockStorage};
    use cosmwasm_std::{
        from_json, ContractResult, Empty, OwnedDeps, Querier, QuerierResult, QueryRequest,
        SystemResult, Timestamp,
    };
    use dandelion_testing::{MockProvider, PROVIDER};
    use dandelion_types::identity::{RootsParams, Tiers};
    use std::collections::HashMap;
    use std::marker::PhantomData;
    use std::str::FromStr;

    const START: u64 = 1_000_000;
    const DAY: u64 = 86_400;

    fn dec(s: &str) -> Decimal256 {
        Decimal256::from_str(s).unwrap()
    }

    /// Answers the DID Stargate query like ME Hub (JSON body, or the redacted error) and passes
    /// everything else to the mock address provider.
    struct ChainQuerier {
        base: MockQuerier,
        dids: HashMap<String, Result<String, String>>,
    }

    impl Querier for ChainQuerier {
        fn raw_query(&self, bin_request: &[u8]) -> QuerierResult {
            match from_json::<QueryRequest<Empty>>(bin_request).unwrap() {
                QueryRequest::Stargate { path, data } if path == DID_QUERY_PATH => {
                    let address = String::from_utf8(data.as_slice()[2..].to_vec()).unwrap();
                    let answer = self
                        .dids
                        .get(&address)
                        .cloned()
                        .unwrap_or(Err("codespace: did, code: 111".to_string()));
                    SystemResult::Ok(match answer {
                        Ok(json) => ContractResult::Ok(json.into_bytes().into()),
                        Err(e) => ContractResult::Err(e),
                    })
                }
                _ => self.base.raw_query(bin_request),
            }
        }
    }

    type TestDeps = OwnedDeps<MockStorage, MockApi, ChainQuerier>;

    fn did_json(did: &str, status: &str, level: &str) -> Result<String, String> {
        Ok(format!(
            r#"{{"info":{{"did":"{did}","status":"{status}","kycLevel":"{level}"}}}}"#
        ))
    }

    fn roots_params() -> RootsParams {
        RootsParams {
            max_score: 5,
            min_cycle_duration: 7 * DAY,
            min_cycle_value_usd: dec("20"),
            liquidation_lockout: 30 * DAY,
        }
    }

    fn instantiate_msg() -> InstantiateMsg {
        let params = |m: &str| TierParams {
            ltv_multiplier: dec(m),
        };
        InstantiateMsg {
            address_provider: PROVIDER.to_string(),
            tiers: Tiers {
                sprout: params("0.6"),
                bloom: params("0.8"),
                puff: params("1"),
            },
            level_map: [
                Tier::Seed,
                Tier::Sprout,
                Tier::Bloom,
                Tier::Bloom,
                Tier::Bloom,
                Tier::Bloom,
            ],
            roots: roots_params(),
        }
    }

    fn setup() -> TestDeps {
        let mut base = MockQuerier::new(&[]);
        MockProvider {
            owner: "owner".to_string(),
            addresses: vec![(AddressKey::Market, "market".to_string())],
            roles: vec![(Role::RiskAdmin, "risk".to_string())],
        }
        .install(&mut base);
        let dids = HashMap::from([
            (
                "sprout".to_string(),
                did_json("1", "DID_STATUS_ACTIVE", "KYC_LEVEL_ONE"),
            ),
            (
                "bloom".to_string(),
                did_json("2", "DID_STATUS_ACTIVE", "KYC_LEVEL_TWO"),
            ),
            (
                "level5".to_string(),
                did_json("5", "DID_STATUS_ACTIVE", "KYC_LEVEL_FIVE"),
            ),
            (
                "inactive".to_string(),
                did_json("3", "DID_STATUS_INACTIVE", "KYC_LEVEL_TWO"),
            ),
            (
                "outage".to_string(),
                Err("codespace: sdk, code: 11".to_string()),
            ),
        ]);
        let mut deps = OwnedDeps {
            storage: MockStorage::default(),
            api: MockApi::default(),
            querier: ChainQuerier { base, dids },
            custom_query_type: PhantomData,
        };
        instantiate(
            deps.as_mut(),
            mock_env(),
            mock_info("deployer", &[]),
            instantiate_msg(),
        )
        .unwrap();
        deps
    }

    fn env_at(seconds: u64) -> Env {
        let mut env = mock_env();
        env.block.time = Timestamp::from_seconds(seconds);
        env
    }

    fn exec(
        deps: &mut TestDeps,
        sender: &str,
        at: u64,
        msg: ExecuteMsg,
    ) -> Result<Response, ContractError> {
        execute(deps.as_mut(), env_at(at), mock_info(sender, &[]), msg)
    }

    fn profile_of(deps: &TestDeps, address: &str) -> Result<ProfileResponse, ContractError> {
        query(
            deps.as_ref(),
            mock_env(),
            QueryMsg::Profile {
                address: address.to_string(),
            },
        )
        .map(|bin| from_json(bin).unwrap())
    }

    fn borrow(deps: &mut TestDeps, did: &str, at: u64, usd: &str) {
        let msg = ExecuteMsg::OnBorrow {
            did: did.to_string(),
            debt_usd: dec(usd),
        };
        exec(deps, "market", at, msg).unwrap();
    }

    fn close(deps: &mut TestDeps, did: &str, at: u64) {
        let msg = ExecuteMsg::OnDebtClosed {
            did: did.to_string(),
        };
        exec(deps, "market", at, msg).unwrap();
    }

    fn score(deps: &TestDeps, did: &str) -> u8 {
        let msg = QueryMsg::Roots {
            did: did.to_string(),
        };
        from_json::<RootsState>(query(deps.as_ref(), mock_env(), msg).unwrap())
            .unwrap()
            .score
    }

    #[test]
    fn tiers_follow_the_me_id() {
        let deps = setup();
        let cases = [
            ("nobody", Tier::Seed, "0"),
            ("inactive", Tier::Seed, "0"),
            ("sprout", Tier::Sprout, "0.6"),
            ("bloom", Tier::Bloom, "0.8"),
            ("level5", Tier::Bloom, "0.8"),
        ];
        for (address, tier, multiplier) in cases {
            let p = profile_of(&deps, address).unwrap();
            assert_eq!(
                (p.tier, p.ltv_multiplier),
                (tier, dec(multiplier)),
                "{address}"
            );
        }
        let nobody = profile_of(&deps, "nobody").unwrap();
        assert_eq!(nobody.did, None);
        assert_eq!(nobody.ltv_multiplier, Decimal256::zero());
    }

    #[test]
    fn an_unreadable_me_id_is_an_error_not_seed() {
        let deps = setup();
        assert_eq!(
            profile_of(&deps, "outage"),
            Err(ContractError::IdentityUnavailable {
                reason: "codespace: sdk, code: 11".to_string()
            })
        );
    }

    #[test]
    fn roots_are_earned_only_by_proper_loan_cycles() {
        let mut deps = setup();
        let mut t = START;

        // Too short.
        borrow(&mut deps, "2", t, "100");
        close(&mut deps, "2", t + DAY);
        assert_eq!(score(&deps, "2"), 0);

        // Too small: peak stays under 20 USD.
        t += 10 * DAY;
        borrow(&mut deps, "2", t, "19");
        close(&mut deps, "2", t + 8 * DAY);
        assert_eq!(score(&deps, "2"), 0);

        // A proper cycle; the peak counts, not the first borrow.
        t += 10 * DAY;
        borrow(&mut deps, "2", t, "5");
        borrow(&mut deps, "2", t + DAY, "25");
        close(&mut deps, "2", t + 7 * DAY);
        assert_eq!(score(&deps, "2"), 1);

        // Closing with no open cycle (debt that predates a liquidation) earns nothing.
        close(&mut deps, "2", t + 30 * DAY);
        assert_eq!(score(&deps, "2"), 1);
    }

    #[test]
    fn full_roots_make_bloom_puff_until_liquidated() {
        let mut deps = setup();
        let mut t = START;
        for _ in 0..6 {
            borrow(&mut deps, "2", t, "50");
            t += 7 * DAY;
            close(&mut deps, "2", t);
        }
        assert_eq!(score(&deps, "2"), 5, "capped at max_score");
        assert_eq!(profile_of(&deps, "bloom").unwrap().tier, Tier::Puff);
        // Full Roots do not lift a Sprout.
        for _ in 0..5 {
            borrow(&mut deps, "1", t, "50");
            t += 7 * DAY;
            close(&mut deps, "1", t);
        }
        assert_eq!(profile_of(&deps, "sprout").unwrap().tier, Tier::Sprout);

        let liquidate = ExecuteMsg::OnLiquidation {
            did: "2".to_string(),
        };
        exec(&mut deps, "market", t, liquidate).unwrap();
        assert_eq!(score(&deps, "2"), 0);

        // Locked out for 30 days, then earning again but never Puff.
        borrow(&mut deps, "2", t, "50");
        close(&mut deps, "2", t + 8 * DAY);
        assert_eq!(score(&deps, "2"), 0);
        t += 31 * DAY;
        for _ in 0..5 {
            borrow(&mut deps, "2", t, "50");
            t += 7 * DAY;
            close(&mut deps, "2", t);
        }
        assert_eq!(score(&deps, "2"), 5);
        assert_eq!(profile_of(&deps, "bloom").unwrap().tier, Tier::Bloom);
    }

    #[test]
    fn only_the_market_sends_callbacks_and_only_risk_admin_changes_config() {
        let mut deps = setup();
        let fake = ExecuteMsg::OnDebtClosed {
            did: "2".to_string(),
        };
        assert_eq!(
            exec(&mut deps, "mallory", START, fake),
            Err(ContractError::Unauthorized {})
        );

        let update = || ExecuteMsg::UpdateConfig {
            tiers: None,
            level_map: None,
            roots: Some(RootsParams {
                min_cycle_duration: 120,
                ..roots_params()
            }),
        };
        assert_eq!(
            exec(&mut deps, "market", START, update()),
            Err(ContractError::Unauthorized {})
        );
        exec(&mut deps, "risk", START, update()).unwrap();
    }

    #[test]
    fn migrate_rewrites_a_config_that_still_has_debt_limits() {
        let mut deps = setup();
        let current = CONFIG.load(&deps.storage).unwrap();
        let old_tier = |p: &TierParams, limit: &str| legacy::OldTier {
            ltv_multiplier: p.ltv_multiplier,
            debt_limit_usd: dec(limit),
        };
        let old = legacy::OldConfig {
            address_provider: current.address_provider.clone(),
            tiers: legacy::OldTiers {
                sprout: old_tier(&current.tiers.sprout, "50"),
                bloom: old_tier(&current.tiers.bloom, "200"),
                puff: old_tier(&current.tiers.puff, "500"),
            },
            level_map: current.level_map,
            roots: current.roots.clone(),
        };
        legacy::CONFIG.save(&mut deps.storage, &old).unwrap();
        cw2::set_contract_version(&mut deps.storage, CONTRACT_NAME, "0.1.0").unwrap();
        assert!(
            CONFIG.load(&deps.storage).is_err(),
            "the old shape must not load as the new one"
        );

        migrate(deps.as_mut(), mock_env(), MigrateMsg {}).unwrap();
        assert_eq!(CONFIG.load(&deps.storage).unwrap(), current);
        // Running it again on the new shape changes nothing.
        cw2::set_contract_version(&mut deps.storage, CONTRACT_NAME, "0.1.0").unwrap();
        migrate(deps.as_mut(), mock_env(), MigrateMsg {}).unwrap();
        assert_eq!(CONFIG.load(&deps.storage).unwrap(), current);
    }

    #[test]
    fn bad_configs_are_rejected() {
        let mut bad_level_0 = instantiate_msg();
        bad_level_0.level_map[0] = Tier::Sprout;
        let mut puff_from_kyc = instantiate_msg();
        puff_from_kyc.level_map[5] = Tier::Puff;
        let mut worse_puff = instantiate_msg();
        worse_puff.tiers.puff.ltv_multiplier = dec("0.5");
        let mut zero_multiplier = instantiate_msg();
        zero_multiplier.tiers.sprout.ltv_multiplier = Decimal256::zero();

        for msg in [bad_level_0, puff_from_kyc, worse_puff, zero_multiplier] {
            let mut deps = setup();
            let res = instantiate(deps.as_mut(), mock_env(), mock_info("deployer", &[]), msg);
            assert!(matches!(res, Err(ContractError::InvalidConfig { .. })));
        }
    }
}
