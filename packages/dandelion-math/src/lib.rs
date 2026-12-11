//! Fixed-point math shared by the market and the frontend's previews.
//! Formulas follow docs/ARCHITECTURE.md §6. Every rounding choice favors the pool's solvency.

use cosmwasm_schema::cw_serde;
use cosmwasm_std::{Decimal256, StdError, StdResult, Uint128, Uint256};

pub const SECONDS_PER_YEAR: u64 = 31_536_000;

/// Borrow rate curve with a kink at `optimal_utilization` (ARCHITECTURE §6.1). Rates are per year.
#[cw_serde]
pub struct RateModel {
    pub base: Decimal256,
    pub slope1: Decimal256,
    pub slope2: Decimal256,
    pub optimal_utilization: Decimal256,
}

impl RateModel {
    pub fn validate(&self) -> StdResult<()> {
        if self.optimal_utilization.is_zero() || self.optimal_utilization >= Decimal256::one() {
            return Err(StdError::generic_err(
                "optimal_utilization must be between 0 and 1",
            ));
        }
        Ok(())
    }

    pub fn borrow_rate(&self, utilization: Decimal256) -> StdResult<Decimal256> {
        let opt = self.optimal_utilization;
        if utilization <= opt {
            let ramp = div(self.slope1.checked_mul(utilization)?, opt)?;
            return Ok(self.base.checked_add(ramp)?);
        }
        let excess = div(utilization - opt, Decimal256::one() - opt)?;
        Ok(self
            .base
            .checked_add(self.slope1)?
            .checked_add(self.slope2.checked_mul(excess)?)?)
    }
}

/// Share of the reserve that is lent out: debt / (cash + debt). Zero for an empty reserve.
pub fn utilization(cash: Uint128, total_debt: Uint128) -> StdResult<Decimal256> {
    let total = cash.checked_add(total_debt)?;
    if total.is_zero() {
        return Ok(Decimal256::zero());
    }
    Ok(Decimal256::from_ratio(total_debt, total))
}

/// What lenders earn per year: the borrow rate on the lent-out share, minus the protocol's cut.
pub fn liquidity_rate(
    borrow_rate: Decimal256,
    utilization: Decimal256,
    reserve_factor: Decimal256,
) -> StdResult<Decimal256> {
    Ok(borrow_rate
        .checked_mul(utilization)?
        .checked_mul(Decimal256::one().checked_sub(reserve_factor)?)?)
}

#[cw_serde]
pub struct Accrued {
    pub liquidity_index: Decimal256,
    pub borrow_index: Decimal256,
    /// Supply shares to add to both the treasury and the reserve's total supply.
    pub treasury_shares: Uint128,
}

/// Brings a reserve's indexes up to date (ARCHITECTURE §6.2).
/// Interest is rounded down before it is shared out, so lenders and treasury can never be
/// credited more than borrowers owe: supply value ≤ cash + debt always holds.
pub fn accrue(
    liquidity_index: Decimal256,
    borrow_index: Decimal256,
    borrow_rate: Decimal256,
    elapsed: u64,
    total_debt_scaled: Uint128,
    total_supply_scaled: Uint128,
    reserve_factor: Decimal256,
) -> StdResult<Accrued> {
    let unchanged = Accrued {
        liquidity_index,
        borrow_index,
        treasury_shares: Uint128::zero(),
    };
    if elapsed == 0 || borrow_rate.is_zero() {
        return Ok(unchanged);
    }

    let growth = borrow_rate.checked_mul(Decimal256::from_ratio(elapsed, SECONDS_PER_YEAR))?;
    let new_borrow_index = borrow_index.checked_mul(Decimal256::one().checked_add(growth)?)?;
    if total_supply_scaled.is_zero() {
        // No lenders means no debt can exist; nothing to share out.
        return Ok(Accrued {
            borrow_index: new_borrow_index,
            ..unchanged
        });
    }

    let interest = mul_floor(total_debt_scaled, new_borrow_index - borrow_index)?;
    let protocol_part = mul_floor(interest, reserve_factor)?;
    let lender_part = interest - protocol_part;
    let new_liquidity_index =
        liquidity_index.checked_add(Decimal256::from_ratio(lender_part, total_supply_scaled))?;
    Ok(Accrued {
        liquidity_index: new_liquidity_index,
        borrow_index: new_borrow_index,
        treasury_shares: div_floor(protocol_part, new_liquidity_index)?,
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rounding {
    Down,
    Up,
}

/// Token amount → scaled amount (shares or scaled debt). See ARCHITECTURE §6.3 for which way
/// each action rounds.
pub fn to_scaled(amount: Uint128, index: Decimal256, rounding: Rounding) -> StdResult<Uint128> {
    match rounding {
        Rounding::Down => div_floor(amount, index),
        Rounding::Up => div_ceil(amount, index),
    }
}

/// Scaled amount → token amount.
pub fn from_scaled(scaled: Uint128, index: Decimal256, rounding: Rounding) -> StdResult<Uint128> {
    match rounding {
        Rounding::Down => mul_floor(scaled, index),
        Rounding::Up => mul_ceil(scaled, index),
    }
}

/// USD value of `amount` base units, given the USD price of one whole token.
pub fn value_usd(amount: Uint128, price: Decimal256, decimals: u8) -> StdResult<Decimal256> {
    let whole_tokens =
        Decimal256::checked_from_ratio(amount, Uint256::from(10u8).checked_pow(decimals.into())?)
            .map_err(|e| StdError::generic_err(e.to_string()))?;
    Ok(whole_tokens.checked_mul(price)?)
}

/// Base units of a token worth `value` USD, at `price` USD per whole token.
pub fn amount_for_value(
    value: Decimal256,
    price: Decimal256,
    decimals: u8,
    rounding: Rounding,
) -> StdResult<Uint128> {
    let whole_tokens = div(value, price)?;
    let scale = Uint256::from(10u8).checked_pow(decimals.into())?;
    match rounding {
        Rounding::Down => narrow(scale.checked_mul_floor(whole_tokens)),
        Rounding::Up => narrow(scale.checked_mul_ceil(whole_tokens)),
    }
}

fn div(a: Decimal256, b: Decimal256) -> StdResult<Decimal256> {
    a.checked_div(b)
        .map_err(|e| StdError::generic_err(e.to_string()))
}

fn mul_floor(x: Uint128, d: Decimal256) -> StdResult<Uint128> {
    narrow(Uint256::from(x).checked_mul_floor(d))
}

fn mul_ceil(x: Uint128, d: Decimal256) -> StdResult<Uint128> {
    narrow(Uint256::from(x).checked_mul_ceil(d))
}

fn div_floor(x: Uint128, d: Decimal256) -> StdResult<Uint128> {
    narrow(Uint256::from(x).checked_div_floor(d))
}

fn div_ceil(x: Uint128, d: Decimal256) -> StdResult<Uint128> {
    narrow(Uint256::from(x).checked_div_ceil(d))
}

fn narrow<E: ToString>(result: Result<Uint256, E>) -> StdResult<Uint128> {
    let wide = result.map_err(|e| StdError::generic_err(e.to_string()))?;
    Ok(Uint128::try_from(wide)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::str::FromStr;

    fn dec(s: &str) -> Decimal256 {
        Decimal256::from_str(s).unwrap()
    }

    fn test_usd_model() -> RateModel {
        // testUSD launch values (ARCHITECTURE §9).
        RateModel {
            base: Decimal256::zero(),
            slope1: dec("0.04"),
            slope2: dec("0.6"),
            optimal_utilization: dec("0.9"),
        }
    }

    #[test]
    fn rate_curve_bends_at_the_kink() {
        let m = test_usd_model();
        assert_eq!(m.borrow_rate(dec("0")).unwrap(), dec("0"));
        assert_eq!(m.borrow_rate(dec("0.45")).unwrap(), dec("0.02"));
        assert_eq!(m.borrow_rate(dec("0.9")).unwrap(), dec("0.04"));
        // Halfway past the kink: 4% + 60% × 0.5
        assert_eq!(m.borrow_rate(dec("0.95")).unwrap(), dec("0.34"));
        assert_eq!(m.borrow_rate(dec("1")).unwrap(), dec("0.64"));
    }

    #[test]
    fn rate_model_rejects_a_kink_at_the_ends() {
        for opt in ["0", "1", "1.5"] {
            let m = RateModel {
                optimal_utilization: dec(opt),
                ..test_usd_model()
            };
            assert!(m.validate().is_err(), "optimal_utilization {opt} accepted");
        }
        assert!(test_usd_model().validate().is_ok());
    }

    #[test]
    fn utilization_and_lender_rate() {
        assert_eq!(
            utilization(Uint128::zero(), Uint128::zero()).unwrap(),
            dec("0")
        );
        let u = utilization(Uint128::new(250), Uint128::new(750)).unwrap();
        assert_eq!(u, dec("0.75"));
        // 8% borrow rate, 75% lent out, 10% to the protocol → 5.4% for lenders.
        assert_eq!(
            liquidity_rate(dec("0.08"), u, dec("0.1")).unwrap(),
            dec("0.054")
        );
    }

    #[test]
    fn one_year_of_interest_is_split_between_lenders_and_treasury() {
        // 1,000 supplied, all of it borrowed, 10% a year, 10% reserve factor.
        let a = accrue(
            Decimal256::one(),
            Decimal256::one(),
            dec("0.1"),
            SECONDS_PER_YEAR,
            Uint128::new(1_000),
            Uint128::new(1_000),
            dec("0.1"),
        )
        .unwrap();
        assert_eq!(a.borrow_index, dec("1.1"));
        assert_eq!(a.liquidity_index, dec("1.09"));
        // 10 tokens of protocol interest at index 1.09 → 9 shares (rounded down).
        assert_eq!(a.treasury_shares, Uint128::new(9));

        // Invariant I1: what lenders and treasury can withdraw never exceeds cash + debt.
        let supply_value =
            from_scaled(Uint128::new(1_009), a.liquidity_index, Rounding::Down).unwrap();
        let debt_value = from_scaled(Uint128::new(1_000), a.borrow_index, Rounding::Up).unwrap();
        assert!(supply_value <= debt_value);
        assert!(
            debt_value - supply_value <= Uint128::new(1),
            "dust grew too large"
        );
    }

    #[test]
    fn accrue_is_a_no_op_without_time_rate_or_lenders() {
        let one = Decimal256::one();
        let noop = Accrued {
            liquidity_index: one,
            borrow_index: one,
            treasury_shares: Uint128::zero(),
        };
        let n = Uint128::new(100);
        assert_eq!(
            accrue(one, one, dec("0.1"), 0, n, n, dec("0.1")).unwrap(),
            noop
        );
        assert_eq!(
            accrue(one, one, dec("0"), SECONDS_PER_YEAR, n, n, dec("0.1")).unwrap(),
            noop
        );
        let empty = accrue(
            one,
            one,
            dec("0.1"),
            SECONDS_PER_YEAR,
            n,
            Uint128::zero(),
            dec("0.1"),
        )
        .unwrap();
        assert_eq!(empty.liquidity_index, one);
        assert_eq!(empty.treasury_shares, Uint128::zero());
    }

    #[test]
    fn rounding_goes_the_requested_way() {
        let idx = dec("3");
        let ten = Uint128::new(10);
        assert_eq!(
            to_scaled(ten, idx, Rounding::Down).unwrap(),
            Uint128::new(3)
        );
        assert_eq!(to_scaled(ten, idx, Rounding::Up).unwrap(), Uint128::new(4));
        let three = Uint128::new(3);
        assert_eq!(
            from_scaled(three, dec("1.5"), Rounding::Down).unwrap(),
            Uint128::new(4)
        );
        assert_eq!(
            from_scaled(three, dec("1.5"), Rounding::Up).unwrap(),
            Uint128::new(5)
        );
    }

    #[test]
    fn supply_then_full_withdraw_never_pays_out_more() {
        // Shares minted round down and the payout rounds down, so a user cannot extract dust.
        for index in [
            "1",
            "1.000000000000000001",
            "1.3333",
            "2.718281828459045",
            "97.5",
        ] {
            for amount in [1u128, 2, 3, 7, 999, 1_000_001, 123_456_789_012] {
                let a = Uint128::new(amount);
                let shares = to_scaled(a, dec(index), Rounding::Down).unwrap();
                let out = from_scaled(shares, dec(index), Rounding::Down).unwrap();
                assert!(out <= a, "index {index}, amount {amount}: got {out} back");
            }
        }
    }

    #[test]
    fn borrow_then_full_repay_never_costs_less() {
        for index in [
            "1",
            "1.000000000000000001",
            "1.3333",
            "2.718281828459045",
            "97.5",
        ] {
            for amount in [1u128, 2, 3, 7, 999, 1_000_001, 123_456_789_012] {
                let a = Uint128::new(amount);
                let debt = to_scaled(a, dec(index), Rounding::Up).unwrap();
                let owed = from_scaled(debt, dec(index), Rounding::Up).unwrap();
                assert!(owed >= a, "index {index}, amount {amount}: owes {owed}");
            }
        }
    }

    #[test]
    fn value_is_normalized_by_decimals() {
        // 1 testUSD (6 decimals) at $1, and 1 MEC (8 decimals) at $0.10.
        assert_eq!(
            value_usd(Uint128::new(1_000_000), dec("1"), 6).unwrap(),
            dec("1")
        );
        assert_eq!(
            value_usd(Uint128::new(100_000_000), dec("0.1"), 8).unwrap(),
            dec("0.1")
        );
        assert_eq!(
            value_usd(Uint128::new(5), dec("90000"), 8).unwrap(),
            dec("0.0045")
        );
    }

    #[test]
    fn value_converts_back_to_amount_in_the_requested_direction() {
        // $3.30 of MEC at $0.033 = 100 MEC exactly.
        let exact = amount_for_value(dec("3.3"), dec("0.033"), 8, Rounding::Down).unwrap();
        assert_eq!(exact, Uint128::new(100 * 100_000_000));
        // $1 of BTC at $90,000 is 1111.11… satoshi.
        let down = amount_for_value(dec("1"), dec("90000"), 8, Rounding::Down).unwrap();
        let up = amount_for_value(dec("1"), dec("90000"), 8, Rounding::Up).unwrap();
        assert_eq!((down, up), (Uint128::new(1_111), Uint128::new(1_112)));
        assert!(amount_for_value(dec("1"), dec("0"), 8, Rounding::Down).is_err());
    }

    #[test]
    fn overflow_is_an_error_not_a_panic() {
        assert!(to_scaled(Uint128::MAX, dec("0.5"), Rounding::Down).is_err());
        assert!(utilization(Uint128::MAX, Uint128::one()).is_err());
    }
}
