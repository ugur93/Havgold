import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Mark } from '../../components/Marks';
import { Btn, Field, Grid, H, M, Pick, Row, Screen, T, useTheme } from '../../components/ui';
import { qt } from '../../lib/format';
import { E, S, nameOf, partner, put, remove, taxOf, thisYear, useStore } from '../../lib/store';
import { CHOICES, HELP, WHY, route, split, verb, when } from '../../lib/words';

const back = () => router.canGoBack() ? router.back() : router.replace('/trades');
export default function Trade() {
  useStore(); const { id } = useLocalSearchParams(), t = S.trades.find(t => t.id === id); return <Screen sheet>{t ? <Edit key={id} t={t} /> : <M>This trade is not here any more.</M>}</Screen>;
}
const text = n => n == null ? '' : String(n).replace('.', ',');
function Edit({ t }) {
  const c = useTheme(), inn = t.type === 'buy' || t.type === 'in', cash = t.type === 'div' || t.type === 'tax', now = t.type === 'buy' || t.type === 'sell' ? t.type : t.kind || t.cls === 'stock' ? `${t.type}:${t.kind || ''}` : '', other = partner(t);
  const [w] = useState(() => taxOf(thisYear()).review.find(x => x.t.id === t.id)?.why), [what, setWhat] = useState(now), [qty, setQty] = useState(text(t.qty)), [price, setPrice] = useState(text(t.price)), [cur, setCur] = useState(t.cur), [fee, setFee] = useState(text(t.fee || 0)), [amount, setAmount] = useState(text(t.amount)), [note, setNote] = useState(t.note || ''), [same, setSame] = useState(false), [err, setErr] = useState(''), [sure, setSure] = useState(false);
  const like = w ? S.trades.filter(x => x.id !== t.id && x.src === t.src && x.key === t.key && x.type === t.type && !x.isFee && (x.kind || '') === (t.kind || '')).map(x => x.id) : [];
  const choices = [...(now ? [] : [['', other ? 'Transfer, matched by itself' : 'Not answered yet']]), ...CHOICES(t.cls, inn ? 'in' : 'out').filter(o => t.cls !== 'stock' || (inn ? /^(buy|in)/ : /^(sell|out)/).test(o[0]))];
  const save = () => {
    const n = s => s.trim() === '' ? null : E.num(s), memo = { note: note.trim() }; if (cash) { const a = n(amount); if (a == null || isNaN(a)) return setErr('Type an amount.'); put([t.id], { amount: a, ...memo }); return back(); }
    const q = n(qty), p = n(price), f = Math.abs(n(fee) || 0); if (!(q > 0)) return setErr('The amount must be above zero.'); if (p != null && !(p >= 0)) return setErr('The price is not a number.'); if (what === 'buy' && t.type === 'in' && p == null) return setErr('Type what you paid for one.');
    const k = t.isFee || what === now ? {} : what ? split(what) : { type: t.type, kind: undefined };
    if (same && what !== 'buy' && what !== now) put(like, k); put([t.id], { ...(t.adj ? {} : { qty: q }), price: p, cur, fee: f, ...memo, ...k }); back();
  };
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}><Mark t={t} other={other} /><View style={{ flex: 1 }}><H>{verb(t, other)} {nameOf(t.key)}</H><M>{when(t)}, {route(t, other)}</M>{w ? <T bold color={c.warn}>{WHY[w]}</T> : null}</View></View>
      {other ? <Pressable accessibilityRole="button" onPress={() => router.replace(`/trade/${encodeURIComponent(other.id)}`)} style={{ backgroundColor: c.soft, borderRadius: 14, padding: 14 }}><T bold>The other half of this transfer</T><T>{verb(other, t)} {qt(other.qty)} {t.key}, {when(other)}, {other.src}</T><M>Not a sale and not income. The cost follows the coins.</M></Pressable> : null}
      {!cash && !t.isFee ? <View style={{ gap: 6 }}><Pick label="What was it?" value={what} onChange={setWhat} options={choices} />{HELP[what] ? <M>{HELP[what]}</M> : null}</View> : null}
      {cash ? <Field label={`Amount (${t.cur})`} value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation" /> : <Grid>{t.adj ? null : <Field label="Amount" value={qty} onChangeText={setQty} keyboardType="decimal-pad" />}<Field label="Price for one" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="Market price that day" /><Pick label="Currency" value={cur} onChange={setCur} options={[...new Set([t.cur, 'NOK', 'USD', 'EUR'])].map(x => [x, x])} /><Field label="Fee" value={fee} onChangeText={setFee} keyboardType="decimal-pad" /></Grid>}
      <Field label="Note" value={note} onChangeText={setNote} multiline placeholder="Anything you want to remember. It follows into the tax files." />
      {t.adj ? <M>This row makes the history match the balance {t.src} reports, {qt(t.qty)} {t.key}. It shrinks by itself when you add the missing trades.</M> : null}
      {w === 'short' ? <Btn title="See what is missing" onPress={() => router.push('/gaps')} /> : null}
      {like.length ? <Row style={{ flexWrap: 'nowrap' }}><Switch value={same} onValueChange={setSame} accessibilityLabel="Give the same answer to similar ones" /><T style={{ flex: 1 }}>Give the same answer to {like.length} more like this from {t.src}</T></Row> : null}
      {err ? <T color={c.down}>{err}</T> : null}
      <Row style={{ justifyContent: 'space-between' }}><Btn primary title="Save" onPress={save} /><Btn plain title={sure ? 'Tap again to remove' : 'Remove'} onPress={() => { if (!sure) return setSure(true); remove(t.id); back(); }} /></Row>
    </>);
}
