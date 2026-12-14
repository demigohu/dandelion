//! Market flows across the full deployment (ARCHITECTURE §6, §11).

use cosmwasm_std::{coins, Uint128};
use cw_multi_test::Executor;
use dandelion_types::address_provider::{self as ap, AddressKey};
use dandelion_types::market::{self as mk, ReserveStatus};
use dandelion_types::oracle as or;
use integration_tests::*;
use market::error::ContractError;

#[test]
fn lend_borrow_repay_withdraw_lifecycle() {
    let mut s = Suite::new();
    let usd = s.usd.clone();
    s.supply_token(LENDER, &usd, 1_000 * USD).unwrap();

    // 10,000 MEC at $0.10 = $1,000; MEC is isolated, so it becomes collateral on its own.
    s.supply_mec(BLOOM, 10_000 * MEC).unwrap();
    let p = s.position(BLOOM);
    assert!(p.reserves[0].collateral);
    s.borrow(BLOOM, s.usd_asset(), 150 * USD).unwrap();
    assert_eq!(s.token_balance(&usd, BLOOM), 1_150 * USD);

    s.advance(YEAR);
    s.refresh_prices();
    let r = s.reserve(s.usd_asset());
    assert!(r.total_borrowed > Uint128::new(150 * USD), "debt grows");
    assert!(r.total_supplied > Uint128::new(1_000 * USD), "lenders earn");
    assert!(
        !r.treasury_balance.is_zero(),
        "treasury earns its reserve factor"
    );
    s.assert_solvent();

    // Overpay: the change comes back, debt is zero, and the year-long cycle earns one Roots point.
    let before = s.token_balance(&usd, BLOOM);
    s.repay_token(BLOOM, &usd, 200 * USD).unwrap();
    let owed = Uint128::new(before - s.token_balance(&usd, BLOOM));
    assert_eq!(owed, r.total_borrowed);
    assert_eq!(s.roots("2").score, 1);

    s.withdraw(BLOOM, mec(), None).unwrap();
    assert!(s.position(BLOOM).reserves.is_empty());
    s.withdraw(LENDER, s.usd_asset(), None).unwrap();
    let treasury = s.reserve(s.usd_asset()).treasury_balance;
    let msg = mk::ExecuteMsg::TreasuryWithdraw {
        asset: s.usd_asset(),
        amount: treasury,
        recipient: TREASURY.to_string(),
    };
    assert_eq!(
        err_of(s.market_exec(LENDER, &msg, &[])),
        ContractError::Unauthorized {}.to_string()
    );
    s.market_exec(TREASURY, &msg, &[]).unwrap();

    let r = s.reserve(s.usd_asset());
    assert!(r.total_supplied.is_zero() && r.total_borrowed.is_zero());
    s.assert_solvent();
    assert!(
        s.token_balance(&usd, LENDER) > 1_000_000 * USD,
        "lender got interest"
    );
}

#[test]
fn borrowing_needs_an_active_me_id_and_respects_tier_limits() {
    let mut s = Suite::new();
    let usd = s.usd.clone();
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();

    s.supply_mec(NOBODY, 10_000 * MEC).unwrap();
    assert_eq!(
        err_of(s.borrow(NOBODY, s.usd_asset(), USD)),
        ContractError::NoMeId {}.to_string()
    );
    s.supply_mec(INACTIVE, 10_000 * MEC).unwrap();
    assert_eq!(
        err_of(s.borrow(INACTIVE, s.usd_asset(), USD)),
        ContractError::MeIdInactive {}.to_string()
    );

    // Sprout: $1,000 of MEC × 50% × 0.6 = $300. The tier sets the share of LTV; there is no
    // separate dollar cap per identity, so the whole $300 is available.
    s.supply_mec(SPROUT, 10_000 * MEC).unwrap();
    assert_eq!(
        err_of(s.borrow(SPROUT, s.usd_asset(), 301 * USD)),
        ContractError::BorrowCapacityExceeded {}.to_string()
    );
    s.borrow(SPROUT, s.usd_asset(), 300 * USD).unwrap();

    // Bloom with $100 of MEC: LTV is the tighter limit, $100 × 50% × 0.8 = $40.
    s.supply_mec(BLOOM, 1_000 * MEC).unwrap();
    assert_eq!(
        err_of(s.borrow(BLOOM, s.usd_asset(), 41 * USD)),
        ContractError::BorrowCapacityExceeded {}.to_string()
    );
    s.borrow(BLOOM, s.usd_asset(), 40 * USD).unwrap();
    let v = s.position(BLOOM).valuation.unwrap();
    assert_eq!(v.borrow_capacity_usd, dec("40"));
    assert_eq!(v.identity_debt_usd, dec("40"));
}

#[test]
fn isolated_collateral_stands_alone_and_has_a_debt_ceiling() {
    let mut s = Suite::new();
    let (usd, btc) = (s.usd.clone(), s.btc.clone());
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();
    s.supply_token(LENDER, &btc, 5 * BTC).unwrap();

    s.supply_mec(BLOOM, 10_000 * MEC).unwrap();
    // testBTC supplied next to isolated MEC earns interest but cannot be collateral.
    s.supply_token(BLOOM, &btc, BTC / 2).unwrap();
    let p = s.position(BLOOM);
    let btc_entry = p
        .reserves
        .iter()
        .find(|r| r.asset == s.btc_asset())
        .unwrap();
    assert!(!btc_entry.collateral);
    let enable = mk::ExecuteMsg::SetCollateral {
        asset: s.btc_asset(),
        enabled: true,
    };
    assert_eq!(
        err_of(s.market_exec(BLOOM, &enable, &[])),
        ContractError::IsolationConflict {}.to_string()
    );

    assert_eq!(
        err_of(s.borrow(BLOOM, s.btc_asset(), 1_000)),
        ContractError::NotBorrowableInIsolation {
            asset: s.btc_asset().key()
        }
        .to_string()
    );

    // Isolated debt is counted at face value and shrinks on repay.
    s.borrow(BLOOM, s.usd_asset(), 80 * USD).unwrap();
    assert_eq!(s.reserve(mec()).state.isolation_debt_usd, dec("80"));
    s.repay_token(BLOOM, &usd, 30 * USD).unwrap();
    assert_eq!(s.reserve(mec()).state.isolation_debt_usd, dec("50"));

    let low_ceiling = mk::ExecuteMsg::UpdateReserve {
        asset: mec(),
        params: mk::ReserveParams {
            debt_ceiling_usd: Some(dec("100")),
            ..mec_params()
        },
    };
    s.market_exec(OWNER, &low_ceiling, &[]).unwrap();
    assert_eq!(
        err_of(s.borrow(BLOOM, s.usd_asset(), 51 * USD)),
        ContractError::DebtCeilingExceeded {}.to_string()
    );
    s.borrow(BLOOM, s.usd_asset(), 50 * USD).unwrap();
}

#[test]
fn withdraw_is_bounded_by_max_ltv_and_needs_prices_only_with_debt() {
    let mut s = Suite::new();
    let usd = s.usd.clone();
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();
    s.supply_mec(BLOOM, 10_000 * MEC).unwrap();
    s.borrow(BLOOM, s.usd_asset(), 200 * USD).unwrap();

    // $200 debt needs $400 of MEC at 50% max LTV: leaving $300 fails, leaving $500 works.
    assert_eq!(
        err_of(s.withdraw(BLOOM, mec(), Some(7_000 * MEC))),
        ContractError::WithdrawCapacityExceeded {}.to_string()
    );
    s.withdraw(BLOOM, mec(), Some(5_000 * MEC)).unwrap();
    let disable = mk::ExecuteMsg::SetCollateral {
        asset: mec(),
        enabled: false,
    };
    assert_eq!(
        err_of(s.market_exec(BLOOM, &disable, &[])),
        ContractError::WithdrawCapacityExceeded {}.to_string()
    );

    // Oracle down: withdrawing with debt is blocked, but repaying is not (invariant I4b).
    let o = s.oracle.clone();
    s.exec(GUARD, &o, &or::ExecuteMsg::Pause { asset: mec() })
        .unwrap();
    assert!(err_of(s.withdraw(BLOOM, mec(), Some(MEC))).contains("price unavailable"));
    s.repay_token(BLOOM, &usd, 201 * USD).unwrap();
    // No debt left, so no price is needed to take everything out.
    s.withdraw(BLOOM, mec(), None).unwrap();
    assert_eq!(s.mec_balance(BLOOM), 1_000_000 * MEC);
}

#[test]
fn supplying_for_someone_else_never_switches_their_collateral() {
    let mut s = Suite::new();
    let btc = s.btc.clone();
    // A dust deposit pushed onto Bloom's position must not block MEC as isolated collateral.
    let hook = mk::ReceiveMsg::Supply {
        on_behalf_of: Some(BLOOM.to_string()),
    };
    s.send_token(LENDER, &btc, 1, &hook).unwrap();
    s.supply_mec(BLOOM, 10_000 * MEC).unwrap();
    let p = s.position(BLOOM);
    let collateral = |asset: &dandelion_types::asset::AssetInfo| {
        p.reserves
            .iter()
            .find(|r| &r.asset == asset)
            .unwrap()
            .collateral
    };
    assert!(!collateral(&s.btc_asset()));
    assert!(collateral(&mec()));
}

#[test]
fn repay_still_works_when_identity_callbacks_fail() {
    let mut s = Suite::new();
    let usd = s.usd.clone();
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();
    s.supply_mec(BLOOM, 10_000 * MEC).unwrap();
    s.borrow(BLOOM, s.usd_asset(), 100 * USD).unwrap();

    // Point the registry's market elsewhere: identity now rejects the market's callbacks.
    let p = s.provider.clone();
    let msg = ap::ExecuteMsg::SetAddress {
        key: AddressKey::Market,
        address: "elsewhere".to_string(),
    };
    s.exec(OWNER, &p, &msg).unwrap();
    let res = s.repay_token(BLOOM, &usd, 101 * USD).unwrap();
    let failed = res.events.iter().any(|e| {
        e.attributes
            .iter()
            .any(|a| a.key == "action" && a.value == "identity_callback_failed")
    });
    assert!(failed, "the failed callback is logged");
    assert!(s
        .position(BLOOM)
        .reserves
        .iter()
        .all(|r| r.borrowed.is_zero()));
}

#[test]
fn caps_statuses_prices_and_funds_are_enforced() {
    let mut s = Suite::new();
    let usd = s.usd.clone();
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();
    s.supply_mec(BLOOM, 10_000 * MEC).unwrap();

    let tight = mk::ExecuteMsg::UpdateReserve {
        asset: s.usd_asset(),
        params: mk::ReserveParams {
            supply_cap: Some(Uint128::new(10_500 * USD)),
            borrow_cap: Some(Uint128::new(100 * USD)),
            ..usd_params()
        },
    };
    assert_eq!(
        err_of(s.market_exec(BLOOM, &tight, &[])),
        ContractError::Unauthorized {}.to_string()
    );
    s.market_exec(OWNER, &tight, &[]).unwrap();
    assert_eq!(
        err_of(s.supply_token(LENDER, &usd, 501 * USD)),
        ContractError::SupplyCapExceeded {}.to_string()
    );
    assert_eq!(
        err_of(s.borrow(BLOOM, s.usd_asset(), 101 * USD)),
        ContractError::BorrowCapExceeded {}.to_string()
    );
    s.borrow(BLOOM, s.usd_asset(), 60 * USD).unwrap();

    // Frozen: no new supply, but repay works. The guard can freeze, not unfreeze.
    let usd_asset = s.usd_asset();
    let status = |status| mk::ExecuteMsg::SetReserveStatus {
        asset: usd_asset.clone(),
        status,
    };
    s.market_exec(GUARD, &status(ReserveStatus::Frozen), &[])
        .unwrap();
    assert!(err_of(s.supply_token(LENDER, &usd, USD)).contains("not active"));
    s.repay_token(BLOOM, &usd, 10 * USD).unwrap();
    assert_eq!(
        err_of(s.market_exec(GUARD, &status(ReserveStatus::Active), &[])),
        ContractError::Unauthorized {}.to_string()
    );
    s.market_exec(OWNER, &status(ReserveStatus::Active), &[])
        .unwrap();

    // A stale MEC price stops new borrowing (fail closed).
    s.advance(DAY + 1);
    assert!(err_of(s.borrow(BLOOM, s.usd_asset(), USD)).contains("price unavailable"));
    s.refresh_prices();
    s.borrow(BLOOM, s.usd_asset(), USD).unwrap();

    // Funds the market would not track are refused.
    let borrow = mk::ExecuteMsg::Borrow {
        asset: s.usd_asset(),
        amount: Uint128::new(USD),
        recipient: None,
    };
    assert!(
        err_of(s.market_exec(BLOOM, &borrow, &coins(1, "umec"))).contains("does not take funds")
    );
    let supply = mk::ExecuteMsg::Supply { on_behalf_of: None };
    assert!(err_of(s.market_exec(BLOOM, &supply, &[])).contains("exactly one coin"));
}

#[test]
fn only_listed_tokens_can_deposit_and_bad_reserve_params_are_rejected() {
    let mut s = Suite::new();
    // A token contract that is not a reserve cannot credit anything (threat T6).
    let usd_code = s.app.contract_data(&s.usd).unwrap().code_id;
    let fake = s
        .app
        .instantiate_contract(
            usd_code,
            cosmwasm_std::Addr::unchecked(OWNER),
            &cw20_base::msg::InstantiateMsg {
                name: "Fake USD".to_string(),
                symbol: "FAKE".to_string(),
                decimals: 6,
                initial_balances: vec![cw20::Cw20Coin {
                    address: BLOOM.to_string(),
                    amount: Uint128::new(USD),
                }],
                mint: None,
                marketing: None,
            },
            &[],
            "fake",
            None,
        )
        .unwrap();
    assert!(err_of(s.supply_token(BLOOM, &fake, USD)).contains("no reserve"));

    // Listing an MRC-20 with decimals that differ from the token's own is refused.
    let wrong_decimals = mk::ExecuteMsg::InitReserve {
        asset: dandelion_types::asset::AssetInfo::Cw20 {
            contract_addr: fake.clone(),
        },
        decimals: 8,
        params: usd_params(),
    };
    assert!(err_of(s.market_exec(OWNER, &wrong_decimals, &[])).contains("decimals do not match"));

    let bad = [
        mk::ReserveParams {
            max_ltv: dec("0.9"),
            ..usd_params()
        },
        mk::ReserveParams {
            liquidation_threshold: dec("0.95"),
            liquidation_bonus: dec("0.1"),
            ..usd_params()
        },
        mk::ReserveParams {
            reserve_factor: dec("1"),
            ..usd_params()
        },
    ];
    for params in bad {
        let msg = mk::ExecuteMsg::UpdateReserve {
            asset: s.usd_asset(),
            params,
        };
        assert!(err_of(s.market_exec(OWNER, &msg, &[])).contains("invalid params"));
    }
}
