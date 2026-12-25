import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Field, Grid, M, Pick, T, useTheme } from './ui';
import { today } from '../lib/format';
import { E, S, addTrades, useStore } from '../lib/store';
import { CHOICES, HELP, split } from '../lib/words';

const KIND = [['crypto', 'Crypto'], ['stock', 'Share or fund']];
export default function TradeForm({ start = {}, side, onDone }) {
  useStore(); const c = useTheme(), [f, setF] = useState({ what: 'buy', cls: 'crypto', key: '', date: today(), qty: '', price: '', cur: 'NOK', fee: '', src: '', note: '', ...start }), [bad, setBad] = useState(''), [msg, setMsg] = useState(''), on = k => v => setF(o => ({ ...o, [k]: v }));
  const opts = CHOICES(f.cls, side), what = opts.some(o => o[0] === f.what) ? f.what : opts[0][0], places = [...new Set(S.trades.map(t => t.src))].filter(Boolean).sort();
  const add = () => {
    const q = E.num(f.qty), p = E.num(f.price), key = f.key.trim().toUpperCase(), date = E.toDate(f.date), k = split(what); setMsg('');
    if (!key) return setBad('Type a symbol.'); if (!date) return setBad('Type the date like 2026-03-31.'); if (date > today()) return setBad('The date is in the future.'); if (!(q > 0)) return setBad('Type an amount above zero.'); if ((k.type === 'buy' || k.type === 'sell') && !(p > 0)) return setBad('Type the price for one.'); setBad('');
    addTrades([{ id: 'm' + Date.now().toString(36), man: true, ...k, key, name: key, cls: f.cls, qty: q, price: p > 0 ? p : null, cur: f.cur, fee: Math.abs(E.num(f.fee)) || 0, date, src: f.src.trim() || 'By hand', ...(f.note.trim() ? { note: f.note.trim() } : {}) }]);
    if (onDone) return onDone(); setF({ ...f, qty: '', price: '', fee: '', note: '' }); setMsg('Added.');
  };
  return (
    <View style={{ gap: 12 }}>
      <Pick label="What was it?" value={what} onChange={on('what')} options={opts} />{HELP[what] ? <M>{HELP[what]}</M> : null}
      <Grid>{side ? null : <Pick label="Kind" value={f.cls} onChange={on('cls')} options={KIND} />}<Field label="Symbol" value={f.key} onChangeText={on('key')} placeholder="BTC or EQNR.OL" autoCapitalize="characters" /><Field label="Date, like 2026-03-31" value={f.date} onChangeText={on('date')} keyboardType="numbers-and-punctuation" /><Field label="Amount" value={f.qty} onChangeText={on('qty')} keyboardType="decimal-pad" placeholder="0,05" /><Field label="Price for one" value={f.price} onChangeText={on('price')} keyboardType="decimal-pad" placeholder={/^(buy|sell)$/.test(what) ? '' : 'Market price that day'} /><Pick label="Currency" value={f.cur} onChange={on('cur')} options={['NOK', 'USD', 'EUR', 'SEK', 'DKK', 'GBP'].map(x => [x, x])} /><Field label="Fee" value={f.fee} onChangeText={on('fee')} keyboardType="decimal-pad" /><Field label="Where" value={f.src} onChangeText={on('src')} placeholder={places[0] || 'Firi'} /></Grid>
      <Field label="Note" value={f.note} onChangeText={on('note')} multiline placeholder="Anything you want to remember" />
      {bad ? <T color={c.down}>{bad}</T> : null}{msg ? <T>{msg}</T> : null}<Btn primary title="Add trade" onPress={add} />
    </View>);
}
