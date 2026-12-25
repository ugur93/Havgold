import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import ChartView from '../../components/ChartTab';
import Signals from '../../components/Signals';
import Simulator from '../../components/Simulator';
import { Screen, Seg } from '../../components/ui';
import { known, useStore } from '../../lib/store';

export default function Analyse() {
  useStore(); const p = useLocalSearchParams(), [view, setView] = useState('chart'), [asset, setAsset] = useState(''), k = asset || known()[0] || '';
  useEffect(() => { if (p.n) { if (p.asset) setAsset(p.asset); setView(p.view || 'chart'); } }, [p.n]);
  return <Screen><Seg options={[['chart', 'Chart'], ['sim', 'Simulator'], ['sig', 'Signals']]} value={view} onChange={setView} />{view === 'chart' ? <ChartView asset={k} setAsset={setAsset} /> : view === 'sim' ? <Simulator start={k} /> : <Signals open={x => { setAsset(x); setView('chart'); }} />}</Screen>;
}
