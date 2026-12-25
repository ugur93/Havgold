// All app state in one place. Screens call useStore() and read S, P (holdings) and HI (history).
import { useSyncExternalStore } from 'react';
import E from '../core/engine';
import * as X from './backend';
import SOURCES from '../core/sources';
import { f0, today } from './format';

const empty = () => ({ trades: [], assets: {}, manual: {}, watch: [], wallets: [], edits: {}, bal: {}, seen: {}, who: '', order: 'fifo', base: 'NOK', rate: { USD: 10, EUR: 11.5, SEK: 1, DKK: 1.55, GBP: 13.5 } });
export const S = empty();
export const D = { P: { holdings: [], value: 0 }, HI: [], sample: false, ready: false, error: '', note: '', loading: false, keys: {}, gate: 'wait', user: null, status: null };
export const C = {}, CUR = {}, FX = {}, NAME = {}, ERR = {};
let version = 0, TX = {}, GP = null, PR = null; const subs = new Set();
export const bump = () => { version++; subs.forEach(f => f()); };
export const useStore = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => version, () => 0);

export const model = () => ({ candles: C, cur: CUR, fx: FX, rate: S.rate, base: S.base, manual: S.manual });
export const nameOf = k => S.assets[k]?.name || NAME[k] || SAMPLE[k]?.name || k;
export const clsOf = k => S.assets[k]?.cls || SAMPLE[k]?.cls || 'crypto';
export const money = (n, d) => n == null || !isFinite(n) ? '–' : S.base === 'NOK' ? f0(n, d ?? (Math.abs(n) < 100 ? 2 : 0)) + ' kr' : (n < 0 ? '−' : '') + (S.base === 'USD' ? '$' : '€') + f0(Math.abs(n), d ?? (Math.abs(n) < 100 ? 2 : 0));
export const plus = n => (n > 0 ? '+' : '') + money(n);
export const taxOf = y => TX[y] ??= E.tax(S.trades, model(), y, S.order);
export const gaps = () => GP ??= D.sample ? [] : E.gaps(S.trades);
export const partner = t => (PR ??= E.pairs(S.trades)).get(t.id);
export const thisYear = () => +today().slice(0, 4);
export const priced = k => (C[k]?.length || 0) > 30;
export const known = extra => [...new Set([...D.P.holdings.filter(h => h.qty > 0 && !E.STABLE.has(h.key)).map(h => h.key), ...S.watch, ...(extra ? [extra] : [])])];

/* ---------- example, until the person adds something ---------- */
const SAMPLE = { BTC: { name: 'Bitcoin', cls: 'crypto', cur: 'USD', end: 92000, vol: .028, g: 1.6 }, ETH: { name: 'Ethereum', cls: 'crypto', cur: 'USD', end: 3100, vol: .035, g: .5 }, SOL: { name: 'Solana', cls: 'crypto', cur: 'USD', end: 140, vol: .045, g: 1.4 }, 'KOG.OL': { name: 'Kongsberg Gruppen', cls: 'stock', cur: 'NOK', end: 270, vol: .02, g: 1.5 }, 'NOD.OL': { name: 'Nordic Semiconductor', cls: 'stock', cur: 'NOK', end: 145, vol: .027, g: -.2 }, 'EQNR.OL': { name: 'Equinor', cls: 'stock', cur: 'NOK', end: 245, vol: .017, g: .1 } };
function fake(k) {
  const s = SAMPLE[k], R = E.rng(parseInt(E.hash(k), 36) || 1), n = 1500, end = today(), a = [], w = []; let x = 0, reg = 0, pc = null;
  const N = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.2832 * R());
  for (let i = 0; i < n; i++) { if (i % 90 === 0) reg = N() * s.vol * .13; x += reg + N() * s.vol; w.push(x); }
  for (let i = 0; i < n; i++) {
    const d = E.addDays(end, i - n + 1), wd = new Date(d).getUTCDay(), c = s.end * Math.exp(w[i] - w[0] - (w[n - 1] - w[0]) * i / (n - 1) + s.g * (i / (n - 1) - 1)); if (s.cls === 'stock' && (wd === 0 || wd === 6)) continue;
    const o = pc ?? c, z = s.vol * .5 * c * R(); a.push({ t: d, o, c, h: Math.max(o, c) + z, l: Math.min(o, c) - z * R(), v: Math.round(1e5 * (1 + R() * 2)) }); pc = c;
  } return a;
}
function loadSample() {
  for (const k in SAMPLE) { C[k] = fake(k); CUR[k] = SAMPLE[k].cur; }
  const T = (n, type, key, qty, src, fee = 0) => { const date = E.addDays(today(), -n); return { type, key, qty, src, fee, date, name: SAMPLE[key].name, cls: SAMPLE[key].cls, cur: CUR[key], price: E.at(C[key], date) }; };
  S.trades = E.stamp([T(1100, 'buy', 'BTC', .12, 'Firi'), T(1000, 'buy', 'KOG.OL', 180, 'Nordnet', 29), T(880, 'buy', 'EQNR.OL', 120, 'Nordnet', 29), T(760, 'buy', 'ETH', 2.4, 'Binance'), T(600, 'buy', 'NOD.OL', 200, 'Nordnet', 29), T(540, 'buy', 'SOL', 30, 'Wallet'), T(400, 'buy', 'BTC', .06, 'Firi'), T(300, 'sell', 'ETH', .9, 'Binance'), T(180, 'buy', 'KOG.OL', 60, 'Nordnet', 29), T(60, 'buy', 'BTC', .03, 'Firi')]);
  D.sample = true;
}
function start() { if (!D.sample) return; D.sample = false; for (const o of [C, CUR]) for (const k in o) delete o[k]; Object.assign(S, { ...empty(), base: S.base }); }

/* ---------- saving ---------- */
let timer = null, busy = false, again = false, dirty = false;
export function save() { if (D.sample || !D.ready) return; dirty = true; clearTimeout(timer); timer = setTimeout(flush, 400); }
export async function flush() {
  if (D.sample || !D.ready) return; if (busy) { again = true; return; } busy = true;
  dirty = false;
  try { await X.saveState({ ...S }); D.error = ''; }
  catch (e) {
    if (e.status === 409) { busy = again = false; await reload(); D.note = 'Something changed on another device, so the newest version was opened. Please check your last change.'; return bump(); }
    dirty = true; D.error = 'Your last change is not saved: ' + e.message; bump();
  }
  busy = false; if (again) { again = false; flush(); }
}
export function calc() { TX = {}; GP = PR = null; const m = model(); D.P = E.build(S.trades, m, today()); D.HI = E.history(S.trades, m, today()); bump(); }
export function change(f) { f(S); level(); save(); calc(); }

const clear = () => { for (const o of [C, CUR, FX, NAME, ERR]) for (const k in o) delete o[k]; Object.assign(S, empty()); D.sample = false; D.ready = false; D.error = D.note = ''; };
async function read() { const d = await X.loadState(); if (d?.trades && (d.trades.length || d.watch?.length || d.wallets?.length)) { start(); Object.assign(S, empty(), d); return true; } return false; }
// Finds out where the data lives: on this device, or on the person's own server, where a sign-in may come first.
export async function boot() {
  clear(); loadSample(); calc(); const c = await X.connect(); D.user = c.user || null; D.gate = c.gate; if (c.gate !== 'open') { D.error = c.error || ''; return bump(); }
  try { await read(); D.ready = true; }
  catch (e) { D.error = `${e.message} Nothing will be saved until it opens again, so your data is left as it is. Close and reopen the app.`; bump(); return; }
  D.keys = await X.loadKeys().catch(() => D.keys); D.status = X.remote() ? X.status() : null; calc(); await poll(); loadAll();
}
async function reload() { try { await read(); calc(); loadAll(); } catch (e) { D.error = e.message; bump(); } }
// The server reads the exchanges by itself. This picks up what it has found since last time.
let polling = false;
export async function poll() {
  if (!X.remote() || !D.ready || polling) return; polling = true;
  try {
    const st = await X.refresh(); D.status = st; D.keys = X.hasKeys(); if (st.v > X.version() && !dirty && !busy) await reload();
    for (const f of st.feeds) { if (!f.at || (S.seen[f.src] || 0) >= f.at) continue; const w = f.src.startsWith('w:') ? f.src.slice(2) : '', name = w ? wname(w) : SOURCES.find(s => s.id === f.src)?.name; if (!name || (w && !S.wallets.includes(w)) || (!w && !D.keys[f.src])) continue; const { r, at } = await X.feed(f.src); replaceSource(name, r); S.seen = { ...S.seen, [f.src]: at }; save(); }
  } catch (e) { if (e.status === 401) { D.gate = 'login'; D.user = null; } } polling = false; bump();
}
export async function enter(f) { await f(); await boot(); }
export async function leave() { await flush(); await X.logout(); await boot(); }
export async function useServer(base) { await flush(); await X.useServer(base); await boot(); }

/* ---------- live prices ---------- */
const years = () => { const first = S.trades.reduce((m, t) => t.date < m ? t.date : m, today()); return Math.min(15, Math.max(5, Math.ceil((Date.now() - Date.parse(first)) / 3.15e10) + 1)); };
export async function load(k) {
  if (D.sample) return; const a = S.assets[k] ??= { name: k, cls: 'crypto' };
  try {
    if (a.cls === 'stock' && !a.y) { const r = await X.live.search(a.isin || k), hit = (a.isin?.startsWith('NO') && r.find(x => x.sym.endsWith('.OL'))) || r[0]; if (!hit) throw new Error('No price symbol found. Set one here.'); a.y = hit.sym; a.name ||= hit.name; save(); }
    const r = await X.live.candles(a.cls, a.cls === 'stock' ? a.y : k, years()), l = r.candles.at(-1)?.c;
    // Another coin can share the symbol. If the wallet's own price disagrees, trust the wallet.
    if (a.usd && l && r.cur === 'USD' && Date.now() - a.usdAt < 864e5 && Math.abs(l / a.usd - 1) > .25) { S.manual[k] = { p: a.usd, cur: 'USD' }; delete C[k]; ERR[k] = 'Price from the wallet lookup. No matching chart.'; return; }
    C[k] = r.candles; CUR[k] = r.cur; NAME[k] = r.name; delete ERR[k];
  } catch (e) { ERR[k] = e.message; }
}
const rates = c => X.live.candles('fx', c + 'NOK=X', 12).then(r => { FX[c] = r.candles; S.rate[c] = r.candles.at(-1).c; }).catch(e => { ERR['fx' + c] = e.message; });
let run = 0;
export async function loadAll() {
  if (D.sample) return; const me = ++run; D.loading = true; bump();
  await Promise.all([...new Set(['USD', 'EUR', ...S.trades.map(t => t.cur)])].filter(c => c && c !== 'NOK').map(rates));
  const q = [...new Set([...S.trades.map(t => t.key), ...S.watch])]; let n = 0;
  await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) { await load(q.shift()); if (++n % 5 === 0) calc(); } }));
  await Promise.all([...new Set(Object.values(CUR))].filter(c => c !== 'NOK' && !FX[c] && !ERR['fx' + c]).map(rates));
  if (me === run) D.loading = false; calc();
}
export async function need(k) { if (k && !C[k]) { await load(k); calc(); } return priced(k); }

/* ---------- adding ---------- */
export function addTrades(ts) {
  start(); const have = new Set(S.trades.map(t => t.id)), nw = ts.filter(t => !have.has(t.id) && !S.edits[t.id]?.del).map(t => ({ ...t, ...S.edits[t.id] })); S.trades = [...S.trades, ...nw];
  for (const t of nw) { const a = S.assets[t.key] ??= { name: t.name, cls: t.cls }; if (t.isin) a.isin = t.isin; else if (t.cls === 'stock') a.y ??= t.key; }
  level(); save(); calc(); loadAll(); return nw.length;
}
export const isNew = t => D.sample || (!S.trades.some(x => x.id === t.id) && !S.edits[t.id]?.del);
export function remove(id) { change(s => { s.trades = s.trades.filter(t => t.id !== id); s.edits[id] = { del: 1 }; }); }
export function put(ids, o) { const has = new Set(ids); change(s => { s.trades = s.trades.map(t => has.has(t.id) ? { ...t, ...o } : t); ids.forEach(i => { s.edits[i] = { ...s.edits[i], ...o, ...('kind' in o ? { kind: o.kind ?? null } : {}) }; }); }); }
// Makes the history of one source end at the balance that source reports.
function settle(ts, bal, src) {
  const have = {}, want = Object.fromEntries(bal.map(b => [b.coin.toUpperCase(), b.qty])), out = []; ts.forEach(t => { have[t.key] = (have[t.key] || 0) + (t.type === 'buy' || t.type === 'in' ? 1 : -1) * t.qty; });
  for (const k of new Set([...Object.keys(have), ...Object.keys(want)])) { if (E.FIAT.has(k)) continue; const d = (want[k] || 0) - (have[k] || 0); if (Math.abs(d) > 1e-8 && Math.abs(d) > (want[k] || 0) * 1e-6) out.push({ id: `adj|${src}|${k}`, type: d > 0 ? 'in' : 'out', key: k, name: k, cls: 'crypto', qty: Math.abs(d), price: E.STABLE.has(k) ? 1 : null, cur: 'USD', fee: 0, date: today(), src, adj: true }); }
  return [...ts, ...out];
}
// Corrections shrink by themselves when the missing trade is added, changed or removed.
function level() {
  for (const src in S.bal) {
    const old = new Map(S.trades.filter(t => t.adj && t.src === src).map(t => [t.id, t])), ts = S.trades.filter(t => t.src === src && !t.adj);
    const adj = settle(ts, S.bal[src], src).filter(t => t.adj && !S.edits[t.id]?.del).map(t => { const e = S.edits[t.id] || {}, same = (e.type || t.type) === t.type; return { ...t, date: old.get(t.id)?.date || t.date, ...(same && e.kind ? { kind: e.kind } : {}), ...(same && e.price != null ? { price: e.price, cur: e.cur || t.cur } : {}), ...(e.note ? { note: e.note } : {}) }; });
    S.trades = [...S.trades.filter(t => !(t.adj && t.src === src)), ...adj];
  }
}
function replaceSource(src, r) {
  start(); const ts = E.ledger(r.lines, src); S.bal = { ...S.bal, [src]: r.balances.map(b => ({ coin: b.coin, qty: b.qty })) }; S.trades = S.trades.filter(t => t.src !== src || t.man); // trades typed by hand survive a sync
  r.balances.forEach(b => { const k = b.coin.toUpperCase(), a = S.assets[k] ??= { name: b.name || k, cls: 'crypto' }; if (b.usd) { a.usd = b.usd; a.usdAt = Date.now(); } }); addTrades(ts); return ts;
}
export const wname = a => `Wallet ${a.slice(0, 6)}…${a.slice(-4)}`;
export const secret = a => /\s/.test(a) || /^(0x)?[0-9a-f]{64}$/i.test(a) || /^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(a) || /^xprv/.test(a);
export async function addWallet(a) {
  if (secret(a)) throw new Error('That looks like a private key or recovery phrase, so it was not sent. Only paste a public address.');
  const r = await X.live.wallet(a), ts = replaceSource(wname(a), r); if (!S.wallets.includes(a)) S.wallets = [...S.wallets, a]; save(); bump();
  return `${r.chain}: ${r.balances.filter(b => b.qty > 0).length} coins, ${ts.length} movements.${r.full ? '' : ' The history is incomplete, so the rest of the balance is counted at today’s price and its gain is not reliable.'}${r.failed?.length ? ` No answer from ${r.failed.join(', ')}.` : ''}`;
}
export function dropWallet(a) { change(s => { s.wallets = s.wallets.filter(x => x !== a); s.trades = s.trades.filter(t => t.src !== wname(a)); delete s.bal[wname(a)]; }); }
export async function sync(what) {
  const src = SOURCES.find(s => s.id === what).name, had = S.trades.some(t => t.src === src && !t.adj && !t.man) && !D.sample, { r, at } = await X.sync(what), ts = replaceSource(src, r); if (at) { S.seen = { ...S.seen, [what]: at }; save(); }
  return `${src}: ${ts.length} movements.${had ? ` They replaced what was here from ${src} before.` : ''}`;
}
export async function setKey(k, v) { await X.saveKey(k, v.trim()); D.keys = X.hasKeys(); if (X.remote()) D.status = X.status(); bump(); }
export function restore(d) { if (!Array.isArray(d?.trades)) throw new Error('That is not a Havgold backup.'); start(); Object.assign(S, empty(), Object.fromEntries(Object.keys(empty()).filter(k => d[k] != null).map(k => [k, d[k]]))); save(); calc(); loadAll(); return S.trades.length; }
export async function wipe() { start(); Object.assign(S, empty()); for (const k of X.KEYS) await X.saveKey(k, ''); D.keys = X.hasKeys(); save(); calc(); }
export { E };
