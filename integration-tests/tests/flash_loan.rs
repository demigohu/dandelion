//! Flash loans (ARCHITECTURE §7).

use cosmwasm_std::{to_json_binary, Uint128};
use cw20::Cw20ExecuteMsg;
use cw_multi_test::AppResponse;
use dandelion_types::asset::AssetInfo;
use dandelion_types::market::{self as mk, FlashLoanRequest};
use flash_loan_example::Behavior;
use integration_tests::*;
use market::error::ContractError;

fn funded() -> Suite {
    let mut s = Suite::new();
    let usd = s.usd.clone();
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();
    // The receiver needs its own tokens to pay the fee.
    let fund = Cw20ExecuteMsg::Transfer {
        recipient: s.receiver.to_string(),
        amount: Uint128::new(100 * USD),
    };
    s.exec(LENDER, &usd, &fund).unwrap();
    s
}

fn flash(
    s: &mut Suite,
    asset: AssetInfo,
    amount: u128,
    behavior: Behavior,
) -> anyhow::Result<AppResponse> {
    let msg = mk::ExecuteMsg::FlashLoan {
        loans: vec![FlashLoanRequest {
            asset,
            amount: Uint128::new(amount),
        }],
        receiver: s.receiver.to_string(),
        msg: to_json_binary(&behavior).unwrap(),
    };
    s.market_exec(NOBODY, &msg, &[])
}

#[test]
fn repaid_flash_loan_pays_lenders_and_treasury() {
    let mut s = funded();
    let (usd, asset, receiver) = (s.usd.clone(), s.usd_asset(), s.receiver.clone());
    flash(&mut s, asset.clone(), 5_000 * USD, Behavior::Repay {}).unwrap();

    // Fee 0.09% of 5,000 = 4.5 testUSD: 30% treasury, 70% lenders. No ME ID needed.
    assert_eq!(s.token_balance(&usd, receiver.as_str()), 95_500_000);
    let r = s.reserve(asset);
    assert_eq!(r.state.cash, Uint128::new(10_004_500_000));
    // 1.35 testUSD, less at most one unit: shares and balance both round down.
    let treasury = r.treasury_balance.u128();
    assert!((1_349_999..=1_350_000).contains(&treasury), "{treasury}");
    let lender = s.position(LENDER).reserves[0].supplied.u128();
    assert!(
        (10_003_149_999..=10_003_150_000).contains(&lender),
        "{lender}"
    );
    s.assert_solvent();
}

#[test]
fn unpaid_flash_loan_reverts_everything() {
    let mut s = funded();
    let (usd, asset, receiver) = (s.usd.clone(), s.usd_asset(), s.receiver.clone());
    let err = err_of(flash(
        &mut s,
        asset.clone(),
        5_000 * USD,
        Behavior::KeepFunds {},
    ));
    assert!(err.contains("was not repaid"), "{err}");
    assert_eq!(s.token_balance(&usd, receiver.as_str()), 100 * USD);
    assert_eq!(s.reserve(asset).state.cash, Uint128::new(10_000 * USD));
}

#[test]
fn market_is_locked_during_a_flash_loan() {
    let mut s = funded();
    let asset = s.usd_asset();
    let err = err_of(flash(&mut s, asset, 1_000 * USD, Behavior::Reenter {}));
    assert_eq!(err, ContractError::FlashLoanInProgress {}.to_string());
}

#[test]
fn flash_loans_respect_reserve_settings_and_callers() {
    let mut s = funded();
    let asset = s.usd_asset();
    s.supply_mec(LENDER, 1_000 * MEC).unwrap();
    assert!(err_of(flash(&mut s, mec(), MEC, Behavior::Repay {})).contains("flash loans disabled"));
    let too_much = flash(&mut s, asset.clone(), 20_000 * USD, Behavior::Repay {});
    assert!(err_of(too_much).contains("not enough liquidity"));

    let to_market = mk::ExecuteMsg::FlashLoan {
        loans: vec![FlashLoanRequest {
            asset,
            amount: Uint128::new(USD),
        }],
        receiver: s.market.to_string(),
        msg: to_json_binary(&Behavior::Repay {}).unwrap(),
    };
    assert!(err_of(s.market_exec(NOBODY, &to_market, &[])).contains("cannot be the receiver"));
    let finalize = mk::ExecuteMsg::FlashLoanFinalize {};
    assert_eq!(
        err_of(s.market_exec(NOBODY, &finalize, &[])),
        ContractError::Unauthorized {}.to_string()
    );
}
