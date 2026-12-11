#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    to_json_binary, Binary, Deps, DepsMut, Empty, Env, MessageInfo, Order, Response, StdResult,
};
use dandelion_types::address_provider::{
    AddressKey, AddressResponse, ConfigResponse, ExecuteMsg, InstantiateMsg, MigrateMsg, QueryMsg,
    Role,
};

use crate::error::ContractError;
use crate::state::{ADDRESSES, OWNER, PENDING_OWNER, ROLES};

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
    let owner = deps.api.addr_validate(&msg.owner)?;
    OWNER.save(deps.storage, &owner)?;
    Ok(Response::new()
        .add_attribute("action", "instantiate")
        .add_attribute("owner", owner))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    _env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    if let ExecuteMsg::AcceptOwnership {} = msg {
        return accept_ownership(deps, info);
    }
    if info.sender != OWNER.load(deps.storage)? {
        return Err(ContractError::Unauthorized {});
    }
    match msg {
        ExecuteMsg::SetAddress { key, address } => {
            let address = deps.api.addr_validate(&address)?;
            ADDRESSES.save(deps.storage, key.as_str(), &address)?;
            Ok(Response::new()
                .add_attribute("action", "set_address")
                .add_attribute("key", key.as_str())
                .add_attribute("address", address))
        }
        ExecuteMsg::GrantRole { role, address } => {
            let address = deps.api.addr_validate(&address)?;
            ROLES.save(deps.storage, (role.as_str(), &address), &Empty {})?;
            Ok(role_response("grant_role", role, &address))
        }
        ExecuteMsg::RevokeRole { role, address } => {
            let address = deps.api.addr_validate(&address)?;
            ROLES.remove(deps.storage, (role.as_str(), &address));
            Ok(role_response("revoke_role", role, &address))
        }
        ExecuteMsg::ProposeOwner { new_owner } => {
            let new_owner = deps.api.addr_validate(&new_owner)?;
            PENDING_OWNER.save(deps.storage, &new_owner)?;
            Ok(Response::new()
                .add_attribute("action", "propose_owner")
                .add_attribute("pending_owner", new_owner))
        }
        ExecuteMsg::AcceptOwnership {} => unreachable!("handled above"),
    }
}

fn accept_ownership(deps: DepsMut, info: MessageInfo) -> Result<Response, ContractError> {
    let pending = PENDING_OWNER
        .may_load(deps.storage)?
        .ok_or(ContractError::NoPendingOwner {})?;
    if info.sender != pending {
        return Err(ContractError::Unauthorized {});
    }
    OWNER.save(deps.storage, &pending)?;
    PENDING_OWNER.remove(deps.storage);
    Ok(Response::new()
        .add_attribute("action", "accept_ownership")
        .add_attribute("owner", pending))
}

fn role_response(action: &str, role: Role, address: &cosmwasm_std::Addr) -> Response {
    Response::new()
        .add_attribute("action", action)
        .add_attribute("role", role.as_str())
        .add_attribute("address", address)
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> Result<Binary, ContractError> {
    Ok(match msg {
        QueryMsg::Config {} => to_json_binary(&ConfigResponse {
            owner: OWNER.load(deps.storage)?,
            pending_owner: PENDING_OWNER.may_load(deps.storage)?,
        })?,
        QueryMsg::Address { key } => to_json_binary(&load_address(deps, key)?)?,
        QueryMsg::Addresses {} => to_json_binary(
            &ADDRESSES
                .range(deps.storage, None, None, Order::Ascending)
                .map(|item| item.map(|(key, address)| AddressResponse { key, address }))
                .collect::<StdResult<Vec<_>>>()?,
        )?,
        QueryMsg::HasRole { role, address } => {
            let address = deps.api.addr_validate(&address)?;
            to_json_binary(&ROLES.has(deps.storage, (role.as_str(), &address)))?
        }
    })
}

fn load_address(deps: Deps, key: AddressKey) -> Result<cosmwasm_std::Addr, ContractError> {
    ADDRESSES
        .may_load(deps.storage, key.as_str())?
        .ok_or(ContractError::AddressNotSet {
            key: key.as_str().to_string(),
        })
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: MigrateMsg) -> Result<Response, ContractError> {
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
    use cosmwasm_std::testing::{mock_dependencies, mock_env, mock_info};
    use cosmwasm_std::{from_json, Addr};

    fn setup() -> cosmwasm_std::OwnedDeps<
        cosmwasm_std::MemoryStorage,
        cosmwasm_std::testing::MockApi,
        cosmwasm_std::testing::MockQuerier,
    > {
        let mut deps = mock_dependencies();
        let msg = InstantiateMsg {
            owner: "owner".to_string(),
        };
        instantiate(deps.as_mut(), mock_env(), mock_info("deployer", &[]), msg).unwrap();
        deps
    }

    fn exec(deps: DepsMut, sender: &str, msg: ExecuteMsg) -> Result<Response, ContractError> {
        execute(deps, mock_env(), mock_info(sender, &[]), msg)
    }

    #[test]
    fn only_owner_can_change_anything() {
        let mut deps = setup();
        let attempts = [
            ExecuteMsg::SetAddress {
                key: AddressKey::Market,
                address: "market".to_string(),
            },
            ExecuteMsg::GrantRole {
                role: Role::RiskAdmin,
                address: "mallory".to_string(),
            },
            ExecuteMsg::RevokeRole {
                role: Role::RiskAdmin,
                address: "admin".to_string(),
            },
            ExecuteMsg::ProposeOwner {
                new_owner: "mallory".to_string(),
            },
        ];
        for msg in attempts {
            assert_eq!(
                exec(deps.as_mut(), "mallory", msg),
                Err(ContractError::Unauthorized {})
            );
        }
    }

    #[test]
    fn addresses_are_stored_and_missing_ones_error() {
        let mut deps = setup();
        let missing = query(
            deps.as_ref(),
            mock_env(),
            QueryMsg::Address {
                key: AddressKey::Oracle,
            },
        );
        assert_eq!(
            missing,
            Err(ContractError::AddressNotSet {
                key: "oracle".to_string()
            })
        );

        let msg = ExecuteMsg::SetAddress {
            key: AddressKey::Oracle,
            address: "oracle".to_string(),
        };
        exec(deps.as_mut(), "owner", msg).unwrap();
        let res = query(
            deps.as_ref(),
            mock_env(),
            QueryMsg::Address {
                key: AddressKey::Oracle,
            },
        );
        assert_eq!(
            from_json::<Addr>(res.unwrap()).unwrap(),
            Addr::unchecked("oracle")
        );

        let all: Vec<AddressResponse> =
            from_json(query(deps.as_ref(), mock_env(), QueryMsg::Addresses {}).unwrap()).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].key, "oracle");
    }

    #[test]
    fn roles_are_granted_and_revoked_per_role() {
        let mut deps = setup();
        let has = |deps: Deps, role| -> bool {
            let msg = QueryMsg::HasRole {
                role,
                address: "admin".to_string(),
            };
            from_json(query(deps, mock_env(), msg).unwrap()).unwrap()
        };

        let grant = ExecuteMsg::GrantRole {
            role: Role::RiskAdmin,
            address: "admin".to_string(),
        };
        exec(deps.as_mut(), "owner", grant).unwrap();
        assert!(has(deps.as_ref(), Role::RiskAdmin));
        assert!(!has(deps.as_ref(), Role::EmergencyAdmin));

        let revoke = ExecuteMsg::RevokeRole {
            role: Role::RiskAdmin,
            address: "admin".to_string(),
        };
        exec(deps.as_mut(), "owner", revoke).unwrap();
        assert!(!has(deps.as_ref(), Role::RiskAdmin));
    }

    #[test]
    fn ownership_moves_only_when_the_proposed_owner_accepts() {
        let mut deps = setup();
        assert_eq!(
            exec(deps.as_mut(), "owner", ExecuteMsg::AcceptOwnership {}),
            Err(ContractError::NoPendingOwner {})
        );

        let propose = ExecuteMsg::ProposeOwner {
            new_owner: "multisig".to_string(),
        };
        exec(deps.as_mut(), "owner", propose).unwrap();
        assert_eq!(
            exec(deps.as_mut(), "mallory", ExecuteMsg::AcceptOwnership {}),
            Err(ContractError::Unauthorized {})
        );
        exec(deps.as_mut(), "multisig", ExecuteMsg::AcceptOwnership {}).unwrap();

        let config: ConfigResponse =
            from_json(query(deps.as_ref(), mock_env(), QueryMsg::Config {}).unwrap()).unwrap();
        assert_eq!(config.owner, Addr::unchecked("multisig"));
        assert_eq!(config.pending_owner, None);

        // The old owner has lost every power.
        let msg = ExecuteMsg::SetAddress {
            key: AddressKey::Market,
            address: "market".to_string(),
        };
        assert_eq!(
            exec(deps.as_mut(), "owner", msg),
            Err(ContractError::Unauthorized {})
        );
    }

    #[test]
    fn migrate_rejects_another_contract() {
        let mut deps = setup();
        migrate(deps.as_mut(), mock_env(), MigrateMsg {}).unwrap();

        cw2::set_contract_version(deps.as_mut().storage, "oracle", CONTRACT_VERSION).unwrap();
        assert!(migrate(deps.as_mut(), mock_env(), MigrateMsg {}).is_err());
    }
}
