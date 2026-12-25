import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, H, Line, M, T, useTheme } from './ui';
import { f0, pct } from '../lib/format';
import { RULE, VD } from '../lib/guide';
import { C, D, E, ERR, known, nameOf, useStore } from '../lib/store';

const memo = new WeakMap(), read = cs => { let r = memo.get(cs); if (!r) { const s = E.scores(cs); memo.set(cs, r = { s, b: E.backtest(cs, s), k: E.risk(cs) }); } return r; };
export default function Signals({ open }) {
  useStore(); const c = useTheme(), ks = known(); return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 8 }}><H>Buy and sell signals</H><M>Seven fixed price rules, one bar each: green says buy, red says sell, grey is neutral. They only read past prices and know nothing about the company, news, tax or your situation. Treat them as information, not advice.</M>{D.sample ? <M>These come from invented sample prices, so they say nothing about the real market.</M> : null}</View>
      <View>{ks.map(k => <One key={k} k={k} c={c} open={open} />)}</View><Btn title="Follow another share or coin" onPress={() => router.push({ pathname: '/find', params: { to: 'follow' } })} />
    </View>);
}
function One({ k, c, open }) {
  const [more, setMore] = useState(false), cs = C[k], h = D.P.holdings.find(h => h.key === k && h.qty > 0), wrap = { paddingVertical: 14, borderBottomWidth: 1, borderColor: c.line, gap: 8 }; if (!cs?.length) return <View style={wrap}><T bold>{nameOf(k)}</T><M>{ERR[k] || 'Loading prices…'}</M></View>;
  const r = read(cs), o = { ...r.s.at(-1), p: cs.at(-1).c }, [word, col] = VD[E.verdict(o.score)], ns = Object.keys(RULE), n = v => ns.filter(x => o[x] === v).length, paint = v => v > 0 ? c.up : v < 0 ? c.down : c.line;
  return (
    <View style={wrap}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel={`${nameOf(k)}: ${word}. ${n(1)} buy, ${n(0)} neutral, ${n(-1)} sell`} onPress={() => setMore(!more)} style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 12 }}><T bold style={{ flex: 1 }}>{nameOf(k)}</T><T bold color={col ? c[col] : c.ink}>{word}</T></View>
        <View style={{ flexDirection: 'row', gap: 4 }}>{ns.map(x => o[x] ?? 0).sort((a, b) => b - a).map((v, i) => <View key={i} style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: paint(v) }} />)}</View>
        <M>{h ? `${f0(h.w * 100)} % of portfolio. ` : 'Not owned. '}{n(1)} buy, {n(0)} neutral, {n(-1)} sell. {more ? '' : 'Tap for each rule.'}</M>
      </Pressable>
      {more ? <View style={{ gap: 10 }}><View>{ns.map(x => <Line key={x} title={RULE[x][0]} note={o[x] == null ? 'Too little history' : RULE[x][1](o)} value={o[x] == null ? '–' : o[x] > 0 ? 'Buy' : o[x] < 0 ? 'Sell' : 'Neutral'} color={o[x] ? paint(o[x]) : c.ink} />)}</View>
        {r.b ? <T><T bold>Did following these rules work? </T>Since {r.b.from}: rules {pct(r.b.rule, 0)}, simply holding {pct(r.b.hold, 0)}. Deepest fall {pct(r.b.ruleDD, 0)} against {pct(r.b.holdDD, 0)}. {r.b.rule < r.b.hold ? 'Holding did better.' : 'The rules did better in this period, which proves little.'} Costs 0.25 % per switch, before tax.</T> : null}
        {r.k ? <M>Yearly swing {f0(r.k.vol * 100)} %. Now {pct(r.k.off, 0)} from its one-year high.</M> : null}<Btn title="Open chart" onPress={() => open(k)} /></View> : null}
    </View>);
}
