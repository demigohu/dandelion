//! Liquidation, close factor, dust and bad debt.

use cosmwasm_std::Uint128;
use dandelion_types::oracle as or;
use integration_tests::*;
use market::error::ContractError;

/// Lender funds testUSD; Bloom borrows $200 against 10,000 MEC ($1,000).
fn borrowed() -> Suite {
    let mut s = Suite::new();
    let usd = s.usd.clone();
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();
    s.supply_mec(BLOOM, 10_000 * MEC).unwrap();
    s.borrow(BLOOM, s.usd_asset(), 200 * USD).unwrap();
    s
}

#[test]
fn partial_liquidation_pays_bonus_and_protocol_fee() {
    let mut s = borrowed();
    let usd = s.usd.clone();
    assert_eq!(
        err_of(s.liquidate_token(LENDER, &usd, 100 * USD, BLOOM, mec(), false)),
        ContractError::NotLiquidatable {}.to_string()
    );

    // MEC at $0.033: collateral $330 × 60% / $200 debt = health 0.99, so only half can be repaid.
    s.force_price(mec(), "0.033");
    let usd_before = s.token_balance(&usd, LENDER);
    let mec_before = s.mec_balance(LENDER);
    s.liquidate_token(LENDER, &usd, 150 * USD, BLOOM, mec(), false)
        .unwrap();

    assert_eq!(
        usd_before - s.token_balance(&usd, LENDER),
        100 * USD,
        "50 refunded"
    );
    // $100 × 1.1 bonus / $0.033 = 3,333.33333333 MEC seized; 10% of the bonus to the treasury.
    let seized: u128 = 333_333_333_333;
    let protocol_fee: u128 = 3_030_303_030;
    assert_eq!(s.mec_balance(LENDER) - mec_before, seized - protocol_fee);
    assert_eq!(
        s.reserve(mec()).treasury_balance,
        Uint128::new(protocol_fee)
    );

    let p = s.position(BLOOM);
    let debt = p
        .reserves
        .iter()
        .find(|r| r.asset == s.usd_asset())
        .unwrap()
        .borrowed;
    assert_eq!(debt, Uint128::new(100 * USD));
    assert!(p.valuation.unwrap().health_factor.unwrap() > dec("1"));
    let roots = s.roots("2");
    assert!(roots.ever_liquidated && roots.score == 0);
    s.assert_solvent();
}

#[test]
fn deep_underwater_positions_can_be_closed_in_full_or_for_shares() {
    let mut s = borrowed();
    let usd = s.usd.clone();
    // Health 0.9 is under the 0.95 full-close line.
    s.force_price(mec(), "0.03");
    s.liquidate_token(LENDER, &usd, 200 * USD, BLOOM, mec(), true)
        .unwrap();

    let bloom = s.position(BLOOM);
    assert!(bloom.reserves.iter().all(|r| r.borrowed.is_zero()));
    // The liquidator took the MEC as a supply position, not as collateral.
    let lender = s.position(LENDER);
    let shares = lender.reserves.iter().find(|r| r.asset == mec()).unwrap();
    assert!(!shares.collateral && !shares.supplied.is_zero());
    s.assert_solvent();
}

#[test]
fn leaving_dust_on_both_sides_is_refused() {
    let mut s = borrowed();
    let usd = s.usd.clone();
    s.force_price(mec(), "0.03");
    // Repaying all but $0.50 would leave an unliquidatable crumb of debt.
    assert_eq!(
        err_of(s.liquidate_token(LENDER, &usd, 199_500_000, BLOOM, mec(), false)),
        ContractError::MustLiquidateFully {}.to_string()
    );
}

#[test]
fn bad_debt_is_paid_by_the_treasury_first_then_shared_by_lenders() {
    let mut s = borrowed();
    let usd = s.usd.clone();
    // A year of interest gives the treasury some testUSD to cover losses with.
    s.advance(YEAR);
    s.refresh_prices();
    let treasury = s.reserve(s.usd_asset()).treasury_balance;
    assert!(!treasury.is_zero());
    let lender_before = s.position(LENDER).reserves[0].supplied;

    // MEC collapses to $0.001: $10 of collateral against ~$200 of debt.
    s.force_price(mec(), "0.001");
    let res = s
        .liquidate_token(LENDER, &usd, 300 * USD, BLOOM, mec(), false)
        .unwrap();
    assert!(res
        .events
        .iter()
        .any(|e| e.attributes.iter().any(|a| a.key == "deficit_shared")));

    let r = s.reserve(s.usd_asset());
    assert_eq!(
        r.state.total_deficit_covered, treasury,
        "treasury pays first, all of it"
    );
    assert!(r.treasury_balance.is_zero());
    assert!(!r.state.total_deficit_socialized.is_zero());
    assert!(
        s.position(BLOOM).reserves.is_empty(),
        "no debt is left behind"
    );
    assert!(
        s.position(LENDER).reserves[0].supplied < lender_before,
        "lenders share the rest"
    );
    assert_eq!(s.reserve(mec()).state.isolation_debt_usd, dec("0"));
    s.assert_solvent();
}

#[test]
fn another_address_of_the_same_me_id_cannot_block_a_liquidation() {
    let mut s = Suite::new();
    let (usd, btc) = (s.usd.clone(), s.btc.clone());
    s.supply_token(LENDER, &usd, 10_000 * USD).unwrap();
    s.supply_token(LENDER, &btc, 5 * BTC).unwrap();
    // Address one of ME ID "2" owes testBTC; address two borrows testUSD against MEC.
    s.supply_token(BLOOM, &usd, 1_000 * USD).unwrap();
    s.borrow(BLOOM, s.btc_asset(), BTC / 1_000).unwrap();
    s.supply_mec(BLOOM_ALT, 10_000 * MEC).unwrap();
    s.borrow(BLOOM_ALT, s.usd_asset(), 300 * USD).unwrap();

    // testBTC's price goes away. Address two needs no BTC price, so it still borrows and is
    // still valued; only the identity-wide figure is unknown.
    let o = s.oracle.clone();
    s.exec(
        GUARD,
        &o,
        &or::ExecuteMsg::Pause {
            asset: s.btc_asset(),
        },
    )
    .unwrap();
    s.borrow(BLOOM_ALT, s.usd_asset(), 10 * USD).unwrap();
    let v = s.position(BLOOM_ALT).valuation.unwrap();
    assert_eq!(v.identity_debt_usd, None);

    // MEC at $0.04: $400 × 60% / $310 = health 0.77, and the liquidation goes through.
    s.force_price(mec(), "0.04");
    s.liquidate_token(LENDER, &usd, 320 * USD, BLOOM_ALT, mec(), false)
        .unwrap();
    assert!(s
        .position(BLOOM_ALT)
        .reserves
        .iter()
        .all(|r| r.borrowed.is_zero()));
    s.assert_solvent();
}
