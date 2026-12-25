import { router } from 'expo-router';
import { useState } from 'react';
import { Btn, Field, H, M, Screen, T, useTheme } from '../components/ui';
import { Logo } from '../components/Login';
import { join } from '../lib/backend';
import { enter } from '../lib/store';

// Opened from an invitation or a new-password link. The code sits after #, so it never reaches a server log.
export default function Join() {
  const c = useTheme(), [code] = useState(() => globalThis.location?.hash?.slice(1) || ''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => { setErr(''); setBusy(true); try { await enter(() => join(code, p)); globalThis.history?.replaceState(null, '', '/'); router.replace('/'); } catch (e) { setErr(e.message); } setBusy(false); };
  return <Screen sheet><Logo /><H>Choose your password</H>{code ? <><M>Use 10 characters or more. After this you sign in with your email.</M><Field label="New password" value={p} onChangeText={setP} secureTextEntry autoCapitalize="none" autoComplete="new-password" onSubmitEditing={go} />{err ? <T color={c.down}>{err}</T> : null}<Btn primary disabled={busy} title="Save and sign in" onPress={go} /></> : <T>This link is not complete. Open it again from the message you got.</T>}</Screen>;
}
