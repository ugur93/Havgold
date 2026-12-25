import { router, useLocalSearchParams } from 'expo-router';
import TradeForm from '../components/TradeForm';
import { M, Screen } from '../components/ui';

export default function New() {
  const { side, why, ...start } = useLocalSearchParams();
  return <Screen sheet>{why ? <M>{why}</M> : null}<TradeForm side={side} start={start} onDone={() => router.canGoBack() ? router.back() : router.replace('/trades')} /></Screen>;
}
