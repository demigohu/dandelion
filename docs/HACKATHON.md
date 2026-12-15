# Dandelion — HARBOR Hackathon notes

Working notes for the HARBOR Hackathon submission. The product itself is described in [`PRD.md`](./PRD.md).

| | |
|---|---|
| Event | HARBOR Hackathon (METAEARTH HACKATHON 2026) |
| Track | 1. On-chain Finance and Trading |
| Submission deadline | 2026-12-21 15:59 UTC |
| Work review | 2026-12-24 |
| Results and Demo Day | 2027-01-15 |

## Deliverables

| Requirement | Plan |
|---|---|
| Project description (target users, problem, core features, ME access) | Condensed from `PRD.md` §1–§6 |
| Code repository | This repo, with run instructions in the README |
| Demo video (3–5 min, English narration or subtitles) | Script below |
| Experience mode | Hosted frontend on testnet, plus local run instructions |
| Run records on ME Network | Contract addresses and tx hashes listed in the README |

All materials in English. Use the registered team name and the team leader's ME ID.

## Judging criteria

| Criterion | Weight | What we show |
|---|---|---|
| Technical implementation | 30 | Modular contracts, interest index math, health factor, liquidation, deficit accounting, flash loans, oracle safeguards, decimal normalization, test suites |
| ME application | 25 | On-chain ME ID read on every borrow (allowlisted on mainnet too), tier LTV per identity, Roots per identity, MEC as native collateral, deployed on ME Hub |
| Product value | 20 | MEC holders vs USDT holders; first money market on ME |
| Innovation | 15 | Identity-based borrowing terms inside an open, permissionless pool |
| User experience | 10 | Automatic tiers, faucet, plain language, health colors |

## Demo script (target 4 minutes)

1. **Problem** (30 s): explorer data; no lending market on ME.
2. **Identity** (45 s): connect the kycLevel 1 account → Sprout; the kycLevel 2 account → Bloom; a wallet with no ME ID → borrowing blocked, with the reason shown.
3. **Lend and borrow** (60 s): lender supplies testUSD; borrower supplies MEC and borrows testUSD; APYs move with utilization.
4. **Sybil resistance** (30 s): the borrower moves funds to a fresh wallet and tries again → no ME ID, borrowing blocked. A second ME ID needs a second verified person.
5. **Liquidation** (45 s): lower the MEC reference price → health bar turns red → liquidator bot liquidates → treasury fee and Roots reset visible.
   Borrow close to the limit against MEC first (health about 1.5). `npm run price -- MEC 0.05` drops health to about 0.75, `npm run liquidator -- --once` liquidates, and `npm run price -- MEC 0.10` restores the reference price. A price of 0.04 or lower leaves debt the collateral cannot cover, which shows the treasury paying the deficit.
6. **Roots → Puff** (20 s): shortened testnet durations show Roots reaching 5/5 and the Puff upgrade.
7. **Flash loan and architecture** (30 s): flash loan transaction on the explorer; contract diagram; roadmap.

## Test accounts (testnet)

| Account | Address | ME ID | kycLevel | Tier |
|---|---|---|---|---|
| Developer | `me13afzmvxxqqpfx003kz5zs3z6sg0vtcx86t2r8y` | 2612094168838 | 2 | Bloom |
| User Test 1 | `me1c7nv5293plg426wgd9dve4r2qs88j0a33s8cgu` | 2612091436785 | 2 | Bloom |
| User Test 2 | `me1g8p82v38fpfstpnahj077ph3r0lwca6hsnjn4a` | 2612090523797 | 1 | Sprout |

## To verify before submission
- MEC holder vs USDT holder counts on mainnet (dated screenshot).
- Deployed contracts on testnet show no other money market.
- Contract-creator gas share: proven on testnet (PRD §9). Optionally repeat with a Dandelion contract call for the demo.
