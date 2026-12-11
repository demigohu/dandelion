use cosmwasm_std::{Addr, Empty};
use cw_storage_plus::{Item, Map};

pub const OWNER: Item<Addr> = Item::new("owner");
pub const PENDING_OWNER: Item<Addr> = Item::new("pending_owner");
pub const ADDRESSES: Map<&str, Addr> = Map::new("addresses");
pub const ROLES: Map<(&str, &Addr), Empty> = Map::new("roles");
