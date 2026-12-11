//! Liquidation and bad-debt handling (ARCHITECTURE §6.6, PRD §7.4, §7.6).

use cosmwasm_std::{Addr, Attribute, Decimal256, DepsMut, Env, Response, Uint128};
use dandelion_math::{amount_for_value, from_scaled, to_scaled, value_usd, Rounding};
use dandelion_types::asset::AssetInfo;
use dandelion_types::identity::ExecuteMsg as IdentityMsg;
use dandelion_types::market::ReserveStatus;

use crate::error::ContractError;
use crate::health::{counts_as_collateral, has_debt, health, isolated_collateral, load_position};
use crate::reserve::face_value;
use crate::state::{
    change_did_debt, load_reserve, load_user, save_user, ADDRESS_DID, PARAMS, RESERVES,
};
use crate::user::identity_callback;

#[allow(clippy::too_many_arguments)]
pub fn liquidate(
    deps: DepsMut,
    env: Env,
    debt_key: String,
    sent: Uint128,
    liquidator: Addr,
    user: Addr,
    collateral_asset: AssetInfo,
    receive_shares: bool,
) -> Result<Response, ContractError> {
    if sent.is_zero() {
        return Err(ContractError::ZeroAmount {});
    }
    let now = env.block.time.seconds();
    let params = PARAMS.load(deps.storage)?;
    let coll_key = collateral_asset.key();

    // Everything is priced once, before any state changes.
    let position = load_position(deps.as_ref(), &user, now)?;
    let h = health(deps.as_ref(), &user, now, &position)?;
    let hf = h
        .health_factor()?
        .ok_or(ContractError::NotLiquidatable {})?;
    if hf >= Decimal256::one() {
        return Err(ContractError::NotLiquidatable {});
    }
    let (debt_reserve, debt_entry) = position
        .iter()
        .find(|(r, e)| r.key() == debt_key && !e.debt_scaled.is_zero())
        .ok_or(ContractError::NoDebt {})?;
    let (coll_reserve, coll_entry) = position
        .iter()
        .find(|(r, e)| r.key() == coll_key && counts_as_collateral(r, e))
        .ok_or(ContractError::NotCollateral {
            asset: coll_key.clone(),
        })?;
    for r in [debt_reserve, coll_reserve] {
        if r.config.status == ReserveStatus::Paused {
            return Err(ContractError::ReservePaused { asset: r.key() });
        }
    }
    let (p_debt, d_debt) = (h.prices[&debt_key], debt_reserve.config.decimals);
    let (p_coll, d_coll) = (h.prices[&coll_key], coll_reserve.config.decimals);
    let one_plus_bonus = Decimal256::one() + coll_reserve.config.params.liquidation_bonus;

    let debt = debt_reserve.debt_of(debt_entry.debt_scaled)?;
    let two_dust = params
        .min_leftover_usd
        .checked_mul(Decimal256::from_ratio(2u8, 1u8))?;
    let full = hf < params.full_close_hf || h.debt_usd <= two_dust;
    let max_repay = if full {
        debt
    } else {
        from_scaled(debt, params.close_factor, Rounding::Down)?
    };
    let mut repay = sent.min(max_repay);
    let coll_balance = coll_reserve.supply_of(coll_entry.supply_scaled)?;
    let seize_value = value_usd(repay, p_debt, d_debt)?.checked_mul(one_plus_bonus)?;
    let mut seize = amount_for_value(seize_value, p_coll, d_coll, Rounding::Down)?;
    if seize > coll_balance {
        // Not enough collateral: take all of it and charge only what it is worth.
        seize = coll_balance;
        let worth = value_usd(seize, p_coll, d_coll)?.checked_div(one_plus_bonus)?;
        repay = amount_for_value(worth, p_debt, d_debt, Rounding::Up)?.min(debt);
    }
    if seize.is_zero() || repay.is_zero() {
        return Err(ContractError::AmountTooSmall {});
    }
    // Both sides left open must be worth liquidating later (ARCHITECTURE §6.6).
    let debt_left = value_usd(debt - repay, p_debt, d_debt)?;
    let coll_left = value_usd(coll_balance - seize, p_coll, d_coll)?;
    let both_open = !debt_left.is_zero() && !coll_left.is_zero();
    if both_open && (debt_left < params.min_leftover_usd || coll_left < params.min_leftover_usd) {
        return Err(ContractError::MustLiquidateFully {});
    }
    let base = to_scaled(seize, one_plus_bonus, Rounding::Up)?;
    let protocol_fee = from_scaled(
        seize - base.min(seize),
        params.liquidation_protocol_fee,
        Rounding::Down,
    )?;
    let to_liquidator = seize - protocol_fee;

    // Debt side.
    let did = ADDRESS_DID.load(deps.storage, &user)?;
    let iso_key = isolated_collateral(&position);
    let mut reserve = load_reserve(deps.storage, &debt_key)?;
    reserve.accrue(now)?;
    let mut entry = load_user(deps.storage, &user, &debt_key)?;
    let burn = if repay == debt {
        entry.debt_scaled
    } else {
        to_scaled(repay, reserve.state.borrow_index, Rounding::Down)?
    };
    entry.debt_scaled -= burn;
    reserve.state.total_debt_scaled = reserve.state.total_debt_scaled.saturating_sub(burn);
    reserve.state.cash = reserve.state.cash.checked_add(repay)?;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &debt_key, &reserve)?;
    save_user(deps.storage, &user, &debt_key, &entry)?;
    change_did_debt(deps.storage, &did, &debt_key, Uint128::zero(), burn)?;
    if reserve.config.params.borrowable_in_isolation {
        if let Some(iso) = &iso_key {
            reduce_isolation_debt(deps.storage, iso, face_value(repay, d_debt)?)?;
        }
    }

    // Collateral side (loaded again: it may be the same reserve as the debt).
    let mut reserve = load_reserve(deps.storage, &coll_key)?;
    reserve.accrue(now)?;
    let index = reserve.state.liquidity_index;
    let mut entry = load_user(deps.storage, &user, &coll_key)?;
    let burned = if seize == coll_balance {
        entry.supply_scaled
    } else {
        to_scaled(seize, index, Rounding::Up)?.min(entry.supply_scaled)
    };
    entry.supply_scaled -= burned;
    if entry.supply_scaled.is_zero() {
        entry.collateral = false;
    }
    save_user(deps.storage, &user, &coll_key, &entry)?;
    let fee_shares = to_scaled(protocol_fee, index, Rounding::Down)?;
    reserve.state.treasury_scaled = reserve.state.treasury_scaled.checked_add(fee_shares)?;
    let mut minted = fee_shares;
    let mut response = Response::new();
    if receive_shares {
        let shares = to_scaled(to_liquidator, index, Rounding::Down)?;
        let mut theirs = load_user(deps.storage, &liquidator, &coll_key)?;
        theirs.supply_scaled = theirs.supply_scaled.checked_add(shares)?;
        save_user(deps.storage, &liquidator, &coll_key, &theirs)?;
        minted = minted.checked_add(shares)?;
    } else {
        if to_liquidator > reserve.state.cash {
            return Err(ContractError::InsufficientLiquidity {});
        }
        reserve.state.cash -= to_liquidator;
        response = response.add_message(collateral_asset.transfer_msg(to_liquidator, &liquidator)?);
    }
    reserve.state.total_supply_scaled = reserve
        .state
        .total_supply_scaled
        .checked_sub(burned)?
        .checked_add(minted)?;
    reserve.update_rates()?;
    RESERVES.save(deps.storage, &coll_key, &reserve)?;

    // Collateral gone but debt left: that debt is bad and is cleared now, not left for later.
    let after = load_position(deps.as_ref(), &user, now)?;
    let mut deficit_attrs = vec![];
    if has_debt(&after) && !after.iter().any(|(r, e)| counts_as_collateral(r, e)) {
        deficit_attrs = clear_deficit(deps.storage, &user, &did, now, iso_key.as_deref())?;
    }

    let refund = sent - repay;
    if !refund.is_zero() {
        response = response.add_message(
            debt_reserve
                .config
                .asset
                .transfer_msg(refund, &liquidator)?,
        );
    }
    let callback = IdentityMsg::OnLiquidation { did: did.clone() };
    Ok(response
        .add_submessages(identity_callback(deps.as_ref(), &callback)?)
        .add_attribute("action", "liquidate")
        .add_attribute("user", user)
        .add_attribute("did", did)
        .add_attribute("liquidator", liquidator)
        .add_attribute("debt_asset", debt_key)
        .add_attribute("collateral_asset", coll_key)
        .add_attribute("repaid", repay)
        .add_attribute("seized", seize)
        .add_attribute("protocol_fee", protocol_fee)
        .add_attribute("health_factor", hf.to_string())
        .add_attributes(deficit_attrs))
}

fn reduce_isolation_debt(
    storage: &mut dyn cosmwasm_std::Storage,
    iso_key: &str,
    amount: Decimal256,
) -> Result<(), ContractError> {
    let mut iso = load_reserve(storage, iso_key)?;
    iso.state.isolation_debt_usd = iso.state.isolation_debt_usd.saturating_sub(amount);
    RESERVES.save(storage, iso_key, &iso)?;
    Ok(())
}

/// Writes off every remaining debt of `user`: the treasury's shares in that reserve pay first,
/// then lenders share the rest by a cut in the supply index (PRD §7.6).
fn clear_deficit(
    storage: &mut dyn cosmwasm_std::Storage,
    user: &Addr,
    did: &str,
    now: u64,
    iso_key: Option<&str>,
) -> Result<Vec<Attribute>, ContractError> {
    let debts: Vec<(String, Uint128)> = crate::state::USER_RESERVES
        .prefix(user)
        .range(storage, None, None, cosmwasm_std::Order::Ascending)
        .map(|item| item.map(|(key, e)| (key, e.debt_scaled)))
        .collect::<cosmwasm_std::StdResult<Vec<_>>>()?
        .into_iter()
        .filter(|(_, scaled)| !scaled.is_zero())
        .collect();
    let mut attrs = vec![];
    for (key, debt_scaled) in debts {
        let mut reserve = load_reserve(storage, &key)?;
        reserve.accrue(now)?;
        let deficit = reserve.debt_of(debt_scaled)?;
        let mut entry = load_user(storage, user, &key)?;
        entry.debt_scaled = Uint128::zero();
        save_user(storage, user, &key, &entry)?;
        change_did_debt(storage, did, &key, Uint128::zero(), debt_scaled)?;
        reserve.state.total_debt_scaled =
            reserve.state.total_debt_scaled.saturating_sub(debt_scaled);

        let s = &mut reserve.state;
        let burn = to_scaled(deficit, s.liquidity_index, Rounding::Up)?.min(s.treasury_scaled);
        let covered = from_scaled(burn, s.liquidity_index, Rounding::Down)?.min(deficit);
        s.treasury_scaled -= burn;
        s.total_supply_scaled = s.total_supply_scaled.checked_sub(burn)?;
        let shared = deficit - covered;
        if !shared.is_zero() && !s.total_supply_scaled.is_zero() {
            // Round the cut up by one unit so lenders are never left owed more than the pool holds.
            let cut = Decimal256::from_ratio(shared, s.total_supply_scaled) + Decimal256::raw(1);
            s.liquidity_index = s.liquidity_index.checked_sub(cut)?;
        }
        s.total_deficit_covered = s.total_deficit_covered.checked_add(covered)?;
        s.total_deficit_socialized = s.total_deficit_socialized.checked_add(shared)?;
        if reserve.config.params.borrowable_in_isolation {
            if let Some(iso) = iso_key {
                // Saved first: the isolated reserve may be loaded again below.
                RESERVES.save(storage, &key, &reserve)?;
                reduce_isolation_debt(storage, iso, face_value(deficit, reserve.config.decimals)?)?;
                reserve = load_reserve(storage, &key)?;
            }
        }
        reserve.update_rates()?;
        RESERVES.save(storage, &key, &reserve)?;
        attrs.extend([
            Attribute::new("deficit_asset", key),
            Attribute::new("deficit_covered", covered),
            Attribute::new("deficit_shared", shared),
        ]);
    }
    Ok(attrs)
}
