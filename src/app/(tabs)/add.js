import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Field, Grid, H, H3, Line, M, More, Pick, Row, Screen, T, useTheme } from '../../components/ui';
import { f0, px, qt, today } from '../../lib/format';
import SOURCES from '../../core/sources';
import { GUIDE } from '../../lib/guide';
import { NATIVE, pickFile, saveFile } from '../../lib/platform';
import { D, E, S, addTrades, addWallet, dropWallet, isNew, restore, setKey, sync, useStore, wipe, wname } from '../../lib/store';
import TradeForm from '../../components/TradeForm';
import { verb } from '../../lib/words';

export default function Add() { useStore(); return !D.ready && !D.error ? <Screen><M>Opening your saved data…</M></Screen> : D.error && !D.ready ? <Screen><T>{D.error}</T></Screen> : <Screen><Import /><Wallets /><Exchanges /><View style={{ gap: 12 }}><H>Add a trade by hand</H><TradeForm /></View><Data /></Screen>; }
const FIELDS = [['date', 'Date'], ['type', 'Buy or sell'], ['symbol', 'Symbol'], ['qty', 'Amount'], ['price', 'Price for one'], ['total', 'Total paid'], ['fee', 'Fee']];
function Import() {
  const c = useTheme(), [csv, setCsv] = useState(null), [name, setName] = useState(''), [res, setRes] = useState(null), [msg, setMsg] = useState(''), [done, setDone] = useState(false);
  const open = async () => { setMsg(''); setDone(false); try { const f = await pickFile(); if (!f) return; const x = E.parseCSV(E.decode(f.bytes)); if (!x.rows.length) throw new Error('That file has no rows.'); const d = E.detect(x); setCsv(d ? null : x); setRes(d); setName(f.name); } catch (e) { setCsv(null); setRes(null); setMsg(e.message); } };
  const fresh = res ? res.trades.filter(isNew).length : 0, sk = Object.entries(res?.skipped || {});
  return (
    <View style={{ gap: 12 }}><H>Import a file</H><T>Nordnet, Firi, Binance, Coinbase, Kraken and Kryptosekken files are recognised. Any other CSV, such as Bare Bitcoin or NBX, opens a column picker. You see the result before anything is saved.</T>
      <Btn primary title="Choose a CSV file" onPress={open} />{msg ? <T color={c.down}>{msg}</T> : null}
      {csv ? <Mapper key={name} csv={csv} name={name} onDone={r => { setRes(r); setCsv(null); }} /> : null}
      {res ? <View style={{ gap: 8 }}><H3>{res.source}: {res.trades.length} movements found</H3><M>{res.trades.length - fresh ? `${res.trades.length - fresh} are already here and will be left out. ` : ''}{sk.length ? `Not counted: ${sk.map(([k, n]) => `${k.toLowerCase()} (${n})`).slice(0, 8).join(', ')}.` : ''}</M>
        <View>{res.trades.slice(0, 6).map(t => <Line key={t.id} title={`${verb(t)} ${t.qty ? qt(t.qty) : ''} ${t.name}`} note={t.date} value={t.amount != null ? `${f0(t.amount, 2)} ${t.cur}` : t.price != null ? px(t.price, t.cur) : '–'} />)}</View>{res.trades.length > 6 ? <M>and {res.trades.length - 6} more</M> : null}
        <Row><Btn primary disabled={!fresh} title={`Import ${fresh}`} onPress={() => { const n = addTrades(res.trades); setRes(null); setMsg(''); setDone(n); }} /><Btn title="Cancel" onPress={() => setRes(null)} /></Row></View> : null}
      {done ? <Row><T bold>{done} added.</T><Btn plain title="See portfolio" onPress={() => router.navigate('/')} /><Btn plain title="Go through trades" onPress={() => router.navigate({ pathname: '/trades', params: { kind: 'ask', n: Date.now() } })} /></Row> : null}
      <H3 style={{ marginTop: 10 }}>How to get the file</H3><View>{GUIDE.map(([h, l, n]) => <More key={h} title={h}>{l.map((x, i) => <View key={i} style={{ flexDirection: 'row', gap: 8 }}><T mute>{i + 1}.</T><T style={{ flex: 1 }}>{x}</T></View>)}{n ? <M>{n}</M> : null}</More>)}</View></View>);
}
function Mapper({ csv, name, onDone }) {
  const c = useTheme(), [m, setM] = useState(() => E.guess(csv.head)), [cls, setCls] = useState('crypto'), [cur, setCur] = useState('NOK'), [only, setOnly] = useState('BTC'), [src, setSrc] = useState(name.replace(/\.\w+$/, '').slice(0, 24)), [err, setErr] = useState(''), cols = [[-1, 'Not in the file'], ...csv.head.map((h, i) => [i, h || `Column ${i + 1}`])];
  return <View style={{ gap: 12 }}><H3>Which column is which?</H3><Grid>{FIELDS.map(([f, l]) => <Pick key={f} label={l} value={m[f]} options={cols} onChange={v => setM({ ...m, [f]: v })} />)}<Pick label="Kind" value={cls} onChange={setCls} options={[['crypto', 'Crypto'], ['stock', 'Shares']]} /><Pick label="Currency" value={cur} onChange={setCur} options={['NOK', 'USD', 'EUR'].map(x => [x, x])} /><Field label="If there is no symbol column" value={only} onChangeText={setOnly} autoCapitalize="characters" /><Field label="Where from" value={src} onChangeText={setSrc} /></Grid>{err ? <T color={c.down}>{err}</T> : null}
    <Btn primary title="Check the result" onPress={() => { const r = E.mapped(csv, m, { cur, cls, src: src || 'File', only }); if (!r.trades.length) return setErr('No row has a date, a symbol and an amount with this choice.'); onDone({ source: src || 'File', trades: r.trades, skipped: r.bad ? { 'rows that could not be read': r.bad } : {} }); }} /></View>;
}
function Wallets() {
  const [a, setA] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), go = async x => { if (!x) return; setBusy(true); setMsg('Reading the blockchain. This can take a minute.'); try { setMsg(await addWallet(x)); setA(''); } catch (e) { if (/private key/.test(e.message)) setA(''); setMsg(e.message); } setBusy(false); };
  return <View style={{ gap: 12 }}><H>Follow a wallet</H><T>Ethereum and its networks, Avalanche, Cardano, Bitcoin and Litecoin give every trade. Solana, XRP, Dogecoin and Tron give the balance only. Never paste a private key or recovery phrase.</T><Field label="Public address" value={a} onChangeText={setA} placeholder="bc1…, 0x…, addr1…" autoCapitalize="none" autoComplete="off" spellCheck={false} /><Btn primary disabled={busy} title="Fetch wallet" onPress={() => go(a.trim())} />{msg ? <T>{msg}</T> : null}
    {S.wallets.map(w => <Row key={w} style={{ justifyContent: 'space-between' }}><T>{wname(w)}</T><Row><Btn plain disabled={busy} title="Refresh" onPress={() => go(w)} /><Btn plain title="Remove" onPress={() => dropWallet(w)} /></Row></Row>)}</View>;
}
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 2 ? 'just now' : m < 90 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };
function Exchanges() {
  const c = useTheme(), st = D.status, [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), go = w => async () => { setBusy(true); setMsg('Reading. This can take a minute.'); try { setMsg(await sync(w)); } catch (e) { setMsg(e.message); } setBusy(false); };
  if (!NATIVE && !st) return <View style={{ gap: 8 }}><H>Connect an exchange</H><T>Works in the phone app, where the keys stay on the phone, and on your own Havgold server. Here, import a file.</T></View>;
  return <View style={{ gap: 12 }}><H>Connect an exchange</H><T>Make keys that can only read: no trading, no withdrawals. {st ? `They are stored encrypted on your server and are never sent back to this screen. The server looks for new trades about every ${st.every} minutes.` : 'They stay in this phone’s key store and go only to the exchange itself.'} A sync replaces everything stored from that exchange, except what you added by hand.</T>
    <View>{SOURCES.map(s => { const f = st?.feeds.find(f => f.src === s.id), on = D.keys[s.id]; return <More key={s.id} title={`${s.name}${on ? ', connected' : ''}`}>{f?.err ? <T color={c.down}>{f.err}</T> : f?.checked ? <M>Checked {ago(f.checked)}</M> : null}{s.keys.map(([k, label, open]) => <Key key={k} k={k} label={label} open={open} />)}<M>{s.note}</M><Btn primary disabled={!on || busy} title={`Sync ${s.name} now`} onPress={go(s.id)} /></More>; })}</View>{msg ? <T>{msg}</T> : null}</View>;
}
function Key({ k, label, open }) { const [v, set] = useState(''), [ok, setOk] = useState(''), [err, setErr] = useState(''); return <View><Row style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}><Field label={label} value={v} onChangeText={x => { set(x); setOk(''); }} secureTextEntry={!open} autoCapitalize="none" autoComplete="off" placeholder={ok} style={{ flex: 1 }} /><Btn title={v ? 'Save' : 'Clear'} onPress={async () => { try { setErr(''); await setKey(k, v); setOk(v ? 'Saved' : 'Cleared'); set(''); } catch (e) { setOk(''); set(''); setErr(e.message); } }} /></Row>{err ? <M style={{ paddingTop: 4 }}>{err}</M> : null}</View>; }
function Data() {
  const [msg, setMsg] = useState(''), [sure, setSure] = useState(false), tryIt = f => async () => { try { setMsg((await f()) || ''); } catch (e) { setMsg(e.message); } };
  return <View style={{ gap: 12 }}><H>Your data</H><T>{D.status ? 'Your portfolio is stored encrypted on your own Havgold server, and is the same on every device where you sign in.' : NATIVE ? 'Everything is stored on this phone. There is no account and no Havgold server. If the phone is lost, the data is gone unless you have a backup.' : 'Everything is stored in this browser. Clearing the browser deletes it, so keep a backup.'} A backup also moves your data between phone and web. It never holds your keys.</T>
    {NATIVE || D.status ? <Btn title={D.status ? 'Account and server' : 'Use my own server (optional)'} onPress={() => router.push('/account')} /> : null}
    <Row><Btn title="Save a backup" onPress={tryIt(() => D.sample ? 'This is the example. Add your own trades first.' : saveFile(`havgold-backup-${today()}.json`, JSON.stringify(S, null, 1)))} /><Btn title="Restore a backup" onPress={tryIt(async () => { const f = await pickFile(); if (!f) return ''; let d; try { d = JSON.parse(E.decode(f.bytes)); } catch { throw new Error('That is not a Havgold backup.'); } return `Restored ${restore(d)} movements.`; })} /><Btn title={sure ? 'Tap again to delete' : 'Delete everything'} onPress={tryIt(async () => { if (!sure) { setSure(true); return ''; } await wipe(); setSure(false); return 'Deleted.'; })} /></Row>{msg ? <T>{msg}</T> : null}</View>;
}
