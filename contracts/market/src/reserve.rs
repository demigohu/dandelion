//! Interest accrual and rates for one reserve (ARCHITECTURE §6.1–6.3).

use cosmwasm_std::{Attribute, Decimal256, StdResult, Uint128};
use dandelion_math::{accrue, from_scaled, liquidity_rate, utilization, Rounding};

use crate::state::Reserve;

impl Reserve {
    pub fn key(&self) -> String {
        self.config.asset.key()
    }

    /// Brings indexes up to `now` and credits the treasury's share of interest.
    pub fn accrue(&mut self, now: u64) -> StdResult<()> {
        let s = &mut self.state;
        let a = accrue(
            s.liquidity_index,
            s.borrow_index,
            s.borrow_rate,
            now.saturating_sub(s.last_update),
            s.total_debt_scaled,
            s.total_supply_scaled,
            self.config.params.reserve_factor,
        )?;
        s.liquidity_index = a.liquidity_index;
        s.borrow_index = a.borrow_index;
        s.treasury_scaled = s.treasury_scaled.checked_add(a.treasury_shares)?;
        s.total_supply_scaled = s.total_supply_scaled.checked_add(a.treasury_shares)?;
        s.last_update = now;
        Ok(())
    }

    /// Call after every change to cash or debt.
    pub fn update_rates(&mut self) -> StdResult<()> {
        let u = utilization(self.state.cash, self.total_debt()?)?;
        let params = &self.config.params;
        let borrow_rate = params.rate_model.borrow_rate(u)?;
        self.state.borrow_rate = borrow_rate;
        self.state.liquidity_rate = liquidity_rate(borrow_rate, u, params.reserve_factor)?;
        Ok(())
    }

    pub fn supply_of(&self, scaled: Uint128) -> StdResult<Uint128> {
        from_scaled(scaled, self.state.liquidity_index, Rounding::Down)
    }

    pub fn debt_of(&self, scaled: Uint128) -> StdResult<Uint128> {
        from_scaled(scaled, self.state.borrow_index, Rounding::Up)
    }

    pub fn total_supply(&self) -> StdResult<Uint128> {
        self.supply_of(self.state.total_supply_scaled)
    }

    pub fn total_debt(&self) -> StdResult<Uint128> {
        self.debt_of(self.state.total_debt_scaled)
    }

    pub fn is_isolated(&self) -> bool {
        self.config.params.debt_ceiling_usd.is_some()
    }

    pub fn is_collateral_asset(&self) -> bool {
        !self.config.params.max_ltv.is_zero()
    }

    /// Indexes after the action, so an indexer can rebuild history from events alone.
    pub fn attributes(&self) -> Vec<Attribute> {
        vec![
            Attribute::new("liquidity_index", self.state.liquidity_index.to_string()),
            Attribute::new("borrow_index", self.state.borrow_index.to_string()),
        ]
    }
}

/// A stablecoin amount counted at face value, for isolated debt (no oracle involved).
pub fn face_value(amount: Uint128, decimals: u8) -> StdResult<Decimal256> {
    dandelion_math::value_usd(amount, Decimal256::one(), decimals)
}
