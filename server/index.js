// Havgold server: serves the web app, keeps each person's portfolio and exchange keys encrypted,
// and reads the exchanges in the background. Node 22.13+ and SQLite, nothing to install.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), zlib = require('node:zlib'), { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite'), createLive = require('../src/core/live'), SOURCES = require('../src/core/sources');

const env = process.env, PORT = +env.PORT || 8080, DATA = env.DATA_DIR || path.join(__dirname, '..', 'data'), WEB = path.resolve(env.WEB_DIR || path.join(__dirname, '..', 'dist')), PROXY = env.TRUST_PROXY === '1', PUBLIC = (env.PUBLIC_URL || '').replace(/\/$/, '');
const SCAN = Math.max(5, +env.SCAN_MINUTES || 10) * 6e4, WALLET = Math.max(30, +env.WALLET_MINUTES || 180) * 6e4, WEEK = 6048e5;
fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });

/* ---------- encryption: everything personal is sealed before it reaches the database ---------- */
function secret() {
  if (env.HAVGOLD_SECRET) { if (env.HAVGOLD_SECRET.length < 32) { console.error('HAVGOLD_SECRET must be 32 characters or more.'); process.exit(1); } return env.HAVGOLD_SECRET; }
  const f = path.join(DATA, 'secret.key'); if (!fs.existsSync(f)) { fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }); console.log('Made an encryption key in secret.key. Without it the data cannot be opened, so back it up apart from the database.'); } return fs.readFileSync(f, 'utf8').trim();
}
const KEY = Buffer.from(crypto.hkdfSync('sha256', secret(), 'havgold', 'data v1', 32));
const seal = (who, what, v) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv); c.setAAD(Buffer.from(who + '|' + what)); const x = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify(v))), c.final()]); return Buffer.concat([iv, c.getAuthTag(), x]); };
const open = (who, what, b) => { b = Buffer.from(b); const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12)); d.setAAD(Buffer.from(who + '|' + what)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()]))); };
const sha = s => crypto.createHash('sha256').update(s).digest('hex'), rnd = (n = 32) => crypto.randomBytes(n).toString('base64url'), same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));

/* ---------- database ---------- */
const db = new DatabaseSync(path.join(DATA, 'havgold.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, pass TEXT, active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, seen INTEGER);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS links(hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS state(user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, v INTEGER NOT NULL, data BLOB NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS secrets(user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, val BLOB NOT NULL, PRIMARY KEY(user, name));
CREATE TABLE IF NOT EXISTS feeds(user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, src TEXT NOT NULL, at INTEGER, checked INTEGER, sig TEXT, data BLOB, err TEXT, PRIMARY KEY(user, src));
CREATE TABLE IF NOT EXISTS log(at INTEGER NOT NULL, who TEXT, what TEXT NOT NULL);`);
const P = {}, q = s => P[s] ??= db.prepare(s), one = (s, ...a) => q(s).get(...a), all = (s, ...a) => q(s).all(...a), run = (s, ...a) => q(s).run(...a), log = (who, what) => run('INSERT INTO log VALUES(?,?,?)', Date.now(), who, what);

/* ---------- accounts ---------- */
class Say extends Error { constructor(s, code = 400, more) { super(s); this.code = code; this.more = more; } }
const scrypt = promisify(crypto.scrypt), hashPw = async p => { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 64, { N: 32768, r: 8, p: 1, maxmem: 96e6 })).toString('hex'); };
const checkPw = async (p, h) => { const [s, x] = (h || '00'.repeat(16) + ':' + '00'.repeat(64)).split(':'), y = await scrypt(p, Buffer.from(s, 'hex'), 64, { N: 32768, r: 8, p: 1, maxmem: 96e6 }); return crypto.timingSafeEqual(y, Buffer.from(x, 'hex')) && !!h; };
const goodPw = p => { if (typeof p !== 'string' || p.length < 10 || p.length > 200) throw new Say('Use a password of 10 characters or more.'); return p; };
const mail = e => { e = String(e || '').trim().toLowerCase(); if (!/^[^\s@<>"']{1,64}@[^\s@<>"']{1,180}$/.test(e)) throw new Say('Type an email address.'); return e; }, label = (n, e) => String(n || '').trim().slice(0, 80) || e.split('@')[0];
const tries = new Map(); // slows down guessing, per address and per account
function brake(...keys) { const now = Date.now(); for (const k of keys) { const t = tries.get(k); if (t && t.until > now && t.n >= 10) throw new Say('Too many tries. Wait a quarter of an hour.', 429); } return () => keys.forEach(k => { const t = tries.get(k), x = t && t.until > now ? t : { n: 0, until: now + 9e5 }; x.n++; tries.set(k, x); }); }
setInterval(() => { const n = Date.now(); for (const [k, t] of tries) if (t.until < n) tries.delete(k); run('DELETE FROM sessions WHERE expires<?', n); run('DELETE FROM links WHERE expires<?', n); run('DELETE FROM log WHERE at<?', n - 365 * 864e5); }, 6e5).unref();
const session = user => { const t = rnd(); run('INSERT INTO sessions VALUES(?,?,?)', sha(t), user, Date.now() + 30 * 864e5); return t; };
const link = (user, base) => { run('DELETE FROM links WHERE user=?', user); const t = rnd(); run('INSERT INTO links VALUES(?,?,?)', sha(t), user, Date.now() + 3 * 864e5); return `${base}/join#${t}`; };
const pub = u => ({ id: u.id, email: u.email, name: u.name, role: u.role }), admins = () => one("SELECT count(*) n FROM users WHERE role='admin' AND active=1 AND pass IS NOT NULL").n;
let setupCode = one('SELECT count(*) n FROM users').n ? null : rnd(6); if (setupCode) console.log(`\n  First start. Open Havgold and make the first account with this code: ${setupCode}\n`);

/* ---------- live data ---------- */
const hmac = (k, t) => crypto.createHmac('sha256', k).update(t).digest('hex');
const sign512 = (k, p, nonce, body) => crypto.createHmac('sha512', Buffer.from(k, 'base64')).update(Buffer.concat([Buffer.from(p), crypto.createHash('sha256').update(nonce + body).digest()])).digest('base64');
const live = createLive({ env: { BLOCKSCOUT_KEY: env.BLOCKSCOUT_KEY, SOLANA_RPC: env.SOLANA_RPC } }), keysOf = u => Object.fromEntries(all('SELECT name,val FROM secrets WHERE user=?', u).map(r => [r.name, open(u, 'key:' + r.name, r.val)])), mine = keys => createLive({ env: keys, hmac, sign512 });
const stateOf = u => { const r = one('SELECT v,data FROM state WHERE user=?', u); return r ? { v: r.v, data: open(u, 'state', r.data) } : { v: 0, data: null }; };
const busy = new Set();
async function scan(u, src, force) {
  const id = u + '|' + src; if (busy.has(id)) throw new Say('This is being read right now. Try again in a minute.', 409); busy.add(id); const old = one('SELECT at,sig FROM feeds WHERE user=? AND src=?', u, src), now = Date.now();
  try {
    let r, sig = null; if (src.startsWith('w:')) { r = await live.wallet(src.slice(2)); sig = sha(JSON.stringify([r.balances.map(b => [b.coin, b.qty]), r.lines.length])); if (!force && old?.sig === sig) r = null; }
    else { const L = mine(keysOf(u)); sig = sha(JSON.stringify((await L[src]('balances')).balances)); if (force || old?.sig !== sig || now - (old?.at || 0) > WEEK) r = await L[src](); }
    // Keys or account may have been removed while we were reading.
    if (!one('SELECT 1 x FROM users WHERE id=? AND active=1', u) || (!src.startsWith('w:') && !one('SELECT 1 x FROM secrets WHERE user=? LIMIT 1', u))) return null;
    if (r) run('INSERT INTO feeds VALUES(?,?,?,?,?,?,NULL) ON CONFLICT DO UPDATE SET at=excluded.at,checked=excluded.checked,sig=excluded.sig,data=excluded.data,err=NULL', u, src, now, now, sig, seal(u, 'feed:' + src, r)); else run('UPDATE feeds SET checked=?,err=NULL WHERE user=? AND src=?', now, u, src); return r;
  } catch (e) { const known = /Say/.test(e.constructor.name); if (!known) console.error('scan', src.split(':')[0], e.message); const msg = known ? e.message.slice(0, 300) : 'Could not be read.'; run('INSERT INTO feeds(user,src,checked,err) VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET checked=excluded.checked,err=excluded.err', u, src, now, msg); throw new Say(msg, e.code || 502); } finally { busy.delete(id); }
}
let turning = false;
async function tick() {
  if (turning) return; turning = true;
  try {
    const due = []; for (const { id } of all('SELECT id FROM users WHERE active=1 AND pass IS NOT NULL')) {
      const have = new Set(all('SELECT name FROM secrets WHERE user=?', id).map(r => r.name)), last = Object.fromEntries(all('SELECT src,checked,err FROM feeds WHERE user=?', id).map(r => [r.src, r])), ok = (s, every) => { const l = last[s]; return !l || Date.now() - l.checked > every * (l.err ? 6 : 1); };
      for (const s of SOURCES) if (s.need.every(k => have.has(k)) && ok(s.id, SCAN)) due.push([id, s.id]);
      let w = []; try { w = stateOf(id).data?.wallets || []; } catch { } for (const a of w.slice(0, 30)) if (ok('w:' + a, WALLET)) due.push([id, 'w:' + a]);
    }
    await Promise.all([1, 2, 3].map(async () => { while (due.length) await scan(...due.shift()).catch(() => { }); }));
  } catch (e) { console.error('scan', e); } finally { turning = false; }
}

/* ---------- http ---------- */
async function body(req, max = 1e5) { const a = []; let n = 0; for await (const c of req) { if ((n += c.length) > max) throw new Say('That is too large.', 413); a.push(c); } try { const o = JSON.parse(Buffer.concat(a).toString() || '{}'); if (o && typeof o === 'object') return o; } catch { } throw new Say('Bad request.'); }
const ipOf = req => PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress : req.socket.remoteAddress, https = req => PUBLIC.startsWith('https:') || (PROXY && req.headers['x-forwarded-proto'] === 'https');
const cookie = (req, t) => `havgold=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${t ? 2592000 : 0}${https(req) ? '; Secure' : ''}`, baseOf = req => PUBLIC || `${https(req) ? 'https' : 'http'}://${req.headers.host}`;
function who(req) {
  const b = (req.headers.authorization || '').match(/^Bearer ([\w-]{20,})$/)?.[1], t = b || (req.headers.cookie || '').match(/(?:^|; )havgold=([\w-]{20,})/)?.[1]; if (!t) return null;
  const u = one('SELECT u.*,s.hash,s.expires FROM sessions s JOIN users u ON u.id=s.user WHERE s.hash=? AND s.expires>? AND u.active=1', sha(t), Date.now()); if (!u) return null; if (Date.now() - (u.seen || 0) > 6e5) { run('UPDATE users SET seen=? WHERE id=?', Date.now(), u.id); run('UPDATE sessions SET expires=? WHERE hash=?', Date.now() + 30 * 864e5, u.hash); } return u;
}
const status = u => { const have = new Set(all('SELECT name FROM secrets WHERE user=?', u).map(r => r.name)); return { keys: [...have], ready: Object.fromEntries(SOURCES.map(s => [s.id, s.need.every(k => have.has(k))])), feeds: all('SELECT src,at,checked,err FROM feeds WHERE user=?', u), v: one('SELECT v FROM state WHERE user=?', u)?.v || 0, every: SCAN / 6e4 }; };
const enter = (req, res, u, app) => { const t = session(u.id); if (!app) res.setHeader('Set-Cookie', cookie(req, t)); return { user: pub(u), ...(app ? { token: t } : {}) }; };

// Open to everyone.
const OPEN = {
  'GET /api/me': (req) => { const u = who(req); if (!u) throw new Say('Sign in.', 401, { setup: !!setupCode }); return { app: 'havgold', user: pub(u) }; },
  'GET /api/health': () => ({ ok: !!one('SELECT 1 x') }),
  async 'POST /api/setup'(req, res) { const b = await body(req), miss = brake('s' + ipOf(req)); if (!setupCode) throw new Say('Havgold is already set up.', 403); if (!same(String(b.code || '').trim(), setupCode)) { miss(); throw new Say('That is not the code from the server log.', 403); } const e = mail(b.email), pass = await hashPw(goodPw(b.password)); if (!setupCode) throw new Say('Havgold is already set up.', 403); setupCode = null; const u = { id: rnd(12), email: e, name: label(b.name, e), role: 'admin' }; run('INSERT INTO users VALUES(?,?,?,?,?,1,?,?)', u.id, e, u.name, u.role, pass, Date.now(), Date.now()); log(u.id, 'first account'); return enter(req, res, u, b.app); },
  async 'POST /api/login'(req, res) { const b = await body(req), e = String(b.email || '').trim().toLowerCase().slice(0, 250), miss = brake('i' + ipOf(req), 'e' + e), u = one('SELECT * FROM users WHERE email=?', e), ok = await checkPw(String(b.password || '').slice(0, 200), u?.pass); if (!ok || !u.active) { miss(); throw new Say('Wrong email or password.', 401); } return enter(req, res, u, b.app); },
  async 'POST /api/join'(req, res) { const b = await body(req), miss = brake('j' + ipOf(req)), h = sha(String(b.code || '')), l = one('SELECT u.* FROM links l JOIN users u ON u.id=l.user WHERE l.hash=? AND l.expires>? AND u.active=1', h, Date.now()); if (!l) { miss(); throw new Say('This link is used or too old. Ask for a new one.', 403); } const pass = await hashPw(goodPw(b.password)); if (!run('DELETE FROM links WHERE hash=?', h).changes) throw new Say('This link is used.', 403); run('UPDATE users SET pass=? WHERE id=?', pass, l.id); run('DELETE FROM sessions WHERE user=?', l.id); log(l.id, 'password set by link'); return enter(req, res, l, b.app); }
};
// Signed in.
const USER = {
  'POST /api/logout': (u, req, res) => { run('DELETE FROM sessions WHERE hash=?', u.hash); res.setHeader('Set-Cookie', cookie(req, '')); return {}; },
  async 'POST /api/password'(u, req) { const b = await body(req), miss = brake('p' + u.id); if (!await checkPw(String(b.old || ''), u.pass)) { miss(); throw new Say('The old password is wrong.', 403); } run('UPDATE users SET pass=? WHERE id=?', await hashPw(goodPw(b.password)), u.id); run('DELETE FROM sessions WHERE user=? AND hash<>?', u.id, u.hash); log(u.id, 'password changed'); return {}; },
  async 'POST /api/delete'(u, req, res) { const b = await body(req), miss = brake('p' + u.id); if (!await checkPw(String(b.password || ''), u.pass)) { miss(); throw new Say('The password is wrong.', 403); } if (u.role === 'admin' && admins() < 2) throw new Say('You are the only administrator. Make someone else one first.'); run('DELETE FROM users WHERE id=?', u.id); log(null, 'account deleted by its owner'); res.setHeader('Set-Cookie', cookie(req, '')); return {}; },
  'GET /api/state': u => stateOf(u.id),
  async 'PUT /api/state'(u, req) { const b = await body(req, 3e7), v = +b.v || 0; if (!Array.isArray(b.data?.trades)) throw new Say('Bad data.'); const x = seal(u.id, 'state', b.data), done = v ? run('UPDATE state SET v=v+1,data=?,at=? WHERE user=? AND v=?', x, Date.now(), u.id, v) : run('INSERT OR IGNORE INTO state VALUES(?,1,?,?)', u.id, x, Date.now()); if (!done.changes) throw new Say('Changed on another device.', 409); return { v: v + 1 }; },
  'GET /api/status': u => status(u.id),
  async 'PUT /api/key'(u, req) {
    const b = await body(req), s = SOURCES.find(s => s.keys.some(k => k[0] === b.name)), v = String(b.value || '').trim(); if (!s) throw new Say('Unknown key.'); if (v.length > 2000) throw new Say('That is too long for a key.');
    if (v) { const next = { ...keysOf(u.id), [b.name]: v }, L = mine(next); if (s.need.every(k => next[k]) && s.need.includes(b.name)) await L[s.id](s.check ? 'check' : 'balances'); run('INSERT INTO secrets VALUES(?,?,?) ON CONFLICT DO UPDATE SET val=excluded.val', u.id, b.name, seal(u.id, 'key:' + b.name, v)); } else { run('DELETE FROM secrets WHERE user=? AND name=?', u.id, b.name); if (s.need.includes(b.name)) run('DELETE FROM feeds WHERE user=? AND src=?', u.id, s.id); }
    run('UPDATE feeds SET sig=NULL,err=NULL,checked=0 WHERE user=? AND src=?', u.id, s.id); log(u.id, `${v ? 'saved' : 'removed'} a key for ${s.name}`); return status(u.id);
  },
  async 'POST /api/sync'(u, req) { const { src } = await body(req); if (!SOURCES.some(s => s.id === src)) throw new Say('Unknown source.'); const r = await scan(u.id, src, true); return { r, at: one('SELECT at FROM feeds WHERE user=? AND src=?', u.id, src)?.at }; },
  'GET /api/feed': (u, req, res, p) => { const src = p.get('src') || '', f = one('SELECT at,data FROM feeds WHERE user=? AND src=?', u.id, src); if (!f?.data) throw new Say('Nothing read yet.', 404); return { at: f.at, r: open(u.id, 'feed:' + src, f.data) }; },
  'GET /api/candles': (u, req, res, p) => { const s = p.get('sym') || ''; if (!/^[\w.\-=^&]{1,24}$/.test(s)) throw new Say('Bad symbol.'); return live.candles(p.get('kind'), s, Math.min(15, +p.get('years') || 5)); },
  'GET /api/search': (u, req, res, p) => p.get('q') ? live.search(p.get('q').slice(0, 60)) : [],
  async 'POST /api/wallet'(u, req) { return live.wallet(String((await body(req)).address || '').trim().slice(0, 120)); }
};
// Administrators. They manage accounts and never see a portfolio or a key here.
const ADMIN = {
  'GET /api/admin/users': () => ({ users: all(`SELECT id,email,name,role,active,created,seen,pass IS NOT NULL joined,(SELECT count(DISTINCT substr(name,1,instr(name,'_')-1)) FROM secrets WHERE user=users.id) exchanges,(SELECT max(checked) FROM feeds WHERE user=users.id) scanned,(SELECT count(*) FROM feeds WHERE user=users.id AND err IS NOT NULL) errors FROM users ORDER BY created`), log: all('SELECT l.at,l.what,u.email FROM log l LEFT JOIN users u ON u.id=l.who ORDER BY l.at DESC LIMIT 30') }),
  async 'POST /api/admin/invite'(u, req) { const b = await body(req), e = mail(b.email); if (one('SELECT 1 x FROM users WHERE email=?', e)) throw new Say('That email already has an account.'); const id = rnd(12); run('INSERT INTO users VALUES(?,?,?,?,NULL,1,?,NULL)', id, e, label(b.name, e), b.role === 'admin' ? 'admin' : 'user', Date.now()); log(u.id, `invited ${e}`); return { link: link(id, baseOf(req)) }; },
  async 'POST /api/admin/user'(u, req) {
    const b = await body(req), t = one('SELECT * FROM users WHERE id=?', String(b.id || '')); if (!t) throw new Say('No such account.', 404); const last = t.role === 'admin' && t.active && t.pass && admins() < 2; let out = {};
    if (['disable', 'delete', 'user'].includes(b.action) && (last || t.id === u.id)) throw new Say(t.id === u.id ? 'You cannot do this to your own account here.' : 'This is the only administrator.');
    if (b.action === 'disable') { run('UPDATE users SET active=0 WHERE id=?', t.id); run('DELETE FROM sessions WHERE user=?', t.id); } else if (b.action === 'enable') run('UPDATE users SET active=1 WHERE id=?', t.id); else if (b.action === 'delete') run('DELETE FROM users WHERE id=?', t.id); else if (b.action === 'admin' || b.action === 'user') run('UPDATE users SET role=? WHERE id=?', b.action, t.id); else if (b.action === 'link') out = { link: link(t.id, baseOf(req)) }; else throw new Say('Unknown action.');
    log(u.id, `${b.action === 'link' ? 'new password link for' : b.action === 'admin' || b.action === 'user' ? `made ${b.action}:` : b.action + 'd'} ${t.email}`); return out;
  }
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.map': 'application/json' };
const inline = h => [...h.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`), index = fs.existsSync(path.join(WEB, 'index.html')) ? fs.readFileSync(path.join(WEB, 'index.html'), 'utf8') : '';
const CSP = `default-src 'none'; script-src 'self' ${[...inline(index), ...inline(require('../src/core/chart-page'))].join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' about:; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'`;
async function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); if (https(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  const url = new URL(req.url, 'http://x'), send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  try {
    if (url.pathname.startsWith('/api/')) {
      const k = req.method + ' ' + url.pathname;
      // Other websites must not act with this browser's sign-in.
      if (req.method !== 'GET') { let o = null; try { o = req.headers.origin && new URL(req.headers.origin).host; } catch { o = '?'; } if (!/^application\/json/.test(req.headers['content-type'] || '') || (o && !req.headers.authorization && o !== req.headers.host && o !== (PUBLIC && new URL(PUBLIC).host))) throw new Say('Refused.', 403); }
      if (Object.hasOwn(OPEN, k)) return send(200, await OPEN[k](req, res, url.searchParams)); const u = who(req); if (!u) throw new Say('Sign in.', 401, { setup: !!setupCode });
      if (Object.hasOwn(USER, k)) return send(200, await USER[k](u, req, res, url.searchParams)); if (Object.hasOwn(ADMIN, k)) { if (u.role !== 'admin') throw new Say('Only for administrators.', 403); return send(200, await ADMIN[k](u, req, res)); } throw new Say('Not found.', 404);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new Say('Not found.', 404);
    let p; try { p = decodeURIComponent(url.pathname); } catch { throw new Say('Not found.', 404); } let f = path.join(WEB, path.normalize(p)); if (!f.startsWith(WEB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile() || f.endsWith('.map')) f = null;
    if (!f && path.extname(p) && !/^\/(holding|trade)\//.test(p)) throw new Say('Not found.', 404);
    if (!f || f === path.join(WEB, 'index.html')) { if (!index) throw new Say('The web app is not built. Run npm run build:web.', 500); res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP }); return res.end(index); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.includes('_expo') ? 'public, max-age=31536000, immutable' : 'no-cache' }); fs.createReadStream(f).pipe(res);
  } catch (e) { const known = /Say/.test(e.constructor.name); if (!known) console.error(e); if (!res.headersSent) send(known ? e.code || 502 : 500, { error: known ? e.message : 'Something went wrong on the server.', app: 'havgold', ...(e.more || {}) }); else res.destroy(); }
}
const server = http.createServer({ requestTimeout: 12e4, headersTimeout: 2e4 }, handle).listen(PORT, () => console.log(`Havgold is running on port ${PORT}.`));
if (env.SCAN !== 'off') { setTimeout(tick, 15e3).unref(); setInterval(tick, 6e4).unref(); }
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
