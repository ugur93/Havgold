// Web: data in this browser. Prices and wallets go through the API routes, because browsers may not call those services.
import * as DocumentPicker from 'expo-document-picker';

export const NATIVE = false;
export const KEYS = [];
async function api(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({ error: 'The server did not answer.' })); if (!r.ok) throw new Error(j.error || 'The server did not answer.'); return j;
}
const q = encodeURIComponent, no = async () => { throw new Error('Exchange sync works in the phone app.'); };
export const live = { candles: (kind, sym, years) => api(`candles?kind=${kind}&sym=${q(sym)}&years=${years}`), search: s => api('search?q=' + q(s)), wallet: address => api('wallet', { address }), firi: no, binance: no };
export const loadKeys = async () => hasKeys(), saveKey = async () => {}, hasKeys = () => ({ firi: false, binance: false });
export async function loadState() { return JSON.parse(localStorage.getItem('havgold')); }
export async function saveState(d) { localStorage.setItem('havgold', JSON.stringify(d)); }
export async function saveFile(name, text) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text])); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return `${name} is saved.`;
}
export async function pickFile() {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', base64: false }); if (r.canceled) return null;
  return { name: r.assets[0].name, bytes: new Uint8Array(await r.assets[0].file.arrayBuffer()) };
}
