# Dandelion design system

Extracted from the reference site sondertattoolondon.com (inspected with Playwright, values read from computed styles on 2026-12-12) and adapted to Dandelion. We take its language: type, colour logic, composition and motion. We do not copy its brand, illustrations, copy or layout one to one.

App screens follow Aave's information layout (section 8), which is pending screenshots in `docs/ref/aave/`.

## 1. Direction

- **Product.** A lending pool on ME Hub where your ME ID sets how much you can borrow.
- **Character.** Patient, crafted, a little ceremonial. Closer to a botanical print or a bank note than to a crypto dashboard.
- **World.** A pressed-flower herbarium: paper, ink, engraved line art, a dandelion clock.
- **Signature.** Engraved line-art dandelion ornaments that draw themselves, and the Roots meter (five seed segments).
- **Rule of richness.** Chrome stays quiet (paper, ink, hairlines). The colour and craft live in three places: the giant wordmark, the line-art ornaments, and the 3D flower at the liquidation moment.

## 2. What the reference does (observed)

| Area | Observed on Sonder |
|---|---|
| Fonts | Menobanner (display serif, 400/700, italic) + PP Neue Montreal (sans 400/600) |
| Display sizes | 180px uppercase, line-height 0.8, tracking -3%; 102px hero; 72px section statements, line-height 1, tracking -3% |
| Small type | 12px and 14px sans, 600, uppercase, normal tracking (nav, tags, eyebrows); body 14 to 18px sans 400 |
| Page | blush paper `#f7e4e8`, ink text `#203228` |
| Panels | inset full-width panels (about 10px from the viewport edge) with 16px radius, in forest `#355342` or rose `#9e5663`, white or pale text |
| Accent ramp | plum `#824953`, rose `#9e5663` `#bb6877` `#d87a8b` `#e095a2` |
| Neutrals | sage greys `#e6e9e7` `#d7ddd9` `#aebab3` |
| Radius | pill (1440px) for buttons and tags, 16px for panels and cards, 4 to 8px for small parts |
| Nav | split around a centred wordmark, 14px uppercase sans, hairline under the bar |
| Hero | the brand name set huge across the full width, over a faint engraved botanical illustration, a tiny eyebrow flanked by ornaments |
| CTA | one persistent action pinned bottom centre ("Book a Session"), forest fill, double frame (an inner 1px line inset 4px), small circles either side of the label |
| Sections | centred serif statements with floating photos around them; full-width list rows with huge serif names, tag pills left, avatar stack right, hairline between rows; testimonial cards like engraved paper with an inner frame and a numbered corner (No 05); a long manifesto paragraph in display serif ending in italic |
| Footer | dark forest gradient, big serif page links, bracket labels "( PAGES )", the wordmark filled with a pattern, live status line |
| Motion | Lenis smooth scroll; GSAP ScrollTrigger, SplitText line reveals, DrawSVG line art drawing in, an image trail that follows the cursor, a full-screen preloader with the wordmark |

## 3. Tokens for Dandelion

### Colour (light theme, the whole site)

| Token | Value | Use |
|---|---|---|
| `paper` | `#f6efe4` | page background (warm paper, not Sonder's pink; our world is a herbarium) |
| `paper-2` | `#efe6d7` | alternating section, inputs |
| `ink` | `#1f2e26` | primary text, lines |
| `ink-2` | `#4b5a51` | secondary text |
| `ink-3` | `#7b867f` | muted text, meta (keep 4.5:1 on paper) |
| `forest` | `#2f4a3b` | inset panels, primary button fill |
| `forest-deep` | `#1b2a22` | footer, the liquidation stage |
| `pollen` | `#c9962c` | the one accent: the Roots meter, key figure, selection |
| `seed` | `#fbf8f1` | text on forest |
| `hair` | `ink` at 12% | dividers, card borders |
| `good` / `caution` / `danger` | `#3f7d58` / `#b27a12` / `#b4473a` | health states only |

Do not use Sonder's blush and plum: they are its brand. The inset-panel logic and the single-accent discipline are what we take.

### Type

| Role | Family | Size / line-height / tracking | Weight |
|---|---|---|---|
| Wordmark and mega display | Playfair Display | clamp(64px, 14vw, 200px) / 0.85 / -0.03em, uppercase | 700 |
| Section statement | Playfair Display | 48 to 72px / 1.0 / -0.03em | 400, italic for the last phrase |
| Card titles, names | Playfair Display | 24 to 32px / 1.1 | 400 to 700 |
| Labels, nav, tags, eyebrows | Hanken Grotesk | 12 or 14px / 1.2, uppercase, normal tracking | 600 |
| Body | Hanken Grotesk | 16 to 18px / 1.5 | 400 |
| Figures in the app | IBM Plex Mono | 14 to 32px, tabular | 400 to 500 |

Eyebrows are allowed here because the reference relies on them, but at most one per section and always flanked by the ornament glyph, never with tracking.

### Shape and space

- Buttons and tags: pill. Panels and cards: 16px. Inputs and small parts: 8px.
- Inset panels sit 12px from the viewport edge, inner padding 48 to 96px.
- Section spacing 96 to 160px on desktop, 64px on phones. 4px grid.
- Hairlines `hair` 1px. No shadows except the testimonial-style cards (soft, neutral, `0 12px 32px rgb(31 46 38 / 0.10)`).

### Components

- **Primary action.** Forest pill with a double frame: an inner 1px `seed` line inset 4px, a 6px ring glyph on each side of the label, label in Playfair 20px. On desktop it is pinned bottom centre on the landing ("Open app").
- **Secondary action.** Transparent pill, 1px ink border, 14px uppercase sans label.
- **Tag.** Pill, `paper-2` fill, 12px uppercase sans 600.
- **Engraved card.** For tiers, testimonial-like facts and Roots: paper card, 16px radius, inner 1px frame inset 8px, a numbered corner in italic serif ("No 03") only where order matters, as on the roadmap.
- **List row.** Full width, hairline between rows, tags left, giant serif name centre, data right (used for markets on the landing and for tiers).

## 4. Motion

One curve: `cubic-bezier(0.22, 1, 0.36, 1)` (expo-out), 160ms for hover, 600 to 900ms for reveals.

| Pattern | Use in Dandelion | Notes |
|---|---|---|
| Smooth scroll (Lenis) | landing only | not on /app; respect reduced motion |
| Line reveals (SplitText-style) | section statements, hero wordmark | split by line, rise 100% with mask, 60ms stagger |
| Line art drawing in | dandelion ornaments as they enter | a mask reveal over the art (see section 6); plain CSS is enough |
| Preloader | wordmark on `forest`, 1.2s max, then lifts | skip on repeat visits and under reduced motion |
| Pinned CTA | "Open app" bottom centre | hides over the footer |
| Cursor trail | not used | the 3D seeds already answer the cursor in one place; two cursor toys compete |

Everything collapses to static under `prefers-reduced-motion`.

## 5. Landing structure

1. **Preloader.** Forest field, `DANDELION` wordmark small at the bottom, lifts away.
2. **Hero.** Split nav around the centred wordmark. Engraved line-art dandelion ornament behind, drawing in. Eyebrow "IDENTITY LENDING ON ME HUB" between ornament glyphs. The giant `DANDELION` wordmark across the full width. Pinned primary action.
3. **Statement panel** (forest inset panel). "Borrow against MEC. Your ME ID sets the limit", centred serif, italic last phrase, with two or three small framed images around it (flower renders, ME Pass card).
4. **Borrowing power.** The calculator as an engraved card: collateral, value, and what each tier can borrow.
5. **Tiers as list rows.** Seed, Sprout, Bloom, Puff in giant serif, tags left (KYC level), share of LTV right.
6. **Roots.** Engraved cards scattered on a column grid (the testimonial pattern), each one a Roots rule; the Roots meter fills as you scroll.
7. **The liquidation moment** (forest-deep inset panel). The 3D Meshy flower lives here only: the seed head blows away when the visitor presses "See a liquidation". Copy explains who pays, in order.
8. **Live pools.** List rows: asset name in serif, tags (Collateral only, Isolated), rates and size right.
9. **Roadmap.** Horizontal row of engraved cards.
10. **Footer.** Forest-deep, big serif links, bracket labels, the wordmark filled with the line-art pattern, a live status line ("ME Hub testnet, block 5,792,622").

## 6. Assets

Engraved line art generated with GPT image (sources in `/art/*.png`, kept out of git), converted on 2026-12-14 into `apps/web/public/art/`:

| File | Kind | Use |
|---|---|---|
| `hero.webp` | ink-only mask, 1672x941 | ornament behind the hero wordmark, at about 20% ink |
| `head-full.webp` | ink-only mask, 983x1130 | Roots, statement panel |
| `pattern.webp` | ink-only mask, 1254 tile | quiet texture |
| `pattern-forest.webp` | the same tile in forest `#2f4a3b` | fill for the footer wordmark (`background-clip: text`) |
| `head-bald.svg` | traced vector, `currentColor` | the liquidation moment |
| `seed.svg` | traced vector, `currentColor` | drifting seeds, small accents |
| `stem.svg` | traced vector, `currentColor` | tier list, roadmap |
| `glyph.svg` | traced vector, `currentColor`, strokes thickened before tracing | eyebrow ornament, one on each side (mirror the right one with `scaleX(-1)`) |

Rules:
- Render every asset as a CSS mask (`mask: url(...) center / contain no-repeat`) over a `background-color` from the tokens. An `<img>` ignores `currentColor`, so the SVGs would come out black.
- Fine-hair art stays raster: tracing it at any threshold either breaks the filaments or clumps them, and the SVG would weigh about 900KB.
- "Drawing in" is a mask reveal (a gradient mask sweeping across, or a radial one growing from the seed head), not a stroke animation, since traced art has filled outlines, not strokes.
- The pattern tile repeats seamlessly left to right but not top to bottom. Use `repeat-x` at a tile height larger than the element, as the footer wordmark does.
- The glyph is at least 16px tall (about 51px wide). Use ink on paper and pollen on forest panels; pollen on paper is too faint at that size.
- Existing: the Meshy GLBs and the two flower renders (re-render on a paper background if used on light panels).

## 7. Do not

- Copy Sonder's brand colours, wordmark, illustrations, copy or exact section layouts.
- Add a second accent colour. Pollen is the only one; health colours mean state only.
- Put the 3D scene in more than one place.
- Use a cursor image trail, gradients on text, glows, or emoji.

## 8. App (Aave-style layout)

Read from screenshots of app.aave.com in `docs/ref/aave/` (dashboard, markets, supply dialog). We take Aave's information layout, which lending users already know, and dress it in the tokens above. We do not copy Aave's visuals (dark chrome, purple accent, coin art).

### What Aave does (observed)

| Area | Observed |
|---|---|
| Top bar | logo, text tabs (Dashboard, Markets, Savings, More) with an underline on the active tab; right side: quiet pill buttons and the connected address pill, settings icon |
| Market header | full-width band under the bar: market name large with a version tag and a switcher, one-line description below; key figures right-aligned in a row (label small and muted above, figure large) |
| Dashboard | "Your Positions" title with a quiet "View transactions" button; a 2x2 grid of panels: Your Supplies / Your Borrows on top, Assets To Supply / Assets To Borrow below; each panel has a header row (title, filters, Hide/Show toggle) |
| Panel tables | uppercase 12px muted column headers with sort arrows; rows about 100px tall at 2x (about 50px), coin icon + symbol, balance, APY, a check for "can be collateral", row actions: one quiet button plus a "..." menu |
| Empty states | one muted line: "Nothing supplied yet", "Nothing borrowed yet" |
| Markets page | header figures (total deposits, total loans, market size, available, borrows); a promo strip; search field left, "In wallet" toggle and category select right; one wide table: asset (name + symbol on two lines), total supplied (units over USD), supply APY, total borrowed, borrow APY, instant borrow liquidity, a "Details" button |
| Value pairs | every amount shows token units on top and USD below in muted text |
| Supply dialog | title "Supply ETH" with a close icon; an amount box: big input left, asset right, USD value below, "Available to supply: 0" with a Max link; option cards with radio buttons (collateral mode, LTV, penalty, an "Active" tag); a dashed rule; a summary list (Supply APY, Collateralization, Network fee) with label left and value right; one full-width button whose label says what is missing ("Enter amount") |
| Status | "E-Mode Disabled" chip in the borrows panel header; tiny info icons next to labels that need explaining |

### Dandelion app layout

- **Top bar.** Wordmark (Playfair 24px) left, tabs Dashboard / Markets / Liquidations as 14px uppercase sans with a 2px ink underline on the active tab, then the network tag and the address as one button. Its menu holds the full address with Copy, the test-token faucet with its countdown, and Disconnect. A reload reconnects silently while the wallet still grants the site. Height 64px, paper background, hairline below.
- **Header band** (`paper-2`, full width). Left: "Dashboard" in Playfair 40px and one line under it ("Testnet pools on ME Hub. Test assets have no value"). Right: figures in a row: Net worth, Health factor (coloured by state), Borrow limit used, Your tier. Labels 12px uppercase muted, figures 28px Plex Mono.
- **Identity strip.** Directly under the header band: the ME ID card turned horizontal: tier name in Playfair, KYC level, the Roots meter, identity debt used out of the limit, and the next step. This is the one place where the app is visibly not Aave.
- **Dashboard grid.** Same 2x2 as Aave: Your supplies | Your borrows, then Assets to supply | Assets to borrow. Panels are paper cards, 16px radius, hairline border, header row 64px, table rows 56px.
  - Your supplies: asset, balance (units over USD), APY, collateral switch, Withdraw + "..." (Supply more).
  - Your borrows: asset, debt (units over USD), APY, Repay + "..." (Borrow more). Header chip shows isolation status ("Isolated: MEC") the way Aave shows E-Mode.
  - Assets to supply: asset, wallet balance, APY, can be collateral (check, or "Isolated" tag for MEC), Supply.
  - Assets to borrow: asset, available to you (min of borrow limit and pool cash, in units over USD), APY, Borrow; MEC row hidden; rows blocked for the user show the reason on hover and on a disabled button.
  - Empty states are single muted lines, as in Aave.
- **Markets tab.** Header figures: total supplied, total borrowed, treasury, bad debt written off. Search left, "In wallet" toggle right. One wide table: asset (symbol over name), total supplied (units over USD), supply APY, total borrowed, borrow APY, available liquidity, max LTV for your tier, Details. The oracle price and its age live on the details view, not in the table.
- **Liquidations tab.** Same table pattern: address, health (danger colour, floored to 2 decimals), debt, collateral, Liquidate.
- **Faucet** lives in the address menu: one row, "Claim test tokens" or the countdown.

### Dialogs (supply, withdraw, borrow, repay, liquidate)

- 480px wide, paper, 16px radius, title "Borrow testUSD" in Playfair 24px, close icon right.
- Amount box like Aave: input 32px Plex Mono left, asset symbol right, USD value below left, "Available: X" with Max right. The "available" figure is our `limit()` result and names what sets it.
- Blocked actions replace the amount box with a caution card stating the reason and the next step (our existing copy).
- A dashed rule, then the summary list: Health factor now → after, Borrow limit left now → after, APY, and for supply "Counts as collateral: yes/no".
- One full-width forest button. Its label states what is missing, like Aave: "Enter amount", "Amount above limit", "Borrow 120 testUSD". While the wallet is open: "Confirm in Meta Earth Wallet"; after broadcast: "Waiting for the block".

### App rules

- Light theme from section 3. Figures in IBM Plex Mono, tabular, right-aligned in tables.
- Every amount shows units over USD. Every rate shows a percentage with two decimals, or "<0.01%".
- No smooth scroll, no reveal animations, no 3D. Motion is limited to 160ms colour changes and the dialog fade.
- Column headers 12px uppercase muted sans with sort arrows only where sorting exists.
- The dev data toggle (`?data=worst|empty|one`) stays for break-ui checks.
