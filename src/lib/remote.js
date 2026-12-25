// Talks to a Havgold server. The browser signs in with a cookie it cannot read, the phone with a token in its key store.

export const R = { on: false, base: '', token: '', v: 0, st: null };
export async function call(path, body, method = body ? 'POST' : 'GET') {
  let r; try { r = await fetch(`${R.base}/api/${path}`, { method, credentials: R.token ? 'omit' : 'same-origin', headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(R.token ? { Authorization: 'Bearer ' + R.token } : {}) }, ...(method === 'GET' ? {} : { body: JSON.stringify(body || {}) }) }); }
  catch { throw new Error('Your server did not answer. Check that it is running and that you can reach it.'); }
  const j = await r.json().catch(() => null); if (r.ok && j) return j; throw Object.assign(new Error(j?.error || 'The server did not answer as expected.'), { status: r.status, info: j });
}
const q = encodeURIComponent;
export const live = { candles: (kind, sym, years) => call(`candles?kind=${kind}&sym=${q(sym)}&years=${years}`), search: s => call('search?q=' + q(s)), wallet: address => call('wallet', { address }) };
export async function loadState() { const r = await call('state'); R.v = r.v; return r.data; }
export async function saveState(data) { R.v = (await call('state', { v: R.v, data }, 'PUT')).v; }
export const refresh = async () => (R.st = await call('status'));
export const hasKeys = () => R.st?.ready || {};
export async function saveKey(name, value) { R.st = await call('key', { name, value }, 'PUT'); }
export const sync = src => call('sync', { src }), feed = src => call('feed?src=' + q(src));
