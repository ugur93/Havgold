import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Login from '../components/Login';
import { useTheme } from '../components/ui';
import { D, boot, flush, loadAll, poll, useStore } from '../lib/store';

export default function Layout() {
  useStore(); const path = usePathname(), c = useTheme(), [up, setUp] = useState(Platform.OS !== 'web'); // the web page is empty until this browser's own data can be read
  useEffect(() => {
    setUp(true); boot(); let at = Date.now();
    const s = AppState.addEventListener('change', st => { if (st === 'active') { if (Date.now() - at > 12e4) { at = Date.now(); loadAll(); } poll(); } else if (Platform.OS !== 'web') flush(); });
    const p = setInterval(() => AppState.currentState === 'active' && poll(), 6e4); return () => { s.remove(); clearInterval(p); };
  }, []);
  if (!up || D.gate === 'wait') return null;
  if (D.gate !== 'open' && path !== '/join') return <SafeAreaProvider><StatusBar style="auto" /><Login /></SafeAreaProvider>;
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, contentStyle: { backgroundColor: c.bg }, headerBackTitle: 'Back' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Havgold' }} />
        <Stack.Screen name="holding/[key]" options={{ title: 'Holding' }} />
        <Stack.Screen name="trade/[id]" options={{ title: 'Trade' }} />
        <Stack.Screen name="new" options={{ title: 'Add a trade', presentation: 'modal' }} />
        <Stack.Screen name="gaps" options={{ title: 'Missing transactions' }} />
        <Stack.Screen name="account" options={{ title: 'Account and server' }} />
        <Stack.Screen name="admin" options={{ title: 'Administration' }} />
        <Stack.Screen name="join" options={{ title: 'Welcome' }} />
        <Stack.Screen name="find" options={{ title: 'Find an asset', presentation: 'modal' }} />
      </Stack>
    </SafeAreaProvider>);
}
