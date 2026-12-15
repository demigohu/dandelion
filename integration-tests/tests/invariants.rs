//! Random action sequences across lenders, borrowers, prices, time, liquidations and flash
//! loans, checking the pool invariants below after every step. Failed actions are fine
//! (most random ones are refused); a broken invariant is not.

use cosmwasm_std::{to_json_binary, Decimal256, Uint128};
use cw20::Cw20ExecuteMsg;
use dandelion_types::market::{self as mk, FlashLoanRequest};
use flash_loan_example::Behavior;
use integration_tests::*;
use proptest::prelude::*;

const USERS: [&str; 3] = [LENDER, BLOOM, SPROUT];

#[derive(Debug, Clone)]
enum Action {
    SupplyUsd(usize, u128),
    SupplyMec(usize, u128),
    Borrow(usize, u128),
    Repay(usize, u128),
    WithdrawUsd(usize, Option<u128>),
    WithdrawMec(usize, Option<u128>),
    Advance(u64),
    MecPrice(u64),
    Liquidate(usize, u128),
    Flash(u128),
}

fn action() -> impl Strategy<Value = Action> {
    let who = 0..USERS.len();
    // Weighted toward borrowing, price drops and liquidations: the paths where money is at risk.
    prop_oneof![
        1 => (who.clone(), 1..2_000u128).prop_map(|(w, a)| Action::SupplyUsd(w, a * USD)),
        1 => (who.clone(), 1..20_000u128).prop_map(|(w, a)| Action::SupplyMec(w, a * MEC)),
        3 => (who.clone(), 1..300u128).prop_map(|(w, a)| Action::Borrow(w, a * USD)),
        2 => (who.clone(), 1..400u128).prop_map(|(w, a)| Action::Repay(w, a * USD)),
        1 => (who.clone(), proptest::option::of(1..2_000u128))
            .prop_map(|(w, a)| Action::WithdrawUsd(w, a.map(|a| a * USD))),
        1 => (who.clone(), proptest::option::of(1..20_000u128))
            .prop_map(|(w, a)| Action::WithdrawMec(w, a.map(|a| a * MEC))),
        1 => (1..30 * DAY).prop_map(Action::Advance),
        // MEC in tenths of a cent: half the moves are crashes below the ~$0.025 liquidation line.
        2 => (5..30u64).prop_map(Action::MecPrice),
        2 => (30..200u64).prop_map(Action::MecPrice),
        3 => (1..3usize, 1..400u128).prop_map(|(w, a)| Action::Liquidate(w, a * USD)),
        1 => (1..5_000u128).prop_map(|a| Action::Flash(a * USD)),
    ]
}

fn run(s: &mut Suite, action: &Action) -> bool {
    let usd = s.usd.clone();
    let res = match *action {
        Action::SupplyUsd(w, a) => s.supply_token(USERS[w], &usd, a),
        Action::SupplyMec(w, a) => s.supply_mec(USERS[w], a),
        Action::Borrow(w, a) => s.borrow(USERS[w], s.usd_asset(), a),
        Action::Repay(w, a) => s.repay_token(USERS[w], &usd, a),
        Action::WithdrawUsd(w, a) => s.withdraw(USERS[w], s.usd_asset(), a),
        Action::WithdrawMec(w, a) => s.withdraw(USERS[w], mec(), a),
        Action::Advance(secs) => {
            s.advance(secs);
            s.refresh_prices();
            return true;
        }
        Action::MecPrice(tenth_cents) => {
            s.force_price(mec(), &format!("{}", tenth_cents as f64 / 1000.0));
            return true;
        }
        Action::Liquidate(w, a) => s.liquidate_token(LENDER, &usd, a, USERS[w], mec(), false),
        Action::Flash(a) => {
            let msg = mk::ExecuteMsg::FlashLoan {
                loans: vec![FlashLoanRequest {
                    asset: s.usd_asset(),
                    amount: Uint128::new(a),
                }],
                receiver: s.receiver.to_string(),
                msg: to_json_binary(&Behavior::Repay {}).unwrap(),
            };
            s.market_exec(NOBODY, &msg, &[])
        }
    };
    res.is_ok()
}

fn actor(action: &Action) -> Option<usize> {
    match *action {
        Action::Borrow(w, _) | Action::WithdrawUsd(w, _) | Action::WithdrawMec(w, _) => Some(w),
        _ => None,
    }
}

struct Seen {
    liquidity_index: Decimal256,
    borrow_index: Decimal256,
    socialized: Uint128,
}

fn check(
    s: &Suite,
    action: &Action,
    ok: bool,
    before_capacity: Option<Decimal256>,
    seen: &mut Seen,
) {
    // I1: suppliers can never be owed more than cash + debt.
    s.assert_solvent();

    let usd_reserve = s.reserve(s.usd_asset());
    let st = &usd_reserve.state;
    // I2: the borrow index never falls; the supply index falls only when a loss is shared.
    assert!(
        st.borrow_index >= seen.borrow_index,
        "borrow index fell after {action:?}"
    );
    if st.total_deficit_socialized == seen.socialized {
        assert!(
            st.liquidity_index >= seen.liquidity_index,
            "supply index fell after {action:?}"
        );
    }
    *seen = Seen {
        liquidity_index: st.liquidity_index,
        borrow_index: st.borrow_index,
        socialized: st.total_deficit_socialized,
    };

    // I3: the market really holds at least the cash it books.
    assert!(Uint128::new(s.token_balance(&s.usd, s.market.as_str())) >= st.cash);
    let mec_reserve = s.reserve(mec());
    assert!(Uint128::new(s.mec_balance(s.market.as_str())) >= mec_reserve.state.cash);

    // I6: isolated debt stays under the ceiling.
    let ceiling = mec_reserve.config.params.debt_ceiling_usd.unwrap();
    assert!(mec_reserve.state.isolation_debt_usd <= ceiling);

    for user in USERS {
        let Some(v) = s.position(user).valuation else {
            continue;
        };
        // I5: each test identity has one address, so its identity debt equals its debt.
        assert_eq!(
            v.identity_debt_usd,
            Some(v.debt_usd),
            "{user} after {action:?}"
        );
    }

    // I4: a successful borrow never leaves debt above max-LTV capacity, and a successful
    // withdraw never cuts capacity below the debt. Withdrawing a non-collateral asset leaves
    // capacity unchanged, so it is allowed even while a price crash has the position underwater.
    if let Some(w) = actor(action).filter(|_| ok) {
        let v = s.position(USERS[w]).valuation.unwrap();
        let reduced = before_capacity.map_or(true, |c| v.withdraw_capacity_usd < c);
        let borrowed = matches!(action, Action::Borrow(..));
        if borrowed || reduced {
            assert!(
                v.debt_usd <= v.withdraw_capacity_usd,
                "{} over capacity after {action:?}",
                USERS[w]
            );
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 48, ..ProptestConfig::default() })]

    #[test]
    fn invariants_hold_for_any_sequence(actions in proptest::collection::vec(action(), 1..40)) {
        let mut s = Suite::new();
        let usd = s.usd.clone();
        // Seed liquidity and fees money for the flash-loan receiver.
        s.supply_token(LENDER, &usd, 20_000 * USD).unwrap();
        let fund = Cw20ExecuteMsg::Transfer {
            recipient: s.receiver.to_string(),
            amount: Uint128::new(1_000 * USD),
        };
        s.exec(LENDER, &usd, &fund).unwrap();
        // Borrowers start with collateral and debt, so liquidations are reachable early.
        for (user, debt) in [(BLOOM, 150 * USD), (SPROUT, 40 * USD)] {
            s.supply_mec(user, 10_000 * MEC).unwrap();
            s.borrow(user, s.usd_asset(), debt).unwrap();
        }
        let r = s.reserve(s.usd_asset());
        let mut seen = Seen {
            liquidity_index: r.state.liquidity_index,
            borrow_index: r.state.borrow_index,
            socialized: r.state.total_deficit_socialized,
        };
        for action in &actions {
            let before_capacity = actor(action)
                .and_then(|w| s.position(USERS[w]).valuation)
                .map(|v| v.withdraw_capacity_usd);
            let ok = run(&mut s, action);
            check(&s, action, ok, before_capacity, &mut seen);
        }
    }
}
