import { useEffect, useRef, useState } from 'react';
import page from '../core/chart-page';

export default function Chart({ spec, height = 280 }) {
  const ref = useRef(null), [ready, setReady] = useState(false);
  useEffect(() => { const f = e => { if (e.source === ref.current?.contentWindow && e.data === 'chart-ready') setReady(true); }; window.addEventListener('message', f); return () => window.removeEventListener('message', f); }, []);
  useEffect(() => { if (ready && spec) ref.current.contentWindow.postMessage(spec, '*'); }, [ready, spec]);
  return <iframe ref={ref} title="Chart" sandbox="allow-scripts" srcDoc={page} style={{ border: 0, width: '100%', height, display: 'block', colorScheme: 'normal' }} />;
}
