// Web without a Havgold server (npx expo start --web): data in this browser. Prices and wallets go through the API routes, because browsers may not call those services.
import * as DocumentPicker from 'expo-document-picker';
import createLive from '../core/live';

// On GitHub Pages there is no server. The browser asks the services that allow it. Yahoo, which has the share prices, does not.
const ALONE = process.env.EXPO_PUBLIC_ALONE === '1';

export const NATIVE = false;
export const KEYS = [];
async function api(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({ error: 'The server did not answer.' })); if (!r.ok) throw new Error(j.error || 'The server did not answer.'); return j;
}
const q = encodeURIComponent, no = async () => { throw new Error('Exchange sync works in the phone app and on your own server.'); };
const direct = createLive(), shares = 'Share prices need the phone app or your own server. You can type the price yourself.';
export const live = ALONE ? { wallet: direct.wallet, candles: (kind, sym, years) => direct.candles(kind, sym, years).catch(e => { throw kind === 'stock' ? new Error(shares) : e; }), search: async () => { throw new Error('Search needs the phone app or your own server.'); }, firi: no, binance: no, bare: no, kraken: no } : { candles: (kind, sym, years) => api(`candles?kind=${kind}&sym=${q(sym)}&years=${years}`), search: s => api('search?q=' + q(s)), wallet: address => api('wallet', { address }), firi: no, binance: no, bare: no, kraken: no };
export const loadKeys = async () => hasKeys(), saveKey = async () => {}, hasKeys = () => ({});
export const loadServer = async () => ALONE ? null : { base: '' }, saveServer = async () => {};
export async function loadState() { return JSON.parse(localStorage.getItem('havgold')); }
export async function saveState(d) { localStorage.setItem('havgold', JSON.stringify(d)); }
export async function saveFile(name, text) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text])); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return `${name} is saved.`;
}
// Browsers make the PDF themselves, from their print window.
export function savePdf(name, html) {
  return new Promise((done, fail) => {
    const f = document.createElement('iframe'), title = document.title; f.title = name; f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; f.srcdoc = html;
    f.onload = () => { try { document.title = name; f.contentWindow.onafterprint = () => { document.title = title; setTimeout(() => f.remove(), 500); }; f.contentWindow.print(); done('In the print window, choose Save as PDF.'); } catch (e) { document.title = title; f.remove(); fail(e); } }; document.body.append(f);
  });
}
export async function pickFile() {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', base64: false }); if (r.canceled) return null;
  return { name: r.assets[0].name, bytes: new Uint8Array(await r.assets[0].file.arrayBuffer()) };
}
