import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { T, useTheme } from './ui';

const P = { buy: 'M12 5v14M5 12h14', sell: 'M5 12h14', move: 'M4 9h14M14 5l4 4-4 4M20 16H6M10 12l-4 4 4 4', reward: 'M12 4v11M7 10l5 5 5-5M5 20h14', out: 'M6 18L18 6M9 6h9v9', fee: 'M8 8h.01M16 16h.01M17 7L7 17', gift: 'M12 4v11M7 10l5 5 5-5' };
// A small sign for the kind of movement, so transfers and rewards stand out in a long list.
export function Mark({ t, other }) {
  const c = useTheme(), move = t.kind === 'transfer' || !!other, k = t.isFee ? 'fee' : t.type === 'buy' || t.type === 'sell' ? t.type : move ? 'move' : t.kind === 'income' || t.kind === 'mining' || t.type === 'div' ? 'reward' : t.type === 'in' ? 'gift' : 'out';
  const col = { buy: c.up, sell: c.down, move: c.blue, reward: c.warn }[k] || c.mute; return <View accessible={false} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Svg width={20} height={20} viewBox="0 0 24 24"><Path d={P[k]} stroke={col} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg></View>;
}
export function Holes({ n }) {
  const c = useTheme(); if (!n) return null; return <Pressable accessibilityRole="button" onPress={() => router.push('/gaps')} style={{ backgroundColor: c.note, borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1 }}><T bold>Missing transactions: {n}</T><T size={14}>More left than ever came in. Tap to see where.</T></View><T bold size={20}>›</T></Pressable>;
}
