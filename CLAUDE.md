# Dandelion — working rules

Identity-powered lending on ME Hub. Product: `docs/PRD.md`. Design: `docs/ARCHITECTURE.md`. Hackathon notes: `docs/HACKATHON.md`.

## Every code change uses the ponytail skills

1. **Writing code: `ponytail` (full level).** Load it before writing or changing any code: contracts, packages, scripts, frontend, tests. The smallest change that fully solves the task.
2. **Before every commit: `ponytail-review`** on the diff. Fix every "Must fix" finding before committing. Fix "Should fix" findings or note why not in the commit message.
3. **At every milestone: `ponytail-audit`** on the repo. Milestones are the end of each build-order step in `docs/ARCHITECTURE.md` §13, before each testnet deployment, and before the hackathon submission. Fix "Must fix" findings before moving on.

## What ponytail must never cut here

These are requirements from `docs/ARCHITECTURE.md`, not optional extras:
- Validation at trust boundaries: message senders, MRC-20 `Receive` senders, config values, oracle prices, DID responses.
- The safety checks in §6 (borrow, repay, withdraw, liquidation, isolation, flash-loan lock) and the config rules in §5.4.
- Protocol-favoring rounding (§6.3) and checked math.
- Tests for every new branch of money, identity or access logic, and the invariants in §11.

## Commands

- Tests and lint (from the repo root): `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --all`.
- Check a contract builds for ME Hub: `RUSTFLAGS='-C link-arg=-s' cargo build --release --lib --target wasm32-unknown-unknown -p <crate>`, then `cosmwasm-check --available-capabilities iterator,staking,stargate,cosmwasm_1_1,cosmwasm_1_2,cosmwasm_1_3,cosmwasm_1_4 target/wasm32-unknown-unknown/release/<crate>.wasm`.
- Deployable builds come only from the Docker optimizer, output in `artifacts/`: `docker run --rm -v "$(pwd)":/code --mount type=volume,source=dandelion_cache,target=/target --mount type=volume,source=registry_cache,target=/usr/local/cargo/registry cosmwasm/optimizer:0.16.1`. Keep 0.16.1 (ME docs show `wasm/optimizer:0.17.0`, the same image renamed, with a newer Rust that is untested against wasmvm 1.4). Run `cosmwasm-check` on `artifacts/*.wasm` before any upload.
- The capability list above is ME Hub's real one: `app/keepers/keepers.go` uses wasmd v0.43's `AllCapabilities()`.
- Frontend lives in `apps/web`; read `apps/web/AGENTS.md` before any Next.js work.

## Contract rules

- Rust 1.80.0 is pinned in `rust-toolchain.toml`. `cosmwasm-std` 1.5 with only the `stargate` feature (ME Hub runs wasmvm 1.4.1). `cosmwasm-check` 1.4.x must pass for every contract.
- New dependencies: generate the lockfile with `CARGO_RESOLVER_INCOMPATIBLE_RUST_VERSIONS=fallback cargo +stable update` so every crate still builds on Rust 1.80.
- Messages and shared structs live in `packages/dandelion-types`; math lives in `packages/dandelion-math`. Do not duplicate them in contracts or in the frontend.
- Every contract sets its `cw2` version and implements `migrate`.
- Repay, supply and withdraw must never depend on the identity contract; identity callbacks are sent with `reply_on_error`.
