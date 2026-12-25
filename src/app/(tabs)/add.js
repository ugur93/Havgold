import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Field, Grid, H, H3, Line, M, More, Pick, Row, Screen, T, useTheme } from '../../components/ui';
import { f0, px, qt, today } from '../../lib/format';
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
function Exchanges() {
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), go = w => async () => { setBusy(true); setMsg('Reading. This can take a minute.'); try { setMsg(await sync(w)); } catch (e) { setMsg(e.message); } setBusy(false); };
  if (!NATIVE) return <View style={{ gap: 8 }}><H>Sync an exchange</H><T>Works in the phone app, where the keys stay in the phone’s own key store. Here, import a file.</T></View>;
  return <View style={{ gap: 12 }}><H>Sync an exchange</H><T>Make keys that can only read: no trading, no withdrawals. They stay in this phone’s key store and go only to the exchange itself. A sync replaces everything stored from that exchange.</T>
    <More title={`Firi${D.keys.firi ? ', key saved' : ''}`}><Key k="FIRI_API_KEY" label="API key" /><Key k="FIRI_CLIENT_ID" label="Client ID (only if your key needs signing)" /><Key k="FIRI_SECRET" label="Secret (only if your key needs signing)" /><Btn primary disabled={!D.keys.firi || busy} title="Sync Firi" onPress={go('firi')} /></More>
    <More title={`Binance${D.keys.binance ? ', key saved' : ''}`}><Key k="BINANCE_API_KEY" label="API key" /><Key k="BINANCE_SECRET" label="Secret" /><Key k="BINANCE_COINS" label="Coins you have sold completely, like DOGE,ADA" open /><Btn primary disabled={!D.keys.binance || busy} title="Sync Binance" onPress={go('binance')} /><M>Reads spot trades. Convert, Earn and card purchases are only in the transaction history file.</M></More>{msg ? <T>{msg}</T> : null}</View>;
}
function Key({ k, label, open }) { const [v, set] = useState(''), [ok, setOk] = useState(''); return <Row style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}><Field label={label} value={v} onChangeText={x => { set(x); setOk(''); }} secureTextEntry={!open} autoCapitalize="none" autoComplete="off" placeholder={ok} style={{ flex: 1 }} /><Btn title={v ? 'Save' : 'Clear'} onPress={async () => { try { await setKey(k, v); setOk(v ? 'Saved' : 'Cleared'); set(''); } catch { setOk('Could not be saved'); set(''); } }} /></Row>; }
function Data() {
  const [msg, setMsg] = useState(''), [sure, setSure] = useState(false), tryIt = f => async () => { try { setMsg((await f()) || ''); } catch (e) { setMsg(e.message); } };
  return <View style={{ gap: 12 }}><H>Your data</H><T>{NATIVE ? 'Everything is stored on this phone. There is no account and no Havgold server. If the phone is lost, the data is gone unless you have a backup.' : 'Everything is stored in this browser. Clearing the browser deletes it, so keep a backup.'} A backup also moves your data between phone and web. It never holds your keys.</T>
    <Row><Btn title="Save a backup" onPress={tryIt(() => D.sample ? 'This is the example. Add your own trades first.' : saveFile(`havgold-backup-${today()}.json`, JSON.stringify(S, null, 1)))} /><Btn title="Restore a backup" onPress={tryIt(async () => { const f = await pickFile(); if (!f) return ''; let d; try { d = JSON.parse(E.decode(f.bytes)); } catch { throw new Error('That is not a Havgold backup.'); } return `Restored ${restore(d)} movements.`; })} /><Btn title={sure ? 'Tap again to delete' : 'Delete everything'} onPress={tryIt(async () => { if (!sure) { setSure(true); return ''; } await wipe(); setSure(false); return 'Deleted.'; })} /></Row>{msg ? <T>{msg}</T> : null}</View>;
}
