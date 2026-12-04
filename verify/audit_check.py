"""Audit hand check #2 (independent of FillGap code).
Raw Solana RPC (encoding=json) for balance deltas; candles from the CoinGecko *Pro* onchain API
(pro-api.coingecko.com, different host from the keyless GeckoTerminal calls the app makes).
Key is read from env file, never printed."""
import json, os, sys, time, urllib.request
W = 'CiNxknJj1E57wfWv7P1vR7mYg7yJ5BuTS6nr5i1AQ728'
RPC = 'https://solana-rpc.publicnode.com'
env = dict(l.strip().split('=', 1) for l in open('/home/box/secrets/coingecko.env') if '=' in l)
KEY = env['COINGECKO_API_KEY'].strip('"\''); BASE = env.get('COINGECKO_BASE_URL', 'https://pro-api.coingecko.com/api/v3').strip('"\'').rstrip('/')
def rpc(m, p):
    r = urllib.request.Request(RPC, json.dumps({'jsonrpc':'2.0','id':1,'method':m,'params':p}).encode(), {'content-type':'application/json'})
    return json.load(urllib.request.urlopen(r))['result']
def cg(path):
    time.sleep(0.4)
    r = urllib.request.Request(BASE + path, headers={'x-cg-pro-api-key': KEY, 'accept': 'application/json'})
    return json.load(urllib.request.urlopen(r))
def deltas(sig):
    tx = rpc('getTransaction', [sig, {'encoding':'json','maxSupportedTransactionVersion':0}])
    m = tx['meta']; d = {}
    for side, sg in (('preTokenBalances', -1), ('postTokenBalances', 1)):
        for b in m[side]:
            if b['owner'] == W: d[b['mint']] = d.get(b['mint'], 0) + sg*int(b['uiTokenAmount']['amount'])/10**b['uiTokenAmount']['decimals']
    return tx['blockTime'], d, m['fee']/1e9
def candle(pool, token, ts, cur='token'):
    j = cg(f'/onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=1&limit=3&currency={cur}&token={token}&before_timestamp={ts//60*60+60}')
    c = [x for x in j['data']['attributes']['ohlcv_list'] if x[0] == ts//60*60]
    return c[0] if c else None
USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'; JUP='JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'; SOL='So11111111111111111111111111111111111111112'
JUPSOL='C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg'; SOLUSDC='Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE'
# a second, independent reference: deepest JUP/USDC pool by 24h volume
tp = cg(f'/onchain/networks/solana/tokens/{JUP}/pools?sort=h24_volume_usd_desc')['data']
jupusdc = next(p for p in tp if p['attributes']['name'].startswith('JUP / USDC') and float(p['attributes']['reserve_in_usd']) > 200000)
JUPUSDC = jupusdc['attributes']['address']; print('JUP/USDC reference pool', JUPUSDC, jupusdc['relationships']['dex']['data']['id'], round(float(jupusdc['attributes']['reserve_in_usd'])))
out = []
for sig_prefix in sys.argv[1:]:
    sigs = rpc('getSignaturesForAddress', [W, {'limit': 25}]); sig = next(s['signature'] for s in sigs if s['signature'].startswith(sig_prefix))
    t, d, fee = deltas(sig)
    jup, usdc = d.get(JUP, 0), d.get(USDC, 0)
    cs, cj = candle(SOLUSDC, SOL, t), candle(JUPSOL, JUP, t)
    p_chain = cj[1] * cs[1]                       # JUP/SOL open x SOL/USDC open
    cu = candle(JUPUSDC, JUP, t)                  # direct JUP/USDC open
    p_direct = cu[1] if cu else None
    if usdc < 0: given, recvd_units = -usdc, jup; rec = lambda p: recvd_units*p; cost = lambda p: (given - rec(p))/given*1e4
    else: given_units, recv = -jup, usdc; cost = lambda p: (given_units*p - recv)/(given_units*p)*1e4
    row = dict(sig=sig[:10], t=t, jup=jup, usdc=usdc, p_chain=p_chain, p_direct=p_direct, bps_chain=round(cost(p_chain),2), bps_direct=round(cost(p_direct),2) if p_direct else None, fee=fee)
    print(json.dumps(row)); out.append(row)
json.dump(out, open('/workspace/fillgap/verify/audit_check.out.json','w'), indent=1)
