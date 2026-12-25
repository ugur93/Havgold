import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Field, Grid, H, KV, M, Row, Screen, T, tone, useTheme } from '../../components/ui';
import { qt } from '../../lib/format';
import { C, D, E, ERR, S, calc, load, money, nameOf, plus, save, useStore } from '../../lib/store';

export default function Holding() {
  useStore(); const { key } = useLocalSearchParams(), c = useTheme(), h = D.P.holdings.find(h => h.key === key), [y, setY] = useState(S.assets[key]?.y || ''), [p, setP] = useState(S.manual[key] ? String(S.manual[key].p) : ''), [msg, setMsg] = useState('');
  if (!h) return <Screen sheet><M>This holding is not here any more.</M></Screen>;
  const n = Date.now(), set = async () => { const a = S.assets[key] ??= { name: h.name, cls: h.cls }, v = E.num(p), s = y.trim().toUpperCase(); if (v > 0) S.manual[key] = { p: v, cur: h.cur }; else delete S.manual[key]; if (s && s !== a.y) { a.y = s; delete C[key]; setMsg('Fetching prices…'); await load(key); } save(); calc(); setMsg(ERR[key] ? '' : 'Saved.'); };
  return (
    <Screen sheet>
      <View><H>{nameOf(key)}</H><M>{Object.entries(h.srcs).filter(x => x[1] > 1e-9).map(([s, q]) => `${s}: ${qt(q)}`).join(', ')}</M></View>
      <KV items={[['Value', money(h.value)], ['Gain', plus(h.gain), tone(c, h.gain)], ['Average cost', money(h.avg)], ['Price now', money(h.basePrice)]]} />
      {ERR[key] ? <T color={c.down}>{ERR[key]}</T> : null}
      <Row><Btn primary title="Open chart" onPress={() => router.navigate({ pathname: '/analyse', params: { asset: key, n } })} /><Btn title="Go through trades" onPress={() => router.navigate({ pathname: '/trades', params: { q: nameOf(key), n } })} /></Row>
      {!D.sample && (h.cls === 'stock' || h.priceFrom !== 'market') ? <View style={{ gap: 12 }}><Grid>{h.cls === 'stock' ? <Field label="Price symbol (Yahoo)" value={y} onChangeText={setY} placeholder="EQNR.OL" autoCapitalize="characters" /> : null}{h.priceFrom !== 'market' ? <Field label={`Today's price (${h.cur})`} value={p} onChangeText={setP} keyboardType="decimal-pad" /> : null}</Grid><Btn title="Save" onPress={set} /><M>{msg}</M></View> : null}
    </Screen>);
}
