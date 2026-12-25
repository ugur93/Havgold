import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Field, M, Screen, T, useTheme } from '../components/ui';
import { live } from '../lib/platform';
import { C, D, S, bump, known, load, nameOf, clsOf, save, calc } from '../lib/store';

export default function Find() {
  const c = useTheme(), { to } = useLocalSearchParams(), [q, setQ] = useState(''), [r, setR] = useState(null), [msg, setMsg] = useState('');
  const go = async () => {
    if (!q.trim()) return; if (D.sample) { setMsg('Searching all shares and coins starts when you add your own trades.'); return setR(known().filter(k => (k + nameOf(k)).toLowerCase().includes(q.trim().toLowerCase())).map(k => ({ key: k, name: nameOf(k), cls: clsOf(k) }))); } setMsg('Searching…');
    try { const l = (await live.search(q.trim())).map(x => x.kind === 'CRYPTOCURRENCY' ? { key: x.sym.replace(/\d*-[A-Z]+$/, ''), name: x.name.replace(/ [A-Z]{3}$/, ''), cls: 'crypto' } : { key: x.sym, name: x.name, cls: 'stock', y: x.sym }).filter((x, i, a) => a.findIndex(y => y.key === x.key) === i); setR(l); setMsg(l.length ? '' : 'No match.'); } catch (e) { setMsg(e.message); }
  };
  const pick = async x => {
    const k = Object.keys(S.assets).find(k => x.y && S.assets[k].y === x.y) || x.key; if (!D.sample) { S.assets[k] ??= { name: x.name, cls: x.cls, y: x.y }; if (to === 'follow' && !S.watch.includes(k)) S.watch = [...S.watch, k]; save(); if (!C[k]) { setMsg('Fetching prices…'); await load(k); } calc(); } else bump();
    router.dismissTo({ pathname: '/analyse', params: { asset: k, n: Date.now(), ...(to === 'follow' ? { view: 'sig' } : {}) } });
  };
  return (
    <Screen sheet><Field label="Name or symbol" value={q} onChangeText={setQ} placeholder="Kongsberg, NVDA, BTC" autoFocus returnKeyType="search" onSubmitEditing={go} /><Btn primary title="Search" onPress={go} />{msg ? <M>{msg}</M> : null}
      <View>{r?.map(x => <Pressable key={x.key} accessibilityRole="button" onPress={() => pick(x)} style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: c.line }}><T bold>{x.name}</T><M>{x.key}</M></Pressable>)}</View></Screen>);
}
