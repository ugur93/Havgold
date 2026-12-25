import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import Chart from './Chart';
import { Btn, Field, Grid, M, Pick, Row, Seg, T, tone, useTheme } from './ui';
import { f0, pct, px, today } from '../lib/format';
import { C, CUR, D, E, ERR, S, change, known, model, money, nameOf, need, useStore } from '../lib/store';

const IND = [['s50', '50-day average'], ['s200', '200-day average'], ['e20', '20-day EMA'], ['bb', 'Bollinger'], ['vol', 'Volume'], ['rsi', 'RSI'], ['macd', 'MACD'], ['log', 'Log scale'], ['mine', 'My trades']];
const BACK = { '3M': 92, '6M': 183, '1Y': 366, '3Y': 1097 };
export default function ChartTab({ asset: k, setAsset }) {
  const v = useStore(), c = useTheme(), { height } = useWindowDimensions(), [tf, setTf] = useState('D'), [rg, setRg] = useState('1Y'), [on, setOn] = useState(['s50', 's200', 'vol', 'rsi', 'mine']), [cmp, setCmp] = useState(''), [at, setAt] = useState('');
  useEffect(() => { if (k) need(k); }, [k]); useEffect(() => { if (cmp) need(cmp); }, [cmp]);
  const all = C[k], l = all?.at(-1)?.c, pv = all?.at(-2)?.c, cur = CUR[k], line = E.num(at), h = D.P.holdings.find(h => h.key === k && h.qty > 0), opts = known(k).map(x => [x, nameOf(x)]);
  const spec = useMemo(() => {
    if (!all?.length) return null; const cs = E.resample(all, tf), cl = cs.map(x => x.c), has = x => on.includes(x), pts = a => cs.map((x, i) => a[i] == null ? { time: x.t } : { time: x.t, value: a[i] }), ln = (a, color, o = {}, pane = 0) => ({ type: 'line', data: pts(a), pane, opts: { color, lineWidth: 2, ...o } });
    const main = { type: 'candle', main: true, data: cs.map(x => ({ time: x.t, open: x.o, high: x.h, low: x.l, close: x.c })), opts: { upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down, borderVisible: false, lastValueVisible: true, priceFormat: { type: 'price', minMove: l < 1 ? 1e-6 : .01, precision: l < 1 ? 6 : 2 } }, lines: [], markers: [] }, series = [main];
    if (has('s50')) series.push(ln(E.sma(cl, 50), '#ffb400')); if (has('s200')) series.push(ln(E.sma(cl, 200), '#8b3dff')); if (has('e20')) series.push(ln(E.ema(cl, 20), '#00a7c7'));
    if (has('bb')) { const b = E.boll(cl); series.push(ln(b.up, c.mute, { lineWidth: 1 }), ln(b.lo, c.mute, { lineWidth: 1 })); }
    const vol = has('vol') && cs.some(x => x.v); if (vol) series.push({ type: 'bar', data: cs.map(x => ({ time: x.t, value: x.v, color: (x.c >= x.o ? c.up : c.down) + '59' })), opts: { priceScaleId: 'v', priceFormat: { type: 'volume' } } });
    let pane = 0; if (has('rsi')) series.push({ ...ln(E.rsi(cl), c.blue, { lastValueVisible: true, title: 'RSI' }, ++pane), lines: [30, 70].map(price => ({ price, color: c.mute, lineWidth: 1, lineStyle: 2, axisLabelVisible: false })) });
    if (has('macd')) { const m = E.macd(cl); pane++; series.push({ type: 'bar', pane, data: cs.map((x, i) => m.hist[i] == null ? { time: x.t } : { time: x.t, value: m.hist[i], color: m.hist[i] > 0 ? c.up : c.down }), opts: {} }, ln(m.line, c.blue, { title: 'MACD' }, pane), ln(m.sig, '#ffb400', {}, pane)); }
    const from = rg === 'All' ? cs[0].t : E.addDays(today(), -BACK[rg]), f = Math.max(0, cs.findIndex(x => x.t >= from)), o = cmp && cmp !== k && C[cmp];
    if (o?.length) { const a0 = E.at(o, cs[f].t) ?? o[0].c; series.push({ type: 'line', data: cs.filter(x => x.t >= o[0].t).map(x => ({ time: x.t, value: E.at(o, x.t) / a0 * cs[f].c })), opts: { color: '#ff6a1a', lineWidth: 2, title: nameOf(cmp) } }); }
    if (has('mine')) {
      const ts = cs.map(x => x.t); main.markers = S.trades.filter(t => t.key === k && (t.type === 'buy' || t.type === 'sell') && t.date >= ts[0]).sort((a, b) => a.date < b.date ? -1 : 1).map(t => { let j = ts.findIndex(x => x > t.date); j = j < 0 ? ts.length - 1 : Math.max(0, j - 1); const b = t.type === 'buy'; return { time: ts[j], position: b ? 'belowBar' : 'aboveBar', shape: b ? 'arrowUp' : 'arrowDown', color: b ? c.up : c.down, text: b ? 'Buy' : 'Sell' }; });
      if (h) main.lines.push({ price: h.avg / E.fx(model(), cur, S.base, today()), color: c.blue, lineWidth: 2, lineStyle: 2, title: 'Avg cost' });
    }
    if (line > 0) main.lines.push({ price: line, color: '#ff6a1a', lineWidth: 2, title: pct(line / l - 1) });
    return { mute: c.mute, line: c.line, series, vol, log: has('log'), touch: true, read: true, range: { from: f, to: cs.length + 3 } };
  }, [v, k, tf, rg, on, cmp, line, c]);
  if (!k) return <View style={{ gap: 12 }}><T>Find a share or coin to chart.</T><Btn primary title="Find an asset" onPress={() => router.push('/find')} /></View>;
  return (
    <View style={{ gap: 12 }}>
      <Row style={{ alignItems: 'flex-end' }}><Pick value={k} onChange={x => { setAsset(x); setAt(''); }} options={opts} style={{ flex: 1 }} /><Btn title="Find" label="Find another asset" onPress={() => router.push('/find')} /></Row>
      <Row style={{ justifyContent: 'space-between' }}><View><T bold size={26}>{l == null ? '–' : px(l, cur)}</T>{pv ? <T bold color={tone(c, l - pv)}>{pct(l / pv - 1, 2)}</T> : null}</View><Btn title={S.watch.includes(k) ? 'Stop following' : 'Follow'} onPress={() => change(s => { s.watch = s.watch.includes(k) ? s.watch.filter(x => x !== k) : [...s.watch, k]; })} /></Row>
      <Seg options={[['D', 'Day'], ['W', 'Week'], ['M', 'Month']]} value={tf} onChange={setTf} /><Seg options={['3M', '6M', '1Y', '3Y', 'All'].map(x => [x, x])} value={rg} onChange={setRg} />
      {spec ? <Chart spec={spec} height={Math.max(400, Math.min(620, height * .62))} /> : <M>{ERR[k] || 'Loading prices…'}</M>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{IND.map(([i, n]) => <Btn key={i} title={(on.includes(i) ? '✓ ' : '') + n} onPress={() => setOn(on.includes(i) ? on.filter(x => x !== i) : [...on, i])} style={on.includes(i) ? { borderColor: c.ink } : null} />)}</ScrollView>
      <Grid><Pick label="Compare with" value={cmp} onChange={setCmp} options={[['', 'Nothing'], ...opts.filter(o => o[0] !== k)]} /><Field label="Price line at" value={at} onChangeText={setAt} keyboardType="decimal-pad" placeholder="Type a price" /></Grid>
      <M>{[D.sample && 'Invented sample prices, not the market.', cmp && `${nameOf(cmp)} is scaled to start at the same point.`, tf !== 'D' && 'Averages count weeks or months here, not days.', line > 0 && h && `At ${px(line, cur)} your position would be worth ${money(h.qty * line * E.fx(model(), cur, S.base, today()))}.`].filter(Boolean).join(' ')}</M>
    </View>);
}
