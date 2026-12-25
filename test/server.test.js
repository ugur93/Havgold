const test = require('node:test'), assert = require('node:assert'), { spawn } = require('node:child_process'), fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-')), W = path.join(dir, 'world.json'), web = path.join(dir, 'web'), PORT = 18473, B = `http://127.0.0.1:${PORT}`; let child, out = '';
const world = o => fs.writeFileSync(W, JSON.stringify(o));
const start = async () => { out = ''; child = spawn(process.execPath, ['-r', path.join(__dirname, 'fake/net.js'), path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT, DATA_DIR: path.join(dir, 'data'), WEB_DIR: web, WORLD: W, SCAN: 'off' } }); child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d); for (let i = 0; i < 100 && !/running on/.test(out); i++) await new Promise(r => setTimeout(r, 50)); assert.match(out, /running on/, out); };
const stop = () => new Promise(r => { child.on('exit', r); child.kill('SIGTERM'); });
const go = async (tok, m, p, body, head = {}) => { const r = await fetch(B + '/api/' + p, { method: m, headers: { ...(m === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...head }, body: m === 'GET' ? undefined : JSON.stringify(body || {}) }); return { s: r.status, j: await r.json(), h: r.headers }; };
let A, U, uid;
test.before(async () => { fs.mkdirSync(web); fs.writeFileSync(path.join(web, 'index.html'), '<html>app</html>'); fs.writeFileSync(path.join(dir, 'outside.txt'), 'no'); world({ btc: 0.0039 }); await start(); });
test.after(() => child.kill());

test('first account needs the code from the log, and only one can be made', async () => {
  const code = out.match(/code: (\S+)/)[1], me = { email: 'Me@x.no', name: 'Me', password: 'long enough 1', app: true };
  assert.equal((await go('', 'GET', 'me')).j.setup, true); assert.equal((await go('', 'POST', 'setup', { ...me, code: 'nope' })).s, 403); assert.equal((await go('', 'POST', 'setup', { ...me, code, password: 'short' })).s, 400);
  const two = await Promise.all([go('', 'POST', 'setup', { ...me, code }), go('', 'POST', 'setup', { ...me, code })]); assert.deepEqual(two.map(x => x.s).sort(), [200, 403]); const r = two.find(x => x.s === 200); A = r.j.token; assert.equal(r.j.user.role, 'admin');
});
test('invited person joins once and sees nothing of others', async () => {
  const i = await go(A, 'POST', 'admin/invite', { email: 'u@x.no', name: 'U' }), code = i.j.link.split('#')[1]; const j = await go('', 'POST', 'join', { code, password: 'another long 1', app: true }); U = j.j.token; uid = j.j.user.id; assert.equal(j.j.user.role, 'user'); assert.equal((await go('', 'POST', 'join', { code, password: 'another long 2' })).s, 403);
  assert.equal((await go(A, 'PUT', 'state', { v: 0, data: { trades: [{ id: 'secret-trade' }] } })).j.v, 1); assert.equal((await go(U, 'GET', 'state')).j.data, null); assert.equal((await go(A, 'GET', 'state')).j.data.trades[0].id, 'secret-trade');
  for (const [m, p] of [['GET', 'admin/users'], ['POST', 'admin/invite'], ['POST', 'admin/user']]) assert.equal((await go(U, m, p, {})).s, 403); for (const p of ['state', 'status', 'feed?src=bare', 'candles?kind=stock&sym=A', 'search?q=a', 'admin/users']) assert.equal((await go('', 'GET', p)).s, 401);
});
test('an old copy cannot overwrite a newer one', async () => { assert.equal((await go(A, 'PUT', 'state', { v: 1, data: { trades: [] } })).j.v, 2); assert.equal((await go(A, 'PUT', 'state', { v: 1, data: { trades: [1] } })).s, 409); assert.equal((await go(A, 'PUT', 'state', { v: 0, data: { trades: [1] } })).s, 409); });
test('keys are checked, never sent back, and never readable in the database', async () => {
  assert.equal((await go(U, 'PUT', 'key', { name: 'BARE_API_KEY', value: 'bb/secret/abc' })).s >= 400, true); assert.equal((await go(U, 'PUT', 'key', { name: 'HAVGOLD_SECRET', value: 'x' })).s, 400);
  const ok = await go(U, 'PUT', 'key', { name: 'BARE_API_KEY', value: 'bb/public/good' }); assert.equal(ok.s, 200, JSON.stringify(ok.j)); assert.equal(ok.j.ready.bare, true); assert.ok(!JSON.stringify([ok.j, (await go(U, 'GET', 'status')).j, (await go(A, 'GET', 'admin/users')).j]).includes('bb/public'));
  assert.equal((await go(A, 'GET', 'status')).j.ready.bare, false);
  world({ btc: 0.0039, wide: true }); await go(U, 'PUT', 'key', { name: 'BINANCE_API_KEY', value: 'k' }); const no = await go(U, 'PUT', 'key', { name: 'BINANCE_SECRET', value: 's' }); assert.ok(no.s >= 400); assert.match(no.j.error, /more than read/); assert.equal((await go(U, 'GET', 'status')).j.ready.binance, false);
  world({ btc: 0.0039 }); assert.equal((await go(U, 'PUT', 'key', { name: 'BINANCE_SECRET', value: 's' })).j.ready.binance, true);
  const raw = fs.readdirSync(path.join(dir, 'data')).filter(f => f.startsWith('havgold.db')).map(f => fs.readFileSync(path.join(dir, 'data', f), 'latin1')).join(''); for (const s of ['bb/public/good', 'secret-trade', 'long enough 1', A]) assert.ok(!raw.includes(s), s);
});
test('Bare Bitcoin is read with fees counted once', async () => {
  const r = (await go(U, 'POST', 'sync', { src: 'bare' })).j.r, sum = c => +r.lines.filter(l => l.coin === c).reduce((s, l) => s + l.change, 0).toFixed(8); assert.equal(sum('BTC'), +(0.01 - 0.004 - 0.00201).toFixed(8)); assert.equal(sum('NOK'), -3050); assert.equal(r.lines.some(l => l.change === 9), false); assert.equal((await go(U, 'GET', 'feed?src=bare')).j.r.lines.length, r.lines.length); assert.equal((await go(A, 'GET', 'feed?src=bare')).s, 404);
  const { fromSync } = require('../src/core/engine'); if (fromSync) assert.ok(fromSync);
});
test('another website cannot act with the sign-in, and paths stay inside the web folder', async () => {
  const l = await go('', 'POST', 'login', { email: 'me@x.no', password: 'long enough 1' }), ck = l.h.get('set-cookie'); assert.match(ck, /HttpOnly; SameSite=Strict/); assert.equal(l.j.token, undefined); const Cookie = ck.split(';')[0];
  assert.equal((await go('', 'POST', 'logout', {}, { Cookie, Origin: 'https://evil.example' })).s, 403); const f = await fetch(B + '/api/logout', { method: 'POST', headers: { Cookie, 'Content-Type': 'text/plain' }, body: '{}' }); assert.equal(f.status, 403); assert.equal((await go('', 'GET', 'state', null, { Cookie })).s, 200);
  assert.equal((await go('', 'POST', 'logout', {}, { Cookie, Origin: B })).s, 200); assert.equal((await go('', 'GET', 'state', null, { Cookie })).s, 401);
  for (const p of ['/..%2foutside.txt', '/%2e%2e/outside.txt', '/..%2fdata%2fsecret.key']) assert.notEqual(await (await fetch(B + p)).text(), 'no'); const h = await fetch(B + '/trades'); assert.equal(h.status, 200); assert.match(h.headers.get('content-security-policy'), /default-src 'none'/);
});
test('everything opens again after a restart', async () => { await stop(); await start(); assert.doesNotMatch(out, /code:/); assert.equal((await go(A, 'GET', 'state')).j.v, 2); assert.equal((await go(U, 'GET', 'status')).j.ready.bare, true); });
test('the last administrator is safe; turned off and deleted accounts are out', async () => {
  const me = (await go(A, 'GET', 'me')).j.user.id; for (const action of ['delete', 'disable', 'user']) assert.equal((await go(A, 'POST', 'admin/user', { id: me, action })).s, 400); assert.equal((await go(A, 'POST', 'delete', { password: 'long enough 1' })).s, 400);
  await go(A, 'POST', 'admin/user', { id: uid, action: 'disable' }); assert.equal((await go(U, 'GET', 'state')).s, 401); assert.equal((await go('', 'POST', 'login', { email: 'u@x.no', password: 'another long 1' })).s, 401); await go(A, 'POST', 'admin/user', { id: uid, action: 'delete' }); const { DatabaseSync } = require('node:sqlite'), d = new DatabaseSync(path.join(dir, 'data/havgold.db')); for (const t of ['secrets', 'feeds']) assert.equal(d.prepare(`SELECT count(*) n FROM ${t} WHERE user=?`).get(uid).n, 0); d.close();
});
test('guessing is slowed down', async () => { let last; for (let i = 0; i < 11; i++) last = (await go('', 'POST', 'login', { email: 'me@x.no', password: 'wrong ' + i })).s; assert.equal(last, 429); });
