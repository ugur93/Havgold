import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Field, H, H3, M, Row, Screen, T, useTheme } from '../components/ui';
import { base, call } from '../lib/backend';
import { NATIVE } from '../lib/platform';
import { D, boot, leave, useServer, useStore } from '../lib/store';

export default function Account() {
  useStore(); const c = useTheme(), [url, setUrl] = useState(''), [old, setOld] = useState(''), [pw, setPw] = useState(''), [del, setDel] = useState(''), [msg, setMsg] = useState(''), [sure, setSure] = useState(false), run = f => async () => { setMsg(''); try { await f(); } catch (e) { setMsg(e.message); } }, home = () => router.dismissTo('/');
  if (!D.user) return <Screen sheet><H>{NATIVE ? 'Use your own server' : 'Account'}</H>{NATIVE ? <><T>Havgold works on this phone alone: no account, and your keys never leave it. If you run Havgold on your own server, you can use that instead. Then new trades are picked up all day, and phone and browser show the same.</T><Field label="Address of your server" value={url} onChangeText={setUrl} placeholder="havgold.example.com" autoCapitalize="none" keyboardType="url" /><Btn primary disabled={!url.trim()} title="Connect" onPress={run(async () => { await useServer(url); })} /><M>What is on this phone stays here and is not copied. To move it, save a backup first and restore it after you have signed in.</M></> : <T>This page keeps its data in your browser. Accounts come with your own Havgold server.</T>}{msg ? <T color={c.down}>{msg}</T> : null}</Screen>;
  return (
    <Screen sheet>
      <View><H>{D.user.name}</H><M>{D.user.email}{NATIVE ? `, ${base()}` : ''}</M></View>{D.user.role === 'admin' ? <Btn title="Administration" onPress={() => router.push('/admin')} /> : null}
      <Row><Btn title="Sign out" onPress={run(async () => { home(); await leave(); })} />{NATIVE ? <Btn title="Go back to this phone only" onPress={run(async () => { home(); await useServer(''); })} /> : null}</Row>
      <View style={{ gap: 10 }}><H3>Change password</H3><Field label="Old password" value={old} onChangeText={setOld} secureTextEntry autoCapitalize="none" autoComplete="current-password" /><Field label="New password, 10 characters or more" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="new-password" /><Btn title="Change password" onPress={run(async () => { await call('password', { old, password: pw }); setOld(''); setPw(''); setMsg('Changed. Other devices are signed out.'); })} /></View>
      <View style={{ gap: 10 }}><H3>Delete account</H3><M>Removes your portfolio, keys and account from the server for good. Save a backup first.</M><Field label="Password" value={del} onChangeText={setDel} secureTextEntry autoCapitalize="none" autoComplete="off" /><Btn title={sure ? 'Tap again to delete for good' : 'Delete my account'} onPress={run(async () => { if (!sure) return setSure(true); await call('delete', { password: del }); home(); await boot(); })} /></View>{msg ? <T>{msg}</T> : null}
    </Screen>);
}
