import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Chart from '../../components/Chart';
import { Btn, COL, H, KV, M, Row, Screen, Seg, T, tone, useTheme } from '../../components/ui';
import { f0, pct, px, qt, today } from '../../lib/format';
import { D, E, ERR, money, nameOf, plus, useStore } from '../../lib/store';

const BACK = { '1M': 31, '6M': 183, '1Y': 366, '3Y': 1097 };
export default function Portfolio() {
  const v = useStore(), c = useTheme(), { P, HI } = D, [range, setRange] = useState('1Y'), [show, setShow] = useState('all');
  const spec = useMemo(() => {
    const from = range === 'All' ? '' : E.addDays(today(), -BACK[range]), h = D.HI.filter(x => x.t >= from); if (h.length < 2) return null;
    return { mute: c.mute, line: c.line, series: [{ type: 'line', data: h.map(x => ({ time: x.t, value: x.net })), opts: { color: c.mute, lineWidth: 1 } }, { type: 'area', data: h.map(x => ({ time: x.t, value: x.v })), opts: { lineColor: c.blue, lineWidth: 4, topColor: c.blue + '38', bottomColor: 'transparent' } }] };
  }, [v, range, c]);
  const hs = P.holdings.filter(h => h.qty > 0), cw = hs.filter(h => h.cls === 'crypto').reduce((s, h) => s + h.w, 0), top = hs.slice(0, 8), rest = hs.slice(8).reduce((s, h) => s + h.w, 0);
  const list = show === 'old' ? P.holdings.filter(h => !h.qty && !E.STABLE.has(h.key)) : hs.filter(h => show === 'all' || h.cls === show), color = h => COL[Math.min(8, hs.indexOf(h) < 0 ? 8 : hs.indexOf(h))];
  const noPrice = hs.filter(h => ERR[h.key]), unknown = hs.filter(h => h.unknown), eff = 1 / hs.reduce((s, h) => s + h.w ** 2, 0);
  return (
    <Screen>
      {D.error ? <T color={c.down}>{D.error}</T> : null}{D.note ? <T>{D.note}</T> : null}
      {D.sample ? <View style={{ backgroundColor: c.note, borderRadius: 14, padding: 14, gap: 4 }}><T>This is an example with invented prices.</T><Btn plain title="Use my own" style={{ alignSelf: 'flex-start' }} onPress={() => router.navigate('/add')} /></View> : null}
      <View>
        <Row><M>{D.sample ? 'Sample portfolio' : 'Everything you own'}</M>{D.loading ? <ActivityIndicator size="small" /> : null}</Row>
        <T bold size={44} adjustsFontSizeToFit numberOfLines={1}>{money(P.value, 0)}</T>
        {P.day ? <T bold color={tone(c, P.day)}>{plus(P.day)} since last close</T> : null}
        <T bold color={tone(c, P.gain)}>{plus(P.gain)} ({pct(P.bought ? P.gain / P.bought : 0)}) in total</T>
        <View accessibilityLabel={'Shares of the portfolio: ' + top.map(h => `${nameOf(h.key)} ${f0(h.w * 100)} percent`).join(', ')} style={{ flexDirection: 'row', height: 26, borderRadius: 13, overflow: 'hidden', gap: 3, marginTop: 14, marginBottom: 8 }}>{top.map((h, i) => <View key={h.key} style={{ flexGrow: Math.max(h.w, .002), flexBasis: 0, minWidth: 4, backgroundColor: COL[i] }} />)}{rest > .001 ? <View style={{ flexGrow: rest, flexBasis: 0, backgroundColor: COL[8] }} /> : null}</View>
        <M>{hs.length ? `${f0((1 - cw) * 100)} % shares, ${f0(cw * 100)} % crypto` : 'Nothing here yet. Import a file or add a trade.'}</M>
      </View>
      {spec ? <View style={{ gap: 6 }}><Seg options={['1M', '6M', '1Y', '3Y', 'All'].map(x => [x, x])} value={range} onChange={setRange} /><Chart spec={spec} height={260} /><M>Blue line: value. Grey line: money put in.</M></View> : null}
      <KV items={[['Put in and still held', money(P.cost, 0)], ['Not yet sold', plus(P.holdings.reduce((s, h) => s + h.open, 0)), tone(c, P.holdings.reduce((s, h) => s + h.open, 0))], ['Sold, gain or loss', plus(P.realised), tone(c, P.realised)], ['Dividends after tax', money(P.div)], ['Fees paid', money(P.fees)]]} />
      <View style={{ gap: 10 }}>
        <H>Holdings</H><Seg options={[['all', 'All'], ['stock', 'Shares'], ['crypto', 'Crypto'], ['old', 'Sold']]} value={show} onChange={setShow} />
        <View>{list.map(h => (
          <Pressable key={h.key} accessibilityRole="button" onPress={() => router.push(`/holding/${encodeURIComponent(h.key)}`)} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.line, alignItems: 'center', opacity: pressed ? .6 : 1 })}>
            <View style={{ width: 12, height: 38, borderRadius: 6, backgroundColor: color(h) }} />
            <View style={{ flex: 1 }}><T bold numberOfLines={1}>{nameOf(h.key)}</T><M>{h.qty ? `${qt(h.qty)} at ${px(h.price, h.cur)}${{ 'last trade': ' (your last trade)', manual: ' (set by you)' }[h.priceFrom] || ''}` : 'All sold'}</M></View>
            <View style={{ alignItems: 'flex-end' }}><T bold>{h.priceFrom === 'none' ? 'No price' : money(h.qty ? h.value : h.gain, 0)}</T><T size={14} color={tone(c, h.gain)}>{h.qty ? `${plus(h.gain)} ` : ''}({pct(h.pct)})</T></View>
          </Pressable>))}{!list.length ? <M style={{ paddingVertical: 12 }}>Nothing in this list.</M> : null}</View>
        {P.warn?.length ? <M>More sold than bought for {P.warn.slice(0, 6).join(', ')}. An earlier file is probably missing.</M> : null}
        {unknown.length ? <M>Cost is unknown for part of {unknown.slice(0, 6).map(h => nameOf(h.key)).join(', ')}, so that gain is shown too high.</M> : null}
        {noPrice.length ? <M>No market price for {noPrice.slice(0, 6).map(h => nameOf(h.key)).join(', ')}. Open the holding to see why.</M> : null}
      </View>
      {hs.length ? <View style={{ gap: 8 }}><H>How it is built</H>
        <T><T bold>Largest position: </T>{nameOf(hs[0].key)} is {f0(hs[0].w * 100)} % of the total. If it halves, everything you own falls {f0(hs[0].w * 50)} %.</T>
        {hs.length > 1 ? <T><T bold>Spread: </T>{hs.length} positions, but the weights behave like about {f0(eff, 1)} equal ones.</T> : null}
        <T><T bold>Crypto: </T>{f0(cw * 100)} % of the total{cw ? `. A 50 % fall in crypto would take ${money(P.value * cw / 2, 0)}.` : '.'}</T></View> : null}
    </Screen>);
}
