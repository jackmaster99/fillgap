// Unit tests with real mainnet transactions (fixtures fetched from Solana RPC) and real
// GeckoTerminal candles. Expected numbers were computed independently by verify/manual_check.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSwap, pickReference, computeCost, convertRef, pegRef, confidence, totals, WSOL, USDC } from '../docs/lib/fillgap.mjs';

const W = '9iiWVq2N5H481BrcZeJuDXfxJpKNBrw42CpgjqsZx6Ww';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const fx = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
const C = fx('candles');
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('BONK -> USDC: amounts from token balances', () => {
  const p = parseSwap(fx('bonk_to_usdc'), W);
  assert.equal(p.ok, true);
  assert.equal(p.swap.given.mint, BONK); near(p.swap.given.amount, 23900573.61377);
  assert.equal(p.swap.received.mint, USDC); near(p.swap.received.amount, 49.991878);
});

test('BONK -> USDC: cost vs arrival price = 78.88 bps', () => {
  const p = parseSwap(fx('bonk_to_usdc'), W);
  const ref = pickReference([C.bonk_sell], p.swap.blockTime, 60);
  assert.equal(ref.price, C.bonk_sell[1]); // open = arrival
  const c = computeCost(p.swap, ref, pegRef());
  near(c.givenUsd, 50.3893, 1e-4); near(c.receivedUsd, 49.991878); near(c.bps, 78.88, 0.01);
  assert.ok(c.bandBps[0] <= c.bps && c.bps <= c.bandBps[1]);
});

test('USDC -> BONK: cost = 45.81 bps', () => {
  const p = parseSwap(fx('usdc_to_bonk'), W);
  assert.equal(p.swap.given.mint, USDC); near(p.swap.given.amount, 50);
  near(p.swap.received.amount, 23996587.46687);
  const c = computeCost(p.swap, pegRef(), pickReference([C.bonk_buy], p.swap.blockTime, 60));
  near(c.receivedUsd, 49.771, 1e-3); near(c.bps, 45.81, 0.01);
});

test('SOL -> JUP: SOL leg nets wSOL, fee and Jito tip; price chained JUP/SOL x SOL/USDC = 30.13 bps', () => {
  const p = parseSwap(fx('sol_to_jup'), W);
  assert.equal(p.swap.given.mint, WSOL); near(p.swap.given.amount, 0.664875253, 1e-9);
  assert.equal(p.swap.received.mint, JUP); near(p.swap.received.amount, 202.517436);
  near(p.swap.networkFeeSol, 0.000032316, 1e-12); near(p.swap.tipSol, 0.000080867, 1e-12);
  const t = p.swap.blockTime;
  const sol = pickReference([C.sol], t, 60);
  const jup = convertRef(pickReference([C.jup_in_sol], t, 60), sol);
  near(jup.price, 0.2242317171847708, 1e-12);
  const c = computeCost(p.swap, sol, jup);
  near(c.givenUsd, 45.5481, 1e-4); near(c.receivedUsd, 45.4108, 1e-4); near(c.bps, 30.13, 0.01);
});

test('a transaction with no balance change is skipped, not priced', () => {
  const p = parseSwap(fx('no_change'), W);
  assert.equal(p.ok, false); assert.equal(p.reason, 'no_balance_change');
});

test('failed transactions are skipped', () => {
  const tx = structuredClone(fx('bonk_to_usdc')); tx.meta.err = { InstructionError: [0, 'x'] };
  assert.equal(parseSwap(tx, W).reason, 'failed_tx');
});

test('pickReference: gap uses last close, too old returns null', () => {
  const candles = [[600, 1, 2, 0.5, 1.5, 10]];
  const r = pickReference(candles, 700, 60);
  assert.equal(r.gap, true); assert.equal(r.price, 1.5);
  assert.equal(pickReference(candles, 600 + 60 * 10, 60), null);
  assert.equal(pickReference([], 600, 60), null);
});

test('confidence: hourly candle and thin pool are low', () => {
  const ref = { price: 1, low: 0.999, high: 1.001, granularity: 3600, gap: false };
  assert.equal(confidence(ref, pegRef(), { reserveUsd: 1e7 }, null, null).level, 'low');
  const m = { price: 1, low: 0.999, high: 1.001, granularity: 60, gap: false };
  assert.equal(confidence(m, pegRef(), { reserveUsd: 1e7 }, null, null).level, 'high');
  assert.equal(confidence(m, pegRef(), { reserveUsd: 20_000 }, null, null).level, 'low');
});

test('totals: headline = medium+high, volume-weighted; low and unpriced kept out', () => {
  const rows = [
    { swap: { networkFeeSol: 0.001, tipSol: 0 }, cost: { givenUsd: 100, costUsd: 1 }, conf: { level: 'high' } },
    { swap: { networkFeeSol: 0.001, tipSol: 0 }, cost: { givenUsd: 300, costUsd: 1 }, conf: { level: 'medium' } },
    { swap: { networkFeeSol: 0.001, tipSol: 0.001 }, cost: { givenUsd: 50, costUsd: -8 }, conf: { level: 'low' } },
    { swap: { networkFeeSol: 0.001, tipSol: 0 }, unpricedReason: 'no_candle' },
  ];
  const t = totals(rows);
  assert.equal(t.priced, 3); assert.equal(t.counted, 2); assert.equal(t.lowConf, 1); assert.equal(t.unpriced, 1);
  near(t.volumeUsd, 400); near(t.bps, 50); near(t.highConf.bps, 100); near(t.networkAndTipSol, 0.005);
});
