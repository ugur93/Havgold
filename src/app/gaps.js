import { router } from 'expo-router';
import { View } from 'react-native';
import { Btn, H, H3, M, Row, Screen, T, useTheme } from '../components/ui';
import { qt } from '../lib/format';
import { E, gaps, nameOf, useStore } from '../lib/store';
import { verb } from '../lib/words';

export default function Gaps() {
  useStore(); const c = useTheme(), l = gaps(), plain = n => String(+n.toPrecision(12)).includes('e') ? n.toFixed(12) : String(+n.toPrecision(12)).replace('.', ',');
  const add = (g, x) => router.push({ pathname: '/new', params: { side: 'in', cls: 'crypto', key: g.key, src: g.src, cur: 'NOK', ...x } });
  return (
    <Screen sheet>
      <View style={{ gap: 8 }}><H>Missing transactions</H>{l.length ? <T>In these places more of a coin was sold or sent than had come in. Something before that day is missing, and until it is added the cost and the tax are wrong.</T> : <T>No holes found. Everything that left has something that came in before it.</T>}</View>
      {l.map(g => (
        <View key={g.src + g.key} style={{ backgroundColor: c.soft, borderRadius: 16, padding: 16, gap: 10 }}>
          <H3>{qt(g.need)} {g.key} missing at {g.src}</H3>
          <T>First seen {g.day}: {verb(g.first).toLowerCase()} {qt(g.first.qty)} {nameOf(g.key)}{g.ids.length > 1 ? `, and ${g.ids.length - 1} more after that` : ''}.</T>
          {g.from ? <View style={{ gap: 8 }}><T>You sent {qt(g.from.qty)} {g.key} from {g.from.src} on {E.taxDay(g.from)}, and it never arrived anywhere. That is probably it.</T><Btn primary title={`Add the transfer from ${g.from.src}`} onPress={() => add(g, { what: 'in:transfer', qty: plain(g.from.qty), date: E.taxDay(g.from) })} /></View> : null}
          <Btn primary={!g.from} title="Add what is missing" onPress={() => add(g, { what: 'buy', qty: plain(g.need), date: E.addDays(g.day, -1), why: `${qt(g.need)} ${g.key} must have come in at ${g.src} on or before ${g.day}. Change the date and amount to what really happened.` })} />
          <Row><Btn plain title="See its trades" onPress={() => router.navigate({ pathname: '/trades', params: { q: nameOf(g.key), n: Date.now() } })} /><Btn plain title="Import a file" onPress={() => router.navigate('/add')} /></Row>
        </View>))}
      {l.length ? <M>An older export file is the best fix, since it brings the real dates and prices. Only add by hand what no file has.</M> : null}
    </Screen>);
}
