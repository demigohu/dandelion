//! Flash loans (ARCHITECTURE §7). CosmWasm runs messages in order and reverts the whole
//! transaction if one fails, so lending, calling the receiver and checking repayment happen as
//! three messages of one transaction.

use cosmwasm_std::{
    to_json_binary, Addr, Binary, Decimal256, Deps, DepsMut, Env, Response, Uint128, WasmMsg,
};
use cw20::{BalanceResponse, Cw20QueryMsg};
use dandelion_math::{from_scaled, to_scaled, Rounding};
use dandelion_types::asset::AssetInfo;
use dandelion_types::market::{
    ExecuteMsg, FlashLoan, FlashLoanReceiverMsg, FlashLoanRequest, ReserveStatus,
};

use crate::error::ContractError;
use crate::state::{load_reserve, LockedLoan, FLASH_LOCK, PARAMS, RESERVES};

/// The market's real balance of `asset`, read from the bank or the token contract.
fn balance_of(deps: Deps, asset: &AssetInfo, holder: &Addr) -> Result<Uint128, ContractError> {
    Ok(match asset {
        AssetInfo::Native { denom } => deps.querier.query_balance(holder, denom)?.amount,
        AssetInfo::Cw20 { contract_addr } => {
            let msg = Cw20QueryMsg::Balance {
                address: holder.to_string(),
            };
            let res: BalanceResponse = deps.querier.query_wasm_smart(contract_addr, &msg)?;
            res.balance
        }
    })
}

fn invalid(reason: impl Into<String>) -> ContractError {
    ContractError::InvalidFlashLoan {
        reason: reason.into(),
    }
}

pub fn flash_loan(
    deps: DepsMut,
    env: Env,
    requests: Vec<FlashLoanRequest>,
    receiver: Addr,
    msg: Binary,
) -> Result<Response, ContractError> {
    let market = env.contract.address;
    if requests.is_empty() {
        return Err(invalid("no loans requested"));
    }
    if receiver == market {
        return Err(invalid("the market cannot be the receiver"));
    }
    let params = PARAMS.load(deps.storage)?;
    let mut locked: Vec<LockedLoan> = vec![];
    let mut loans = vec![];
    let mut response = Response::new();
    for request in requests {
        let key = request.asset.key();
        if locked.iter().any(|l| l.asset == request.asset) {
            return Err(invalid(format!("{key} requested twice")));
        }
        let reserve = load_reserve(deps.storage, &key)?;
        if reserve.config.status != ReserveStatus::Active {
            return Err(ContractError::ReserveNotActive { asset: key });
        }
        if !reserve.config.params.flash_loan_enabled {
            return Err(invalid(format!("{key} has flash loans disabled")));
        }
        if request.amount.is_zero() {
            return Err(ContractError::ZeroAmount {});
        }
        if request.amount > reserve.state.cash {
            return Err(ContractError::InsufficientLiquidity {});
        }
        let fee = from_scaled(request.amount, params.flash_loan_fee, Rounding::Up)?;
        locked.push(LockedLoan {
            asset: request.asset.clone(),
            balance_before: balance_of(deps.as_ref(), &request.asset, &market)?,
            fee,
        });
        response = response.add_message(request.asset.transfer_msg(request.amount, &receiver)?);
        loans.push(FlashLoan {
            asset: request.asset,
            amount: request.amount,
            fee,
        });
    }
    FLASH_LOCK.save(deps.storage, &locked)?;

    let call = WasmMsg::Execute {
        contract_addr: receiver.to_string(),
        msg: to_json_binary(&FlashLoanReceiverMsg::DandelionFlashLoan { loans, msg })?,
        funds: vec![],
    };
    let finalize = WasmMsg::Execute {
        contract_addr: market.to_string(),
        msg: to_json_binary(&ExecuteMsg::FlashLoanFinalize {})?,
        funds: vec![],
    };
    Ok(response
        .add_message(call)
        .add_message(finalize)
        .add_attribute("action", "flash_loan")
        .add_attribute("receiver", receiver))
}

/// Checks every loan came back with its fee, then shares the fee: lenders through the index,
/// the treasury as supply shares.
pub fn finalize(deps: DepsMut, env: Env, sender: Addr) -> Result<Response, ContractError> {
    if sender != env.contract.address {
        return Err(ContractError::Unauthorized {});
    }
    let locked = FLASH_LOCK
        .may_load(deps.storage)?
        .ok_or_else(|| invalid("no flash loan in progress"))?;
    FLASH_LOCK.remove(deps.storage);
    let params = PARAMS.load(deps.storage)?;
    let now = env.block.time.seconds();
    let mut response = Response::new().add_attribute("action", "flash_loan_finalize");
    for loan in locked {
        let key = loan.asset.key();
        let balance = balance_of(deps.as_ref(), &loan.asset, &env.contract.address)?;
        if balance < loan.balance_before.checked_add(loan.fee)? {
            return Err(ContractError::FlashLoanNotRepaid { asset: key });
        }
        let mut reserve = load_reserve(deps.storage, &key)?;
        reserve.accrue(now)?;
        let protocol = from_scaled(loan.fee, params.flash_loan_protocol_share, Rounding::Down)?;
        let s = &mut reserve.state;
        if !s.total_supply_scaled.is_zero() {
            let to_lenders = Decimal256::from_ratio(loan.fee - protocol, s.total_supply_scaled);
            s.liquidity_index = s.liquidity_index.checked_add(to_lenders)?;
        }
        let shares = to_scaled(protocol, s.liquidity_index, Rounding::Down)?;
        s.treasury_scaled = s.treasury_scaled.checked_add(shares)?;
        s.total_supply_scaled = s.total_supply_scaled.checked_add(shares)?;
        // Only the fee is new cash; anything sent beyond it stays untracked (threat T4).
        s.cash = s.cash.checked_add(loan.fee)?;
        reserve.update_rates()?;
        RESERVES.save(deps.storage, &key, &reserve)?;
        response = response
            .add_attribute("asset", key)
            .add_attribute("fee", loan.fee);
    }
    Ok(response)
}
