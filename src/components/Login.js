import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { Btn, Field, H, M, T, useTheme } from './ui';
import { base, login, setup } from '../lib/backend';
import { NATIVE } from '../lib/platform';
import { D, boot, enter, useServer, useStore } from '../lib/store';

export const Logo = ({ size = 72 }) => <Svg width={size} height={size} viewBox="17 17 66 66" accessible={false}><Defs><ClipPath id="c"><Circle cx="50" cy="50" r="33" /></ClipPath></Defs><G clipPath="url(#c)"><Rect width="100" height="100" fill="#f6b92b" /><Path d="M-16 53C-9 46 -3 46 4 53S17 60 24 53 37 46 44 53 57 60 64 53 77 46 84 53 97 60 104 53V110H-16Z" fill="#eef8f4" /><Path d="M-16 61C-9 54 -3 54 4 61S17 68 24 61 37 54 44 61 57 68 64 61 77 54 84 61 97 68 104 61V110H-16Z" fill="#2fa39a" /></G></Svg>;
export default function Login() {
  useStore(); const c = useTheme(), pad = useSafeAreaInsets(), first = D.gate === 'setup', [f, set] = useState({ code: '', name: '', email: '', password: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false), on = k => v => set(o => ({ ...o, [k]: v }));
  const go = async () => { setErr(''); setBusy(true); try { await enter(() => first ? setup(f) : login(f.email, f.password)); } catch (e) { setErr(e.message); } setBusy(false); };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: pad.top + 24, paddingBottom: pad.bottom + 24, gap: 14, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
      <Logo /><H>{first ? 'Set up Havgold' : 'Sign in to Havgold'}</H>{first ? <M>You make the first account, and it runs this server. The code is in the server’s log.</M> : null}{NATIVE ? <M>{base()}</M> : null}
      {first ? <><Field label="Code from the log" value={f.code} onChangeText={on('code')} autoCapitalize="none" autoComplete="off" /><Field label="Your name" value={f.name} onChangeText={on('name')} autoComplete="name" /></> : null}
      <Field label="Email" value={f.email} onChangeText={on('email')} autoCapitalize="none" keyboardType="email-address" autoComplete="username" /><Field label={first ? 'Password, 10 characters or more' : 'Password'} value={f.password} onChangeText={on('password')} secureTextEntry autoCapitalize="none" autoComplete={first ? 'new-password' : 'current-password'} onSubmitEditing={go} />
      {err || D.error ? <T color={c.down}>{err || D.error}</T> : null}<Btn primary disabled={busy} title={first ? 'Create the account' : 'Sign in'} onPress={go} />
      {NATIVE ? <View style={{ gap: 4, marginTop: 10 }}><Btn title="Try again" onPress={boot} /><Btn plain title="Use this phone without a server" onPress={() => useServer('')} /></View> : first ? null : <M>No account or forgotten password? Ask the person who runs this server for a link.</M>}
    </ScrollView>);
}
