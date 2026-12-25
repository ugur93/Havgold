import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { Btn, Field, Grid, H, M, Pick, Row, Screen, T, useTheme } from '../../components/ui';
import { E, S, nameOf, put, remove, taxOf, thisYear, useStore } from '../../lib/store';
import { KN, WHY, verb, when } from '../../lib/words';

const back = () => router.canGoBack() ? router.back() : router.replace('/trades');
export default function Trade() {
  useStore(); const { id } = useLocalSearchParams(), t = S.trades.find(t => t.id === id); return <Screen sheet>{t ? <Edit key={id} t={t} /> : <M>This trade is not here any more.</M>}</Screen>;
}
const text = n => n == null ? '' : String(n).replace('.', ',');
function Edit({ t }) {
  const c = useTheme(), inn = t.type === 'buy' || t.type === 'in', cash = t.type === 'div' || t.type === 'tax', now = t.type === 'buy' || t.type === 'sell' ? t.type : t.kind || '';
  const [w] = useState(() => taxOf(thisYear()).review.find(x => x.t.id === t.id)?.why), [kind, setKind] = useState(now), [qty, setQty] = useState(text(t.qty)), [price, setPrice] = useState(text(t.price)), [cur, setCur] = useState(t.cur), [fee, setFee] = useState(text(t.fee || 0)), [amount, setAmount] = useState(text(t.amount)), [same, setSame] = useState(false), [err, setErr] = useState(''), [sure, setSure] = useState(false);
  const like = w ? S.trades.filter(x => x.id !== t.id && x.src === t.src && x.key === t.key && x.type === t.type && !x.isFee && (x.kind || '') === (t.kind || '')).map(x => x.id) : [];
  const choices = [...(now ? [] : [['', 'Not answered yet']]), inn ? ['buy', 'Bought'] : ['sell', 'Sold'], ...(t.cls === 'stock' ? [] : (inn ? ['transfer', 'income', 'free', 'gift'] : ['transfer', 'spend', 'gift', 'lost']).map(k => [k, KN[k]]))];
  const save = () => {
    const n = s => s.trim() === '' ? null : E.num(s); if (cash) { const a = n(amount); if (a == null || isNaN(a)) return setErr('Type an amount.'); put([t.id], { amount: a }); return back(); }
    const q = n(qty), p = n(price), f = Math.abs(n(fee) || 0); if (!(q > 0)) return setErr('The amount must be above zero.'); if (p != null && !(p >= 0)) return setErr('The price is not a number.'); if (kind === 'buy' && t.type === 'in' && p == null) return setErr('Type what you paid for one.');
    const k = t.isFee ? {} : kind === 'buy' || kind === 'sell' ? { type: kind, kind: undefined } : { type: inn ? 'in' : 'out', kind: kind || undefined };
    if (same && kind !== 'buy') put(like, k); put([t.id], { qty: q, price: p, cur, fee: f, ...k }); back();
  };
  return (
    <>
      <View><H>{verb(t)} {nameOf(t.key)}</H><M>{when(t)}, {t.src}</M>{w ? <T bold color={c.warn}>{WHY[w]}</T> : null}</View>
      {!cash && !t.isFee ? <Pick label="What was it?" value={kind} onChange={setKind} options={choices} /> : null}
      {cash ? <Field label={`Amount (${t.cur})`} value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation" /> : <Grid><Field label="Amount" value={qty} onChangeText={setQty} keyboardType="decimal-pad" /><Field label="Price for one" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="Market price that day" /><Pick label="Currency" value={cur} onChange={setCur} options={[...new Set([t.cur, 'NOK', 'USD', 'EUR'])].map(x => [x, x])} /><Field label="Fee" value={fee} onChangeText={setFee} keyboardType="decimal-pad" /></Grid>}
      {w === 'short' ? <M>A purchase is missing. Import older files, or the exchange or wallet the coins came from.</M> : null}
      {like.length ? <Row style={{ flexWrap: 'nowrap' }}><Switch value={same} onValueChange={setSame} accessibilityLabel="Give the same answer to similar ones" /><T style={{ flex: 1 }}>Give the same answer to {like.length} more like this from {t.src}</T></Row> : null}
      {err ? <T color={c.down}>{err}</T> : null}
      <Row style={{ justifyContent: 'space-between' }}><Btn primary title="Save" onPress={save} /><Btn plain title={sure ? 'Tap again to remove' : 'Remove'} onPress={() => { if (!sure) return setSure(true); remove(t.id); back(); }} /></Row>
    </>);
}
