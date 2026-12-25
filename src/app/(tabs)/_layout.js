import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Header, useTheme } from '../../components/ui';

const I = { index: 'M3 17l5-6 5 4 8-10', trades: 'M4 6h16M4 12h16M4 18h10', analyse: 'M7 4v16M5 8h4v8H5zM17 3v18M15 7h4v9h-4z', tax: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', add: 'M12 4v16M4 12h16' };
export default function TabLayout() {
  const c = useTheme(), pad = useSafeAreaInsets();
  return (
    <Tabs screenOptions={({ route }) => ({ header: () => <Header />, tabBarActiveTintColor: c.blue, tabBarInactiveTintColor: c.mute, tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line, height: 62 + pad.bottom, paddingTop: 4, paddingBottom: pad.bottom + 4 }, tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
      tabBarIcon: ({ color }) => <Svg width={24} height={24} viewBox="0 0 24 24"><Path d={I[route.name]} stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg> })}>
      <Tabs.Screen name="index" options={{ title: 'Portfolio' }} />
      <Tabs.Screen name="trades" options={{ title: 'Trades' }} />
      <Tabs.Screen name="analyse" options={{ title: 'Analyse' }} />
      <Tabs.Screen name="tax" options={{ title: 'Tax' }} />
      <Tabs.Screen name="add" options={{ title: 'Add' }} />
    </Tabs>);
}
