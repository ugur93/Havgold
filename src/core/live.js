// Live prices, wallets and exchanges. Runs on the phone itself, and behind the web version's API routes.
// env holds the person's own keys, hmac(secret, text) returns SHA-256 in hex, sign512 is Kraken's signature.
// Each exchange takes peek: then it returns only the balances, a cheap way to see whether anything happened.
module.exports = function createLive({ env = {}, hmac, sign512 } = {}) {
/* ---------- helpers ---------- */
const day = t => new Date(t).toISOString().slice(0, 10);
const wait = ms => new Promise(r => setTimeout(r, ms));
class Say extends Error { } // an error whose text is meant for the person
async function get(url, opt = {}, tries = 2, text = false) {
  const host = new URL(url).host;
  for (let i = 0; ; i++) {
    let r; try { const c = new AbortController(), tm = setTimeout(() => c.abort(), 20000); try { r = await fetch(url, { ...opt, signal: c.signal }); } finally { clearTimeout(tm); } } catch (e) { if (i < tries) { await wait(500 * (i + 1)); continue; } throw new Say(`${host} did not answer.`); }
    if (r.ok) return text ? r.text() : r.json();
    if ((r.status === 429 || r.status >= 500) && i < tries) { await wait(1500 * (i + 1)); continue; }
    const body = (await r.text().catch(() => '')).slice(0, 200); const e = new Say(`${host} answered ${r.status}${r.status === 429 ? ' (too many requests, try again in a minute)' : ''}. ${body}`); e.status = r.status; throw e;
  }
}
const cache = new Map();
async function cached(k, ms, f) {
  const c = cache.get(k); if (c && Date.now() - c.at < ms) return c.v;
  try { const v = await f(); cache.set(k, { v, at: Date.now() }); return v; } catch (e) { if (c) return c.v; throw e; }
}
const UA = { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' } };

/* ---------- prices ---------- */
async function yahoo(sym, years) {
  const p1 = Math.floor(Date.now() / 1000 - years * 366 * 86400);
  const j = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=split`, UA);
  const r = j.chart?.result?.[0]; if (!r?.timestamp) throw new Say(`No prices for ${sym}.`);
  const q = r.indicators.quote[0], off = r.meta.gmtoffset || 0; let cur = r.meta.currency, k = 1; if (cur === 'GBp') { cur = 'GBP'; k = .01; }
  const out = []; r.timestamp.forEach((t, i) => { if (q.close[i] == null) return; const d = day((t + off) * 1000), c = { t: d, o: (q.open[i] ?? q.close[i]) * k, h: (q.high[i] ?? q.close[i]) * k, l: (q.low[i] ?? q.close[i]) * k, c: q.close[i] * k, v: q.volume[i] || 0 }; if (out.at(-1)?.t === d) out[out.length - 1] = c; else out.push(c); });
  return { cur, name: r.meta.longName || r.meta.shortName || sym, candles: out };
}
async function binanceCandles(coin, years) {
  let end = Date.now(); const min = end - years * 366 * 864e5; let all = [];
  for (let i = 0; i < 12 && end > min; i++) {
    const a = await get(`https://data-api.binance.vision/api/v3/klines?symbol=${coin}USDT&interval=1d&limit=1000&endTime=${end}`, {}, 1);
    if (!a.length) break; all = a.concat(all); end = a[0][0] - 1; if (a.length < 1000) break;
  }
  if (!all.length) throw new Say(`No prices for ${coin}.`);
  return { cur: 'USD', name: coin, candles: all.filter(k => k[0] >= min).map(k => ({ t: day(k[0]), o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })) };
}
// Norges Bank's daily rates are the ones the tax return asks for.
async function norgesBank(cur, years) {
  const s = await get(`https://data.norges-bank.no/api/data/EXR/B.${cur}.NOK.SP?startPeriod=${day(Date.now() - years * 366 * 864e5)}&format=csv&locale=en`, {}, 1, true), [h, ...rows] = s.trim().split(/\r?\n/).map(l => l.split(';').map(x => x.replace(/^"|"$/g, '')));
  const T = h.indexOf('TIME_PERIOD'), V = h.indexOf('OBS_VALUE'), U = h.indexOf('UNIT_MULT'); if (T < 0 || V < 0) throw new Say('Norges Bank answered in an unknown form.');
  const out = rows.map(r => { const c = parseFloat(r[V].replace(',', '.')) / 10 ** (+r[U] || 0); return { t: r[T], o: c, h: c, l: c, c, v: 0 }; }).filter(x => x.c > 0).sort((a, b) => a.t < b.t ? -1 : 1); if (!out.length) throw new Say(`No rate for ${cur}.`);
  return { cur: 'NOK', name: cur, candles: out };
}
const candles = (kind, sym, years) => cached(`c:${kind}:${sym}:${years}`, 120e3, async () => {
  if (kind === 'fx' && /^[A-Z]{3}NOK=X$/.test(sym)) try { return await norgesBank(sym.slice(0, 3), years); } catch { return yahoo(sym, years); }
  if (kind !== 'crypto') return yahoo(sym, years);
  if (['USDT', 'USDC', 'DAI', 'BUSD', 'FDUSD'].includes(sym)) return yahoo(sym + '-USD', years);
  try { return await binanceCandles(sym, years); } catch { return yahoo(sym + '-USD', years); }
});
const search = q => cached('s:' + q, 864e5, async () => {
  const j = await get(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0`, UA);
  return (j.quotes || []).filter(x => x.symbol).map(x => ({ sym: x.symbol, name: x.longname || x.shortname || x.symbol, ex: x.exchDisp || x.exchange, kind: x.quoteType }));
});

/* ---------- wallets: public addresses only ---------- */
const EVM = [['eth', 1, 'Ethereum', 'ETH'], ['base', 8453, 'Base', 'ETH'], ['arbitrum', 42161, 'Arbitrum', 'ETH'], ['optimism', 10, 'Optimism', 'ETH'], ['polygon', 137, 'Polygon', 'POL'], ['gnosis', 100, 'Gnosis', 'DAI']];
const isCurrency = s => /^[A-Z0-9.]{2,12}$/i.test(s || '');
function chainOf(a) {
  if (/^0x[0-9a-f]{40}$/i.test(a)) return 'evm';
  if (/^(bc1[a-z0-9]{20,80}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(a)) return 'btc';
  if (/^(ltc1[a-z0-9]{20,80}|[LM][1-9A-HJ-NP-Za-km-z]{26,33})$/.test(a)) return 'ltc';
  if (/^D[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) return 'doge';
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) return 'trx';
  if (/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a)) return 'xrp';
  if (/^(addr1|stake1)[a-z0-9]{40,}$/.test(a)) return 'ada';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return 'sol';
  if (/^[xyz]pub/.test(a)) throw new Say('Extended keys (xpub) are not supported. Add the single addresses instead.');
  throw new Say('I do not recognise that address. Supported: Bitcoin, Litecoin, Dogecoin, Ethereum and its networks, Avalanche, Solana, XRP, Cardano, Tron.');
}
async function mempool(host, a, coin) {
  const s = await get(`https://${host}/api/address/${a}`), bal = (s.chain_stats.funded_txo_sum - s.chain_stats.spent_txo_sum + s.mempool_stats.funded_txo_sum - s.mempool_stats.spent_txo_sum) / 1e8;
  const lines = []; let last = '', full = false;
  for (let p = 0; p < 20; p++) {
    const txs = await get(`https://${host}/api/address/${a}/txs/chain${last ? '/' + last : ''}`);
    for (const t of txs) {
      let d = 0; t.vin.forEach(v => { if (v.prevout?.scriptpubkey_address === a) d -= v.prevout.value; }); t.vout.forEach(v => { if (v.scriptpubkey_address === a) d += v.value; });
      if (d) lines.push({ date: day(t.status.block_time * 1000), time: String(t.status.block_time), group: t.txid, coin, change: d / 1e8 });
    }
    if (txs.length < 25) { full = true; break; } last = txs.at(-1).txid;
  }
  return { balances: [{ coin, qty: bal }], lines, full };
}
async function evm([sub, id, net, coin], a) {
  const key = env.BLOCKSCOUT_KEY, url = (p, q = {}) => { const u = new URL((key ? `https://api.blockscout.com/${id}` : `https://${sub}.blockscout.com`) + `/api/v2/addresses/${a}${p}`); if (key) q = { ...q, apikey: key }; for (const k in q) if (q[k] != null) u.searchParams.set(k, q[k]); return u.href; };
  let info; try { info = await get(url('')); } catch (e) { if (e.status === 404) return { balances: [], lines: [], full: true, net }; throw e; }
  const balances = [{ coin, net, qty: Number(info.coin_balance || 0) / 1e18, usd: +info.exchange_rate || null }], known = new Set();
  for (const t of await get(url('/token-balances'))) {
    const k = t.token, usd = +k.exchange_rate, qty = Number(t.value) / 10 ** (+k.decimals || 0);
    // Unpriced or dust tokens are nearly always spam airdrops.
    if (k.type !== 'ERC-20' || !usd || qty * usd < 1 || !isCurrency(k.symbol)) continue;
    const addr = (k.address_hash || k.address || '').toLowerCase(); known.add(addr); balances.push({ coin: k.symbol.toUpperCase(), name: k.name, net, qty, usd });
  }
  const me = a.toLowerCase(), lines = []; let full = true;
  const pages = async (p, q, f) => { let n = null; for (let i = 0; i < 6; i++) { const j = await get(url(p, { ...q, ...n })); (j.items || []).forEach(f); n = j.next_page_params; if (!n) return; } full = false; };
  const native = (t, h) => { const v = Number(t.value || 0) / 1e18, d = (t.to?.hash?.toLowerCase() === me ? v : 0) - (t.from?.hash?.toLowerCase() === me ? v : 0); if (d) lines.push({ date: day(t.timestamp), time: t.timestamp, group: h, coin, change: d }); };
  const mine = new Set(); // transactions this wallet signed: their tokens are real trades, not spam
  await pages('/transactions', {}, t => {
    if (t.from?.hash?.toLowerCase() === me && t.status !== 'error') mine.add(t.hash);
    if (t.status !== 'error') native(t, t.hash);
    if (t.from?.hash?.toLowerCase() === me && t.fee?.value) lines.push({ date: day(t.timestamp), time: t.timestamp, group: t.hash, coin, change: -Number(t.fee.value) / 1e18, fee: true });
  });
  await pages('/internal-transactions', {}, t => { if (t.success !== false) native(t, t.transaction_hash); });
  await pages('/token-transfers', { type: 'ERC-20' }, t => {
    const ad = (t.token?.address_hash || t.token?.address || '').toLowerCase(); if (!(known.has(ad) || mine.has(t.transaction_hash)) || !isCurrency(t.token?.symbol)) return;
    const v = Number(t.total?.value || 0) / 10 ** (+(t.total?.decimals ?? t.token.decimals) || 0), d = (t.to?.hash?.toLowerCase() === me ? v : 0) - (t.from?.hash?.toLowerCase() === me ? v : 0);
    if (d) lines.push({ date: day(t.timestamp), time: t.timestamp, group: t.transaction_hash, coin: t.token.symbol.toUpperCase(), change: d });
  });
  return { balances, lines: lines.map(l => ({ ...l, group: sub + l.group })), full, net };
}
// Avalanche C-Chain through Routescan (no key; two calls a second).
async function avalanche(a) {
  const base = 'https://api.routescan.io/v2/network/mainnet/evm/43114/etherscan/api?module=account&address=' + a, me = a.toLowerCase(), lines = []; let full = true;
  const list = async act => { const out = []; for (let p = 1; p <= 10; p++) { const r = (await get(`${base}&action=${act}&startblock=0&endblock=999999999&sort=asc&page=${p}&offset=1000`)).result; await wait(550); if (!Array.isArray(r)) break; out.push(...r); if (r.length < 1000) return out; if (p === 10) full = false; } return out; };
  const qty = Number((await get(base + '&action=balance')).result || 0) / 1e18; await wait(550);
  const txs = await list('txlist'), inner = await list('txlistinternal'), toks = await list('tokentx'); if (!txs.length && !toks.length && !inner.length && !qty) return { balances: [], lines: [], full, net: 'Avalanche' };
  const L = (t, coin, d, x = {}) => d && lines.push({ date: day(t.timeStamp * 1000), time: String(t.timeStamp), group: 'avax' + (t.hash || t.transactionHash), coin, change: d, ...x }), dir = (t, v) => (t.to?.toLowerCase() === me ? v : 0) - (t.from?.toLowerCase() === me ? v : 0), mine = new Set();
  for (const t of txs) { if (t.isError !== '1') { L(t, 'AVAX', dir(t, Number(t.value) / 1e18)); if (t.from.toLowerCase() === me) mine.add(t.hash); } if (t.from.toLowerCase() === me) L(t, 'AVAX', -Number(t.gasUsed) * Number(t.gasPrice) / 1e18, { fee: true }); }
  for (const t of inner) if (t.isError !== '1') L(t, 'AVAX', dir(t, Number(t.value) / 1e18));
  const held = {}; for (const t of toks) { const h = held[t.contractAddress.toLowerCase()] ??= { sym: t.tokenSymbol, name: t.tokenName, qty: 0 }; h.qty += dir(t, Number(t.value) / 10 ** +t.tokenDecimal); }
  const ids = Object.keys(held).filter(k => held[k].qty > 1e-9 && isCurrency(held[k].sym)).slice(0, 150), best = {};
  for (let i = 0; i < ids.length; i += 30) try { for (const p of await get('https://api.dexscreener.com/tokens/v1/avalanche/' + ids.slice(i, i + 30).join(','))) { const k = p.baseToken?.address?.toLowerCase(); if (held[k] && (p.liquidity?.usd || 0) > (best[k]?.liquidity?.usd || 5000)) best[k] = p; } } catch { full = false; }
  const balances = [{ coin: 'AVAX', net: 'Avalanche', qty }]; for (const k in best) { const usd = +best[k].priceUsd; if (usd * held[k].qty >= 1) balances.push({ coin: held[k].sym.toUpperCase(), name: held[k].name, net: 'Avalanche', qty: held[k].qty, usd }); }
  for (const t of toks) if ((mine.has(t.hash) || balances.some(b => best[t.contractAddress.toLowerCase()] && b.coin === t.tokenSymbol.toUpperCase())) && isCurrency(t.tokenSymbol)) L(t, t.tokenSymbol.toUpperCase(), dir(t, Number(t.value) / 10 ** +t.tokenDecimal));
  return { balances, lines, full, net: 'Avalanche' };
}
// Cardano: one address leads to the whole wallet through its stake key.
async function cardano(a) {
  const K = 'https://api.koios.rest/api/v1', epoch = n => Date.UTC(2020, 6, 29, 21, 44, 51) + (n - 208) * 5 * 864e5, lines = []; let stake = a.startsWith('stake1') ? a : null, bal = 0;
  if (!stake) { const i = (await post(K + '/address_info', { _addresses: [a] }))[0]; stake = i?.stake_address || null; bal = (i?.balance || 0) / 1e6; }
  let txs = [], rewards = null;
  if (stake) {
    const i = (await post(K + '/account_info', { _stake_addresses: [stake] }))[0]; if (i) bal = i.total_balance / 1e6;
    for (let o = 0; o < 10000; o += 1000) { const p = await get(`${K}/account_txs?_stake_address=${stake}&offset=${o}&limit=1000`); txs.push(...p); if (p.length < 1000) break; }
    for (const p of ['/account_reward_history', '/account_rewards']) if (!rewards) try { const r = await post(K + p, { _stake_addresses: [stake] }); rewards = r.flatMap(x => x.rewards || (x.amount ? [x] : [])); } catch { }
    (rewards || []).forEach((r, n) => { const t = epoch(+r.spendable_epoch); if (t <= Date.now() && +r.amount) lines.push({ date: day(t), time: new Date(t).toISOString(), group: 'rw' + r.earned_epoch + n, coin: 'ADA', change: r.amount / 1e6, kind: 'income' }); });
  } else txs = await post(K + '/address_txs', { _addresses: [a] });
  const own = x => stake ? x.stake_addr === stake : x.payment_addr?.bech32 === a, held = {}, hex = h => { const s = (h || '').replace(/../g, x => String.fromCharCode(parseInt(x, 16))).replace(/^[^\x20-\x7e]+/, ''); return isCurrency(s) ? s.toUpperCase() : null; };
  const ids = [...new Set(txs.map(t => t.tx_hash))];
  for (let i = 0; i < ids.length; i += 40) for (const t of await post(K + '/tx_info', { _tx_hashes: ids.slice(i, i + 40), _inputs: true, _assets: true, _withdrawals: true })) {
    let d = 0, sent = false; const as = {}; for (const [l, s] of [[t.inputs, -1], [t.outputs, 1]]) for (const x of l || []) if (own(x)) { d += s * x.value; if (s < 0) sent = true; for (const y of x.asset_list || []) { const c = +y.decimals > 0 && hex(y.asset_name); if (c) as[c] = (as[c] || 0) + s * y.quantity / 10 ** y.decimals; } }
    const w = (t.withdrawals || []).filter(x => (x.stake_addr?.bech32 || x.stake_addr) === stake).reduce((s, x) => s + +x.amount, 0), b = { date: day(t.tx_timestamp * 1000), time: String(t.tx_timestamp), group: t.tx_hash }, fee = sent ? +t.fee : 0;
    // Rewards are counted when earned, so taking them out is not new money.
    const rest = d - w + fee + (t.deposit > 0 && sent ? +t.deposit : 0); if (rewards === null && w) lines.push({ ...b, group: 'w' + b.group, coin: 'ADA', change: w / 1e6, kind: 'income' });
    if (Math.abs(rest) > 1) lines.push({ ...b, coin: 'ADA', change: rest / 1e6 }); if (fee) lines.push({ ...b, coin: 'ADA', change: -fee / 1e6, fee: true });
    for (const c in as) if (Math.abs(as[c]) > 1e-9) { lines.push({ ...b, coin: c, change: as[c] }); held[c] = (held[c] || 0) + as[c]; }
  }
  return { balances: [{ coin: 'ADA', net: 'Cardano', qty: bal }, ...Object.entries(held).filter(x => x[1] > 1e-9).map(([coin, qty]) => ({ coin, net: 'Cardano', qty }))], lines, full: true };
}
const post = (u, b) => get(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
async function solana(a) {
  const rpc = env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com', call = (method, params) => post(rpc, { jsonrpc: '2.0', id: 1, method, params }).then(j => { if (j.error) throw new Say('Solana: ' + j.error.message); return j.result; });
  const balances = [{ coin: 'SOL', net: 'Solana', qty: (await call('getBalance', [a])).value / 1e9 }], mints = {};
  for (const p of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'])
    for (const x of (await call('getTokenAccountsByOwner', [a, { programId: p }, { encoding: 'jsonParsed' }])).value) { const i = x.account.data.parsed.info, q = i.tokenAmount.uiAmount; if (q) mints[i.mint] = (mints[i.mint] || 0) + q; }
  const ids = Object.keys(mints);
  for (let i = 0; i < ids.length && i < 150; i += 30) {
    const best = {}; for (const p of await get('https://api.dexscreener.com/tokens/v1/solana/' + ids.slice(i, i + 30).join(','))) { const m = p.baseToken?.address; if (mints[m] && (p.liquidity?.usd || 0) > (best[m]?.liquidity?.usd || 5000)) best[m] = p; }
    for (const m in best) { const usd = +best[m].priceUsd, s = best[m].baseToken.symbol; if (usd * mints[m] >= 1 && isCurrency(s)) balances.push({ coin: s.toUpperCase(), name: best[m].baseToken.name, net: 'Solana', qty: mints[m], usd }); }
  }
  return { balances, lines: [], full: false };
}
async function wallet(a) {
  const c = chainOf(a), one = (coin, qty) => ({ balances: [{ coin, qty }], lines: [], full: false });
  if (c === 'btc') return { chain: 'Bitcoin', ...await mempool('mempool.space', a, 'BTC') };
  if (c === 'ltc') return { chain: 'Litecoin', ...await mempool('litecoinspace.org', a, 'LTC') };
  if (c === 'doge') return { chain: 'Dogecoin', ...one('DOGE', (await get(`https://api.blockcypher.com/v1/doge/main/addrs/${a}/balance`)).final_balance / 1e8) };
  if (c === 'xrp') { const j = await post('https://xrplcluster.com', { method: 'account_info', params: [{ account: a, ledger_index: 'validated' }] }); if (!j.result?.account_data) throw new Say('That XRP account was not found.'); return { chain: 'XRP Ledger', ...one('XRP', j.result.account_data.Balance / 1e6) }; }
  if (c === 'ada') return { chain: 'Cardano', ...await cardano(a) };
  if (c === 'trx') { const j = await get(`https://api.trongrid.io/v1/accounts/${a}`), d = j.data?.[0] || {}, r = one('TRX', (d.balance || 0) / 1e6), u = (d.trc20 || []).find(x => x.TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t); if (u) r.balances.push({ coin: 'USDT', net: 'Tron', qty: +Object.values(u)[0] / 1e6 }); return { chain: 'Tron', ...r }; }
  if (c === 'sol') return { chain: 'Solana', ...await solana(a) };
  const rs = await Promise.allSettled([...EVM.map(n => evm(n, a)), avalanche(a)]), ok = rs.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw rs[0].reason;
  // The same coin on several networks is one holding.
  const sum = {}; ok.flatMap(r => r.balances).filter(b => b.qty > 0).forEach(b => { const s = sum[b.coin] ??= { ...b, qty: 0 }; s.qty += b.qty; });
  return { chain: 'Ethereum networks and Avalanche', balances: Object.values(sum), lines: ok.flatMap(r => r.lines), full: ok.length === rs.length && ok.every(r => r.full), failed: rs.map((r, i) => r.status === 'rejected' ? EVM[i]?.[2] || 'Avalanche' : 0).filter(Boolean) };
}

/* ---------- exchanges: read-only keys, kept in .env ---------- */
async function firi(peek) {
  if (!env.FIRI_API_KEY) throw new Say('Add your Firi key first.');
  const sign = () => {
    const h = { 'firi-access-key': env.FIRI_API_KEY, 'miraiex-access-key': env.FIRI_API_KEY }; let q = '';
    if (env.FIRI_SECRET && env.FIRI_CLIENT_ID) {
      const b = { timestamp: String(Math.floor(Date.now() / 1000)), validity: '2000' }, s = hmac(env.FIRI_SECRET, JSON.stringify(b));
      Object.assign(h, { 'firi-user-clientid': env.FIRI_CLIENT_ID, 'firi-user-signature': s, 'miraiex-user-clientid': env.FIRI_CLIENT_ID, 'miraiex-user-signature': s }); q = `timestamp=${b.timestamp}&validity=${b.validity}`;
    } return { h, q };
  };
  const call = (p, q = '') => { const s = sign(); return get(`https://api.firi.com${p}?${[q, s.q].filter(Boolean).join('&')}`, { headers: s.h }); };
  const bal = await call('/v2/balances'), lines = [], seen = new Set(), balances = bal.map(b => ({ coin: b.currency, qty: +b.balance })).filter(b => b.qty > 0); if (peek) return { balances };
  for (let y = 2018; y <= new Date().getUTCFullYear(); y++) {
    const r = await call('/v2/history/transactions/' + y), list = Array.isArray(r) ? r : r.transactions || [];
    for (const t of list) {
      if (t.id && seen.has(t.id)) continue; seen.add(t.id); const d = t.details || {};
      lines.push({ date: day(t.date), time: t.date, group: d.match_id || d.withdraw_id || d.deposit_id || t.id, coin: t.amount_currency || t.currency, change: +t.amount, fee: /fee$/i.test(t.type || ''), kind: /bonus/i.test(t.type || '') ? 'free' : /stak|reward/i.test(t.type || '') ? 'income' : undefined });
    }
  }
  return { lines, balances };
}
async function binance(peek) {
  if (!env.BINANCE_API_KEY || !env.BINANCE_SECRET) throw new Say('Add your Binance key and secret first.');
  const B = 'https://api.binance.com'; const skew = (await get(B + '/api/v3/time')).serverTime - Date.now();
  const call = (p, q = {}) => { const s = new URLSearchParams({ ...q, recvWindow: 20000, timestamp: Date.now() + skew }).toString(); return get(`${B}${p}?${s}&signature=${hmac(env.BINANCE_SECRET, s)}`, { headers: { 'X-MBX-APIKEY': env.BINANCE_API_KEY } }); };
  if (peek === 'check') {
    const r = await call('/sapi/v1/account/apiRestrictions'), bad = ['enableWithdrawals', 'enableInternalTransfer', 'permitsUniversalTransfer', 'enableSpotAndMarginTrading', 'enableMargin', 'enableFutures', 'enableVanillaOptions', 'enablePortfolioMarginTrading'].filter(k => r[k]);
    if (bad.length) throw new Say('This Binance key can do more than read, so it was not saved. Make a new key with only Enable Reading ticked.'); return {};
  }
  const acc = await call('/api/v3/account', { omitZeroBalances: true }), sum = {};
  for (const b of acc.balances) { const q = +b.free + +b.locked, c = b.asset.replace(/^LD(?=[A-Z0-9]{3})/, ''); if (q > 0) sum[c] = (sum[c] || 0) + q; }
  const balances = Object.entries(sum).map(([coin, qty]) => ({ coin, qty })); if (peek) return { balances };
  const want = new Set([...Object.keys(sum), ...(env.BINANCE_COINS || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean)]);
  const syms = (await get(B + '/api/v3/exchangeInfo?permissions=SPOT')).symbols.filter(s => want.has(s.baseAsset) && /^(USDT|USDC|FDUSD|BUSD|BTC|ETH|BNB|EUR|TRY)$/.test(s.quoteAsset)), lines = [];
  for (const s of syms) {
    let from = 0;
    for (; ;) {
      const ts = await call('/api/v3/myTrades', { symbol: s.symbol, fromId: from, limit: 1000 });
      for (const t of ts) {
        const l = { date: day(t.time), time: String(t.time), group: s.symbol + t.id }, k = t.isBuyer ? 1 : -1;
        lines.push({ ...l, coin: s.baseAsset, change: k * t.qty }, { ...l, coin: s.quoteAsset, change: -k * t.quoteQty }); if (+t.commission) lines.push({ ...l, coin: t.commissionAsset, change: -t.commission, fee: true });
      }
      if (ts.length < 1000) break; from = ts.at(-1).id + 1;
    } await wait(120);
  }
  return { lines, balances };
}
// Reading at Bare Bitcoin needs only the public half of the key, which cannot move anything.
async function bare(peek) {
  if (!env.BARE_API_KEY) throw new Say('Add your Bare Bitcoin key first.'); if (!/^bb\/public\//.test(env.BARE_API_KEY)) throw new Say('Use the public half of the key. It starts with bb/public/. The secret half is not needed.');
  const call = p => get('https://api.bb.no/v1/tax/' + p, { headers: { 'x-bb-api-key': env.BARE_API_KEY } }), b = await call('balance'), balances = [{ coin: 'BTC', qty: (b.bitcoinAccounts || []).reduce((s, a) => s + +a.balanceBtc, 0) }]; if (peek) return { balances };
  const lines = []; let q = '';
  for (let i = 0; i < 500; i++) {
    const r = await call('transactions?pageSize=200' + q);
    for (const t of r.transactions || []) {
      if (!t.finalizeTime) continue; const ty = t.type.replace('TAX_TRANSACTION_TYPE_', ''), at = t.createTime, l = { date: day(at), time: at, group: t.id, note: t.note || undefined, kind: ty === 'BTC_BONUS' ? 'free' : t.isPayment ? 'spend' : undefined }, inn = +t.inAmount || 0, fee = +t.feeAmount || 0;
      if (/^FIAT|^COST/.test(ty)) continue; // in a trade the amount paid already holds the fee; for a withdrawal it comes on top
      const out = (+t.outAmount || 0) - (/BUY|SELL/.test(ty) ? fee : 0); if (inn) lines.push({ ...l, coin: t.inCurrency, change: inn }); if (out > 0) lines.push({ ...l, coin: t.outCurrency, change: -out }); if (fee) lines.push({ ...l, coin: t.feeCurrency, change: -fee, fee: true });
    }
    if (!r.hasMore) break; q = `&after=${encodeURIComponent(r.nextAfter)}&afterId=${encodeURIComponent(r.nextAfterId)}`;
  }
  return { lines, balances };
}
async function kraken(peek) {
  if (!env.KRAKEN_API_KEY || !env.KRAKEN_SECRET) throw new Say('Add your Kraken key and secret first.'); let last = 0;
  const call = async (m, q = {}) => { const nonce = String(last = Math.max(last + 1, Date.now() * 1000)), path = '/0/private/' + m, body = new URLSearchParams({ nonce, ...q }).toString(), r = await get('https://api.kraken.com' + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'API-Key': env.KRAKEN_API_KEY, 'API-Sign': sign512(env.KRAKEN_SECRET, path, nonce, body) }, body }, 0); if (r.error?.length) throw new Say('Kraken: ' + r.error.join(', ')); return r.result; };
  if (peek === 'check') { const i = await call('GetApiKeyInfo').catch(() => null); if (i && /withdraw-funds|modify-trades|close-trades|earn-funds|add-funds/.test(JSON.stringify(i.permissions || ''))) throw new Say('This Kraken key can do more than read, so it was not saved. Make a new key with only Query ledger entries ticked.'); await call('Ledgers'); return {}; }
  const fix = a => ({ XXBT: 'BTC', XBT: 'BTC', XXDG: 'DOGE', XDG: 'DOGE' })[a = a.replace(/[.](S|M|F|P|B)$|\d+[.]S$/, '')] || (/^[XZ][A-Z]{3}$/.test(a) ? a.slice(1) : a), lines = [], sum = {};
  const first = await call('Ledgers'), n = first.count || 0; if (peek) return { balances: [{ coin: '#', qty: n }] }; const all = { ...first.ledger };
  for (let o = 50; o < n; o += 50) { await wait(3000); Object.assign(all, (await call('Ledgers', { ofs: o })).ledger); }
  for (const x of Object.values(all)) {
    const at = Math.round(x.time * 1000), coin = fix(x.asset), a = +x.amount, f = +x.fee; sum[coin] = (sum[coin] || 0) + a - f; if (/alloc/.test(x.subtype) || (x.type === 'transfer' && /spot|staking|futures/.test(x.subtype))) continue;
    const l = { date: day(at), time: String(at), group: x.refid, coin, kind: x.type === 'staking' || (x.type === 'earn' && x.subtype === 'reward') || x.type === 'dividend' ? 'income' : undefined }; if (a) lines.push({ ...l, change: a }); if (f) lines.push({ ...l, change: -f, fee: true });
  }
  return { lines, balances: Object.entries(sum).filter(x => x[1] > 1e-9).map(([coin, qty]) => ({ coin, qty })) };
}


return { chainOf, wallet, firi, binance, bare, kraken, candles, search, Say };
};
