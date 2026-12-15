//! Full Dandelion deployment in cw-multi-test, with ME Hub's DID module mocked over Stargate.

use std::collections::HashMap;
use std::str::FromStr;

use anyhow::{bail, Result as AnyResult};
use cosmwasm_std::testing::{MockApi, MockStorage};
use cosmwasm_std::{
    coins, to_json_binary, Addr, Api, Binary, BlockInfo, Coin, Decimal256, Empty, Querier, Storage,
    Uint128,
};
use cw20::{BalanceResponse, Cw20Coin, Cw20ExecuteMsg, Cw20QueryMsg, MinterResponse};
use cw_multi_test::{
    App, AppBuilder, AppResponse, BankKeeper, ContractWrapper, DistributionKeeper, Executor,
    FailingModule, GovFailingModule, IbcFailingModule, StakeKeeper, Stargate, WasmKeeper,
};
use dandelion_math::RateModel;
use dandelion_types::address_provider::{self as ap, AddressKey, Role};
use dandelion_types::asset::AssetInfo;
use dandelion_types::identity::{self as id, RootsParams, Tier, TierParams, Tiers};
use dandelion_types::market::{
    self as mk, MarketParams, ReceiveMsg, ReserveParams, ReserveResponse, UserPositionResponse,
};
use dandelion_types::oracle::{self as or, PriceSource};

pub const OWNER: &str = "owner";
pub const GUARD: &str = "guard";
pub const FEEDER: &str = "feeder";
pub const TREASURY: &str = "treasury";
pub const LENDER: &str = "lender";
/// kycLevel 2, ME ID "2".
pub const BLOOM: &str = "bloom";
/// A second address of BLOOM's ME ID "2".
pub const BLOOM_ALT: &str = "bloom-alt";
/// kycLevel 1, ME ID "1".
pub const SPROUT: &str = "sprout";
/// ME ID "3", inactive.
pub const INACTIVE: &str = "inactive";
/// No ME ID.
pub const NOBODY: &str = "nobody";

/// Base units per whole token.
pub const MEC: u128 = 100_000_000;
pub const USD: u128 = 1_000_000;
pub const BTC: u128 = 100_000_000;
pub const DAY: u64 = 86_400;
pub const YEAR: u64 = 365 * DAY;

pub fn dec(s: &str) -> Decimal256 {
    Decimal256::from_str(s).unwrap()
}

/// Answers `/metaearth.did.Query/Did` like ME Hub v2.0.20 behind wasmd v0.43: proto-JSON on
/// success, the redacted `codespace: did, code: 111` for an address without an ME ID.
pub struct DidMock {
    records: HashMap<String, (&'static str, &'static str, &'static str)>,
}

impl Default for DidMock {
    fn default() -> Self {
        let records = HashMap::from([
            (
                BLOOM.to_string(),
                ("2", "DID_STATUS_ACTIVE", "KYC_LEVEL_TWO"),
            ),
            (
                BLOOM_ALT.to_string(),
                ("2", "DID_STATUS_ACTIVE", "KYC_LEVEL_TWO"),
            ),
            (
                SPROUT.to_string(),
                ("1", "DID_STATUS_ACTIVE", "KYC_LEVEL_ONE"),
            ),
            (
                INACTIVE.to_string(),
                ("3", "DID_STATUS_INACTIVE", "KYC_LEVEL_TWO"),
            ),
        ]);
        DidMock { records }
    }
}

impl Stargate for DidMock {
    fn query(
        &self,
        _api: &dyn Api,
        _storage: &dyn Storage,
        _querier: &dyn Querier,
        _block: &BlockInfo,
        path: String,
        data: Binary,
    ) -> AnyResult<Binary> {
        if path != identity::me_did::DID_QUERY_PATH {
            bail!("unexpected stargate query {path}");
        }
        // Request is protobuf: 0x0a, one length byte (addresses here are short), address.
        let address = String::from_utf8(data.as_slice()[2..].to_vec())?;
        let Some((did, status, level)) = self.records.get(&address) else {
            bail!("codespace: did, code: 111");
        };
        let json = format!(
            r#"{{"info":{{"did":"{did}","address":"{address}","pubkey":"","status":"{status}","regionId":"","kycLevel":"{level}","sub_account":""}}}}"#
        );
        Ok(Binary::from(json.into_bytes()))
    }
}

pub type DandelionApp = App<
    BankKeeper,
    MockApi,
    MockStorage,
    FailingModule<Empty, Empty, Empty>,
    WasmKeeper<Empty, Empty>,
    StakeKeeper,
    DistributionKeeper,
    IbcFailingModule,
    GovFailingModule,
    DidMock,
>;

pub struct Suite {
    pub app: DandelionApp,
    pub provider: Addr,
    pub oracle: Addr,
    pub identity: Addr,
    pub market: Addr,
    pub usd: Addr,
    pub btc: Addr,
    /// The reference flash-loan receiver.
    pub receiver: Addr,
}

pub fn mec() -> AssetInfo {
    AssetInfo::Native {
        denom: "umec".to_string(),
    }
}

/// Launch parameters, as in scripts/deploy.ts.
pub fn mec_params() -> ReserveParams {
    ReserveParams {
        borrow_enabled: false,
        flash_loan_enabled: false,
        max_ltv: dec("0.5"),
        liquidation_threshold: dec("0.6"),
        liquidation_bonus: dec("0.1"),
        reserve_factor: dec("0"),
        supply_cap: Some(Uint128::new(10_000_000 * MEC)),
        borrow_cap: None,
        debt_ceiling_usd: Some(dec("50000")),
        borrowable_in_isolation: false,
        rate_model: RateModel {
            base: dec("0"),
            slope1: dec("0.07"),
            slope2: dec("3"),
            optimal_utilization: dec("0.45"),
        },
    }
}

pub fn usd_params() -> ReserveParams {
    ReserveParams {
        borrow_enabled: true,
        flash_loan_enabled: true,
        max_ltv: dec("0.75"),
        liquidation_threshold: dec("0.82"),
        liquidation_bonus: dec("0.045"),
        reserve_factor: dec("0.1"),
        supply_cap: Some(Uint128::new(10_000_000 * USD)),
        borrow_cap: Some(Uint128::new(8_000_000 * USD)),
        debt_ceiling_usd: None,
        borrowable_in_isolation: true,
        rate_model: RateModel {
            base: dec("0"),
            slope1: dec("0.04"),
            slope2: dec("0.6"),
            optimal_utilization: dec("0.9"),
        },
    }
}

pub fn btc_params() -> ReserveParams {
    ReserveParams {
        borrow_enabled: true,
        flash_loan_enabled: true,
        max_ltv: dec("0.7"),
        liquidation_threshold: dec("0.78"),
        liquidation_bonus: dec("0.06"),
        reserve_factor: dec("0.2"),
        supply_cap: Some(Uint128::new(100 * BTC)),
        borrow_cap: Some(Uint128::new(50 * BTC)),
        debt_ceiling_usd: None,
        borrowable_in_isolation: false,
        rate_model: RateModel {
            base: dec("0"),
            slope1: dec("0.04"),
            slope2: dec("3"),
            optimal_utilization: dec("0.45"),
        },
    }
}

fn token(
    app: &mut DandelionApp,
    code: u64,
    symbol: &str,
    decimals: u8,
    balances: &[(&str, u128)],
) -> Addr {
    let msg = cw20_base::msg::InstantiateMsg {
        name: format!("Test {symbol}"),
        symbol: symbol.to_string(),
        decimals,
        initial_balances: balances
            .iter()
            .map(|(address, amount)| Cw20Coin {
                address: address.to_string(),
                amount: Uint128::new(*amount),
            })
            .collect(),
        mint: Some(MinterResponse {
            minter: OWNER.to_string(),
            cap: None,
        }),
        marketing: None,
    };
    app.instantiate_contract(code, Addr::unchecked(OWNER), &msg, &[], symbol, None)
        .unwrap()
}

impl Suite {
    pub fn new() -> Self {
        let mut app =
            AppBuilder::new()
                .with_stargate(DidMock::default())
                .build(|router, _api, storage| {
                    for user in [LENDER, BLOOM, BLOOM_ALT, SPROUT, INACTIVE, NOBODY] {
                        let funds = coins(1_000_000 * MEC, "umec");
                        router
                            .bank
                            .init_balance(storage, &Addr::unchecked(user), funds)
                            .unwrap();
                    }
                });
        let owner = Addr::unchecked(OWNER);

        let provider_code = app.store_code(Box::new(ContractWrapper::new(
            address_provider::contract::execute,
            address_provider::contract::instantiate,
            address_provider::contract::query,
        )));
        let oracle_code = app.store_code(Box::new(ContractWrapper::new(
            oracle::contract::execute,
            oracle::contract::instantiate,
            oracle::contract::query,
        )));
        let identity_code = app.store_code(Box::new(ContractWrapper::new(
            identity::contract::execute,
            identity::contract::instantiate,
            identity::contract::query,
        )));
        let market_code = app.store_code(Box::new(
            ContractWrapper::new(
                market::contract::execute,
                market::contract::instantiate,
                market::contract::query,
            )
            .with_reply(market::contract::reply),
        ));
        let receiver_code = app.store_code(Box::new(ContractWrapper::new(
            flash_loan_example::execute,
            flash_loan_example::instantiate,
            flash_loan_example::query,
        )));
        let cw20_code = app.store_code(Box::new(ContractWrapper::new(
            cw20_base::contract::execute,
            cw20_base::contract::instantiate,
            cw20_base::contract::query,
        )));

        let provider = app
            .instantiate_contract(
                provider_code,
                owner.clone(),
                &ap::InstantiateMsg {
                    owner: OWNER.to_string(),
                },
                &[],
                "provider",
                None,
            )
            .unwrap();
        let oracle = app
            .instantiate_contract(
                oracle_code,
                owner.clone(),
                &or::InstantiateMsg {
                    address_provider: provider.to_string(),
                },
                &[],
                "oracle",
                None,
            )
            .unwrap();
        let tier = |m: &str| TierParams {
            ltv_multiplier: dec(m),
        };
        let identity_msg = id::InstantiateMsg {
            address_provider: provider.to_string(),
            tiers: Tiers {
                sprout: tier("0.6"),
                bloom: tier("0.8"),
                puff: tier("1"),
            },
            level_map: [
                Tier::Seed,
                Tier::Sprout,
                Tier::Bloom,
                Tier::Bloom,
                Tier::Bloom,
                Tier::Bloom,
            ],
            roots: RootsParams {
                max_score: 5,
                min_cycle_duration: 7 * DAY,
                min_cycle_value_usd: dec("20"),
                liquidation_lockout: 30 * DAY,
            },
        };
        let identity = app
            .instantiate_contract(
                identity_code,
                owner.clone(),
                &identity_msg,
                &[],
                "identity",
                None,
            )
            .unwrap();
        let market_msg = mk::InstantiateMsg {
            address_provider: provider.to_string(),
            params: MarketParams {
                flash_loan_fee: dec("0.0009"),
                flash_loan_protocol_share: dec("0.3"),
                liquidation_protocol_fee: dec("0.1"),
                close_factor: dec("0.5"),
                full_close_hf: dec("0.95"),
                min_leftover_usd: dec("1"),
            },
        };
        let market = app
            .instantiate_contract(market_code, owner.clone(), &market_msg, &[], "market", None)
            .unwrap();
        let usd = token(
            &mut app,
            cw20_code,
            "testUSD",
            6,
            &[
                (LENDER, 1_000_000 * USD),
                (BLOOM, 1_000 * USD),
                (SPROUT, 1_000 * USD),
            ],
        );
        let btc = token(
            &mut app,
            cw20_code,
            "testBTC",
            8,
            &[(LENDER, 10 * BTC), (BLOOM, BTC)],
        );
        let receiver_msg = flash_loan_example::InstantiateMsg {
            market: market.to_string(),
        };
        let receiver = app
            .instantiate_contract(
                receiver_code,
                owner.clone(),
                &receiver_msg,
                &[],
                "receiver",
                None,
            )
            .unwrap();

        let mut suite = Suite {
            app,
            provider,
            oracle,
            identity,
            market,
            usd,
            btc,
            receiver,
        };
        let p = suite.provider.clone();
        for (key, address) in [
            (AddressKey::Oracle, suite.oracle.to_string()),
            (AddressKey::Identity, suite.identity.to_string()),
            (AddressKey::Market, suite.market.to_string()),
            (AddressKey::Treasury, TREASURY.to_string()),
        ] {
            suite
                .exec(OWNER, &p, &ap::ExecuteMsg::SetAddress { key, address })
                .unwrap();
        }
        for (role, address) in [(Role::RiskAdmin, OWNER), (Role::EmergencyAdmin, GUARD)] {
            let msg = ap::ExecuteMsg::GrantRole {
                role,
                address: address.to_string(),
            };
            suite.exec(OWNER, &p, &msg).unwrap();
        }

        let o = suite.oracle.clone();
        let feeders = or::ExecuteMsg::SetFeeders {
            add: vec![FEEDER.to_string()],
            remove: vec![],
        };
        suite.exec(OWNER, &o, &feeders).unwrap();
        let feed = |price: &str| PriceSource::Feed {
            price: dec(price),
            max_staleness: DAY,
            max_change: dec("0.2"),
        };
        let sources = [
            (mec(), feed("0.1")),
            (suite.usd_asset(), PriceSource::Fixed { price: dec("1") }),
            (suite.btc_asset(), feed("90000")),
        ];
        for (asset, source) in sources {
            suite
                .exec(OWNER, &o, &or::ExecuteMsg::SetSource { asset, source })
                .unwrap();
        }

        let reserves = [
            (mec(), 8, mec_params()),
            (suite.usd_asset(), 6, usd_params()),
            (suite.btc_asset(), 8, btc_params()),
        ];
        for (asset, decimals, params) in reserves {
            let msg = mk::ExecuteMsg::InitReserve {
                asset,
                decimals,
                params,
            };
            suite.market_exec(OWNER, &msg, &[]).unwrap();
        }
        suite
    }

    pub fn usd_asset(&self) -> AssetInfo {
        AssetInfo::Cw20 {
            contract_addr: self.usd.clone(),
        }
    }

    pub fn btc_asset(&self) -> AssetInfo {
        AssetInfo::Cw20 {
            contract_addr: self.btc.clone(),
        }
    }

    pub fn exec<T: serde::Serialize + std::fmt::Debug>(
        &mut self,
        sender: &str,
        contract: &Addr,
        msg: &T,
    ) -> AnyResult<AppResponse> {
        self.app
            .execute_contract(Addr::unchecked(sender), contract.clone(), msg, &[])
    }

    pub fn market_exec(
        &mut self,
        sender: &str,
        msg: &mk::ExecuteMsg,
        funds: &[Coin],
    ) -> AnyResult<AppResponse> {
        let market = self.market.clone();
        self.app
            .execute_contract(Addr::unchecked(sender), market, msg, funds)
    }

    /// MRC-20 path: `Send` the token to the market with a hook message.
    pub fn send_token(
        &mut self,
        sender: &str,
        token: &Addr,
        amount: u128,
        hook: &ReceiveMsg,
    ) -> AnyResult<AppResponse> {
        let msg = Cw20ExecuteMsg::Send {
            contract: self.market.to_string(),
            amount: Uint128::new(amount),
            msg: to_json_binary(hook).unwrap(),
        };
        let token = token.clone();
        self.exec(sender, &token, &msg)
    }

    pub fn supply_mec(&mut self, sender: &str, amount: u128) -> AnyResult<AppResponse> {
        let msg = mk::ExecuteMsg::Supply { on_behalf_of: None };
        self.market_exec(sender, &msg, &coins(amount, "umec"))
    }

    pub fn supply_token(
        &mut self,
        sender: &str,
        token: &Addr,
        amount: u128,
    ) -> AnyResult<AppResponse> {
        self.send_token(
            sender,
            token,
            amount,
            &ReceiveMsg::Supply { on_behalf_of: None },
        )
    }

    pub fn repay_token(
        &mut self,
        sender: &str,
        token: &Addr,
        amount: u128,
    ) -> AnyResult<AppResponse> {
        self.send_token(
            sender,
            token,
            amount,
            &ReceiveMsg::Repay { on_behalf_of: None },
        )
    }

    pub fn borrow(
        &mut self,
        sender: &str,
        asset: AssetInfo,
        amount: u128,
    ) -> AnyResult<AppResponse> {
        let msg = mk::ExecuteMsg::Borrow {
            asset,
            amount: Uint128::new(amount),
            recipient: None,
        };
        self.market_exec(sender, &msg, &[])
    }

    pub fn withdraw(
        &mut self,
        sender: &str,
        asset: AssetInfo,
        amount: Option<u128>,
    ) -> AnyResult<AppResponse> {
        let msg = mk::ExecuteMsg::Withdraw {
            asset,
            amount: amount.map(Uint128::new),
            recipient: None,
        };
        self.market_exec(sender, &msg, &[])
    }

    pub fn position(&self, user: &str) -> UserPositionResponse {
        let msg = mk::QueryMsg::UserPosition {
            address: user.to_string(),
        };
        self.app
            .wrap()
            .query_wasm_smart(&self.market, &msg)
            .unwrap()
    }

    pub fn reserve(&self, asset: AssetInfo) -> ReserveResponse {
        self.app
            .wrap()
            .query_wasm_smart(&self.market, &mk::QueryMsg::Reserve { asset })
            .unwrap()
    }

    pub fn roots(&self, did: &str) -> id::RootsState {
        let msg = id::QueryMsg::Roots {
            did: did.to_string(),
        };
        self.app
            .wrap()
            .query_wasm_smart(&self.identity, &msg)
            .unwrap()
    }

    pub fn token_balance(&self, token: &Addr, user: &str) -> u128 {
        let msg = Cw20QueryMsg::Balance {
            address: user.to_string(),
        };
        let res: BalanceResponse = self.app.wrap().query_wasm_smart(token, &msg).unwrap();
        res.balance.u128()
    }

    pub fn mec_balance(&self, user: &str) -> u128 {
        self.app
            .wrap()
            .query_balance(user, "umec")
            .unwrap()
            .amount
            .u128()
    }

    pub fn advance(&mut self, seconds: u64) {
        self.app.update_block(|b| {
            b.time = b.time.plus_seconds(seconds);
            b.height += seconds / 5;
        });
    }

    /// Risk admin moves a feed price by any amount (the demo's "MEC crashes" lever).
    pub fn force_price(&mut self, asset: AssetInfo, price: &str) {
        let o = self.oracle.clone();
        let msg = or::ExecuteMsg::ForcePrice {
            asset,
            price: dec(price),
        };
        self.exec(OWNER, &o, &msg).unwrap();
    }

    /// Liquidates `user` by sending `amount` of an MRC-20 debt asset.
    pub fn liquidate_token(
        &mut self,
        liquidator: &str,
        token: &Addr,
        amount: u128,
        user: &str,
        collateral_asset: AssetInfo,
        receive_shares: bool,
    ) -> AnyResult<AppResponse> {
        let hook = ReceiveMsg::Liquidate {
            user: user.to_string(),
            collateral_asset,
            receive_shares,
        };
        self.send_token(liquidator, token, amount, &hook)
    }

    /// Keeps the MEC feed fresh at its current price.
    pub fn refresh_prices(&mut self) {
        for asset in [mec(), self.btc_asset()] {
            let source: or::AssetPrice = self
                .app
                .wrap()
                .query_wasm_smart(
                    &self.oracle,
                    &or::QueryMsg::Source {
                        asset: asset.clone(),
                    },
                )
                .unwrap();
            let PriceSource::Feed { price, .. } = source.source else {
                continue;
            };
            let o = self.oracle.clone();
            self.exec(FEEDER, &o, &or::ExecuteMsg::SetPrice { asset, price })
                .unwrap();
        }
    }

    /// Invariant I1: what suppliers and the treasury can withdraw never exceeds cash + debt
    /// (strict). The gap is rounding dust the pool keeps, 1-2 units per interest update or flash
    /// loan, so it is only bounded loosely to catch a real leak.
    pub fn assert_solvent(&self) {
        for asset in [mec(), self.usd_asset(), self.btc_asset()] {
            let r = self.reserve(asset.clone());
            let backing = r.state.cash + r.total_borrowed;
            assert!(
                r.total_supplied <= backing,
                "{asset:?}: supplied {} > backing {backing}",
                r.total_supplied
            );
            assert!(
                backing - r.total_supplied <= Uint128::new(1_000),
                "{asset:?}: dust {}",
                backing - r.total_supplied
            );
        }
    }
}

impl Default for Suite {
    fn default() -> Self {
        Self::new()
    }
}

/// The error message at the bottom of a failed execution, to compare with a `ContractError`.
pub fn err_of(result: AnyResult<AppResponse>) -> String {
    result
        .expect_err("expected the call to fail")
        .root_cause()
        .to_string()
}
