// One door for the store. Behind it is either this device alone, or the person's own server.
import SOURCES from '../core/sources';
import * as P from './platform';
import * as N from './remote';

const { R } = N, pick = k => (...a) => (R.on ? N[k] : P[k])(...a);
export const KEYS = SOURCES.flatMap(s => s.keys.map(k => k[0])), remote = () => R.on, version = () => R.v, status = () => R.st;
export const live = new Proxy({}, { get: (_, k) => (R.on ? N.live : P.live)[k] });
export const loadState = pick('loadState'), saveState = pick('saveState'), saveKey = pick('saveKey'), hasKeys = pick('hasKeys');
export const refresh = N.refresh, feed = N.feed;
export const loadKeys = async () => { if (R.on) { await N.refresh(); return N.hasKeys(); } return P.loadKeys(); };
export const sync = async src => R.on ? N.sync(src) : { r: await P.live[src]() };

export async function connect() {
  const s = await P.loadServer(); Object.assign(R, { on: false, v: 0, st: null, base: s?.base || '', token: s?.token || '' }); if (!s) return { gate: 'open' };
  try { const me = await N.call('me'); if (me.app !== 'havgold') return P.NATIVE ? { gate: 'login', error: 'That address is not a Havgold server.' } : { gate: 'open' }; R.on = true; return { gate: 'open', user: me.user }; }
  catch (e) { if (e.info?.app === 'havgold') return { gate: e.info.setup ? 'setup' : 'login', error: e.status === 401 ? '' : e.message }; return P.NATIVE ? { gate: 'login', error: e.message } : { gate: 'open' }; }
}
const signed = async p => { const r = await N.call(p.path, { ...p.body, app: P.NATIVE }); if (P.NATIVE) await P.saveServer({ base: R.base, token: r.token }); };
export const login = (email, password) => signed({ path: 'login', body: { email, password } }), setup = body => signed({ path: 'setup', body }), join = (code, password) => signed({ path: 'join', body: { code, password } });
export async function logout() { await N.call('logout', {}).catch(() => {}); if (P.NATIVE) await P.saveServer({ base: R.base }); }
// base '' goes back to this phone alone. What is on the phone and what is on the server are never mixed.
export async function useServer(base) {
  if (!base) { if (R.token) await N.call('logout', {}).catch(() => {}); return P.saveServer(null); }
  base = base.trim().replace(/\/+$/, ''); if (!/^https?:\/\//.test(base)) base = (/^(localhost|\d|[^/]*\.local(:|$))/.test(base) ? 'http://' : 'https://') + base; await P.saveServer({ base });
}
export const call = N.call, base = () => R.base;
