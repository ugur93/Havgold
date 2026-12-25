import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import { Btn, Field, Grid, H, H3, M, Pick, Row, Seg, T, useTheme } from '../../components/ui';
import { f0, month, px, qt } from '../../lib/format';
import { saveFile } from '../../lib/platform';
import { D, E, S, nameOf, taxOf, thisYear, useStore } from '../../lib/store';
import { WHY, verb, when } from '../../lib/words';

export default function Trades() {
  const v = useStore(), c = useTheme(), p = useLocalSearchParams(), [q, setQ] = useState(''), [kind, setKind] = useState(''), [src, setSrc] = useState(''), [year, setYear] = useState(''), [msg, setMsg] = useState('');
  useEffect(() => { if (p.n) { setQ(p.q || ''); setKind(p.kind || ''); setSrc(''); setYear(''); } }, [p.n]);
  const why = useMemo(() => new Map(taxOf(thisYear()).review.map(x => [x.t.id, x.why])), [v]);
  const all = useMemo(() => S.trades.map(t => ({ t, d: E.taxDay(t), ms: E.ms(t) })).sort((a, b) => b.ms - a.ms), [v]);
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return all.filter(({ t, d }) => (!kind || (kind === 'ask' ? why.has(t.id) : t.cls === kind)) && (!src || t.src === src) && (!year || d.startsWith(year)) && (!s || `${t.key} ${t.name} ${nameOf(t.key)}`.toLowerCase().includes(s))); }, [all, why, q, kind, src, year]);
  const sections = useMemo(() => { const m = new Map(); for (const x of list) { const k = x.d.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m].map(([title, data]) => ({ title, data })); }, [list]);
  const uniq = f => [['', 'All'], ...[...new Set(all.map(f))].sort().reverse().map(x => [x, x])];
  const out = async () => {
    if (D.sample) return setMsg('This is the example. Add your own trades first.');
    try { setMsg(await saveFile(`havgold-trades${year ? '-' + year : ''}.csv`, E.sheet(['Date (Norway)', 'What', 'Kind', 'Name', 'Symbol', 'Amount', 'Price for one', 'Total', 'Currency', 'Fee', 'Where'], [...list].reverse().map(({ t }) => [when(t, 19), verb(t), t.cls === 'stock' ? 'Share' : 'Crypto', nameOf(t.key), t.key, t.qty || '', t.price ?? '', t.amount ?? (t.price != null ? t.qty * t.price : ''), t.cur, t.fee || 0, t.src])))); } catch (e) { setMsg(e.message); }
  };
  return (
    <SectionList style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, width: '100%', maxWidth: 1000, alignSelf: 'center' }} sections={sections} keyExtractor={x => x.t.id} stickySectionHeadersEnabled={false} keyboardShouldPersistTaps="handled" initialNumToRender={20}
      ListHeaderComponent={<View style={{ gap: 14 }}><Row style={{ justifyContent: 'space-between' }}><H>Trades</H><Btn title="Save as file" onPress={out} /></Row>
        <Seg options={[['', 'All'], ['stock', 'Shares'], ['crypto', 'Crypto'], ['ask', `To answer (${why.size})`]]} value={kind} onChange={setKind} />
        <Grid min={120}><Field label="Search" value={q} onChangeText={setQ} placeholder="BTC, Equinor" /><Pick label="From" value={src} onChange={setSrc} options={uniq(x => x.t.src)} /><Pick label="Year" value={year} onChange={setYear} options={uniq(x => x.d.slice(0, 4))} /></Grid>
        <M>{msg || `${list.length} movements${D.sample ? ' in the example' : ''}. Tap one to change or explain it.`}</M></View>}
      renderSectionHeader={({ section }) => <H3 style={{ paddingTop: 22, paddingBottom: 4 }}>{month(section.title)}</H3>}
      renderItem={({ item: { t, d } }) => (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/trade/${encodeURIComponent(t.id)}`)} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? .6 : 1 })}>
          <View style={{ flex: 1 }}><T bold numberOfLines={1}>{verb(t)} {nameOf(t.key)}</T><M>{d}, {t.src}</M>{why.has(t.id) ? <T bold size={14} color={c.warn}>{WHY[why.get(t.id)]}</T> : null}</View>
          <View style={{ alignItems: 'flex-end' }}><T bold>{t.amount != null ? `${f0(t.amount, 2)} ${t.cur}` : t.price != null ? `${f0(t.qty * t.price, 2)} ${t.cur}` : ''}</T><M>{t.qty ? qt(t.qty) : ''}{t.price != null && t.qty ? ` at ${px(t.price, t.cur)}` : ''}</M></View>
        </Pressable>)}
      ListEmptyComponent={<M style={{ paddingVertical: 20 }}>Nothing matches.</M>} />);
}
