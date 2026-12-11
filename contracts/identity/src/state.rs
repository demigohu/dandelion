use cw_storage_plus::{Item, Map};
use dandelion_types::identity::{Config, RootsState};

pub const CONFIG: Item<Config> = Item::new("config");
/// Keyed by ME ID (did), so reputation follows the person, not the address.
pub const ROOTS: Map<&str, RootsState> = Map::new("roots");
