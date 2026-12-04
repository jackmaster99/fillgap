// FillGap core math. Pure functions, no network. Used by the browser app,
// the snapshot script and the unit tests, so the numbers are the same everywhere.

export const WSOL = 'So11111111111111111111111111111111111111112';
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

// Known Jito tip accounts (public list). A tip is a priority payment, not part of the swap price.
export const JITO_TIP_ACCOUNTS = new Set([
  '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5', 'HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe',
  'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY', 'ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49',
  'DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh', 'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt',
  'DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL', '3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT',
]);

const SOL_DUST = 0.00001; // SOL; smaller net movements are rounding/rent noise

function keyOf(k) { return typeof k === 'string' ? k : k.pubkey; }

/**
 * Parse one getTransaction (jsonParsed, v0) result into what the wallet actually gave and received.
 * Returns {ok:true, swap} or {ok:false, reason}.
 * SOL leg = change in the wallet's native lamports + change in lamports held by the wallet's own
 * token accounts (wSOL balance and account rent stay "inside" the wallet) + network fee (if payer)
 * + Jito tips (reported separately). Everything else that left or entered counts toward the swap.
 */
export function parseSwap(tx, wallet) {
  if (!tx || !tx.meta) return { ok: false, reason: 'no_tx' };
  if (tx.meta.err) return { ok: false, reason: 'failed_tx' };
  const keys = tx.transaction.message.accountKeys.map(keyOf);
  const loaded = tx.meta.loadedAddresses || {};
  const all = keys.concat(loaded.writable || [], loaded.readonly || []);
  const wIdx = all.indexOf(wallet);
  if (wIdx < 0) return { ok: false, reason: 'wallet_not_in_tx' };
  const pre = tx.meta.preBalances, post = tx.meta.postBalances;
  const feePayer = all[0] === wallet;
  const feeLamports = feePayer ? tx.meta.fee : 0;

  // token accounts owned by the wallet (present before or after)
  const tokAcc = new Map(); // accountIndex -> {mint, pre, post, decimals}
  for (const side of ['preTokenBalances', 'postTokenBalances']) {
    for (const b of tx.meta[side] || []) {
      if (b.owner !== wallet) continue;
      const e = tokAcc.get(b.accountIndex) || { mint: b.mint, pre: 0n, post: 0n, decimals: b.uiTokenAmount.decimals };
      const raw = BigInt(b.uiTokenAmount.amount);
      if (side === 'preTokenBalances') e.pre = raw; else e.post = raw;
      tokAcc.set(b.accountIndex, e);
    }
  }

  // Jito tips paid by the wallet (top-level + inner system transfers)
  let tipLamports = 0;
  const ixs = [...(tx.transaction.message.instructions || [])];
  for (const inner of tx.meta.innerInstructions || []) ixs.push(...inner.instructions);
  for (const ix of ixs) {
    const p = ix.parsed;
    if (ix.program === 'system' && p && p.type === 'transfer' && p.info.source === wallet && JITO_TIP_ACCOUNTS.has(p.info.destination)) {
      tipLamports += Number(p.info.lamports);
    }
  }

  // SOL leg in lamports (BigInt-safe via Number: lamport totals fit in 2^53)
  let solLamports = post[wIdx] - pre[wIdx];
  const deltas = new Map(); // mint -> {raw BigInt, decimals}
  for (const [idx, e] of tokAcc) {
    if (e.mint === WSOL) {
      // wSOL account lamports already include the wrapped amount + rent
      solLamports += post[idx] - pre[idx];
    } else {
      solLamports += post[idx] - pre[idx]; // rent moving between wallet and its own token accounts
      const d = deltas.get(e.mint) || { raw: 0n, decimals: e.decimals };
      d.raw += e.post - e.pre;
      deltas.set(e.mint, d);
    }
  }
  solLamports += feeLamports + tipLamports;

  const legs = [];
  for (const [mint, d] of deltas) {
    if (d.raw === 0n) continue;
    legs.push({ mint, amount: Number(d.raw) / 10 ** d.decimals, raw: d.raw.toString(), decimals: d.decimals });
  }
  const sol = solLamports / 1e9;
  if (Math.abs(sol) > SOL_DUST) legs.push({ mint: WSOL, amount: sol, raw: String(solLamports), decimals: 9 });

  const out = legs.filter(l => l.amount < 0), inn = legs.filter(l => l.amount > 0);
  if (out.length === 0 && inn.length === 0) return { ok: false, reason: 'no_balance_change' };
  if (out.length !== 1 || inn.length !== 1) return { ok: false, reason: legs.length > 2 ? 'multi_asset' : 'not_a_swap', legs };

  return {
    ok: true,
    swap: {
      signature: tx.transaction.signatures[0],
      blockTime: tx.blockTime,
      slot: tx.slot,
      given: { mint: out[0].mint, amount: -out[0].amount },
      received: { mint: inn[0].mint, amount: inn[0].amount },
      networkFeeSol: feeLamports / 1e9,
      tipSol: tipLamports / 1e9,
    },
  };
}

/**
 * Pick the market reference for a token at time t (unix seconds) from USD OHLCV candles
 * [[ts, o, h, l, c, v], ...] of a given granularity (seconds).
 * Reference = ARRIVAL PRICE: the open of the candle that contains t, i.e. the market price at the start of
 * that minute, before your trade (GeckoTerminal opens each candle at the previous close). A mid or close
 * would include your own fill and understate your cost. Band = [low, high] of the same candle.
 * If no candle contains t (no trades that interval), the last close before t is the arrival price ('gap').
 */
export function pickReference(candles, t, granularity) {
  if (!candles || !candles.length) return null;
  const start = Math.floor(t / granularity) * granularity;
  let hit = null, prev = null;
  for (const c of candles) {
    const ts = Number(c[0]);
    if (ts === start) { hit = c; break; }
    if (ts < start && (!prev || ts > Number(prev[0]))) prev = c;
  }
  if (hit) {
    const [ts, o, h, l, c] = hit.map(Number);
    return { price: o, mid: (o + c) / 2, close: c, low: l, high: h, candleTs: ts, granularity, gap: false };
  }
  if (prev && start - Number(prev[0]) <= 6 * granularity) {
    const close = Number(prev[4]);
    return { price: close, low: close, high: close, candleTs: Number(prev[0]), granularity, gap: true };
  }
  return null;
}

/** Stablecoin reference: USDC/USDT valued at the $1.00 peg (stated assumption; the report frame is USDC). */
export function pegRef() { return { price: 1, low: 1, high: 1, candleTs: null, granularity: 0, gap: false, peg: true }; }

/**
 * Chain a reference priced in a quote token (e.g. BONK in SOL) with the quote's own reference (SOL in USDC).
 * Band is widened multiplicatively so it stays conservative.
 */
export function convertRef(refInQuote, refQuote) {
  if (!refInQuote || !refQuote) return null;
  return {
    price: refInQuote.price * refQuote.price,
    low: refInQuote.low * refQuote.low,
    high: refInQuote.high * refQuote.high,
    candleTs: refInQuote.candleTs,
    granularity: Math.max(refInQuote.granularity, refQuote.granularity),
    gap: refInQuote.gap || refQuote.gap,
    via: 'quote',
  };
}

/**
 * Hidden cost of one swap in USD and basis points.
 * givenUsd = amount given × reference price of the given token
 * receivedUsd = amount received × reference price of the received token
 * cost = givenUsd − receivedUsd  (positive = you paid more than the market mid)
 * Also returns a band: the cost if the market reference were anywhere inside both candles' [low, high].
 */
export function computeCost(swap, refGiven, refRecv) {
  const givenUsd = swap.given.amount * refGiven.price;
  const receivedUsd = swap.received.amount * refRecv.price;
  const costUsd = givenUsd - receivedUsd;
  const bps = givenUsd > 0 ? (costUsd / givenUsd) * 1e4 : null;
  // best case for the user: given token at its low, received token at its high (and vice versa)
  const bestCost = swap.given.amount * refGiven.low - swap.received.amount * refRecv.high;
  const worstCost = swap.given.amount * refGiven.high - swap.received.amount * refRecv.low;
  // effective price of the non-reference side, expressed in USD per received token
  const effPriceRecvUsd = givenUsd / swap.received.amount;
  return {
    givenUsd, receivedUsd, costUsd, bps,
    bandBps: givenUsd > 0 ? [(bestCost / givenUsd) * 1e4, (worstCost / givenUsd) * 1e4] : null,
    effPriceRecvUsd, marketPriceRecvUsd: refRecv.price,
  };
}

/**
 * Confidence flag. 'high' only when both references are 1-minute candles that contain the tx,
 * both pools are deep, and the candle range is tight. Otherwise 'medium' or 'low', with reasons.
 */
export function confidence(refGiven, refRecv, poolGiven, poolRecv, cost) {
  const reasons = [];
  let level = 2; // 2 high, 1 medium, 0 low
  for (const [ref, pool] of [[refGiven, poolGiven], [refRecv, poolRecv]]) {
    if (!ref) continue;
    if (ref.peg) continue;
    if (ref.granularity > 60) { reasons.push('coarse_candle'); level = Math.min(level, ref.granularity >= 3600 ? 0 : 1); }
    if (ref.gap) { reasons.push('no_trade_in_candle'); level = Math.min(level, 1); }
    const rangePct = ref.price > 0 ? (ref.high - ref.low) / ref.price : 0;
    if (rangePct > 0.03) { reasons.push('volatile_candle'); level = Math.min(level, 0); }
    else if (rangePct > 0.01) { reasons.push('volatile_candle'); level = Math.min(level, 1); }
    if (pool && pool.reserveUsd != null) {
      if (pool.reserveUsd < 50_000) { reasons.push('thin_liquidity'); level = Math.min(level, 0); }
      else if (pool.reserveUsd < 150_000) { reasons.push('thin_liquidity'); level = Math.min(level, 1); }
    }
    if (ref.usdConverted) { reasons.push('usd_converted'); level = Math.min(level, 1); }
  }
  if (cost && cost.bandBps && cost.bandBps[0] <= 0 && cost.bandBps[1] >= 0) reasons.push('inside_candle_range');
  return { level: ['low', 'medium', 'high'][level], reasons: [...new Set(reasons)] };
}

/**
 * Totals. Headline numbers add only swaps priced with medium or high confidence.
 * Low-confidence swaps are shown row by row but kept out of the headline, and unpriced swaps are
 * counted, never guessed.
 */
export function totals(rows) {
  const priced = rows.filter(r => r.cost);
  const used = priced.filter(r => !r.conf || r.conf.level !== 'low');
  const agg = (list) => {
    const vol = list.reduce((a, r) => a + r.cost.givenUsd, 0);
    const cost = list.reduce((a, r) => a + r.cost.costUsd, 0);
    return { swaps: list.length, volumeUsd: vol, costUsd: cost, bps: vol > 0 ? (cost / vol) * 1e4 : null };
  };
  const head = agg(used);
  const fees = rows.reduce((a, r) => a + (r.swap ? r.swap.networkFeeSol + r.swap.tipSol : 0), 0);
  return {
    swaps: rows.length,
    priced: priced.length,
    counted: used.length,
    lowConf: priced.length - used.length,
    unpriced: rows.length - priced.length,
    volumeUsd: head.volumeUsd,
    costUsd: head.costUsd,
    bps: head.bps,
    highConf: agg(priced.filter(r => r.conf && r.conf.level === 'high')),
    networkAndTipSol: fees,
  };
}
