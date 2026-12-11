//! Test helpers shared by the contracts' unit tests.

use cosmwasm_std::testing::MockQuerier;
use cosmwasm_std::{
    from_json, to_json_binary, Addr, ContractResult, QuerierResult, SystemError, SystemResult,
    WasmQuery,
};
use dandelion_types::address_provider::{AddressKey, ConfigResponse, QueryMsg, Role};

/// Address the mock address provider answers on.
pub const PROVIDER: &str = "provider";

/// Answers address-provider queries the way the real contract does.
#[derive(Clone, Default)]
pub struct MockProvider {
    pub owner: String,
    pub addresses: Vec<(AddressKey, String)>,
    pub roles: Vec<(Role, String)>,
}

impl MockProvider {
    pub fn install(self, querier: &mut MockQuerier) {
        querier.update_wasm(move |query| self.answer(query));
    }

    fn answer(&self, query: &WasmQuery) -> QuerierResult {
        let WasmQuery::Smart { contract_addr, msg } = query else {
            return SystemResult::Err(SystemError::Unknown {});
        };
        if contract_addr != PROVIDER {
            return SystemResult::Err(SystemError::NoSuchContract {
                addr: contract_addr.clone(),
            });
        }
        let answer = match from_json(msg).unwrap() {
            QueryMsg::Config {} => to_json_binary(&ConfigResponse {
                owner: Addr::unchecked(&self.owner),
                pending_owner: None,
            }),
            QueryMsg::Address { key } => match self.addresses.iter().find(|(k, _)| *k == key) {
                Some((_, address)) => to_json_binary(&Addr::unchecked(address)),
                None => return SystemResult::Ok(ContractResult::Err("address not set".into())),
            },
            QueryMsg::HasRole { role, address } => {
                to_json_binary(&self.roles.iter().any(|(r, a)| *r == role && *a == address))
            }
            QueryMsg::Addresses {} => unimplemented!("not used by unit tests"),
        };
        SystemResult::Ok(ContractResult::Ok(answer.unwrap()))
    }
}
