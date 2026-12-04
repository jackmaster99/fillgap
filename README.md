# FillGap

**What did your Solana swaps really cost?** Paste a wallet. FillGap reads its recent swaps from the Solana chain, prices each one against the market **arrival price** of that minute (GeckoTerminal / CoinGecko onchain candles), and totals the hidden cost in US$ and basis points: slippage, price impact, pool fee and the fee of the app or bot you used.

**Live:** https://jackmaster99.github.io/fillgap/ · PT by default, EN switch · read-only, no wallet connection, no key.

Built for the CoinGecko × Superteam **Long Tail** hackathon, *Trading & Financial Markets* track (built from 3 Dec 2026). Data by **CoinGecko API**.

![Report (PT)](docs/screenshots/01-report-pt.png)

## Why

Traders see the quote, not the fill. Aggregators, Telegram bots and trading terminals add fees and slippage that never show up as a line item. FillGap answers one question per swap: *at the market price the moment you traded, how much value did you give up?* The answer comes with its method, a range and a confidence level, so the numbers can be checked, not just believed.

## How it works

1. **Read the wallet (Solana RPC).** `getSignaturesForAddress` (last 25 tx in the app) and `getTransaction` (jsonParsed, v0). From the wallet's own pre/post token balances and lamports, FillGap computes exactly what left and what arrived.
   - SOL leg = change in native lamports + change in lamports held by the wallet's own token accounts (so wSOL wrapping/unwrapping and token-account rent net out) + network fee (if the wallet paid it) + Jito tips (detected as system transfers to the public Jito tip accounts).
   - Network fee and Jito tip are reported separately, not inside the swap price.
   - Anything that is not one asset out and one asset in (transfers, NFT, LP, 3+ assets) is **skipped and listed**, never estimated. Failed tx are skipped.
2. **Pick a reference pool per token (GeckoTerminal).** The most traded pool in 24h with ≥ US$100k liquidity, paired with SOL, USDC or USDT. SOL is pinned to the Orca SOL/USDC whirlpool, because the largest-"reserve" SOL pools include idle pools with inflated reserves.
3. **Arrival price.** The **open** of the 1-minute candle that contains the block time, i.e. the market price at the start of that minute, before your trade. (A mid or close would include your own fill and understate your cost.) No candle that minute → last close before it, flagged. No minute data → hourly candle, flagged low confidence. Nothing within 6 candles → **unpriced, left out of totals**.
4. **One frame: USDC.** USDC and USDT are valued at the US$1.00 peg. SOL = SOL/USDC pool price. A SOL-quoted token = its price in SOL × SOL/USDC at the same minute. This avoids mixing GeckoTerminal's smoothed USD series with pool prices (in our tests the two series differed by 0.1–0.6%, larger than many swap costs).
5. **Cost.** `cost = given × P_given − received × P_received` at arrival prices; `bps = cost / given value × 10,000`. Positive = you paid more than the market. The **minute range** is the cost if the market had been anywhere between both candles' low and high; if it crosses zero, the gap is within normal noise.
6. **Confidence.** *High* only with 1-minute candles that contain the tx, both pools ≥ US$150k and a calm minute (range ≤ 1%). Hourly candles, pools < US$50k or a range > 3% → *low*. In between → *medium*. **Headline totals add only medium- and high-confidence swaps**; low-confidence rows stay visible (struck through) and unpriced rows are listed with the reason. The high-confidence subtotal is shown next to it.

Every row links to the **Solscan** transaction and the **GeckoTerminal** pools used for its price.

## Hand check (demo wallet)

Demo wallet: [`9iiWVq2N5H481BrcZeJuDXfxJpKNBrw42CpgjqsZx6Ww`](https://solscan.io/account/9iiWVq2N5H481BrcZeJuDXfxJpKNBrw42CpgjqsZx6Ww), an active wallet trading BONK, JUP, MEW, PYTH, PENGU and others through an aggregator. The demo button shows a snapshot (`docs/data/demo.json`, generated 3 Dec 2026 21:06 UTC-3 by `npm run snapshot`, same code as the app: 16 swaps, all priced, hidden cost US$1.03 on US$627 = 16.4 bps; high-confidence subtotal 12 swaps, 24.9 bps) and offers a live re-run.

Three swaps were recomputed **independently** with `verify/manual_check.py` (plain Python, raw RPC `json` encoding, candles fetched by hand, no FillGap code). Results match the app to the cent:

| Swap (UTC, 3 Dec 2026) | Wallet balance change (raw RPC) | Arrival price (1-min candle open) | Gave | Got | Hidden cost |
|---|---|---|---|---|---|
| [tsKBRe3F…](https://solscan.io/tx/tsKBRe3FMphSXS52hxmwwuQYYYD462DCzjsnguQRQGa25PmmCXu3Roxk2L9uV5NC3dAQW4416KkP1d4TQijGWxe) 22:39:02 BONK → USDC | −23,900,573.61377 BONK, +49.991878 USDC | BONK 2.10829e-6 USDC ([Meteora Bonk/USDC](https://www.geckoterminal.com/solana/pools/31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777), candle 22:39) | $50.3893 | $49.9919 | **$0.397 · 78.88 bps** |
| [4SAbgowY…](https://solscan.io/tx/4SAbgowYwokzpX5MtJNDMj7DQVFKQHu78VrDYicHEoHxqFrNBq6AupyhokGKdk2Gzvq8nkwGVKvpzXaZxaNTzgEk) 21:43:46 USDC → BONK | −50 USDC, +23,996,587.46687 BONK | BONK 2.07409e-6 USDC (same pool, candle 21:43) | $50.0000 | $49.7710 | **$0.229 · 45.81 bps** |
| [5yJ7mYvS…](https://solscan.io/tx/5yJ7mYvSaGAHUShvxCgayZ6Ximq1cnEsq8d2Kp6B2357LBbtex33JAMoxLtb2tj4ffsFvaAyts2qxwCJ291ja2ov) 17:05:58 SOL → JUP | wSOL −0.664865253, native −0.000123183 (fee 0.000032316, Jito tip 0.000080867 added back) → SOL given 0.664875253; +202.517436 JUP | SOL 68.50617 USDC ([Orca SOL/USDC](https://www.geckoterminal.com/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE)); JUP 0.00327316 SOL ([Meteora JUP/SOL](https://www.geckoterminal.com/solana/pools/C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg)) → $0.224232 | $45.5481 | $45.4108 | **$0.137 · 30.13 bps** |

What the check also showed: three USDC → BONK buys in the same minute cost 44.7, 44.9 and 45.8 bps (consistent), and in the SOL → JUP case the user's trade was the only trade in that JUP/SOL minute. A mid-candle reference would have halved that cost to ~15 bps, which is why FillGap uses the arrival price (open).

These three swaps are also the unit-test fixtures (`tests/fixtures/*.json`, real mainnet transactions and real candles).

## Independent re-check (second wallet)

A second wallet (an automated JUP trader, `CiNxknJj…`) was re-computed with a separate Python script that does not import any FillGap code ([`verify/audit_check.py`](verify/audit_check.py), output in `verify/audit_check.out.json`). It reads raw RPC balances and CoinGecko Pro `/onchain` candles. Three swaps, same cost as the app to the second decimal:

| Swap | Direction | Re-computed | App |
|---|---|---|---|
| `2R3y4p6Y…` | 500 USDC → 2,103.66 JUP | 25.84 bps | 25.84 bps (high) |
| `dVqhC9Db…` | 500 USDC → 2,177.32 JUP | 7.58 bps | 7.58 bps (high) |
| `5SMHdPHR…` | 37,185 JUP → 8,667.27 USDC (sell) | −41.76 bps | −41.76 bps (medium, volatile candle) |

Honest caveat from the same check: the cost depends on which pool is the reference. Using the deepest JUP/USDC pool (Meteora, $200k) instead of JUP/SOL × SOL/USDC moves these three swaps by +33, +33 and −47 bps. That is the size of the "market price" uncertainty in a fast minute, and it is why single swaps carry a minute band and a confidence level, and why the average over many swaps is the number to read.

Edge cases checked against real transactions: Token-2022 (PYUSD, token program `Tokenz…`, 2,500 PYUSD matched GeckoTerminal's decoded trade exactly), a failed transaction (skipped as `failed_tx`), multi-hop/split routes (reported end to end from the wallet's balances, so they can differ from a single pool leg), SOL-native with fee and Jito tip, and tiny trades (fee and tip are shown separately, never mixed into the cost).

## How CoinGecko API is used

All market data comes from the keyless **GeckoTerminal API** (`api.geckoterminal.com/api/v2`, CoinGecko onchain data, CORS-enabled), called directly from the browser:

| Endpoint | Purpose |
|---|---|
| `GET /networks/solana/tokens/multi/{mints}` | symbols and names of every token in the wallet's swaps (one call for up to 30) |
| `GET /networks/solana/tokens/{mint}/pools?sort=h24_volume_usd_desc` | choose the reference pool (volume, liquidity, quote token) |
| `GET /networks/solana/pools/{pool}` | pinned SOL/USDC reference pool details |
| `GET /networks/solana/pools/{pool}/ohlcv/minute?currency=token&token={mint}&before_timestamp=…&limit=1000` | 1-minute candles: arrival price (open) and minute range (low/high); one call covers ~16 h per token |
| `GET …/ohlcv/hour` | fallback when no minute candle exists (flagged low confidence) |

Calls are cached and spaced (~10/min public limit, with back-off on 429). Attribution "Data by CoinGecko API" is on every view. No API key is used or stored. The CoinGecko Pro API (same onchain data under `/onchain`) can replace the keyless base URL server-side for higher limits; it is not needed for v1 and a key must never go into `docs/`.

## How Solana is used

FillGap is built on Solana onchain data, read through public JSON-RPC (publicnode, mainnet-beta fallback), with no indexer in between:

- `getSignaturesForAddress` to list the wallet's recent transactions.
- `getTransaction` (`jsonParsed`, `maxSupportedTransactionVersion: 0`, following the node's hint for newer versions such as v1) for `preTokenBalances` / `postTokenBalances`, `preBalances` / `postBalances`, `fee`, inner instructions (Jito tips) and address-lookup-table accounts.
- The chain is the source of truth for what was given and received; GeckoTerminal only supplies the market reference.

## Run it

```bash
git clone https://github.com/jackmaster99/fillgap && cd fillgap
npm test                     # unit tests with real tx fixtures (Node 20+)
npm run serve                # http://localhost:8080
node scripts/report.mjs <WALLET> 25   # same report in the terminal
npm run snapshot             # regenerate docs/data/demo.json
```

No dependencies, no build step, no key. `.env.example` lists the optional `SOLANA_RPC_URL` for the CLI.

## Known limits

- Public API limits (~10 calls/min per IP, shared): a wallet with many distinct tokens can take 1–3 minutes; the app paces calls, backs off on 429 and tells you. In a browser a 429 arrives without CORS headers, so network errors are treated as rate limits.
- Fresh launchpad tokens (pump.fun etc.) often have no pool with ≥ US$5k liquidity, or only a tiny one: those swaps are listed as unpriced or low-confidence and kept out of the total, by design. Tested live on a wallet that buys fresh launches (judging by its pattern): 14 swaps, 12 unpriced, 2 low-confidence, 0 counted.
- Recent history only (last 25 transactions in the app). Very active bots will show only minutes of activity.
- Minute candles are coarse for fast markets: the minute range is shown next to each cost and most single swaps sit inside it. The average over many swaps is the meaningful number.
- If your trade is large for the reference pool, that pool's candle already includes your impact.
- USDC/USDT are assumed at US$1.00.
- Multi-asset transactions (e.g. swap + transfer in one tx) are skipped rather than split.
- The reference price depends on the pool picked (see the re-check above): expect tens of bps of uncertainty on a single swap in a fast minute.
- Not financial advice. Read-only.

## Screenshots

| | |
|---|---|
| ![Report EN](docs/screenshots/02-report-en.png) | ![Method PT](docs/screenshots/03-method-pt.png) |
| ![Mobile PT](docs/screenshots/04-mobile-pt.png) | |

## Repo

```
docs/            static app (GitHub Pages)
  lib/fillgap.mjs  pure math: parse swap, arrival price, cost, confidence, totals
  lib/sources.mjs  Solana RPC + GeckoTerminal fetchers, rate limiting, analyzeWallet()
  app.js           UI (PT/EN)
  data/demo.json   verified demo snapshot
scripts/report.mjs CLI and snapshot
tests/           node:test unit tests + real fixtures
verify/          independent hand check (Python)
```

MIT © 2026 jackmaster99
