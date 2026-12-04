import { analyzeWallet } from './lib/sources.mjs';

const DEMO = '9iiWVq2N5H481BrcZeJuDXfxJpKNBrw42CpgjqsZx6Ww';
const I = {
  pt: {
    navReport: 'Relatório', navMethod: 'Como calcula',
    kicker: 'Qualidade de execução · Solana',
    h1: 'Quanto suas trocas <em>custaram de verdade</em>?',
    sub: 'Cole uma carteira Solana. O FillGap compara cada troca com o preço de mercado no minuto em que ela aconteceu e soma o custo escondido (slippage, taxas da pool e do app).',
    ph: 'Endereço da carteira Solana', go: 'Analisar', demo: 'Carteira demo',
    hint: 'Só leitura: nada é assinado nem enviado. Analisa as últimas 25 transações. Pode levar 1 a 3 minutos (API pública e gratuita, com limite de chamadas).',
    repTitle: 'Relatório', snapshot: 'Foto verificada de', rerun: 'Rodar ao vivo agora', live: 'Ao vivo,',
    sSwaps: 'trocas no total (confiança média ou alta)', sVol: 'volume analisado', sCost: 'custo escondido', sBps: 'custo médio',
    sOf: (a, b) => `${a} de ${b}`, sHigh: (n, b) => `${n} de alta confiança: ${b}`, sLow: (l, u) => `${l} de baixa confiança e ${u} sem preço ficaram fora do total`, sFees: (s) => `+ ${s} SOL de rede e gorjeta Jito (à parte)`,
    verdict: (bps, usd, noise) => `Em média você pagou <b>${bps}</b> acima do preço de mercado na chegada (<b>${usd}</b> no total). ${noise} trocas ficaram dentro da faixa de preço do próprio minuto, ou seja, perto do ruído normal do mercado.`,
    verdictNeg: (bps, usd) => `Em média você recebeu <b>${bps}</b> a mais que o preço de mercado na chegada (<b>${usd}</b>). Isso acontece quando o preço andou a seu favor dentro do minuto.`,
    thWhen: 'Quando', thSwap: 'Troca', thGiven: 'Deu (US$)', thRecv: 'Recebeu (US$)', thCost: 'Custo', thBand: 'Faixa do minuto', thConf: 'Confiança', thSrc: 'Fontes',
    meth: (a, b) => `Referência: abertura do candle de 1 min (preço antes da sua troca). ${a} · ${b}`,
    peg: 'USDC/USDT = US$ 1,00', hourly: 'candle de 1 h', gapW: 'sem negócio no minuto: último fechamento',
    lv: { high: 'alta', medium: 'média', low: 'baixa' },
    why: { coarse_candle: 'candle grosso', no_trade_in_candle: 'sem negócio no minuto', volatile_candle: 'minuto agitado', thin_liquidity: 'pouca liquidez', usd_converted: 'convertido em USD', inside_candle_range: 'dentro do ruído do minuto' },
    unpriced: 'sem preço confiável, fora do total', unpricedWhy: { no_pool: 'sem pool com liquidez real (≥ US$ 5 mil) ou token não indexado', rate_limited: 'API pública ocupada, rode de novo em 1 minuto', no_candle: 'sem candle nessa hora', price_error: 'erro ao buscar preço' },
    skipped: (n) => `${n} transações que não são uma troca simples (ignoradas, não estimadas)`,
    skipWhy: { no_balance_change: 'sem mudança de saldo', multi_asset: 'mais de 2 ativos', not_a_swap: 'não é troca', failed_tx: 'falhou', rpc_error: 'erro de RPC', wallet_not_in_tx: 'carteira fora da tx', no_tx: 'tx não encontrada' },
    st: { sigs: 'Buscando transações na Solana…', tx: (i, n) => `Lendo transação ${i} de ${n}…`, tokens: (n) => `Identificando ${n} tokens…`, pool: (s) => `Escolhendo o pool de referência de ${s}…`, price: (i, n) => `Buscando o preço de mercado da troca ${i} de ${n}…`, wait: (s) => `API pública ocupada, esperando ${s}s…`, done: 'Pronto.', noCount: 'Há trocas, mas nenhuma com preço de mercado confiável para somar (veja os motivos em cada linha).', bad: 'Endereço inválido.', rate: 'A API pública (GeckoTerminal) está no limite de chamadas. Espere 1 minuto e rode de novo.', fail: 'Não deu para ler os dados agora. Tente de novo em instantes.', none: 'Nenhuma troca simples nas últimas transações dessa carteira.' },
    mTitle: 'Como o FillGap calcula',
    s1b: 'Lê a carteira', s1: 'Pega as transações recentes na Solana e, pelos saldos antes e depois, vê exatamente o que saiu e o que entrou.',
    s2b: 'Separa o que não é troca', s2: 'Taxa de rede e gorjeta Jito ficam à parte. Transferências, NFTs e operações com 3+ ativos são ignoradas, nunca estimadas.',
    s3b: 'Preço de chegada', s3: 'Para cada token, pega o candle de 1 minuto do pool mais negociado (GeckoTerminal) no minuto da troca e usa a abertura, o preço antes da sua ordem.',
    s4b: 'Custo escondido', s4: 'Custo = valor que você deu − valor que recebeu, ambos ao preço de chegada, em US$ e em bps (1 bp = 0,01%).',
    a1b: 'Moeda-base:', a1: 'tudo em USDC, com USDC/USDT a US$ 1,00. SOL vem do pool SOL/USDC da Orca; tokens cotados em SOL são convertidos pelo SOL do mesmo minuto.',
    a2b: 'Faixa do minuto:', a2: 'o custo se o mercado estivesse em qualquer ponto entre a mínima e a máxima do minuto. Se a faixa passa pelo zero, a diferença está dentro do ruído.',
    a3b: 'Confiança:', a3: 'alta só com candles de 1 minuto, pool com mais de US$ 150 mil e minuto calmo. Candle de 1 hora, pouca liquidez ou minuto agitado baixam a nota.',
    a4b: 'O custo inclui:', a4: 'slippage, impacto no preço, taxa da pool e taxa do app/robô usado. Não inclui a taxa de rede nem a gorjeta Jito, mostradas à parte.',
    a5b: 'Pool de referência:', a5: 'o mais negociado em 24h, com pelo menos US$ 100 mil de liquidez e par contra SOL, USDC ou USDT. Pools parados com reserva inflada são evitados.',
    a6b: 'Limites:', a6: 'a API pública tem limite de chamadas; carteiras muito ativas podem demorar. Se sua troca for grande para o pool, o próprio candle já reflete seu impacto.',
    fine: 'Ferramenta de análise, não é conselho financeiro. Só leitura: o FillGap nunca pede assinatura nem move fundos. Código aberto (MIT).',
  },
  en: {
    navReport: 'Report', navMethod: 'How it works',
    kicker: 'Execution quality · Solana',
    h1: 'What did your swaps <em>really cost</em>?',
    sub: 'Paste a Solana wallet. FillGap compares each swap with the market price in the minute it happened and totals the hidden cost (slippage, pool and app fees).',
    ph: 'Solana wallet address', go: 'Analyze', demo: 'Demo wallet',
    hint: 'Read-only: nothing is signed or sent. Looks at the last 25 transactions. It can take 1 to 3 minutes (free, rate-limited public API).',
    repTitle: 'Report', snapshot: 'Verified snapshot from', rerun: 'Run live now', live: 'Live,',
    sSwaps: 'swaps in the total (medium or high confidence)', sVol: 'volume analyzed', sCost: 'hidden cost', sBps: 'average cost',
    sOf: (a, b) => `${a} of ${b}`, sHigh: (n, b) => `${n} high-confidence: ${b}`, sLow: (l, u) => `${l} low-confidence and ${u} unpriced swaps are left out of the total`, sFees: (s) => `+ ${s} SOL network fee and Jito tip (separate)`,
    verdict: (bps, usd, noise) => `On average you paid <b>${bps}</b> above the market arrival price (<b>${usd}</b> in total). ${noise} swaps landed inside that minute's own price range, close to normal market noise.`,
    verdictNeg: (bps, usd) => `On average you received <b>${bps}</b> more than the market arrival price (<b>${usd}</b>). That happens when the price moved your way within the minute.`,
    thWhen: 'When', thSwap: 'Swap', thGiven: 'Gave (US$)', thRecv: 'Got (US$)', thCost: 'Cost', thBand: 'Minute range', thConf: 'Confidence', thSrc: 'Sources',
    meth: (a, b) => `Reference: open of the 1-min candle (price before your trade). ${a} · ${b}`,
    peg: 'USDC/USDT = US$1.00', hourly: '1-hour candle', gapW: 'no trade that minute: last close',
    lv: { high: 'high', medium: 'medium', low: 'low' },
    why: { coarse_candle: 'coarse candle', no_trade_in_candle: 'no trade that minute', volatile_candle: 'volatile minute', thin_liquidity: 'thin liquidity', usd_converted: 'USD converted', inside_candle_range: 'within minute noise' },
    unpriced: 'no reliable price, left out of totals', unpricedWhy: { no_pool: 'no pool with real liquidity (≥ US$5k) or token not indexed', rate_limited: 'public API busy, run again in a minute', no_candle: 'no candle at that time', price_error: 'price fetch error' },
    skipped: (n) => `${n} transactions that are not a simple swap (ignored, not estimated)`,
    skipWhy: { no_balance_change: 'no balance change', multi_asset: '3+ assets', not_a_swap: 'not a swap', failed_tx: 'failed', rpc_error: 'RPC error', wallet_not_in_tx: 'wallet not in tx', no_tx: 'tx not found' },
    st: { sigs: 'Fetching transactions from Solana…', tx: (i, n) => `Reading transaction ${i} of ${n}…`, tokens: (n) => `Identifying ${n} tokens…`, pool: (s) => `Picking the reference pool for ${s}…`, price: (i, n) => `Fetching the market price for swap ${i} of ${n}…`, wait: (s) => `Public API busy, waiting ${s}s…`, done: 'Done.', noCount: 'There are swaps, but none with a reliable market price to add up (see the reason on each row).', bad: 'Invalid address.', rate: 'The public API (GeckoTerminal) hit its call limit. Wait a minute and run again.', fail: 'Could not read the data right now. Please try again shortly.', none: 'No simple swaps in this wallet\u2019s recent transactions.' },
    mTitle: 'How FillGap calculates',
    s1b: 'Reads the wallet', s1: 'Fetches recent Solana transactions and, from balances before and after, sees exactly what left and what arrived.',
    s2b: 'Drops what is not a swap', s2: 'Network fee and Jito tip are kept apart. Transfers, NFTs and 3+ asset operations are ignored, never estimated.',
    s3b: 'Arrival price', s3: 'For each token it takes the 1-minute candle of the most traded pool (GeckoTerminal) at the swap minute and uses the open, the price before your order.',
    s4b: 'Hidden cost', s4: 'Cost = value you gave − value you got, both at the arrival price, in US$ and bps (1 bp = 0.01%).',
    a1b: 'Base currency:', a1: 'everything in USDC, with USDC/USDT at US$1.00. SOL comes from Orca\u2019s SOL/USDC pool; SOL-quoted tokens are converted with SOL from the same minute.',
    a2b: 'Minute range:', a2: 'the cost if the market had been anywhere between that minute\u2019s low and high. If the range crosses zero, the gap is within noise.',
    a3b: 'Confidence:', a3: 'high only with 1-minute candles, pools above US$150k and a calm minute. 1-hour candles, thin liquidity or a volatile minute lower it.',
    a4b: 'The cost includes:', a4: 'slippage, price impact, pool fee and the fee of the app/bot used. It excludes the network fee and Jito tip, shown separately.',
    a5b: 'Reference pool:', a5: 'the most traded in 24h with at least US$100k liquidity, paired with SOL, USDC or USDT. Idle pools with inflated reserves are avoided.',
    a6b: 'Limits:', a6: 'the public API is rate limited; very active wallets can take a while. If your trade is large for the pool, the candle itself already reflects your impact.',
    fine: 'Analysis tool, not financial advice. Read-only: FillGap never asks for a signature or moves funds. Open source (MIT).',
  },
};
const QP = new URLSearchParams(location.search);
let lang = QP.get('lang') || localStorage.getItem('fg-lang') || 'pt';
let report = null, isSnapshot = false;
const $ = (s) => document.querySelector(s);
const T = () => I[lang];

function applyLang() {
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
  document.querySelectorAll('[data-i]').forEach(el => { const v = T()[el.dataset.i]; if (typeof v === 'string') { if (el.hasAttribute('data-html')) el.innerHTML = v; else el.textContent = v; } });
  document.querySelectorAll('[data-ph]').forEach(el => el.placeholder = T()[el.dataset.ph]);
  document.querySelectorAll('.lang button').forEach(b => { b.classList.toggle('on', b.dataset.lang === lang); b.setAttribute('aria-pressed', String(b.dataset.lang === lang)); });
  if (report) render(report);
}
document.querySelectorAll('.lang button').forEach(b => b.onclick = () => { lang = b.dataset.lang; localStorage.setItem('fg-lang', lang); applyLang(); });

const loc = () => (lang === 'pt' ? 'pt-BR' : 'en-US');
const usd = (v, d = 2) => (v < 0 ? '−' : '') + 'US$ ' + Math.abs(v).toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d });
const bps = (v) => (v == null ? '—' : (v < 0 ? '−' : '') + Math.abs(v).toLocaleString(loc(), { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' bps');
const amt = (v) => v.toLocaleString(loc(), { maximumSignificantDigits: 6 });
const esc = (s) => String(s ?? '').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const solscan = (sig) => `https://solscan.io/tx/${sig}`;
const gtPool = (a) => `https://www.geckoterminal.com/solana/pools/${a}`;
const hhmm = (ts) => new Date(ts * 1000).toLocaleString(loc(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function refText(ref, pool, sym) {
  if (!ref) return '';
  if (ref.peg) return `${esc(sym)}: ${T().peg}`;
  let s = `${esc(sym)}: ${esc(pool?.name || '')}${pool?.dex ? ' (' + esc(pool.dex) + ')' : ''}`;
  if (ref.via) s += ' × SOL/USDC';
  if (ref.granularity >= 3600) s += ` · ${T().hourly}`;
  if (ref.gap) s += ` · ${T().gapW}`;
  return s;
}

function render(rep) {
  const t = T(), tot = rep.totals, sym = (m) => rep.tokens[m]?.symbol || m.slice(0, 4) + '…';
  $('#report').hidden = false;
  $('#repWhen').innerHTML = isSnapshot
    ? `<span class="snap">${t.snapshot} ${new Date(rep.generatedAt).toLocaleString(loc())}</span> · <a href="#" id="rerun">${t.rerun}</a>`
    : `${t.live} ${new Date(rep.generatedAt).toLocaleString(loc())}`;
  const rr = $('#rerun'); if (rr) rr.onclick = (e) => { e.preventDefault(); run(rep.wallet); };
  $('#repSub').innerHTML = `<a href="https://solscan.io/account/${esc(rep.wallet)}" target="_blank" rel="noopener">${esc(rep.wallet)}</a>`;
  const noise = rep.rows.filter(r => r.conf && r.conf.level !== 'low' && r.conf.reasons.includes('inside_candle_range')).length;
  const fees = tot.networkAndTipSol.toLocaleString(loc(), { maximumFractionDigits: 5 });
  $('#stats').innerHTML = `
    <div class="stat"><b>${t.sOf(tot.counted, tot.swaps)}</b><span>${t.sSwaps}</span>${tot.lowConf + tot.unpriced ? `<small>${t.sLow(tot.lowConf, tot.unpriced)}</small>` : ''}</div>
    <div class="stat"><b>${usd(tot.volumeUsd)}</b><span>${t.sVol}</span></div>
    <div class="stat"><b class="${tot.costUsd > 0 ? 'pos' : 'neg'}">${usd(tot.costUsd)}</b><span>${t.sCost}</span><small>${t.sFees(fees)}</small></div>
    <div class="stat"><b class="${tot.costUsd > 0 ? 'pos' : 'neg'}">${bps(tot.bps)}</b><span>${t.sBps}</span><small>${t.sHigh(tot.highConf.swaps, bps(tot.highConf.bps))}</small></div>`;
  $('#verdict').innerHTML = tot.counted ? (tot.costUsd >= 0 ? t.verdict(bps(tot.bps), usd(tot.costUsd), t.sOf(noise, tot.counted)) : t.verdictNeg(bps(-tot.bps), usd(-tot.costUsd))) : (tot.swaps ? t.st.noCount : t.st.none);
  $('#rows tbody').innerHTML = rep.rows.map(r => {
    const s = r.swap, g = sym(s.given.mint), v = sym(s.received.mint);
    const links = `<span class="links"><a href="${solscan(s.signature)}" target="_blank" rel="noopener">Solscan</a>${[r.poolGiven, r.poolRecv].filter(p => p && p.address).map(p => `<a href="${gtPool(p.address)}" target="_blank" rel="noopener">GT ${esc(p.name)}</a>`).join('')}</span>`;
    const pair = `<span class="pair">${amt(s.given.amount)} ${esc(g)}<i>→</i>${amt(s.received.amount)} ${esc(v)}</span>`;
    if (!r.cost) return `<tr class="unpriced"><td>${hhmm(s.blockTime)}</td><td>${pair}</td><td colspan="5">${t.unpriced} · ${t.unpricedWhy[r.unpricedReason] || esc(r.unpricedReason)}</td><td>${links}</td></tr>`;
    const c = r.cost;
    return `<tr class="${r.conf.level === 'low' ? 'lowc' : ''}"><td>${hhmm(s.blockTime)}</td>
      <td>${pair}<span class="meth">${t.meth(refText(r.refGiven, r.poolGiven, g), refText(r.refRecv, r.poolRecv, v))}</span></td>
      <td class="num">${usd(c.givenUsd)}</td><td class="num">${usd(c.receivedUsd)}</td>
      ${r.conf.level === 'low' && Math.abs(c.bps) > 1000 ? `<td class="num">—</td><td class="num">—</td>` : `<td class="num cost ${c.costUsd > 0 ? 'pos' : 'neg'}">${usd(c.costUsd, 3)}<br>${bps(c.bps)}</td>
      <td class="num">${bps(c.bandBps[0])} … ${bps(c.bandBps[1])}</td>`}
      <td><span class="lvl ${r.conf.level}">${t.lv[r.conf.level]}</span>${r.conf.reasons.length ? `<span class="why">${r.conf.reasons.map(x => t.why[x] || x).join(' · ')}</span>` : ''}</td>
      <td>${links}</td></tr>`;
  }).join('');
  const sk = $('#skipped');
  sk.hidden = !rep.skipped.length;
  sk.innerHTML = `<summary>${t.skipped(rep.skipped.length)}</summary><ul>${rep.skipped.map(x => `<li><a href="${solscan(x.signature)}" target="_blank" rel="noopener">${x.signature.slice(0, 10)}…</a> ${t.skipWhy[x.reason] || esc(x.reason)}</li>`).join('')}</ul>`;
}

function status(msg, err) { const el = $('#status'); el.textContent = msg; el.classList.toggle('err', !!err); }

async function run(wallet) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) { status(T().st.bad, true); return; }
  $('#go').disabled = $('#demo').disabled = true;
  try {
    const rep = await analyzeWallet(wallet, {
      limit: 25,
      progress: (p) => { const st = T().st; status(p.step === 'tx' ? st.tx(p.i, p.n) : p.step === 'tokens' ? st.tokens(p.n) : p.step === 'pool' ? st.pool(p.sym) : p.step === 'price' ? st.price(p.i, p.n) : st.sigs); },
      onWait: (ms) => status(T().st.wait(Math.round(ms / 1000))),
    });
    report = rep; isSnapshot = false; render(rep); status(rep.rows.length ? T().st.done : T().st.none);
    history.replaceState(null, '', '?w=' + wallet);
    $('#report').scrollIntoView({ behavior: 'smooth' });
  } catch (e) { console.warn(e); status(e && e.rateLimited ? T().st.rate : T().st.fail, true); }
  finally { $('#go').disabled = $('#demo').disabled = false; }
}

$('#ask').onsubmit = (e) => { e.preventDefault(); run($('#wallet').value.trim()); };
$('#demo').onclick = async () => {
  $('#wallet').value = DEMO;
  const r = await fetch('data/demo.json'); report = await r.json(); isSnapshot = true; render(report); status('');
  if (!QP.has('demo')) $('#report').scrollIntoView({ behavior: 'smooth' });
};
applyLang();
const qw = QP.get('w');
if (qw) { $('#wallet').value = qw; run(qw); } else if (QP.has('demo')) $('#demo').click();
