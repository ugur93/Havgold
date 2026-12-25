import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { S, change, useStore } from '../lib/store';

const LIGHT = { bg: '#ffffff', ink: '#0b0c0e', mute: '#5a6069', line: '#dfe2e6', soft: '#f3f4f6', blue: '#0a5cff', on: '#ffffff', up: '#007a45', down: '#cf1f19', warn: '#8a5a00', note: '#fff3d1', dark: false };
const DARK = { bg: '#0e1116', ink: '#f2f4f7', mute: '#9aa3af', line: '#2a3038', soft: '#181d25', blue: '#5b93ff', on: '#0b0c0e', up: '#2fd08a', down: '#ff6b64', warn: '#ffc53d', note: '#332a10', dark: true };
export const useTheme = () => useColorScheme() === 'dark' ? DARK : LIGHT;
export const COL = ['#0a5cff', '#e6261f', '#ffb400', '#00a05a', '#8b3dff', '#00a7c7', '#ff6a1a', '#d6409f', '#7a828e'];
export const tone = (c, n) => n > 0 ? c.up : n < 0 ? c.down : c.ink;

export function T({ size = 16, bold, mute, color, style, ...p }) { const c = useTheme(); return <Text {...p} style={[{ color: color || (mute ? c.mute : c.ink), fontSize: size, lineHeight: Math.round(size * (size > 22 ? 1.15 : 1.45)), fontWeight: bold ? '700' : '400', fontVariant: ['tabular-nums'] }, style]} />; }
export const H = p => <T bold size={26} accessibilityRole="header" {...p} />;
export const H3 = p => <T bold size={18} accessibilityRole="header" {...p} />;
export const M = p => <T mute size={14} {...p} />;
export const Row = ({ style, ...p }) => <View {...p} style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }, style]} />;

export function Btn({ title, onPress, primary, plain, disabled, style, label }) {
  const c = useTheme(); return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label || title} hitSlop={plain ? 6 : 0} style={({ pressed }) => [{ minHeight: 46, paddingHorizontal: plain ? 4 : 16, borderRadius: 12, justifyContent: 'center', alignItems: 'center', opacity: disabled ? .45 : pressed ? .7 : 1, borderWidth: plain || primary ? 0 : 1, borderColor: c.line, backgroundColor: primary ? c.blue : 'transparent' }, style]}>
      <T bold color={primary ? c.on : plain ? c.blue : c.ink}>{title}</T>
    </Pressable>);
}
export function Seg({ options, value, onChange }) {
  const c = useTheme(); return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: c.soft, borderRadius: 12, flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1, padding: 4, gap: 4 }}>
      {options.map(([v, l]) => <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="button" accessibilityState={{ selected: v === value }} style={{ flexGrow: 1, minHeight: 40, paddingHorizontal: 12, borderRadius: 9, justifyContent: 'center', alignItems: 'center', backgroundColor: v === value ? c.bg : 'transparent' }}><T bold size={15} color={v === value ? c.ink : c.mute}>{l}</T></Pressable>)}
    </ScrollView>);
}
export const box = c => ({ minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 14, color: c.ink, fontSize: 16, backgroundColor: c.bg });
export function Field({ label, style, onDone, ...p }) { const c = useTheme(); return <View style={[{ gap: 4 }, style]}><M>{label}</M><TextInput accessibilityLabel={label} placeholderTextColor={c.mute} autoCorrect={false} onEndEditing={onDone} {...p} style={[box(c), p.multiline && { minHeight: 84, paddingTop: 12, textAlignVertical: 'top' }]} /></View>; }
export function Pick({ label, value, options, onChange, style }) {
  const c = useTheme(), [open, setOpen] = useState(false), pad = useSafeAreaInsets(), cur = options.find(o => o[0] === value);
  return (
    <View style={[{ gap: 4 }, style]}>
      {label ? <M>{label}</M> : null}
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label || ''} ${cur?.[1] || ''}`.trim()} style={[box(c), { flexDirection: 'row', alignItems: 'center', gap: 8 }]}><T numberOfLines={1} style={{ flex: 1 }}>{cur?.[1] ?? 'Choose'}</T><T mute size={12}>▼</T></Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' }} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '70%', width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: 10, paddingBottom: pad.bottom + 10 }}>
            <ScrollView>{options.map(([v, l]) => <Pressable key={String(v)} accessibilityRole="button" onPress={() => { setOpen(false); onChange(v); }} style={{ paddingHorizontal: 20, paddingVertical: 14, backgroundColor: v === value ? c.soft : 'transparent' }}><T bold={v === value}>{l}</T></Pressable>)}</ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>);
}
export function Grid({ children, min = 150 }) { return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{[children].flat(3).filter(Boolean).map((x, i) => <View key={x.key ?? i} style={{ flexGrow: 1, flexBasis: min }}>{x}</View>)}</View>; }
export function KV({ items }) { return <Grid min={135}>{items.map(([l, v, col]) => <View key={l}><M>{l}</M><T bold size={20} color={col}>{v}</T></View>)}</Grid>; }
export function Line({ title, note, value, color, warn }) { const c = useTheme(); return <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}><View style={{ flex: 1 }}><T>{title}{warn ? <T bold color={c.warn}>  check</T> : null}</T>{note ? <M>{note}</M> : null}</View><T bold color={color} selectable>{value}</T></View>; }
export function More({ title, children }) { const c = useTheme(), [o, set] = useState(false); return <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}><Pressable onPress={() => set(!o)} accessibilityRole="button" accessibilityState={{ expanded: o }} style={{ paddingVertical: 14, flexDirection: 'row' }}><T bold style={{ flex: 1 }}>{title}</T><T mute size={20}>{o ? '−' : '+'}</T></Pressable>{o ? <View style={{ paddingBottom: 14, gap: 6 }}>{children}</View> : null}</View>; }

export function Header() {
  useStore(); const c = useTheme(), pad = useSafeAreaInsets(); return (
    <View style={{ paddingTop: pad.top, backgroundColor: c.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}><View style={{ flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: 16, width: '100%', maxWidth: 1000, alignSelf: 'center' }}>
      <T bold size={20} style={{ flex: 1 }}>Havgold</T>
      <Row style={{ gap: 2 }}>{['NOK', 'USD', 'EUR'].map(b => <Pressable key={b} onPress={() => change(s => { s.base = b; })} accessibilityRole="button" accessibilityLabel={`Show in ${b}`} accessibilityState={{ selected: S.base === b }} style={{ minHeight: 40, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 9, backgroundColor: S.base === b ? c.soft : 'transparent' }}><T bold size={14} color={S.base === b ? c.ink : c.mute}>{b}</T></Pressable>)}</Row>
    </View></View>);
}
export function Screen({ children, sheet }) {
  const c = useTheme(), pad = useSafeAreaInsets(); return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 40 + (sheet ? pad.bottom : 0), gap: 22, width: '100%', maxWidth: 1000, alignSelf: 'center' }}>{children}</ScrollView>
    </KeyboardAvoidingView>);
}
