const test = require('node:test'), A = require('node:assert'), E = require('../src/core/engine.js');
const near = (a, b, e = 1e-6) => A.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const M = (o = {}) => ({ candles: {}, cur: {}, fx: {}, rate: { USD: 10, EUR: 11 }, base: 'NOK', manual: {}, ...o });

test('numbers in Norwegian and English form', () => {
  for (const [s, n] of [['1 234,56', 1234.56], ['1,234.56', 1234.56], ['1.234,56', 1234.56], ['-0,5', -.5], ['0.01BTC', .01], ['1\u00a0000', 1000], ['\u221245,5', -45.5], ['1,234,567', 1234567], ['0.00001', .00001]]) near(E.num(s), n);
});
test('Nordnet UTF-16 tab file: buy, sell, dividend, tax, cancelled, deposit', () => {
  const h = ['Id', 'Bokføringsdag', 'Handelsdag', 'Oppgjørsdag', 'Portefølje', 'Transaksjonstype', 'Verdipapir', 'ISIN', 'Antall', 'Kurs', 'Rente', 'Totale Avgifter', 'Valuta', 'Beløp', 'Valuta', 'Kjøpsverdi', 'Valuta', 'Resultat', 'Valuta', 'Totalt antall', 'Saldo', 'Vekslingskurs', 'Transaksjonstekst', 'Makuleringsdato'];
  const r = (id, d, ty, n, i, q, k, fee, amt, x = '') => [id, d, d, d, '123', ty, n, i, q, k, '0', fee, 'NOK', amt, 'NOK', '', '', '', '', '', '', '', '', x].join('\t');
  const s = [h.join('\t'), r(1, '2024-01-02', 'KJØPT', 'Kongsberg', 'NO0003043309', '10', '400', '29', '-4 029'), r(2, '2024-02-02', 'SALG', 'Kongsberg', 'NO0003043309', '4', '500', '29', '1 971'),
    r(3, '2024-05-02', 'UTBYTTE', 'Kongsberg', 'NO0003043309', '6', '10', '0', '60'), r(4, '2024-05-02', 'KUPONGSKATT', 'Kongsberg', 'NO0003043309', '', '', '0', '-15'), r(5, '2024-01-02', 'KJØPT', 'Kongsberg', 'NO0003043309', '99', '1', '0', '-99', '2024-01-03'), r(6, '2024-01-01', 'INNSKUDD', '', '', '', '', '0', '10000')].join('\r\n');
  const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, 'utf16le')]);
  const d = E.detect(E.parseCSV(E.decode(buf))); A.equal(d.source, 'Nordnet'); A.equal(d.trades.length, 4); A.equal(d.skipped.cancelled, 1); A.equal(d.skipped.INNSKUDD, 1);
  const p = E.build(d.trades, M({ candles: { NO0003043309: [{ t: '2024-06-01', c: 600 }] }, cur: { NO0003043309: 'NOK' } }), '2024-06-01'), k = p.holdings[0];
  A.equal(k.qty, 6); near(k.cost, 4029 * .6); near(k.realised, 1971 - 4029 * .4); near(k.div, 45); near(k.value, 3600);
  near(p.gain, 3600 + 1971 + 45 - 4029); // money out minus money in
});
test('Binance trade history, crypto quote and fee coin', () => {
  const d = E.detect(E.parseCSV('Date(UTC),Pair,Side,Price,Executed,Amount,Fee\n2024-01-01 10:00:00,BTCUSDT,BUY,"40,000",0.1BTC,"4,000USDT",0.0001BTC\n2024-01-02 10:00:00,ETHBTC,BUY,0.05,1ETH,0.05BTC,0.001ETH'));
  A.equal(d.source, 'Binance'); const p = E.build(d.trades, M({ candles: { ETH: [{ t: '2024-01-01', c: 2200 }], BTC: [{ t: '2024-01-01', c: 44000 }] }, cur: { ETH: 'USD', BTC: 'USD' } }), '2024-01-03');
  const g = k => p.holdings.find(h => h.key === k); near(g('BTC').qty, .1 - .0001 - .05); near(g('ETH').qty, .999); A.equal(g('USDT').qty, 0);
});
test('Binance statement groups by time and ignores own transfers', () => {
  const d = E.detect(E.parseCSV('User_ID,UTC_Time,Account,Operation,Coin,Change,Remark\n1,2024-01-01 10:00:00,Spot,Transaction Buy,SOL,2,\n1,2024-01-01 10:00:00,Spot,Transaction Spend,USDT,-200,\n1,2024-01-01 10:00:00,Spot,Transaction Fee,BNB,-0.0001,\n1,2024-01-05 10:00:00,Spot,Simple Earn Flexible Subscription,SOL,-2,\n1,2024-01-06 10:00:00,Earn,Simple Earn Flexible Interest,SOL,0.01,'));
  const b = d.trades.find(t => t.key === 'SOL' && t.type === 'buy'); A.equal(b.price, 100); A.equal(b.cur, 'USD');
  const p = E.build(d.trades, M(), '2024-02-01'); near(p.holdings.find(h => h.key === 'SOL').qty, 2.01);
});
test('Firi style ledger ties sides by match id', () => {
  const d = E.detect(E.parseCSV('Created at,Action,Amount,Currency,Match ID\n2024-03-01T10:00:00Z,Match,0.01,BTC,a1\n2024-03-01T10:00:00Z,Match,-6000,NOK,a1\n2024-02-01T10:00:00Z,Deposit,6000,NOK,'));
  A.equal(d.source, 'Firi'); A.equal(d.trades.length, 1); near(d.trades[0].price, 600000); A.equal(d.trades[0].cur, 'NOK');
});
test('importing twice adds nothing; twins in one file stay two', () => {
  const s = 'Date(UTC),Pair,Side,Price,Executed,Amount,Fee\n2024-01-01 10:00:00,BTCUSDT,BUY,1,1BTC,1USDT,0\n2024-01-01 10:00:00,BTCUSDT,BUY,1,1BTC,1USDT,0';
  const a = E.detect(E.parseCSV(s)).trades, b = E.detect(E.parseCSV(s)).trades; A.deepEqual(a.map(t => t.id), b.map(t => t.id)); A.equal(new Set(a.map(t => t.id)).size, a.length);
});
test('mapper reads an unknown file', () => {
  const c = E.parseCSV('Dato;Type;Symbol;Antall;Kurs;Gebyr\n01.02.2024;Kjøp;BTC-NOK;0,5;600000;10\n02.02.2024;Salg;BTC-NOK;0,1;610000;10'), r = E.mapped(c, E.guess(c.head), { cur: 'NOK', cls: 'crypto', src: 'X' });
  A.equal(r.trades.length, 2); A.equal(r.trades[0].key, 'BTC'); A.equal(r.trades[1].type, 'sell'); A.equal(r.trades[0].date, '2024-02-01');
});
test('indicators against known values', () => {
  A.deepEqual(E.sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]); A.deepEqual(E.ema([1, 2, 3], 2), [null, 1.5, 2.5]);
  const w = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28]; near(E.rsi(w)[14], 70.46, .002);
  A.equal(E.rsi(Array(20).fill(5))[19], 50);
});
test('signals: steady rise leans buy, steady fall leans sell; no look-ahead', () => {
  const mk = g => Array.from({ length: 500 }, (_, i) => { const c = 100 * Math.exp(g * i) * (1 + .01 * Math.sin(i / 3)); return { t: E.addDays('2023-01-01', i), o: c, h: c, l: c, c }; });
  const up = mk(.002), s = E.scores(up); A.ok(s.at(-1).score > 0); A.ok(E.scores(mk(-.002)).at(-1).score < 0);
  const cut = E.scores(up.slice(0, 450)); A.equal(cut[440].score, E.scores(up)[440].score);
  A.ok(E.backtest(up, s).rule > 0);
});
test('history ends at the same value as holdings, and money in matches', () => {
  const cs = Array.from({ length: 40 }, (_, i) => ({ t: E.addDays('2024-01-01', i), c: 100 + i })), tr = [{ type: 'buy', key: 'A', name: 'A', cls: 'stock', date: '2024-01-05', qty: 2, price: 104, cur: 'USD', fee: 1, src: 'x' }, { type: 'sell', key: 'A', name: 'A', cls: 'stock', date: '2024-01-20', qty: 1, price: 119, cur: 'USD', fee: 1, src: 'x' }];
  const m = M({ candles: { A: cs }, cur: { A: 'USD' } }), h = E.history(tr, m, '2024-02-09'), p = E.build(tr, m, '2024-02-09'); near(h.at(-1).v, p.value); near(h.at(-1).net, (208 + 1 - 119 + 1) * 10); near(p.value - h.at(-1).net, p.gain);
});
test('simulator: lump sum, month ends, future', () => {
  const cs = Array.from({ length: 121 }, (_, i) => ({ t: E.addDays('2024-01-31', i), c: 10 })), a = E.past(cs, () => 1, { amount: 100, from: '2024-01-31', every: 'month' }); A.equal(a.put, 400); near(a.value, 400);
  A.equal(E.past(cs, () => 1, { amount: 100, from: '2024-01-31', every: 'once' }).put, 100);
  const f = E.future({ rows: [[0]], w: [1], start: 100, monthly: 10, years: 1 }); near(f.bands[12].mid, 220);
});
test('weekly candles', () => { const cs = Array.from({ length: 14 }, (_, i) => ({ t: E.addDays('2024-01-01', i), o: i, h: i + 1, l: i - 1, c: i, v: 1 })), w = E.resample(cs, 'W'); A.equal(w.length, 2); A.equal(w[0].c, 6); A.equal(w[0].v, 7); });

test('moving coins from an exchange to a wallet keeps the cost', () => {
  const b = { key: 'BTC', name: 'BTC', cls: 'crypto', cur: 'NOK' }, tr = [{ ...b, type: 'buy', date: '2024-01-01', qty: 1, price: 100, src: 'Firi' }, { ...b, type: 'out', date: '2024-06-01', qty: 1, price: null, src: 'Firi' }, { ...b, type: 'in', date: '2024-06-02', qty: .99, price: null, src: 'Wallet' }];
  const m = M({ candles: { BTC: [{ t: '2024-01-01', c: 100 }, { t: '2024-06-01', c: 500 }] }, cur: { BTC: 'NOK' } }), p = E.build(tr, m, '2024-06-03'), h = p.holdings[0], hi = E.history(tr, m, '2024-06-03').at(-1);
  near(h.qty, .99); near(h.cost, 99); near(h.srcs.Wallet, .99); near(p.gain, 495 - 100); near(hi.v - hi.net, p.gain);
});

const T = (type, date, qty, price, o = {}) => ({ id: type + date + qty, type, date, key: 'BTC', name: 'BTC', cls: 'crypto', cur: 'NOK', src: 'Firi', fee: 0, qty, price, ...o });
test('tax: first bought against highest cost, fees, year split', () => {
  const tr = [T('buy', '2023-01-01', 1, 100, { fee: 10 }), T('buy', '2023-06-01', 1, 300), T('sell', '2024-02-01', 1, 400, { fee: 5 })], m = M({ candles: { BTC: [{ t: '2025-01-01', c: 500 }] }, cur: { BTC: 'NOK' } });
  const a = E.tax(tr, m, 2024), b = E.tax(tr, m, 2024, 'hifo'); near(a.crypto.gain, 395 - 110); near(b.crypto.gain, 95); near(a.wealth, 500); A.equal(E.tax(tr, m, 2023).disposals.length, 0); A.equal(a.review.length, 0);
});
test('tax: swap is a sale, staking is income and becomes cost, own transfer is not a sale', () => {
  const c = { BTC: [{ t: '2024-01-01', c: 100 }], ETH: [{ t: '2024-01-01', c: 10 }] }, m = M({ candles: c, cur: { BTC: 'NOK', ETH: 'NOK' } });
  const tr = [T('buy', '2024-01-02', 1, 60), T('sell', '2024-02-01', .5, null, { g: 'x' }), T('buy', '2024-02-01', 5, null, { key: 'ETH', g: 'x' }), T('in', '2024-03-01', 1, null, { key: 'ETH', kind: 'income' }), T('sell', '2024-04-01', 6, 12, { key: 'ETH' }), T('out', '2024-05-01', .5, null), T('in', '2024-05-02', .5, null, { src: 'Wallet' })];
  const r = E.tax(tr, m, 2024); near(r.disposals[0].gain, 50 - 30); near(r.incomeSum, 10); near(r.disposals[1].gain, 72 - 60); A.equal(r.disposals.length, 2); near(r.wealth, 50); A.equal(r.review.length, 0);
});
test('tax: unexplained arrivals and missing purchases are raised, coins sent away are still owned', () => {
  const m = M({ candles: { BTC: [{ t: '2024-01-01', c: 100 }] }, cur: { BTC: 'NOK' } });
  A.equal(E.tax([T('in', '2024-01-02', 1, null)], m, 2024).review[0].why, 'in'); A.equal(E.tax([T('sell', '2024-01-02', 1, 5)], m, 2024).review[0].why, 'short');
  const r = E.tax([T('buy', '2024-01-02', 1, 60), T('out', '2024-01-03', 1, null, { kind: 'transfer' })], m, 2024); near(r.wealth, 100); A.equal(r.review.length, 0);
  A.equal(E.tax([T('buy', '2024-01-02', 1, 60), T('out', '2024-01-03', 1, null, { kind: 'gift' })], m, 2024).wealth, 0);
});
test('tax: new year uses Norwegian time; coin fee adds cost', () => {
  const m = M({ candles: { BTC: [{ t: '2023-01-01', c: 100 }] }, cur: { BTC: 'NOK' } }), l = T('sell', '2024-12-31', 1, 5, { time: '2024-12-31T23:30:00Z' }); A.equal(E.taxDay(l), '2025-01-01'); A.equal(E.taxDay({ ...l, time: '2024-07-01 22:30:00', date: '2024-07-01', src: 'Binance' }), '2024-07-02');
  const r = E.tax([T('buy', '2024-01-01', 1, 100, { g: 'a' }), T('out', '2024-01-01', .01, null, { g: 'a', isFee: true })], m, 2024); near(r.holdings[0].cost, 101 * .99); near(r.disposals[0].proceeds, 1);
});
test('Firi file as Firi writes it: bonus is not a fee, withdrawal fee joins', () => {
  const D = 'Fri Mar 01 2024 10:00:00 GMT+0000 (Coordinated Universal Time)', h = 'Transaction ID,Match ID,Withdraw ID,Deposit ID,Action,Amount,Currency,Created at', d = E.detect(E.parseCSV([h, `1,m1,,,Match,0.01,BTC,${D}`, `2,m1,,,Match,-6000,NOK,${D}`, `3,m1,,,MatchFee,-42,NOK,${D}`, `4,,w1,,Withdraw,-0.005,BTC,${D}`, `5,,w1,,WithdrawFee,-0.0001,BTC,${D}`, `6,,,d1,FeebackBonus,0.001,BTC,${D}`].join('\n')));
  A.equal(d.source, 'Firi'); const b = d.trades.find(t => t.type === 'buy'); near(b.price, 600000); near(b.fee, 42); A.equal(d.trades.find(t => t.type === 'in').kind, 'free'); const k = E.kryptosekken(d.trades, 2024); A.equal(k.n, 3);
  A.ok(k.csv.includes('2024-03-01 11:00:00,Handel,0.01,BTC,6000,NOK,42,NOK,Firi,')); A.ok(k.csv.includes('Overføring-Ut,,,0.005,BTC,0.0001,BTC,Firi,')); A.ok(k.csv.includes('Erverv,0.001,BTC'));
  const back = E.detect(E.parseCSV(k.csv)); A.equal(back.trades.length, d.trades.length); near(E.build(back.trades, M(), '2024-04-01').holdings[0].qty, E.build(d.trades, M(), '2024-04-01').holdings[0].qty);
});
test('Coinbase with title lines, convert and staking', () => {
  const d = E.detect(E.parseCSV('\nTransactions\nUser,Test Person,abc\nID,Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes\n1,2024-01-01 10:00:00 UTC,Buy,BTC,0.1,EUR,€40000.00,"€4,000.00","€4,050.00",€50.00,Bought\n2,2024-02-01 10:00:00 UTC,Convert,BTC,-0.05,EUR,€40000,€2000,€2000,€0,Converted 0.05 BTC to 1 ETH\n3,2024-03-01 10:00:00 UTC,Staking Income,ETH,0.01,EUR,€2000,€20,€20,€0,\n4,2024-04-01 10:00:00 UTC,Send,BTC,-0.01,EUR,€1,€1,€1,€0,Sent'));
  A.equal(d.source, 'Coinbase'); const b = d.trades[0]; near(b.price, 40000); near(b.fee, 50); A.equal(b.cur, 'EUR'); const p = E.build(d.trades, M(), '2024-05-01').holdings; near(p.find(h => h.key === 'BTC').qty, .04); near(p.find(h => h.key === 'ETH').qty, 1.01); A.equal(d.trades.find(t => t.key === 'ETH' && t.type === 'in').kind, 'income');
});
test('Kraken ledger', () => { const d = E.detect(E.parseCSV('"txid","refid","time","type","subtype","aclass","asset","amount","fee","balance"\n"a","r","2024-01-01 10:00:00","trade","","currency","ZEUR",-100,0.2,0\n"b","r","2024-01-01 10:00:00","trade","","currency","XXBT",0.0025,0,0\n"c","s","2024-02-01 10:00:00","staking","","currency","ADA.S",5,0,5')); A.equal(d.trades.length, 2); near(d.trades[0].price, 40000); near(d.trades[0].fee, .2); A.equal(d.trades[1].key, 'ADA'); A.equal(d.trades[1].kind, 'income'); });
test('spreadsheet file: comma decimals, no formulas', () => { const s = E.sheet(['a', 'b'], [[-1.5, '=cmd()']]); A.ok(s.includes("-1,5;'=cmd()")); });
test('mapper with no symbol column', () => { const c = E.parseCSV('Dato;Type;Antall;Sum\n2024-01-01;Kjøp;0,1;5000'); A.equal(E.mapped(c, { ...E.guess(c.head), symbol: -1 }, { cur: 'NOK', cls: 'crypto', src: 'Bare Bitcoin', only: 'BTC' }).trades[0].key, 'BTC'); });

test('Norwegian clock equals the system one', () => { const F = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', dateStyle: 'short', timeStyle: 'medium' }); for (let t = Date.UTC(2010, 0, 1); t < Date.UTC(2031, 0, 1); t += 17e5 * 3) A.equal(E.oslo(t), F.format(new Date(t)).replace(',', '')); });
test('file encodings', () => { const s = 'Beløp; Kjøpt – 12 € æøå 😀'; A.equal(E.decode(Buffer.from(s)), s); A.equal(E.decode(Buffer.concat([Buffer.from([255, 254]), Buffer.from(s, 'utf16le')])), s); A.equal(E.decode(Uint8Array.from([0x42, 0xf8, 0x80, 0x96])), 'Bø€–'); });
test('holes: found per place, sized, and explained by a lost transfer', () => {
  const tr = [T('buy', '2024-01-01', 1, 100), T('out', '2024-02-01', .5, null, { time: '2024-02-01T10:00:00Z' }), T('sell', '2024-03-01', .2, 200, { src: 'Binance' }), T('sell', '2024-03-05', .3, 200, { src: 'Binance' })], g = E.gaps(tr); A.equal(g.length, 1); A.equal(g[0].src, 'Binance'); near(g[0].need, .5); A.equal(g[0].day, '2024-03-01'); A.equal(g[0].from.qty, .5); A.equal(g[0].ids.length, 2);
  const fixed = [...tr, T('in', '2024-02-01', .5, null, { id: 'new', src: 'Binance', kind: 'transfer' })]; A.equal(E.gaps(fixed).length, 0); A.equal(E.pairs(fixed).get('new').src, 'Firi'); A.equal(E.pairs(fixed).size, 2);
  const r = E.tax(fixed, M({ candles: { BTC: [{ t: '2024-01-01', c: 100 }] }, cur: { BTC: 'NOK' } }), 2024); near(r.crypto.gain, 50); A.equal(r.review.length, 0);
  A.equal(E.gaps([T('buy', '2024-01-01', .1, 1), T('buy', '2024-01-02', .2, 1), T('sell', '2024-01-03', .3, 1)]).length, 0);
});
test('staking and mining are income apart; notes reach the Kryptosekken file and come back', () => {
  const m = M({ candles: { BTC: [{ t: '2024-01-01', c: 100 }] }, cur: { BTC: 'NOK' } }), tr = [T('in', '2024-01-02', 1, null, { kind: 'income', note: 'Januar, "Lido"\nkjøp' }), T('in', '2024-01-03', 2, null, { kind: 'mining' })], r = E.tax(tr, m, 2024); near(r.incomeSum, 300); near(r.miningSum, 200);
  const k = E.kryptosekken(tr, 2024).csv, l = k.trim().split('\r\n'); A.ok(l[1].includes('Inntekt,1,BTC') && l[1].endsWith('Firi,Januar Lido kjøp')); A.ok(l[2].includes('Mining,2,BTC')); A.ok(l.every(x => x.split(',').length === 10));
  const b = E.detect(E.parseCSV(k)).trades; A.equal(b[0].note, 'Januar Lido kjøp'); A.equal(b[1].kind, 'mining');
});
