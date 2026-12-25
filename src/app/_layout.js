import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '../components/ui';
import { boot, flush, loadAll } from '../lib/store';

export default function Layout() {
  const c = useTheme(), [up, setUp] = useState(Platform.OS !== 'web'); // the web page is empty until this browser's own data can be read
  useEffect(() => {
    setUp(true); boot(); let at = Date.now();
    const s = AppState.addEventListener('change', st => { if (st === 'active') { if (Date.now() - at > 12e4) { at = Date.now(); loadAll(); } } else if (Platform.OS !== 'web') flush(); });
    return () => s.remove();
  }, []);
  if (!up) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, contentStyle: { backgroundColor: c.bg }, headerBackTitle: 'Back' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Havgold' }} />
        <Stack.Screen name="holding/[key]" options={{ title: 'Holding' }} />
        <Stack.Screen name="trade/[id]" options={{ title: 'Trade' }} />
        <Stack.Screen name="new" options={{ title: 'Add a trade', presentation: 'modal' }} />
        <Stack.Screen name="gaps" options={{ title: 'Missing transactions' }} />
        <Stack.Screen name="find" options={{ title: 'Find an asset', presentation: 'modal' }} />
      </Stack>
    </SafeAreaProvider>);
}
