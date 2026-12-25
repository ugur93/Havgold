// The live services are replaced by stand-ins shaped like their documented answers.
const assert = require('node:assert');
const test = require('node:test'), A = require('node:assert'), E = require('../src/core/engine.js'), { createHmac } = require('node:crypto'), env = {}, S = require('../src/core/live.js')({ env, hmac: (k, t) => createHmac('sha256', k).update(t).digest('hex') });
const J = o => new Response(JSON.stringify(o)); let routes = {}; const seen = [];
globalThis.fetch = async (u, o) => { seen.push([u, o]); for (const k in routes) if (u.includes(k)) return routes[k](u, o); return new Response('{}', { status: 404 }); };
const near = (a, b) => A.ok(Math.abs(a - b) < 1e-9, a + ' ' + b);
test('address types', () => { for (const [a, c] of [['0x' + 'a'.repeat(40), 'evm'], ['bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'btc'], ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'btc'], ['rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh', 'xrp'], ['So11111111111111111111111111111111111111112', 'sol']]) A.equal(S.chainOf(a), c); A.throws(() => S.chainOf('hello')); });
test('bitcoin wallet: balance and history', async () => {
  const a = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
  routes = { '/txs/chain': () => J([{ txid: 't2', status: { block_time: 1710000000 }, vin: [{ prevout: { scriptpubkey_address: a, value: 5e7 } }], vout: [{ scriptpubkey_address: a, value: 2e7 }, { scriptpubkey_address: 'x', value: 2.9e7 }] }, { txid: 't1', status: { block_time: 1700000000 }, vin: [{ prevout: { scriptpubkey_address: 'y', value: 6e7 } }], vout: [{ scriptpubkey_address: a, value: 5e7 }] }]), 'mempool.space': () => J({ chain_stats: { funded_txo_sum: 7e7, spent_txo_sum: 5e7 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 } }) };
  const w = await S.wallet(a); near(w.balances[0].qty, .2); near(w.lines.reduce((s, l) => s + l.change, 0), .2); A.ok(w.full);
});
test('ethereum wallet: coins on several networks add up, spam is dropped, swap is read', async () => {
  const a = '0x' + 'ab'.repeat(20), me = { hash: a }, page = i => J({ items: i, next_page_params: null });
  const main = u => u.includes('//eth.');
  routes = { '/token-balances': u => J(main(u) ? [{ token: { type: 'ERC-20', symbol: 'LINK', name: 'Chainlink', decimals: '18', exchange_rate: '20', address_hash: '0xL' }, value: '5000000000000000000' }, { token: { type: 'ERC-20', symbol: 'visit scam.com', decimals: '18', exchange_rate: null, address_hash: '0xS' }, value: '9' }] : []),
    '/internal-transactions': () => page([]), '/token-transfers': u => page(main(u) ? [{ timestamp: '2024-01-01T00:00:00Z', transaction_hash: 'h1', from: { hash: '0xpool' }, to: me, token: { symbol: 'LINK', address_hash: '0xL', decimals: '18' }, total: { value: '5000000000000000000', decimals: '18' } }] : []),
    '/transactions': u => page(main(u) ? [{ status: 'ok', timestamp: '2024-01-01T00:00:00Z', hash: 'h1', from: me, to: { hash: '0xpool' }, value: '50000000000000000', fee: { value: '1000000000000000' } }] : []), '/addresses/': () => J({ coin_balance: '1000000000000000000', exchange_rate: '3000' }) };
  const w = await S.wallet(a); near(w.balances.find(b => b.coin === 'ETH').qty, 4); near(w.balances.find(b => b.coin === 'LINK').qty, 5); A.equal(w.balances.length, 4); A.deepEqual(w.failed, ['Avalanche']);
  const t = E.ledger(w.lines, 'Wallet'); A.ok(t.some(x => x.type === 'buy' && x.key === 'LINK' && x.qty === 5)); A.ok(t.some(x => x.type === 'sell' && x.key === 'ETH' && x.qty === .05));
});
test('binance and firi sync', async () => {
  Object.assign(env, { BINANCE_API_KEY: 'k', BINANCE_SECRET: 's', FIRI_API_KEY: 'f', FIRI_SECRET: 'x', FIRI_CLIENT_ID: 'c' });
  routes = { '/time': () => J({ serverTime: Date.now() }), '/account': () => J({ balances: [{ asset: 'BTC', free: '0.1', locked: '0' }] }), exchangeInfo: () => J({ symbols: [{ symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT' }, { symbol: 'XUSDT', baseAsset: 'X', quoteAsset: 'USDT' }] }), myTrades: () => J([{ id: 1, qty: '0.1', quoteQty: '4000', commission: '0.0001', commissionAsset: 'BTC', time: 1704067200000, isBuyer: true }]),
    'history/transactions/2024': () => J([{ id: 'a', amount: '0.01', amount_currency: 'BTC', type: 'Match', date: '2024-01-01T10:00:00Z', details: { match_id: 'm' } }, { id: 'b', amount: '-5000', amount_currency: 'NOK', type: 'Match', date: '2024-01-01T10:00:00Z', details: { match_id: 'm' } }]), 'history/transactions': () => J([]), '/v2/balances': () => J([{ currency: 'BTC', balance: '0.01' }]) };
  const b = E.ledger((await S.binance()).lines, 'Binance').find(t => t.type === 'buy'); near(b.price, 40000);
  const f = E.ledger((await S.firi()).lines, 'Firi')[0]; near(f.price, 500000); A.equal(f.cur, 'NOK'); A.ok(seen.at(-1)[1].headers['firi-user-signature'].length === 64);
});
test('share prices skip empty days', async () => {
  routes = { 'finance/chart': () => J({ chart: { result: [{ meta: { currency: 'NOK', gmtoffset: 3600, longName: 'Equinor' }, timestamp: [1704096000, 1704182400], indicators: { quote: [{ open: [1, null], high: [2, null], low: [1, null], close: [2, null], volume: [5, null] }] } }] } }) };
  const c = await S.candles('stock', 'EQNR.OL', 5); A.equal(c.candles.length, 1); A.equal(c.cur, 'NOK');
});

test('avalanche: swap and gas', async () => {
  const a = '0x' + 'cd'.repeat(20), R = r => J({ status: '1', result: r }), t = { hash: 'h', timeStamp: '1704067200', isError: '0' };
  routes = { 'action=balance': () => R('1000000000000000000'), 'action=txlistinternal': () => R([]), 'action=txlist&': () => R([{ ...t, from: a, to: '0xdex', value: '2000000000000000000', gasUsed: '100000', gasPrice: '25000000000' }]), 'action=tokentx': () => R([{ ...t, from: '0xdex', to: a, value: '70000000', tokenDecimal: '6', tokenSymbol: 'USDC', tokenName: 'USD Coin', contractAddress: '0xU' }]), dexscreener: () => J([{ baseToken: { address: '0xu', symbol: 'USDC' }, priceUsd: '1', liquidity: { usd: 1e6 } }]) };
  const w = await S.wallet(a), l = E.ledger(w.lines, 'W'); near(w.balances.find(b => b.coin === 'USDC').qty, 70); const s = l.find(x => x.type === 'sell'); A.equal(s.key, 'AVAX'); near(s.price, 35); A.ok(l.some(x => x.isFee && Math.abs(x.qty - .0025) < 1e-9));
});
test('cardano: payments, fee and staking rewards match the balance', async () => {
  const k = 'stake1uxxx', me = v => ({ stake_addr: k, value: String(v), asset_list: [] });
  routes = { address_info: () => J([{ balance: '1', stake_address: k }]), account_info: () => J([{ total_balance: '62800000' }]), account_txs: () => J([{ tx_hash: 'a' }, { tx_hash: 'b' }]), account_reward_history: () => J([{ earned_epoch: 400, spendable_epoch: 402, amount: '3000000' }]),
    tx_info: () => J([{ tx_hash: 'a', tx_timestamp: 1650000000, fee: '170000', inputs: [], outputs: [me(100e6)], withdrawals: [] }, { tx_hash: 'b', tx_timestamp: 1700000000, fee: '200000', inputs: [me(100e6)], outputs: [me(62.8e6), { stake_addr: 'x', value: '40000000' }], withdrawals: [{ amount: '3000000', stake_addr: k }] }]) };
  const w = await S.wallet('addr1' + 'q'.repeat(60)); near(w.lines.reduce((s, l) => s + l.change, 0), 62.8); A.equal(w.lines.filter(l => l.kind === 'income').length, 1); near(w.lines.find(l => l.fee).change, -.2);
});
test('norges bank rates per 100 units', async () => { routes = { 'norges-bank': () => new Response('FREQ;TIME_PERIOD;OBS_VALUE;UNIT_MULT\nB;2024-01-02;98.5;2') }; const c = await S.candles('fx', 'SEKNOK=X', 5); near(c.candles[0].c, .985); });

test('Kraken ledger: signature, pages, fees, staking and moves inside Kraken', async () => {
  const crypto = require('node:crypto'), sign512 = (k, p, n, b) => crypto.createHmac('sha512', Buffer.from(k, 'base64')).update(Buffer.concat([Buffer.from(p), crypto.createHash('sha256').update(n + b).digest()])).digest('base64');
  // The example from Kraken's own documentation.
  assert.equal(sign512('kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==', '/0/private/AddOrder', '1616492376594', 'nonce=1616492376594&ordertype=limit&pair=XBTUSD&price=37500&type=buy&volume=1.25'), '4/dpxb3iT4tp/ZCVEwSnEsLxx0bqyhLpdfOpc6fn7OR8+UClSV5n9E6aSS8MPtnRfp32bAb0nmbRn6H8ndwLUQ==');
  const x = (type, asset, amount, fee, refid, subtype = '') => ({ type, asset, amount: String(amount), fee: String(fee), refid, subtype, time: 1704200000.5 }), L = { a: x('trade', 'ZEUR', -100, 0.4, 'T1'), b: x('trade', 'XXBT', 0.01, 0, 'T1'), c: x('staking', 'DOT.S', 1, 0, 'S1'), d: x('transfer', 'DOT', -5, 0, 'M1', 'spottostaking'), e: x('transfer', 'DOT.S', 5, 0, 'M2', 'stakingfromspot') }, old = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: [], result: { ledger: L, count: 5 } }));
  try { const r = await require('../src/core/live')({ env: { KRAKEN_API_KEY: 'k', KRAKEN_SECRET: 'c2VjcmV0' }, sign512 }).kraken(); assert.equal(r.lines.length, 4); assert.deepEqual(r.lines.map(l => [l.coin, l.change]), [['EUR', -100], ['EUR', -0.4], ['BTC', 0.01], ['DOT', 1]]); assert.equal(r.lines[3].kind, 'income'); assert.equal(r.balances.find(b => b.coin === 'DOT').qty, 1); } finally { globalThis.fetch = old; }
});
