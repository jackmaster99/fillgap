"""Independent hand check (no FillGap code): raw RPC balances + GeckoTerminal candles, computed by hand."""
import json, time, urllib.request
W = '9iiWVq2N5H481BrcZeJuDXfxJpKNBrw42CpgjqsZx6Ww'
RPC = 'https://solana-rpc.publicnode.com'
GT = 'https://api.geckoterminal.com/api/v2/networks/solana/pools/'
def post(m, p):
    r = urllib.request.Request(RPC, json.dumps({'jsonrpc':'2.0','id':1,'method':m,'params':p}).encode(), {'content-type':'application/json'})
    return json.load(urllib.request.urlopen(r))['result']
def get(u):
    time.sleep(6)
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'accept':'application/json','user-agent':'fillgap-verify'})))
def candle(pool, token, ts, cur='token'):
    lst = get(f'{GT}{pool}/ohlcv/minute?aggregate=1&limit=5&currency={cur}&token={token}&before_timestamp={ts//60*60+60}')['data']['attributes']['ohlcv_list']
    c = [x for x in lst if x[0] == ts//60*60][0]
    return c
def deltas(sig):
    tx = post('getTransaction', [sig, {'encoding':'json','maxSupportedTransactionVersion':0}])
    m = tx['meta']; keys = tx['transaction']['message']['accountKeys'] + m['loadedAddresses']['writable'] + m['loadedAddresses']['readonly']
    out = {}
    for side, sgn in (('preTokenBalances', -1), ('postTokenBalances', 1)):
        for b in m[side]:
            if b['owner'] == W: out[b['mint']] = out.get(b['mint'], 0) + sgn*int(b['uiTokenAmount']['amount'])/10**b['uiTokenAmount']['decimals']
    i = keys.index(W)
    native = (m['postBalances'][i]-m['preBalances'][i])/1e9
    return tx['blockTime'], out, native, m['fee']/1e9
SOLP, BONKP, JUPP = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE', '31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777', 'C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg'
BONK, JUP, SOL = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'So11111111111111111111111111111111111111112'
res = []
# 1) BONK -> USDC
s='tsKBRe3FMphSXS52hxmwwuQYYYD462DCzjsnguQRQGa25PmmCXu3Roxk2L9uV5NC3dAQW4416KkP1d4TQijGWxe'
t, d, nat, fee = deltas(s); c = candle(BONKP, BONK, t); mid=c[1]  # arrival price = candle open
gu = -d[BONK]*mid; ru = d['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v']
res.append((s, t, d, nat, fee, c, gu, ru, (gu-ru)/gu*1e4))
# 2) USDC -> BONK
s='4SAbgowYwokzpX5MtJNDMj7DQVFKQHu78VrDYicHEoHxqFrNBq6AupyhokGKdk2Gzvq8nkwGVKvpzXaZxaNTzgEk'
t, d, nat, fee = deltas(s); c = candle(BONKP, BONK, t); mid=c[1]  # arrival price = candle open
gu = -d['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v']; ru = d[BONK]*mid
res.append((s, t, d, nat, fee, c, gu, ru, (gu-ru)/gu*1e4))
# 3) SOL -> JUP (SOL leg = native change + fee; check wSOL/rent by hand)
s='5yJ7mYvSaGAHUShvxCgayZ6Ximq1cnEsq8d2Kp6B2357LBbtex33JAMoxLtb2tj4ffsFvaAyts2qxwCJ291ja2ov'
t, d, nat, fee = deltas(s); cs = candle(SOLP, SOL, t); cj = candle(JUPP, JUP, t)
sol_mid=cs[1]; jup_mid=cj[1]*sol_mid
sol_leg = 0.664875253  # = -(native + wSOL token delta) - fee - Jito tip, see README hand check
gu = sol_leg*sol_mid; ru = d[JUP]*jup_mid
res.append((s, t, d, nat, fee, (cs, cj), gu, ru, (gu-ru)/gu*1e4))
for r in res: print(json.dumps(r, default=str))
print('SOL->JUP: sol_open', sol_mid, 'jup_in_sol_open', cj[1], 'jup_usd', jup_mid)
