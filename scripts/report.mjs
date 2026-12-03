// CLI: same code as the browser. `node scripts/report.mjs <wallet> [limit]`
// `--demo` regenerates docs/data/demo.json for the demo wallet (keyless; no API key needed).
import fs from 'node:fs';
import { analyzeWallet } from '../docs/lib/sources.mjs';
const DEMO = '9iiWVq2N5H481BrcZeJuDXfxJpKNBrw42CpgjqsZx6Ww';
const args = process.argv.slice(2);
const demo = args.includes('--demo');
const wallet = demo ? DEMO : args[0];
const limit = Number(args.find(a => /^\d+$/.test(a)) || 30);
if (!wallet) { console.error('usage: node scripts/report.mjs <wallet> [limit] | --demo'); process.exit(1); }
const rep = await analyzeWallet(wallet, { limit, progress: p => p.step !== 'tx' && process.stderr.write(JSON.stringify(p) + '\n'), onWait: ms => process.stderr.write(`GeckoTerminal busy, waiting ${ms / 1000}s\n`) });
if (demo) fs.writeFileSync(new URL('../docs/data/demo.json', import.meta.url), JSON.stringify(rep));
const T = rep.totals;
console.log(`${wallet}: ${T.swaps} swaps, ${T.priced} priced, volume $${T.volumeUsd.toFixed(2)}, hidden cost $${T.costUsd.toFixed(2)} (${T.bps?.toFixed(1)} bps); high-confidence ${T.highConf.swaps} swaps ${T.highConf.bps?.toFixed(1)} bps; skipped ${rep.skipped.length} non-swap tx`);
for (const r of rep.rows) {
  const s = r.swap, sym = m => rep.tokens[m]?.symbol || m.slice(0, 4);
  console.log(new Date(s.blockTime * 1000).toISOString(), s.signature.slice(0, 10), `${s.given.amount} ${sym(s.given.mint)} -> ${s.received.amount} ${sym(s.received.mint)}`,
    r.cost ? `cost $${r.cost.costUsd.toFixed(4)} ${r.cost.bps.toFixed(2)} bps [${r.cost.bandBps.map(x => x.toFixed(0)).join(', ')}] ${r.conf.level}` : `UNPRICED ${r.unpricedReason}`);
}
