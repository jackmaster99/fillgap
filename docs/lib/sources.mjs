// Network layer: public Solana JSON-RPC + keyless GeckoTerminal API (CoinGecko onchain data, CORS *).
// Works in the browser and in Node 20+ (global fetch).
import { WSOL, USDC, USDT, parseSwap, pickReference, computeCost, confidence, totals, pegRef, convertRef } from './fillgap.mjs';

export const GT = 'https://api.geckoterminal.com/api/v2';
const envRpc = (typeof process !== 'undefined' && process.env && process.env.SOLANA_RPC_URL) || null;
export const RPCS = envRpc ? [envRpc] : ['https://solana-rpc.publicnode.com', 'https://api.zan.top/solana-mainnet', 'https://api.mainnet-beta.solana.com'];
// SOL reference pool: Orca SOL/USDC whirlpool (deepest real SOL/USDC volume on GeckoTerminal).
// Pinned because the token's largest "reserve" pools on Solana include idle pools with inflated reserves.
export const SOL_REF_POOL = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
export const STABLES = new Set([USDC, USDT]);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------- Solana RPC ----------
let rpcId = 0;
export async function rpc(method, params, { rpcs = RPCS } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = rpcs[attempt % rpcs.length];
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }) });
      let j = null;
      try { j = await r.json(); } catch { j = null; }
      if (r.status === 429 || r.status >= 500 || r.status === 401 || r.status === 403) {
        lastErr = Object.assign(new Error((j && (j.error?.message || j.message)) || ('rpc ' + r.status)), { code: j?.error?.code ?? r.status });
        await sleep(800 * (attempt + 1)); continue;
      }
      if (!j) { lastErr = new Error('rpc empty'); await sleep(500 * (attempt + 1)); continue; }
      if (j.error) {
        lastErr = Object.assign(new Error(j.error.message), { code: j.error.code });
        const msg = String(j.error.message || '').toLowerCase();
        const blocked = j.error.code === 403 || j.error.code === 401 || /blocked|forbidden|personal token|unauthorized|too many requests|api key|not available/.test(msg);
        // -32015 (tx version hint) and a real invalid-params -32602 should not be retried.
        // "Request blocked" also comes back as -32602 on some public RPCs — fall through.
        if ((j.error.code === -32015 || (j.error.code === -32602 && !blocked))) throw lastErr;
        await sleep(500 * (attempt + 1)); continue;
      }
      if (!('result' in j)) { lastErr = new Error('rpc empty'); await sleep(500 * (attempt + 1)); continue; }
      return j.result;
    } catch (e) { if (e.code) throw e; lastErr = e; await sleep(600 * (attempt + 1)); }
  }
  throw lastErr;
}

export async function recentSignatures(wallet, limit = 40) {
  const sigs = await rpc('getSignaturesForAddress', [wallet, { limit }]);
  return sigs.filter(s => !s.err);
}

export async function getTx(sig) {
  // Newer transaction versions exist; ask for v0 first and follow the node's hint if it needs a higher version.
  let version = 0;
  for (let i = 0; i < 3; i++) {
    try {
      return await rpc('getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: version, commitment: 'confirmed' }]);
    } catch (e) {
      const m = e.code === -32015 && /maxSupportedTransactionVersion\W+(\d+)/.exec(e.message);
      if (!m) throw e;
      version = Number(m[1]);
    }
  }
  throw new Error('unsupported transaction version');
}

// ---------- GeckoTerminal (keyless, ~10 calls/min shared per IP) ----------
const gtCache = new Map();
let lastGt = 0;
export const gtLog = [];
export async function gt(path, { onWait } = {}) {
  if (gtCache.has(path)) return gtCache.get(path);
  for (let attempt = 0; attempt < 7; attempt++) {
    const gap = 3500 - (Date.now() - lastGt);
    if (gap > 0) await sleep(gap);
    lastGt = Date.now();
    let r;
    try { r = await fetch(GT + path, { headers: { accept: 'application/json' } }); }
    catch { r = { status: 429 }; } // in browsers a 429 arrives without CORS headers and surfaces as a network error
    if (r.status === 429) { const w = 10000 + attempt * 8000; onWait && onWait(w); await sleep(w); continue; }
    if (r.status === 404) { gtCache.set(path, null); return null; }
    if (!r.ok) { await sleep(2000); continue; }
    const j = await r.json();
    gtLog.push(path);
    gtCache.set(path, j);
    return j;
  }
  throw Object.assign(new Error('GeckoTerminal rate limit, try again in a minute'), { rateLimited: true });
}

/** Token metadata + the reference pool (highest 24h volume pool with real liquidity). */
export async function tokenInfo(mints, opts) {
  const out = new Map();
  const list = [...new Set(mints)];
  for (let i = 0; i < list.length; i += 30) {
    const j = await gt(`/networks/solana/tokens/multi/${list.slice(i, i + 30).join(',')}`, opts);
    for (const t of (j && j.data) || []) {
      const a = t.attributes;
      out.set(a.address, { address: a.address, symbol: a.symbol, name: a.name, decimals: a.decimals, image: a.image_url, priceUsd: Number(a.price_usd) });
    }
  }
  return out;
}

const idOf = (rel) => rel && rel.data ? rel.data.id.replace(/^solana_/, '') : null;
function poolRow(p) {
  const a = p.attributes;
  return { address: a.address, name: a.name, dex: p.relationships.dex.data.id,
    base: idOf(p.relationships.base_token), quote: idOf(p.relationships.quote_token),
    reserveUsd: Number(a.reserve_in_usd), vol24: Number(a.volume_usd.h24) };
}
export async function refPool(mint, opts) {
  if (STABLES.has(mint)) return { address: null, name: 'USD peg', dex: null, peg: true, reserveUsd: null };
  if (mint === WSOL) {
    const j = await gt(`/networks/solana/pools/${SOL_REF_POOL}`, opts);
    return poolRow(j.data);
  }
  const j = await gt(`/networks/solana/tokens/${mint}/pools?sort=h24_volume_usd_desc&page=1`, opts);
  const pools = ((j && j.data) || []).map(poolRow).filter(p => p.base === mint || p.quote === mint);
  const good = (p) => p.vol24 > 0 && [WSOL, USDC, USDT].includes(p.base === mint ? p.quote : p.base);
  // deep enough to be a market, most traded first; then smaller pools; then anything
  return pools.find(p => good(p) && p.reserveUsd >= 100_000) || pools.find(p => good(p) && p.reserveUsd >= 5_000)
    || pools.find(p => p.reserveUsd >= 5_000 && p.vol24 > 0) || null;
}

/** USD candles for `mint` from `pool` covering time t. Cached per pool/token/granularity window. */
const candleStore = new Map(); // key -> {from, to, candles}
export async function candlesAt(pool, mint, t, granularity, opts, currency = 'token') {
  const tf = granularity === 60 ? 'minute' : granularity === 3600 ? 'hour' : 'day';
  const key = `${pool}|${mint}|${granularity}|${currency}`;
  const have = candleStore.get(key) || [];
  for (const w of have) if (t >= w.from && t <= w.to) return w.candles;
  const before = Math.floor(t / granularity) * granularity + granularity * 200; // window that ends ~200 candles after t
  const limit = 1000;
  const j = await gt(`/networks/solana/pools/${pool}/ohlcv/${tf}?aggregate=1&limit=${limit}&currency=${currency}&token=${mint}&before_timestamp=${before}`, opts);
  const candles = ((j && j.data && j.data.attributes && j.data.attributes.ohlcv_list) || []);
  const from = before - limit * granularity, to = before - 1;
  have.push({ from, to, candles });
  candleStore.set(key, have);
  return candles;
}

async function refFromPool(pool, mint, t, opts, currency) {
  let c = await candlesAt(pool, mint, t, 60, opts, currency);
  let ref = pickReference(c, t, 60);
  if (!ref) { c = await candlesAt(pool, mint, t, 3600, opts, currency); ref = pickReference(c, t, 3600); }
  return ref;
}
/**
 * Market reference for one token at time t, in USDC terms (USDC = $1 frame):
 * stablecoins at peg; SOL from the pinned Orca SOL/USDC pool; other tokens from their reference pool,
 * priced in its quote (SOL or USDC/USDT) and chained to the quote's reference at the same minute.
 */
export async function referenceFor(mint, t, pools, opts) {
  const pool = pools.get(mint);
  if (!pool) return { ref: null, pool: null, why: 'no_pool' };
  if (pool.peg) return { ref: pegRef(), pool };
  const quote = pool.base === mint ? pool.quote : pool.base;
  if (mint === WSOL || STABLES.has(quote)) {
    const ref = await refFromPool(pool.address, mint, t, opts, 'token');
    return { ref, pool, why: ref ? null : 'no_candle' };
  }
  if (quote === WSOL) {
    const inSol = await refFromPool(pool.address, mint, t, opts, 'token');
    const sol = inSol ? (await referenceFor(WSOL, t, pools, opts)).ref : null;
    const ref = convertRef(inSol, sol);
    return { ref, pool, why: ref ? null : 'no_candle' };
  }
  const ref = await refFromPool(pool.address, mint, t, opts, 'usd');
  if (ref) ref.usdConverted = true;
  return { ref, pool, why: ref ? null : 'no_candle' };
}

/**
 * Full report for a wallet. progress(msg) gets status updates.
 * Returns {wallet, generatedAt, rows, skipped, totals, tokens, pools, method}.
 */
export async function analyzeWallet(wallet, { limit = 40, progress = () => {}, onWait } = {}) {
  const opts = { onWait };
  progress({ step: 'sigs' });
  const sigs = await recentSignatures(wallet, limit);
  const rows = [], skipped = [];
  let i = 0;
  for (const s of sigs) {
    i++; progress({ step: 'tx', i, n: sigs.length });
    let tx;
    try { tx = await getTx(s.signature); } catch { skipped.push({ signature: s.signature, reason: 'rpc_error' }); continue; }
    const p = parseSwap(tx, wallet);
    if (p.ok) rows.push({ swap: p.swap }); else skipped.push({ signature: s.signature, blockTime: s.blockTime, reason: p.reason });
  }
  const mints = [...new Set(rows.flatMap(r => [r.swap.given.mint, r.swap.received.mint]))];
  progress({ step: 'tokens', n: mints.length });
  const tokens = mints.length ? await tokenInfo(mints, opts) : new Map();
  const pools = new Map();
  if (!mints.includes(WSOL) && mints.length) mints.push(WSOL); // SOL price chains most token quotes
  for (const m of mints) {
    progress({ step: 'pool', sym: tokens.get(m)?.symbol || m.slice(0, 4) });
    try { pools.set(m, await refPool(m, opts)); } catch (e) { pools.set(m, null); if (typeof console !== 'undefined') console.warn('pool error', m, e && e.message); }
  }
  let k = 0;
  for (const r of rows) {
    k++; progress({ step: 'price', i: k, n: rows.length });
    const t = r.swap.blockTime;
    try {
      const g = await referenceFor(r.swap.given.mint, t, pools, opts);
      const v = await referenceFor(r.swap.received.mint, t, pools, opts);
      r.refGiven = g.ref; r.refRecv = v.ref; r.poolGiven = g.pool; r.poolRecv = v.pool;
      if (g.ref && v.ref) {
        r.cost = computeCost(r.swap, g.ref, v.ref);
        r.conf = confidence(g.ref, v.ref, g.pool, v.pool, r.cost);
      } else r.unpricedReason = g.why || v.why;
    } catch (e) { r.unpricedReason = e && e.rateLimited ? 'rate_limited' : 'price_error'; if (typeof console !== 'undefined') console.warn('price error', r.swap.signature, e && e.message); }
  }
  return {
    wallet, generatedAt: new Date().toISOString(), rows, skipped, totals: totals(rows),
    tokens: Object.fromEntries(tokens), pools: Object.fromEntries(pools), gtCalls: gtLog.length,
    method: { reference: 'arrival price = open of the 1-minute candle that contains the block time (price before your trade), in USDC terms', band: 'candle [low, high]', granularity: '1 minute, hourly fallback', solPool: SOL_REF_POOL },
  };
}
