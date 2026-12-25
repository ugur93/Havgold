// Portfolio engine: no DOM, no network. Runs in the browser (window.Engine) and in Node (tests).
(function (root) {
  const STABLE = new Set(['USDT', 'USDC', 'BUSD', 'FDUSD', 'TUSD', 'DAI', 'USDP', 'PYUSD']);
  const FIAT = new Set(['NOK', 'USD', 'EUR', 'SEK', 'DKK', 'GBP', 'CHF', 'TRY', 'CAD', 'AUD', 'JPY', 'PLN']);
  const DAY = 864e5;
  const iso = d => new Date(d).toISOString().slice(0, 10);
  const addDays = (s, n) => iso(Date.parse(s + 'T00:00:00Z') + n * DAY);
  const clean = s => String(s ?? '').trim();

  /* ---------- reading files ---------- */
  // Written out by hand: Hermes has no decoder for UTF-16 or Windows-1252.
  const chars = a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.slice(i, i + 8192)); return s; };
  const CP = [8364, 129, 8218, 402, 8222, 8230, 8224, 8225, 710, 8240, 352, 8249, 338, 141, 381, 143, 144, 8216, 8217, 8220, 8221, 8226, 8211, 8212, 732, 8482, 353, 8250, 339, 157, 382, 376];
  function utf8(b) {
    const o = []; for (let i = 0; i < b.length;) {
      const c = b[i++]; if (c < 128) { o.push(c); continue; } const n = c >= 0xc2 && c < 0xe0 ? 1 : c >= 0xe0 && c < 0xf0 ? 2 : c >= 0xf0 && c < 0xf5 ? 3 : 0; if (!n) return null; let p = c & (63 >> n);
      for (let k = 0; k < n; k++) { const x = b[i++]; if ((x & 0xc0) !== 0x80) return null; p = p << 6 | x & 63; } p > 0xffff ? (p -= 0x10000, o.push(0xd800 + (p >> 10), 0xdc00 + (p & 1023))) : o.push(p);
    } return chars(o);
  }
  function decode(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), u16 = big => { const o = []; for (let i = 0; i + 1 < b.length; i += 2) o.push(big ? b[i] << 8 | b[i + 1] : b[i + 1] << 8 | b[i]); return chars(o).replace(/^\uFEFF/, ''); };
    if (b[0] === 0xff && b[1] === 0xfe) return u16(false); if (b[0] === 0xfe && b[1] === 0xff) return u16(true); if (b.length > 3 && b[1] === 0 && b[3] === 0) return u16(false);
    return (utf8(b) ?? chars(Array.from(b, c => c > 127 && c < 160 ? CP[c - 128] : c))).replace(/^\uFEFF/, '');
  }
  function parseCSV(text) {
    const top = text.split(/\r?\n/, 12), sep = ['\t', ';', ','].map(c => [c, Math.max(...top.map(l => l.split(c).length))]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"' && f === '') q = true;
      else if (c === sep) { row.push(f); f = ''; }
      else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f.replace(/\r$/, '')); rows.push(row); }
    const out = rows.filter(r => r.some(x => clean(x)));
    const most = Math.max(0, ...out.slice(0, 12).map(x => x.length)), hi = Math.max(0, out.findIndex(x => x.length >= most * .8));
    return { head: (out[hi] || []).map(clean), rows: out.slice(hi + 1), sep };
  }
  // Reads 1 234,56 / 1,234.56 / 1.234,56 / -0.5 / 0.01BTC
  function num(s) {
    if (typeof s === 'number') return s;
    s = clean(s).replace(/[\s\u00a0\u202f']/g, '').replace(/\u2212/g, '-');
    const m = s.match(/[-+]?[\d.,]+(?:e[-+]?\d+)?/i); if (!m) return NaN;
    s = m[0];
    const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
    if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c > -1) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (s.split('.').length > 2) s = s.replace(/\./g, '');
    return parseFloat(s);
  }
  function toDate(s) {
    s = clean(s); let m;
    if ((m = s.match(/^(\d{4})-(\d\d)-(\d\d)/))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = s.match(/^(\d\d)-(\d\d)-(\d\d) /))) return `20${m[1]}-${m[2]}-${m[3]}`; // Binance short form
    if ((m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/))) return `${m[3]}-${m[2].padStart(2, 0)}-${m[1].padStart(2, 0)}`;
    if (/^\d{10}$/.test(s)) return iso(+s * 1000);
    if (/^\d{13}$/.test(s)) return iso(+s);
    const t = Date.parse(s); return isNaN(t) ? '' : iso(t);
  }
  // One clock for every source. Exports without a time zone: Binance and Kraken write UTC, the rest are read as Norwegian time.
  // Summer time by the EU rule, so it does not depend on what the phone's Intl supports.
  const lastSun = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0, 1)); return d.getTime() - d.getUTCDay() * DAY; };
  const oslo = t => { t = +new Date(t); const y = new Date(t).getUTCFullYear(), h = t >= lastSun(y, 2) && t < lastSun(y, 9) ? 2 : 1; return new Date(t + h * 36e5).toISOString().slice(0, 19).replace('T', ' '); };
  function ms(t) {
    if (t.ms != null) return t.ms; const s = clean(t.time), hm = s.match(/(?:^|[ T])(\d{1,2}):(\d\d)(?::(\d\d))?/);
    if (/^\d{10}$/.test(s)) return +s * 1000; if (/^\d{13}$/.test(s)) return +s;
    if (!hm) return Date.parse(t.date + (t.type === 'sell' || t.type === 'out' ? 'T21:00:00Z' : 'T05:00:00Z'));
    if (/(Z|UTC|GMT.*|[+-]\d\d:?\d\d)$/i.test(s)) { const x = Date.parse(s.replace(/ UTC$/, 'Z').replace(/^(\d{4}-\d\d-\d\d) /, '$1T').replace(/ \(.*\)$/, '')); if (!isNaN(x)) return x; }
    const u = Date.parse(`${t.date}T${hm[1].padStart(2, 0)}:${hm[2]}:${hm[3] || '00'}Z`); if (/^(Binance|Kraken)/.test(t.src)) return u;
    return u - (Date.parse(oslo(u).replace(' ', 'T') + 'Z') - u);
  }
  const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
  // Same row twice in one file stays two trades; the same file imported again adds nothing.
  function stamp(trades) {
    const seen = {};
    for (const t of trades) if (!t.id) {
      const k = [t.src, t.date, t.time || '', t.type, t.key, t.qty, t.price, t.fee].join('|');
      seen[k] = (seen[k] || 0) + 1; t.id = hash(k) + '-' + seen[k];
    }
    return trades;
  }

  /* ---------- Nordnet ---------- */
  function nordnet({ head, rows }) {
    const low = head.map(h => h.toLowerCase());
    const col = (...n) => { for (const x of n) { const i = low.indexOf(x); if (i > -1) return i; } return -1; };
    const C = {
      id: col('id'), date: col('handelsdag', 'affärsdag', 'bokføringsdag', 'bogføringsdag', 'bokföringsdag', 'trade date'),
      type: col('transaksjonstype', 'transaktionstype', 'transaktionstyp', 'transaction type'),
      name: col('verdipapir', 'værdipapirer', 'värdepapper', 'security', 'instrument'), isin: col('isin'),
      qty: col('antall', 'antal', 'quantity'), price: col('kurs', 'price'),
      fee: col('totale avgifter', 'samlede afgifter', 'total avgift', 'avgifter', 'total fees'),
      amt: col('beløp', 'belopp', 'beløb', 'amount'), cancelled: col('makuleringsdato', 'makuleringsdatum'), acc: col('portefølje', 'depot', 'depå', 'konto')
    };
    const trades = [], skipped = {};
    for (const r of rows) {
      const type = clean(r[C.type]).toUpperCase(), isin = clean(r[C.isin]), name = clean(r[C.name]);
      if (C.cancelled > -1 && clean(r[C.cancelled])) { skipped['cancelled'] = (skipped['cancelled'] || 0) + 1; continue; }
      const qty = Math.abs(num(r[C.qty])) || 0, amt = num(r[C.amt]), fee = Math.abs(num(r[C.fee])) || 0;
      const cur = C.amt > -1 && /^[A-Z]{3}$/.test(clean(r[C.amt + 1])) ? clean(r[C.amt + 1]) : 'NOK';
      let k = null;
      if (/SKATT/.test(type)) k = 'tax';
      else if (/^(UTBYTTE|UTDELNING|UDB)/.test(type)) k = 'div';
      else if (/^(KJ[ØO]P|K[ØÖ]P|BUY|REINVEST)/.test(type)) k = 'buy';
      else if (/^(SALG|SOLGT|SÅLT|SÄLJ|SELL)/.test(type)) k = 'sell';
      else if (/^(OVERF.*INN|BYTTE INN|INNL|TILD|SPLIT.*INN|EMISJON INN|DEKNING INN)/.test(type) && qty) k = 'in';
      else if (/^(OVERF.*UT|BYTTE UT|UTLEV|SPLIT.*UT|EMISJON UT|SLETT)/.test(type) && qty) k = 'out';
      if (!k || !(isin || name)) { const t = type || 'blank'; skipped[t] = (skipped[t] || 0) + 1; continue; }
      const t = { type: k, date: toDate(r[C.date]), key: isin || name, name, cls: 'stock', isin, cur, src: 'Nordnet', fee: 0 };
      if (C.id > -1 && clean(r[C.id])) t.id = 'nn' + clean(r[C.acc] ?? '') + clean(r[C.id]);
      if (k === 'div' || k === 'tax') { t.qty = 0; t.price = 0; t.amount = k === 'tax' ? -Math.abs(amt) : amt; }
      else {
        t.qty = qty;
        // Beløp is what left or reached the account, fees included, in account currency.
        if (amt && (k === 'buy' || k === 'sell')) { t.fee = fee; t.price = (k === 'buy' ? Math.abs(amt) - fee : Math.abs(amt) + fee) / qty; }
        else { t.price = num(r[C.price]) || null; if (C.price > -1) t.cur = 'NOK'; if (k === 'in' || k === 'out') t.price = null; }
      }
      if (t.date && (t.qty > 0 || t.amount)) trades.push(t);
    }
    return { trades: stamp(trades), skipped };
  }

  /* ---------- ledgers: one line per coin movement (Firi, Binance statement, wallets, API sync) ---------- */
  function ledger(lines, src) {
    const groups = new Map(), trades = [];
    for (const l of lines) { const g = l.group; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(l); }
    for (const [, ls] of groups) {
      const date = ls[0].date, time = ls[0].time, base = { date, time, src, cls: 'crypto', g: hash(String(ls[0].group)) }, kind = ls.find(l => l.kind)?.kind, note = ls.find(l => l.note)?.note;
      const moves = {}, fees = {};
      for (const l of ls) {
        const c = l.coin.toUpperCase().replace(/^LD(?=[A-Z]{3})/, '');
        const o = l.fee ? fees : moves; o[c] = (o[c] || 0) + l.change;
      }
      const ins = Object.entries(moves).filter(m => m[1] > 1e-12), outs = Object.entries(moves).filter(m => m[1] < -1e-12);
      const mk = (type, c, qty, price, cur) => trades.push({ ...base, type, key: c, name: c, qty: Math.abs(qty), price, cur, fee: 0, ...(note ? { note } : {}), ...(kind && (type === 'in' || type === 'out') ? { kind } : {}) });
      const money = c => FIAT.has(c) || STABLE.has(c), curOf = c => STABLE.has(c) ? 'USD' : c;
      if (ins.length && outs.length) {
        const mIn = ins.filter(m => money(m[0])), mOut = outs.filter(m => money(m[0]));
        const cIn = ins.filter(m => !money(m[0])), cOut = outs.filter(m => !money(m[0]));
        if (cIn.length === 1 && mOut.length === 1 && !cOut.length) mk('buy', cIn[0][0], cIn[0][1], Math.abs(mOut[0][1]) / cIn[0][1], curOf(mOut[0][0]));
        else if (cOut.length === 1 && mIn.length === 1 && !cIn.length) mk('sell', cOut[0][0], cOut[0][1], mIn[0][1] / Math.abs(cOut[0][1]), curOf(mIn[0][0]));
        else { cIn.forEach(m => mk('buy', m[0], m[1], null, 'USD')); cOut.forEach(m => mk('sell', m[0], m[1], null, 'USD')); }
        for (const [c, q] of [...mIn, ...mOut]) if (STABLE.has(c)) mk(q > 0 ? 'buy' : 'sell', c, q, 1, 'USD');
      } else for (const [c, q] of [...ins, ...outs]) if (!FIAT.has(c)) mk(q > 0 ? 'in' : 'out', c, q, STABLE.has(c) ? 1 : null, 'USD');
      for (const [c, q] of Object.entries(fees)) if (!FIAT.has(c) && q < 0) mk('out', c, q, STABLE.has(c) ? 1 : null, 'USD'), trades[trades.length - 1].isFee = true, delete trades[trades.length - 1].kind;
      // Money fees belong to the trade beside them.
      const m = Object.entries(fees).find(f => FIAT.has(f[0]) && f[1] < 0), last = trades.find(t => t.g === base.g && t.date === date && (t.type === 'buy' || t.type === 'sell') && t.cur === m?.[0]);
      if (m && last) last.fee += -m[1];
    }
    return stamp(trades);
  }

  const has = (head, ...n) => n.every(x => head.some(h => h.toLowerCase() === x));
  const QUOTES = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'BTC', 'ETH', 'BNB', 'EUR', 'TRY', 'GBP', 'NOK', 'USD', 'DAI'];
  function splitPair(p) {
    p = p.toUpperCase().trim(); const m = p.split(/[\/\-_]/); if (m.length === 2) return m;
    const q = QUOTES.find(q => p.endsWith(q) && p.length > q.length); return q ? [p.slice(0, -q.length), q] : null;
  }
  const unit = s => (clean(s).match(/[A-Z][A-Z0-9]*$/) || clean(s).match(/(?<=\d)[A-Z][A-Z0-9]*$/) || [''])[0];

  const kindOf = op => /(^|\s)mining|^mined/i.test(op) && !/liquidity/i.test(op) ? 'mining' : /staking|interest|reward|distribution|earn|mining|inflation|renteinntekt|^inntekt/i.test(op) ? 'income' : /airdrop|bonus|referral|cashback|commission|erverv/i.test(op) ? 'free' : undefined;
  // Files with an "in" side and an "out" side on each row (Kryptosekken's own format).
  function inOut({ head, rows }) {
    const ix = re => head.findIndex(h => re.test(h)), T = ix(/^(tidspunkt|dato|date|timestamp)$/i), Y = ix(/^type$/i), I = ix(/^inn$/i), IC = ix(/^inn.?valuta$/i), U = ix(/^ut$/i), UC = ix(/^ut.?valuta$/i), F = ix(/^gebyr$/i), FC = ix(/^gebyr.?valuta$/i), K = ix(/^marked$/i), N = ix(/^notat$/i);
    const by = {}; rows.forEach((r, i) => {
      const ty = clean(r[Y]).toLowerCase(), l = { date: toDate(r[T]), time: clean(r[T]), group: 'r' + i, note: N > -1 ? clean(r[N]) : '', kind: /overf/.test(ty) ? 'transfer' : /gave/.test(ty) ? 'gift' : /forbruk/.test(ty) ? 'spend' : /tap/.test(ty) ? 'lost' : kindOf(ty) }, o = by[clean(K > -1 ? r[K] : '') || 'Kryptosekken'] ??= [];
      if (num(r[I])) o.push({ ...l, coin: clean(r[IC]), change: num(r[I]) }); if (num(r[U])) o.push({ ...l, coin: clean(r[UC]), change: -num(r[U]) }); if (F > -1 && num(r[F]) && clean(r[FC])) o.push({ ...l, coin: clean(r[FC]), change: -num(r[F]), fee: true });
    });
    return { source: 'Kryptosekken format', trades: Object.entries(by).flatMap(([s, l]) => ledger(l, s)), skipped: {} };
  }
  function coinbase({ head, rows }) {
    const ix = re => head.findIndex(h => re.test(h)), T = ix(/^timestamp$/i), Y = ix(/^transaction type$/i), A = ix(/^asset$/i), Q = ix(/^quantity transacted$/i), C = ix(/currency$/i), P = ix(/^(spot )?price at transaction$/i), S = ix(/^subtotal$/i), F = ix(/^fees/i), N = ix(/^notes$/i), lines = [], skipped = {};
    rows.forEach((r, i) => {
      const ty = clean(r[Y]), a = clean(r[A]).toUpperCase(), q = Math.abs(num(r[Q])), cur = clean(r[C]) || 'USD', note = clean(r[N]), l = { date: toDate(r[T]), time: clean(r[T]), group: 'r' + i };
      if (!q || !l.date) return; const paid = Math.abs(num(r[S])) || Math.abs(num(r[P])) * q, fee = Math.abs(num(r[F])) || 0, skip = () => { skipped[ty] = (skipped[ty] || 0) + 1; };
      const k = /convert/i.test(ty) ? 'conv' : /buy/i.test(ty) ? 1 : /sell/i.test(ty) ? -1 : 0;
      if (k === 'conv') { const m = note.match(/([\d.,]+)\s+([A-Z0-9]+)\s+\w+\s+([\d.,]+)\s+([A-Z0-9]+)/i); if (m && m[2].toUpperCase() === a) lines.push({ ...l, coin: a, change: -num(m[1]) }, { ...l, coin: m[4], change: num(m[3]) }); else if (!m) skip(); return; }
      if (k) {
        if (FIAT.has(a)) return skip(); const m = note.match(/ on ([A-Z0-9]+)-([A-Z0-9]+)/i), quote = m && !FIAT.has(m[2].toUpperCase()) ? m[2].toUpperCase() : null, forQ = quote && note.match(/ for ([\d.,]+)/i);
        if (quote && forQ) return lines.push({ ...l, coin: a, change: k * q }, { ...l, coin: quote, change: -k * num(forQ[1]) });
        lines.push({ ...l, coin: a, change: k * q }, { ...l, coin: cur, change: -k * paid }); if (fee) lines.push({ ...l, coin: cur, change: -fee, fee: true }); return;
      }
      if (FIAT.has(a) || /^(exchange|pro|vault|retail).*(deposit|withdraw|transfer)|staking transfer/i.test(ty)) return skip();
      lines.push({ ...l, coin: a, change: /send|withdraw/i.test(ty) ? -q : q, kind: kindOf(ty) });
    });
    return { source: 'Coinbase', trades: ledger(lines, 'Coinbase'), skipped };
  }
  function kraken({ head, rows }) {
    const ix = n => head.findIndex(h => h.toLowerCase() === n), fix = a => ({ XXBT: 'BTC', XBT: 'BTC', XXDG: 'DOGE', XDG: 'DOGE' })[a = a.toUpperCase().replace(/[.](S|M|F|P|B)$|\d+[.]S$/, '')] || (/^[XZ][A-Z]{3}$/.test(a) ? a.slice(1) : a), lines = [], skipped = {};
    rows.forEach(r => {
      if (!clean(r[ix('txid')])) return; const ty = clean(r[ix('type')]).toLowerCase(), sub = clean(r[ix('subtype')]).toLowerCase(), t = clean(r[ix('time')]);
      if (/alloc/.test(sub) || (ty === 'transfer' && /spot|staking|futures/.test(sub))) { skipped['own transfers'] = (skipped['own transfers'] || 0) + 1; return; }
      const l = { date: toDate(t), time: t, group: clean(r[ix('refid')]), coin: fix(clean(r[ix('asset')])), kind: kindOf(ty) }, a = num(r[ix('amount')]), f = num(r[ix('fee')]);
      if (a) lines.push({ ...l, change: a }); if (f > 0) lines.push({ ...l, change: -f, fee: true });
    });
    return { source: 'Kraken', trades: ledger(lines, 'Kraken'), skipped };
  }

  // Works out which export this is. Returns null when it needs the column mapper.
  function detect(csv) {
    const { head, rows } = csv, ix = n => head.findIndex(h => h.toLowerCase() === n);
    if (head.some(h => /^(transaksjonstype|transaktionstype?)$/i.test(h))) return { source: 'Nordnet', ...nordnet(csv) };
    if (has(head, 'quantity transacted', 'transaction type')) return coinbase(csv);
    if (has(head, 'txid', 'refid', 'asset', 'amount')) return kraken(csv);
    if (head.some(h => /^inn$/i.test(h)) && head.some(h => /^ut$/i.test(h)) && head.some(h => /^inn.?valuta$/i.test(h))) return inOut(csv);
    if (has(head, 'operation', 'coin', 'change')) {
      const D = head.findIndex(h => /utc.?time/i.test(h)), O = ix('operation'), K = ix('coin'), X = ix('change'), skipped = {}, lines = [];
      rows.forEach((r, i) => {
        const op = clean(r[O]).toLowerCase();
        // Moves between the person's own Binance wallets change nothing.
        if (/transfer|subscription|redemption|staking purchase|earn.*(purchase|redeem)|launchpool (sub|redem)/.test(op)) { skipped[clean(r[O])] = (skipped[clean(r[O])] || 0) + 1; return; }
        const single = /deposit|withdraw|interest|reward|airdrop|distribution|cashback|commission|referral/.test(op);
        lines.push({ date: toDate(r[D]), time: clean(r[D]), group: single ? 's' + i : clean(r[D]), coin: clean(r[K]), change: num(r[X]), fee: /fee$/.test(op), kind: kindOf(op) });
      });
      return { source: 'Binance', trades: ledger(lines, 'Binance'), skipped };
    }
    if (has(head, 'pair', 'side', 'executed')) {
      const D = head.findIndex(h => /date/i.test(h)), P = ix('pair'), S = ix('side'), E = ix('executed'), A = ix('amount'), F = ix('fee'), lines = [];
      rows.forEach((r, i) => {
        const pr = splitPair(clean(r[P])); if (!pr) return;
        const s = /buy/i.test(r[S]) ? 1 : -1, l = { date: toDate(r[D]), time: clean(r[D]), group: i };
        lines.push({ ...l, coin: pr[0], change: s * num(r[E]) }, { ...l, coin: pr[1], change: -s * num(r[A]) });
        if (F > -1 && num(r[F])) lines.push({ ...l, coin: unit(r[F]) || pr[1], change: -num(r[F]), fee: true });
      });
      return { source: 'Binance', trades: ledger(lines, 'Binance'), skipped: {} };
    }
    if (has(head, 'market', 'type', 'fee coin')) {
      const D = head.findIndex(h => /date/i.test(h)), lines = [];
      rows.forEach((r, i) => {
        const pr = splitPair(clean(r[ix('market')])); if (!pr) return;
        const s = /buy/i.test(r[ix('type')]) ? 1 : -1, l = { date: toDate(r[D]), time: clean(r[D]), group: i };
        lines.push({ ...l, coin: pr[0], change: s * num(r[ix('amount')]) }, { ...l, coin: pr[1], change: -s * num(r[ix('total')]) },
          { ...l, coin: clean(r[ix('fee coin')]), change: -num(r[ix('fee')]), fee: true });
      });
      return { source: 'Binance', trades: ledger(lines, 'Binance'), skipped: {} };
    }
    // Firi-like: signed amount per currency, with a match id tying both sides of a trade.
    const cur = head.findIndex(h => /^(currency|valuta|amount.?currency)$/i.test(h)), amt = head.findIndex(h => /^(amount|beløp|antall)$/i.test(h)),
      mid = head.findIndex(h => /match.?id/i.test(h)), dt = head.findIndex(h => /^(created.?at|date|dato|time|tidspunkt)$/i.test(h)), op = head.findIndex(h => /^(action|type|handling)$/i.test(h));
    if (cur > -1 && amt > -1 && mid > -1 && dt > -1) {
      const ids = [mid, ...['withdraw id', 'deposit id', 'transaction id'].map(ix)].filter(i => i > -1);
      const lines = rows.map((r, i) => ({ date: toDate(r[dt]), time: clean(r[dt]), group: clean(r[ids.find(j => clean(r[j]))]) || 's' + i, coin: clean(r[cur]), change: num(r[amt]), fee: op > -1 && /(fee|gebyr)$/i.test(clean(r[op])), kind: op > -1 ? kindOf(clean(r[op])) : undefined }));
      return { source: 'Firi', trades: ledger(lines, 'Firi'), skipped: {} };
    }
    return null;
  }
  const FIELDS = [['date', /date|dato|time|tid|created/i], ['type', /type|side|action|kjøp.*salg|operation/i], ['symbol', /symbol|ticker|coin|asset|currency|valuta|verdipapir|market|pair|name/i],
    ['qty', /qty|quantity|amount|antall|volume|vol|size|shares/i], ['price', /price|kurs|pris|rate/i], ['total', /total|cost|value|beløp|sum/i], ['fee', /fee|gebyr|kurtasje|commission/i]];
  const guess = head => { const used = new Set(), m = {}; for (const [f, re] of FIELDS) { const i = head.findIndex((h, i) => !used.has(i) && re.test(h)); m[f] = i; if (i > -1) used.add(i); } return m; };
  function mapped({ rows }, m, { cur, cls, src, only }) {
    const trades = []; let bad = 0;
    for (const r of rows) {
      const g = f => m[f] > -1 ? r[m[f]] : '';
      const qty = num(g('qty')), ty = clean(g('type')).toLowerCase(); let sym = (m.symbol > -1 ? clean(g('symbol')) : only || '').toUpperCase(), c = cur;
      const pr = cls === 'crypto' && sym.length > 5 ? splitPair(sym) : null; if (pr) { sym = pr[0]; if (FIAT.has(pr[1])) c = pr[1]; else if (STABLE.has(pr[1])) c = 'USD'; }
      const type = /sell|salg|selg|solgt|sold/.test(ty) ? 'sell' : /withdraw|uttak|send|out/.test(ty) ? 'out' : /deposit|innskudd|receive|mottatt|reward|bonus|rente/.test(ty) ? 'in' : qty < 0 ? 'sell' : 'buy';
      const date = toDate(g('date')), q = Math.abs(qty), tot = Math.abs(num(g('total')));
      if (!date || !q || !sym || FIAT.has(sym)) { bad++; continue; }
      const p = num(g('price'));
      trades.push({ date, time: clean(g('date')), type, key: sym, name: sym, cls, qty: q, price: p > 0 ? p : tot > 0 ? tot / q : null, cur: c, fee: Math.abs(num(g('fee'))) || 0, src });
    }
    return { trades: stamp(trades), bad };
  }

  /* ---------- prices ---------- */
  // candles: [{t:'YYYY-MM-DD',o,h,l,c,v}] ascending. at(): last close on or before the day.
  function at(cs, d) {
    if (!cs || !cs.length) return null; let lo = 0, hi = cs.length - 1;
    if (d < cs[0].t) return null; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cs[m].t <= d) lo = m; else hi = m - 1; } return cs[lo].c;
  }
  // m: {candles:{key:[]}, cur:{key:'USD'}, fx:{USD:[candles in NOK]}, rate:{USD:10}, base, manual:{key:{p,cur}}}
  function fx(m, from, to, d) {
    if (from === to) return 1;
    const nok = c => c === 'NOK' ? 1 : (d && at(m.fx?.[c], d)) || (m.fx?.[c]?.length ? (d && d < m.fx[c][0].t ? m.fx[c][0].c : m.fx[c][m.fx[c].length - 1].c) : null) || m.rate[c] || NaN;
    return nok(from) / nok(to);
  }

  // A coin leaving one place and arriving in another within three days is the same money, not a sale and a purchase.
  function link(trades, pairs) {
    const ins = trades.filter(t => t.type === 'in' && t.cls === 'crypto' && !t.adj && (!t.kind || t.kind === 'transfer')), used = new Set(), gone = new Set(), sub = new Map();
    for (const o of trades) {
      if (o.type !== 'out' || o.isFee || o.cls !== 'crypto' || (o.kind && o.kind !== 'transfer')) continue;
      const hit = ins.find(i => !used.has(i) && i.key === o.key && i.src !== o.src && i.qty <= o.qty * 1.0001 && i.qty >= o.qty * .97 && Math.abs(Date.parse(i.date) - Date.parse(o.date)) <= 3 * DAY);
      if (hit) { used.add(hit); gone.add(hit); sub.set(o, { ...o, qty: Math.max(0, o.qty - hit.qty), isFee: true, moved: hit.qty, moveTo: hit.src, moveId: hit.id }); }
    }
    if (pairs) { const m = new Map(); for (const [o, x] of sub) { const i = [...gone].find(i => i.id === x.moveId); m.set(o.id, i); m.set(i.id, o); } return m; }
    return trades.filter(t => !gone.has(t)).map(t => sub.get(t) || t);
  }
  // Which transfer out belongs to which transfer in.
  const pairs = trades => link(trades, true);

  // Holes: places where more of a coin left than had ever arrived. Something before that moment is missing.
  function gaps(trades) {
    const G = new Map(), partner = pairs(trades); for (const t of trades) if (t.cls === 'crypto' && t.qty > 0) { const k = t.src + '|' + t.key; if (!G.has(k)) G.set(k, []); G.get(k).push({ t, ms: ms(t) }); }
    const out = [];
    for (const l of G.values()) {
      l.sort((a, b) => a.ms - b.ms || rank(a.t) - rank(b.t)); let bal = 0, need = 0, first = null, seen = 0; const ids = [];
      for (const { t } of l) { seen += t.qty; if (rank(t) === 0) bal += t.qty; else bal -= t.qty; if (bal < -(1e-9 + seen * 1e-9)) { need -= bal; bal = 0; first ||= t; ids.push(t.id); } }
      if (!first) continue; const at = ms(first), { key, src, name } = first;
      // Coins that left another place shortly before, with no arrival anywhere, are the likeliest explanation.
      const from = trades.filter(t => t.type === 'out' && !t.isFee && !t.adj && t.key === key && t.src !== src && (!t.kind || t.kind === 'transfer') && !partner.has(t.id) && ms(t) <= at && t.qty >= need * .97).sort((a, b) => Math.abs(a.qty - need) - Math.abs(b.qty - need))[0];
      out.push({ key, src, name, need, day: taxDay(first), first, ids, from: from || null });
    }
    return out.sort((a, b) => a.day < b.day ? -1 : 1);
  }

  /* ---------- holdings: average cost, everything in the base currency ---------- */
  function build(trades, m, today) {
    const H = {}, warn = [], ts = link(priced(trades, m)).map(t => ({ ...t, ms: ms(t) })).sort((a, b) => a.ms - b.ms || rank(a) - rank(b));
    for (const t of ts) {
      const h = H[t.key] ??= { key: t.key, name: t.name, cls: t.cls, qty: 0, cost: 0, realised: 0, div: 0, fees: 0, bought: 0, srcs: {}, unknown: 0, n: 0, last: null };
      const f = fx(m, t.cur, m.base, t.date), fee = (t.fee || 0) * f; h.n++; h.srcs[t.src] ??= 0;
      if (t.type === 'div' || t.type === 'tax') { h.div += t.amount * f; continue; }
      let p = t.price == null ? null : t.price * f;
      if (p == null) { const c = at(m.candles[t.key], t.date); if (c != null) p = c * fx(m, m.cur[t.key] || 'USD', m.base, t.date); }
      if (t.price != null && (t.type === 'buy' || t.type === 'sell')) h.last = { p: t.price, cur: t.cur, date: t.date };
      if (t.type === 'buy' || t.type === 'in') {
        if (p == null) { h.unknown++; p = 0; }
        h.qty += t.qty; h.cost += t.qty * p + fee; h.bought += t.qty * p + fee; h.fees += fee; h.srcs[t.src] += t.qty;
      } else {
        if (t.moveTo) { h.srcs[t.src] -= t.moved; h.srcs[t.moveTo] = (h.srcs[t.moveTo] || 0) + t.moved; }
        const q = Math.min(t.qty, h.qty), avg = h.qty ? h.cost / h.qty : 0;
        if (t.qty > h.qty * (1 + 1e-6) + 1e-9 && !STABLE.has(t.key)) warn.push(h.name);
        if (t.type === 'sell') { h.realised += (p ?? avg) * q - avg * q - fee; h.fees += fee; }
        else if (t.isFee) { h.realised -= avg * q; h.fees += avg * q; }
        else h.realised += ((p ?? avg) - avg) * q; // left the portfolio at that day's price
        h.cost -= avg * q; h.qty -= q; h.srcs[t.src] -= q;
        if (h.qty < 1e-10) { h.qty = 0; h.cost = 0; }
      }
    }
    for (const h of Object.values(H)) {
      const cs = m.candles[h.key], man = m.manual?.[h.key]; let p = null, cur = m.cur[h.key] || 'USD', prev = null; h.priceFrom = 'none';
      if (cs?.length) { p = cs[cs.length - 1].c; prev = cs[cs.length - 2]?.c ?? null; h.priceFrom = 'market'; }
      else if (man) { p = man.p; cur = man.cur; h.priceFrom = 'manual'; }
      else if (STABLE.has(h.key)) { p = 1; cur = 'USD'; h.priceFrom = 'peg'; }
      else if (h.last) { p = h.last.p; cur = h.last.cur; h.priceFrom = 'last trade'; }
      h.price = p; h.cur = cur; h.basePrice = p == null ? null : p * fx(m, cur, m.base, today);
      h.value = h.qty * (h.basePrice || 0); h.day = prev ? p / prev - 1 : null; h.avg = h.qty ? h.cost / h.qty : 0;
      h.open = h.priceFrom === 'none' ? 0 : h.value - h.cost; h.gain = h.open + h.realised + h.div; h.pct = h.bought ? h.gain / h.bought : 0;
    }
    const all = Object.values(H), sum = k => all.reduce((s, h) => s + (h[k] || 0), 0), value = sum('value');
    all.forEach(h => h.w = value ? h.value / value : 0);
    return { holdings: all.sort((a, b) => b.value - a.value), value, cost: sum('cost'), realised: sum('realised'), div: sum('div'), fees: sum('fees'), gain: sum('gain'), bought: sum('bought'),
      day: all.reduce((s, h) => s + (h.day != null ? h.value - h.value / (1 + h.day) : 0), 0), warn: [...new Set(warn)] };
  }
  const rank = t => t.type === 'buy' || t.type === 'in' ? 0 : 1;

  // A coin-for-coin trade is worth the same on both sides, so one known price values both.
  function priced(trades, m) {
    const G = new Map(); for (const t of trades) if (t.g && !t.isFee && t.price == null && (t.type === 'buy' || t.type === 'sell')) { const k = t.src + t.g; if (!G.has(k)) G.set(k, []); G.get(k).push(t); }
    const sub = new Map(), val = l => l.reduce((s, t) => { const c = at(m.candles[t.key], t.date); return s + (c == null ? NaN : t.qty * c * fx(m, m.cur[t.key] || 'USD', m.base, t.date)); }, 0);
    for (const l of G.values()) { const b = l.filter(t => t.type === 'buy'), s = l.filter(t => t.type === 'sell'); if (b.length !== 1 || s.length !== 1) continue; const vs = val(s), v = isNaN(vs) ? val(b) : vs; if (isNaN(v)) continue; for (const t of [b[0], s[0]]) sub.set(t, { ...t, price: v / t.qty, cur: m.base, fromMarket: true }); }
    return sub.size ? trades.map(t => sub.get(t) || t) : trades;
  }

  /* ---------- tax: every sold coin is matched to the purchase it came from, all in NOK ---------- */
  // Crypto: the person picks the order (Skatteetaten sets none). Shares: always first in, first out.
  const taxDay = t => clean(t.time) ? oslo(ms(t)).slice(0, 10) : t.date;
  function tax(trades, m0, year, order = 'fifo') {
    const m = { ...m0, base: 'NOK' }, end = `${year}-12-31`, ts = link(priced(trades, m)).map(t => ({ ...t, ms: ms(t), day: taxDay(t) })).filter(t => t.day <= end).sort((a, b) => a.ms - b.ms || rank(a) - rank(b));
    const lots = {}, away = {}, attach = new Map(), done = new Set(), R = { disposals: [], shares: [], income: [], review: new Map(), div: 0, divTax: 0 }, flag = (t, why) => R.review.set(t.id, { t, why });
    const mk = t => { if (STABLE.has(t.key)) return fx(m, 'USD', 'NOK', t.day); const c = at(m.candles[t.key], t.day); return c == null ? null : c * fx(m, m.cur[t.key] || 'USD', 'NOK', t.day); };
    const unit = t => t.price != null ? t.price * fx(m, t.cur, 'NOK', t.day) : mk(t);
    const add = (t, q, cost, bad) => { if (q > 1e-12) (lots[t.key] ??= []).push({ day: t.day, qty: q, unit: cost / q, bad }); };
    function take(key, q, o) {
      const L = lots[key] ??= []; let cost = 0, left = q, bad = false, from = [];
      while (left > 1e-12 && L.length) { let i = 0; if (o === 'lifo') i = L.length - 1; else if (o === 'hifo') L.forEach((l, j) => { if (l.unit > L[i].unit) i = j; }); const l = L[i], n = Math.min(left, l.qty); cost += n * l.unit; left -= n; l.qty -= n; bad ||= l.bad; from.push(l.day); if (l.qty <= 1e-12) L.splice(i, 1); }
      return { cost, short: left > q * 1e-6 + 1e-9 ? left : 0, bad, from };
    }
    // A fee paid in coins is a small sale at that day's price, and the same amount is a cost of the trade beside it.
    const G = new Map(); ts.forEach(t => { if (t.g && !t.isFee && (t.type === 'buy' || t.type === 'sell') && (!G.has(t.src + t.g) || !STABLE.has(t.key))) G.set(t.src + t.g, G.get(t.src + t.g)?.type === 'buy' && !STABLE.has(G.get(t.src + t.g).key) ? G.get(t.src + t.g) : t); });
    for (const t of ts) if (t.isFee && !t.moveTo) { const x = t.g && G.get(t.src + t.g), v = mk(t); if (x && v != null) { attach.set(x.id, (attach.get(x.id) || 0) + v * t.qty); done.add(t.id); } }
    for (const t of ts) {
      const stock = t.cls === 'stock', o = stock ? 'fifo' : order, f = fx(m, t.cur || 'NOK', 'NOK', t.day), fee = (t.fee || 0) * f + (attach.get(t.id) || 0), inYear = t.day.startsWith(year + '-');
      if (t.type === 'div' || t.type === 'tax') { if (inYear) t.type === 'div' ? R.div += t.amount * f : R.divTax -= t.amount * f; continue; }
      const u = unit(t);
      const sell = (proceeds, note, bad) => { const x = take(t.key, t.qty, o); if (x.short && inYear) flag(t, 'short'); if (inYear) (stock ? R.shares : R.disposals).push({ day: t.day, at: oslo(t.ms), key: t.key, name: t.name, src: t.src, qty: t.qty, proceeds, cost: x.cost, gain: proceeds - x.cost, note, memo: t.note, bought: [...new Set(x.from)], open: !!(bad || x.short || x.bad) }); };
      if (t.type === 'buy') { if (u == null) flag(t, 'price'); add(t, t.qty, t.qty * (u || 0) + fee, u == null); }
      else if (t.type === 'sell') { if (u == null && inYear) flag(t, 'price'); sell(t.qty * (u || 0) - fee, 'Sale or swap', u == null); }
      else if (t.type === 'in') {
        if (t.kind === 'income' || t.kind === 'mining') { if (u == null) flag(t, 'price'); else if (inYear) R.income.push({ kind: t.kind, note: t.note, day: t.day, key: t.key, name: t.name, src: t.src, qty: t.qty, value: u * t.qty }); add(t, t.qty, (u || 0) * t.qty, u == null); }
        else if (t.kind === 'free') add(t, t.qty, 0);
        else if (t.kind === 'gift') { if (t.price == null) flag(t, 'gift'); add(t, t.qty, (t.price != null ? u : 0) * t.qty, t.price == null); }
        else { const back = Math.min(t.qty, away[t.key] || 0), rest = t.qty - back; away[t.key] = (away[t.key] || 0) - back; const small = rest <= t.qty * 1e-6; if (!small) add(t, rest, 0, true); if (t.adj) flag(t, 'adj'); else if (!t.kind || !small) flag(t, stock ? 'share' : t.kind ? 'origin' : 'in'); }
      } else if (t.moveTo || t.isFee) { if (t.qty > 0) sell(done.has(t.id) ? (mk(t) || 0) * t.qty : 0, done.has(t.id) ? 'Fee paid in coins' : 'Network fee'); }
      else if (t.kind === 'spend') { if (u == null && inYear) flag(t, 'price'); sell((u || 0) * t.qty, 'Used as payment', u == null); }
      else if (t.kind === 'lost') sell(0, 'Lost');
      else if (t.kind === 'gift' || stock) { take(t.key, t.qty, o); if (stock) flag(t, 'share'); }
      else { away[t.key] = (away[t.key] || 0) + t.qty; if (t.adj) flag(t, 'adj'); else if (!t.kind) flag(t, 'out'); }
    }
    const next = `${year + 1}-01-01`, names = Object.fromEntries(ts.map(t => [t.key, t])), sum = (l, f) => l.reduce((s, x) => s + f(x), 0);
    // Coins sent away without being sold are still owned, so they stay in these lots.
    R.holdings = Object.entries(lots).map(([k, L]) => { const t = names[k], c = STABLE.has(k) ? 1 : at(m.candles[k], next), p = c == null ? null : c * fx(m, STABLE.has(k) ? 'USD' : m.cur[k] || 'USD', 'NOK', next), qty = sum(L, l => l.qty); return { key: k, name: t.name, cls: t.cls, qty, price: p, value: p == null ? null : p * qty, cost: sum(L, l => l.qty * l.unit) }; }).filter(h => h.qty > 1e-9).sort((a, b) => (b.value || 0) - (a.value || 0));
    const tot = l => ({ gain: sum(l, d => Math.max(d.gain, 0)), loss: sum(l, d => Math.min(d.gain, 0)), net: sum(l, d => d.gain) });
    const cr = R.holdings.filter(h => h.cls !== 'stock'), by = {}, row = (k, name) => by[k] ??= { key: k, name, qty: 0, price: null, value: 0, gain: 0, loss: 0, income: 0, mining: 0 };
    cr.forEach(h => Object.assign(row(h.key, h.name), { qty: h.qty, price: h.price, value: h.value })); R.disposals.forEach(d => { row(d.key, d.name)[d.gain < 0 ? 'loss' : 'gain'] += Math.abs(d.gain); }); R.income.forEach(i => { row(i.key, i.name)[i.kind === 'mining' ? 'mining' : 'income'] += i.value; });
    return { ...R, year, order, coins: Object.values(by).sort((a, b) => (b.value || 0) - (a.value || 0) || (a.key < b.key ? -1 : 1)), review: [...R.review.values()], crypto: tot(R.disposals), stock: tot(R.shares), incomeSum: sum(R.income, i => i.value), miningSum: sum(R.income.filter(i => i.kind === 'mining'), i => i.value), wealth: sum(cr, h => h.value || 0), noPrice: cr.filter(h => h.value == null).map(h => h.key) };
  }

  /* ---------- files out ---------- */
  const plain = n => { const s = Math.abs(n).toFixed(12).replace(/0+$/, '').replace(/\.$/, ''); return s === '0' ? '' : s; };
  // Kryptosekken's generic import: Norwegian time, decimal point, one row per event.
  function kryptosekken(trades, year) {
    const G = new Map(); for (const t of trades) { if (t.cls !== 'crypto' || t.adj) continue; const k = t.src + '|' + (t.g || t.id); if (!G.has(k)) G.set(k, []); G.get(k).push(t); }
    const rows = [], left = []; const mkt = s => s.normalize('NFKD').replace(/[^A-Za-z0-9-]/g, '').slice(0, 16) || 'Annet';
    for (const l of G.values()) {
      const when = oslo(Math.min(...l.map(ms))); if (year && !when.startsWith(year + '-')) continue;
      const main = l.filter(t => !t.isFee), ins = main.filter(t => t.type === 'buy' || t.type === 'in'), outs = main.filter(t => t.type === 'sell' || t.type === 'out'), fees = l.filter(t => t.isFee), fiat = main.find(t => t.fee > 0), src = mkt(l[0].src), memo = [...new Set(l.map(t => t.note).filter(Boolean))].join(' - ').replace(/[^A-Za-z0-9ÆØÅæøåÄÖäöÜüéÇçĞğİıŞş .:-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
      const F = fees.length ? [plain(fees[0].qty), fees[0].key] : fiat ? [plain(fiat.fee), fiat.cur] : ['', ''], push = (ty, i, ic, u, uc, f = ['', ''], n = '') => rows.push([when, ty, i, ic, u, uc, ...f, src, [n, memo].filter(Boolean).join(' - ')]);
      if (ins.length > 1 || outs.length > 1 || fees.length > 1 || (fees.length && fiat)) { left.push(...l); continue; }
      const i = ins[0], o = outs[0];
      if (i && o) push('Handel', plain(i.qty), i.key, plain(o.qty), o.key, F);
      else if (i?.type === 'buy') i.price == null ? left.push(i) : push('Handel', plain(i.qty), i.key, plain(i.qty * i.price), i.cur, F);
      else if (o?.type === 'sell') o.price == null ? left.push(o) : push('Handel', plain(o.qty * o.price), o.cur, plain(o.qty), o.key, F);
      else if (i) push({ income: 'Inntekt', mining: 'Mining', free: 'Erverv', gift: 'Gave-Inn' }[i.kind] || 'Overføring-Inn', plain(i.qty), i.key, '', '', F);
      else if (o) push({ spend: 'Forbruk', lost: 'Tap', gift: 'Gave-Ut' }[o.kind] || 'Overføring-Ut', '', '', plain(o.qty), o.key, F);
      else if (fees[0]) push('Forbruk', '', '', plain(fees[0].qty), fees[0].key, undefined, 'Nettverksgebyr');
    }
    rows.sort((a, b) => a[0] < b[0] ? -1 : 1);
    return { csv: ['Tidspunkt,Type,Inn,Inn-Valuta,Ut,Ut-Valuta,Gebyr,Gebyr-Valuta,Marked,Notat', ...rows.map(r => r.join(','))].join('\r\n') + '\r\n', n: rows.length, left };
  }
  // For Excel in Norway: semicolons, decimal comma. Text that looks like a formula is defused.
  function sheet(head, rows) { const c = v => typeof v === 'number' ? (isFinite(v) ? String(+v.toFixed(10)).replace('.', ',').replace(/^(-?[\d,]+)e-\d+$/, '0') : '') : (s => /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)(String(v ?? '').replace(/^(?=[=+\-@])/, "'")); return '\ufeff' + [head, ...rows].map(r => r.map(c).join(';')).join('\r\n') + '\r\n'; }

  // Value and net money in, one point a day.
  function history(trades, m, today, filter = () => true) {
    const ts = link(priced(trades.filter(filter), m)).filter(t => t.type !== 'div' && t.type !== 'tax').sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : rank(a) - rank(b));
    if (!ts.length) return [];
    const out = [], q = {}, last = {}, idx = {}, curs = new Set(['NOK', 'USD', 'EUR']); let i = 0, net = 0;
    for (let d = ts[0].date; d <= today; d = addDays(d, 1)) {
      const rate = {}, f = c => rate[c] ??= fx(m, c, m.base, d);
      while (i < ts.length && ts[i].date <= d) {
        const t = ts[i++]; let p = t.price == null ? null : t.price * f(t.cur);
        if (p == null) p = (at(m.candles[t.key], t.date) ?? 0) * f(m.cur[t.key] || 'USD'); else last[t.key] = p;
        const s = t.type === 'buy' || t.type === 'in' ? 1 : -1, n = s > 0 ? t.qty : Math.min(t.qty, q[t.key] || 0);
        q[t.key] = (q[t.key] || 0) + s * n; net += (t.isFee ? 0 : s * n * p) + (t.fee || 0) * f(t.cur);
      }
      let v = 0;
      for (const k in q) {
        if (q[k] < 1e-12) continue; const cs = m.candles[k];
        if (cs?.length && cs[0].t <= d) { let j = idx[k] ?? 0; while (j + 1 < cs.length && cs[j + 1].t <= d) j++; idx[k] = j; v += q[k] * cs[j].c * f(m.cur[k] || 'USD'); }
        else v += q[k] * (STABLE.has(k) ? f('USD') : last[k] || 0);
      }
      out.push({ t: d, v, net });
    }
    return out;
  }

  /* ---------- indicators ---------- */
  const sma = (a, n) => { let s = 0; return a.map((x, i) => { s += x; if (i >= n) s -= a[i - n]; return i >= n - 1 ? s / n : null; }); };
  const ema = (a, n) => { const k = 2 / (n + 1); let e = null, s = 0, c = 0; return a.map(x => { if (x == null) return null; if (e == null) { s += x; if (++c < n) return null; return e = s / n; } return e = x * k + e * (1 - k); }); };
  function rsi(a, n = 14) {
    let g = 0, l = 0; return a.map((x, i) => {
      if (!i) return null; const d = x - a[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
      if (i <= n) { g += u / n; l += w / n; if (i < n) return null; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; }
      return l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
    });
  }
  function macd(a) { const f = ema(a, 12), s = ema(a, 26), line = a.map((_, i) => s[i] == null ? null : f[i] - s[i]), sig = ema(line, 9); return { line, sig, hist: line.map((x, i) => sig[i] == null ? null : x - sig[i]) }; }
  function boll(a, n = 20, k = 2) { const m = sma(a, n); return { mid: m, up: m.map((x, i) => x == null ? null : x + k * sd(a, i, n, x)), lo: m.map((x, i) => x == null ? null : x - k * sd(a, i, n, x)) }; }
  const sd = (a, i, n, m) => { let s = 0; for (let j = i - n + 1; j <= i; j++) s += (a[j] - m) ** 2; return Math.sqrt(s / n); };
  function resample(cs, tf) {
    if (tf === 'D') return cs; const out = []; let k = null;
    for (const c of cs) {
      const day = (new Date(c.t + 'T00:00:00Z').getUTCDay() + 6) % 7, g = tf === 'M' ? c.t.slice(0, 7) : addDays(c.t, -day);
      if (g !== k) { out.push({ ...c, t: tf === 'M' ? g + '-01' : g }); k = g; } else { const o = out[out.length - 1]; o.h = Math.max(o.h, c.h); o.l = Math.min(o.l, c.l); o.c = c.c; o.v += c.v || 0; }
    } return out;
  }

  /* ---------- signals: seven fixed rules, each +1 buy / 0 neutral / -1 sell ---------- */
  function scores(cs) {
    const c = cs.map(x => x.c), s50 = sma(c, 50), s200 = sma(c, 200), r = rsi(c), md = macd(c), b = boll(c);
    // a year is about 252 sessions for shares and 365 for crypto
    const yr = yearBars(cs);
    return cs.map((x, i) => {
      const o = {};
      if (s200[i] != null) { o.trend = c[i] > s200[i] * 1.01 ? 1 : c[i] < s200[i] * .99 ? -1 : 0; o.cross = s50[i] > s200[i] ? 1 : -1; }
      if (md.hist[i] != null) o.macd = md.hist[i] > 0 ? 1 : -1;
      if (r[i] != null) o.rsi = r[i] < 30 ? 1 : r[i] > 70 ? -1 : 0;
      if (b.up[i] != null) o.band = c[i] < b.lo[i] ? 1 : c[i] > b.up[i] ? -1 : 0;
      if (i >= yr) { const mo = c[i - Math.round(yr / 12)] / c[i - yr] - 1; o.mom = mo > .05 ? 1 : mo < -.05 ? -1 : 0; }
      const n = Math.round(yr / 12) * 3; if (i >= n) { const q = c[i] / c[i - n] - 1; o.quarter = q > .03 ? 1 : q < -.03 ? -1 : 0; }
      const v = Object.values(o); o.score = v.length >= 6 ? v.reduce((a, b) => a + b, 0) / v.length : null; o._ = { s50: s50[i], s200: s200[i], rsi: r[i], hist: md.hist[i], up: b.up[i], lo: b.lo[i] };
      return o;
    });
  }
  function yearBars(cs) { if (cs.length < 20) return 252; const days = (Date.parse(cs[cs.length - 1].t) - Date.parse(cs[0].t)) / DAY; return Math.round(cs.length / days * 365.25); }
  const verdict = s => s == null ? 'none' : s >= .5 ? 'buy' : s >= .2 ? 'leanbuy' : s > -.2 ? 'mixed' : s > -.5 ? 'leansell' : 'sell';
  // Hold while the score is above zero, otherwise cash. Acts on the next bar's close, pays a cost per switch.
  function backtest(cs, sc, cost = .0025) {
    const s = sc.findIndex(x => x.score != null); if (s < 0 || cs.length - s < 120) return null;
    let v = 1, pos = 0, n = 0, pk = 1, dd = 0, bp = 1, bd = 0; const curve = [];
    for (let i = s + 1; i < cs.length; i++) {
      v *= 1 + pos * (cs[i].c / cs[i - 1].c - 1); const w = sc[i - 1].score > 0 ? 1 : 0; if (w !== pos) { v *= 1 - cost; pos = w; n++; }
      const h = cs[i].c / cs[s].c; pk = Math.max(pk, v); dd = Math.min(dd, v / pk - 1); bp = Math.max(bp, h); bd = Math.min(bd, h / bp - 1); curve.push({ t: cs[i].t, v, h });
    }
    return { rule: v - 1, hold: cs[cs.length - 1].c / cs[s].c - 1, ruleDD: dd, holdDD: bd, switches: n, from: cs[s].t, curve };
  }
  function risk(cs) {
    if (!cs || cs.length < 30) return null; const y = yearBars(cs), a = cs.slice(-y - 1).map(x => x.c), r = a.slice(1).map((x, i) => Math.log(x / a[i])), m = r.reduce((s, x) => s + x, 0) / r.length;
    const hi = Math.max(...a); return { vol: Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1) * y), off: a[a.length - 1] / hi - 1, hi, lo: Math.min(...a) };
  }

  /* ---------- simulator ---------- */
  function past(cs, toBase, { amount, from, every }) {
    const pts = []; let q = 0, put = 0, next = from; const d0 = Date.parse(from + 'T00:00:00Z'); let k = 0;
    for (const c of cs) {
      if (c.t < from) continue; const p = c.c * toBase(c.t);
      while (next && next <= c.t) {
        q += amount / p; put += amount; k++;
        if (every === 'once') next = null; else if (every === 'week') next = iso(d0 + k * 7 * DAY);
        else { const s = new Date(d0), y = s.getUTCFullYear(), mo = s.getUTCMonth() + k; next = iso(Date.UTC(y, mo, Math.min(s.getUTCDate(), new Date(Date.UTC(y, mo + 1, 0)).getUTCDate()))); }
      }
      pts.push({ t: c.t, v: q * p, net: put });
    } return { pts, q, put, value: pts.length ? pts[pts.length - 1].v : 0 };
  }
  const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Redraws whole past months at random. rows: [[monthly return per asset]...], w: weights.
  function future({ rows, w, start, monthly, years, runs = 1500, seed = 7 }) {
    const R = rng(seed), n = years * 12, all = Array.from({ length: n + 1 }, () => new Float64Array(runs));
    for (let r = 0; r < runs; r++) {
      let v = start; all[0][r] = v;
      for (let i = 1; i <= n; i++) { const row = rows[Math.floor(R() * rows.length)]; let g = 0; for (let j = 0; j < w.length; j++) g += w[j] * row[j]; v = Math.max(0, v * (1 + g)) + monthly; all[i][r] = v; }
    }
    const pc = (a, p) => a[Math.min(runs - 1, Math.floor(p * runs))], put = start + monthly * n;
    const end = Float64Array.from(all[n]).sort(); let below = 0; for (const x of end) if (x < put) below++;
    return { bands: all.map(a => { const s = Float64Array.from(a).sort(); return { lo: pc(s, .1), mid: pc(s, .5), hi: pc(s, .9) }; }), put, below: below / runs };
  }
  function monthly(list) { // aligned month returns for several candle sets
    const M = list.map(cs => { const o = {}; cs.forEach(c => o[c.t.slice(0, 7)] = c.c); return o; });
    const ks = Object.keys(M[0] || {}).filter(k => M.every(o => o[k])).sort(); return ks.slice(1).map((k, i) => M.map(o => o[k] / o[ks[i]] - 1));
  }

  const Engine = { STABLE, FIAT, iso, addDays, decode, parseCSV, num, toDate, detect, guess, mapped, ledger, nordnet, link, pairs, gaps, ms, oslo, taxDay, priced, tax, kryptosekken, sheet, stamp, hash, at, fx, build, history, sma, ema, rsi, macd, boll, resample, scores, verdict, backtest, risk, past, future, monthly, rng, yearBars };
  if (typeof module !== 'undefined') module.exports = Engine; else root.Engine = Engine;
})(this);
