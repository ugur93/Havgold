import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Btn, Field, Grid, H, H3, M, Pick, Row, Screen, T, useTheme } from '../components/ui';
import { call } from '../lib/backend';
import { D, useStore } from '../lib/store';

const when = t => t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'never';
export default function Admin() {
  useStore(); const c = useTheme(), [d, setD] = useState(null), [f, set] = useState({ name: '', email: '', role: 'user' }), [link, setLink] = useState(null), [msg, setMsg] = useState(''), [sure, setSure] = useState('');
  const load = useCallback(() => call('admin/users').then(setD).catch(e => setMsg(e.message)), []); useEffect(() => { load(); }, [load]);
  const act = (u, action) => async () => { setMsg(''); setLink(null); if (action === 'delete' && sure !== u.id) return setSure(u.id); setSure(''); try { const r = await call('admin/user', { id: u.id, action }); if (r.link) setLink({ to: u.email, url: r.link }); load(); } catch (e) { setMsg(e.message); } };
  const invite = async () => { setMsg(''); setLink(null); try { const r = await call('admin/invite', f); setLink({ to: f.email, url: r.link }); set({ name: '', email: '', role: 'user' }); load(); } catch (e) { setMsg(e.message); } };
  if (D.user?.role !== 'admin') return <Screen sheet><T>Only for administrators.</T></Screen>;
  return (
    <Screen sheet>
      <View style={{ gap: 6 }}><H>Administration</H><M>Here you manage accounts. Nobody’s portfolio or keys are shown.</M></View>
      {link ? <View style={{ backgroundColor: c.note, borderRadius: 14, padding: 14, gap: 6 }}><T bold>Send this link to {link.to}</T><T selectable>{link.url}</T><M>It works once, for three days, and lets that person choose a password. Send it privately.</M></View> : null}{msg ? <T color={c.down}>{msg}</T> : null}
      <View style={{ gap: 10 }}><H3>Invite someone</H3><Grid><Field label="Name" value={f.name} onChangeText={v => set({ ...f, name: v })} autoComplete="off" /><Field label="Email" value={f.email} onChangeText={v => set({ ...f, email: v })} autoCapitalize="none" keyboardType="email-address" autoComplete="off" /><Pick label="Role" value={f.role} onChange={v => set({ ...f, role: v })} options={[['user', 'User'], ['admin', 'Administrator']]} /></Grid><Btn primary title="Make an invitation link" onPress={invite} /></View>
      <View style={{ gap: 12 }}><H3>Accounts{d ? ` (${d.users.length})` : ''}</H3>{d?.users.map(u => <View key={u.id} style={{ backgroundColor: c.soft, borderRadius: 14, padding: 14, gap: 6 }}><T bold>{u.name}{u.role === 'admin' ? ', administrator' : ''}</T><M>{u.email}</M><M>{!u.active ? 'Turned off. ' : !u.joined ? 'Has not joined yet. ' : `Last seen ${when(u.seen)}. `}{u.exchanges} connected exchanges{u.errors ? `, ${u.errors} with a problem` : ''}. Last read {when(u.scanned)}.</M>
        {u.id === D.user.id ? <M>This is you.</M> : <Row><Btn plain title={u.joined ? 'New password link' : 'New invitation link'} onPress={act(u, 'link')} /><Btn plain title={u.active ? 'Turn off' : 'Turn on'} onPress={act(u, u.active ? 'disable' : 'enable')} /><Btn plain title={u.role === 'admin' ? 'Make user' : 'Make administrator'} onPress={act(u, u.role === 'admin' ? 'user' : 'admin')} /><Btn plain title={sure === u.id ? 'Tap again to delete for good' : 'Delete'} onPress={act(u, 'delete')} /></Row>}</View>)}</View>
      <View style={{ gap: 4 }}><H3>Latest events</H3>{d?.log.map((l, i) => <M key={i}>{when(l.at)}: {l.email || 'someone'} {l.what}</M>)}</View>
    </Screen>);
}
