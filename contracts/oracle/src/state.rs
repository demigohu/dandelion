use cosmwasm_std::{Addr, Empty};
use cw_storage_plus::{Item, Map};
use dandelion_types::oracle::AssetPrice;

pub const ADDRESS_PROVIDER: Item<Addr> = Item::new("address_provider");
pub const FEEDERS: Map<&Addr, Empty> = Map::new("feeders");
/// Keyed by `AssetInfo::key()`.
pub const PRICES: Map<&str, AssetPrice> = Map::new("prices");
