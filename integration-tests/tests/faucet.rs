//! Testnet faucet (PRD §10).

use cosmwasm_std::{Addr, Uint128};
use cw20::Cw20ExecuteMsg;
use cw_multi_test::{ContractWrapper, Executor};
use dandelion_types::faucet::{Drop, ExecuteMsg, InstantiateMsg, QueryMsg};
use integration_tests::*;

#[test]
fn faucet_mints_once_per_cooldown_and_only_the_owner_tunes_it() {
    let mut s = Suite::new();
    let (usd, btc) = (s.usd.clone(), s.btc.clone());
    let code = s.app.store_code(Box::new(ContractWrapper::new(
        faucet::execute,
        faucet::instantiate,
        faucet::query,
    )));
    let msg = InstantiateMsg {
        address_provider: s.provider.to_string(),
        drops: vec![
            Drop {
                token: usd.to_string(),
                amount: Uint128::new(1_000 * USD),
            },
            Drop {
                token: btc.to_string(),
                amount: Uint128::new(BTC / 20),
            },
        ],
        cooldown: DAY,
    };
    let faucet = s
        .app
        .instantiate_contract(code, Addr::unchecked(OWNER), &msg, &[], "faucet", None)
        .unwrap();
    for token in [&usd, &btc] {
        let hand_over = Cw20ExecuteMsg::UpdateMinter {
            new_minter: Some(faucet.to_string()),
        };
        s.exec(OWNER, token, &hand_over).unwrap();
    }

    s.exec(NOBODY, &faucet, &ExecuteMsg::Claim {}).unwrap();
    assert_eq!(s.token_balance(&usd, NOBODY), 1_000 * USD);
    assert_eq!(s.token_balance(&btc, NOBODY), BTC / 20);
    assert!(err_of(s.exec(NOBODY, &faucet, &ExecuteMsg::Claim {})).contains("already claimed"));
    let next: u64 = s
        .app
        .wrap()
        .query_wasm_smart(
            &faucet,
            &QueryMsg::NextClaim {
                address: NOBODY.to_string(),
            },
        )
        .unwrap();
    assert_eq!(next, s.app.block_info().time.seconds() + DAY);

    s.advance(DAY);
    s.exec(NOBODY, &faucet, &ExecuteMsg::Claim {}).unwrap();
    assert_eq!(s.token_balance(&usd, NOBODY), 2_000 * USD);

    let update = ExecuteMsg::UpdateConfig {
        drops: None,
        cooldown: Some(1),
    };
    assert!(err_of(s.exec(NOBODY, &faucet, &update)).contains("unauthorized"));
    s.exec(OWNER, &faucet, &update).unwrap();
    // The faucet is now the only minter.
    let mint = Cw20ExecuteMsg::Mint {
        recipient: OWNER.to_string(),
        amount: Uint128::new(1),
    };
    assert!(s.exec(OWNER, &usd, &mint).is_err());
}
