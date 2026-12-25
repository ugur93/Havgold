import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import page from '../core/chart-page';

export default function Chart({ spec, height = 280 }) {
  const ref = useRef(null), [ready, setReady] = useState(false);
  useEffect(() => { if (ready && spec) ref.current?.injectJavaScript(`draw(${JSON.stringify(spec).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')});true;`); }, [ready, spec]);
  return (
    <View style={{ height }}>
      <WebView ref={ref} source={{ html: page }} originWhitelist={['about:blank']} onLoadEnd={() => setReady(true)} onContentProcessDidTerminate={() => { setReady(false); ref.current?.reload(); }}
        scrollEnabled={false} nestedScrollEnabled style={{ backgroundColor: 'transparent' }} showsVerticalScrollIndicator={false} androidLayerType="hardware" setSupportMultipleWindows={false} />
    </View>
  );
}
