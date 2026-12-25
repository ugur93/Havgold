// iPhone and Android: files on the phone, keys in the Keychain or Keystore, live data straight from the source.
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import createLive from '../core/live';
import SOURCES from '../core/sources';

export const NATIVE = true;
export const KEYS = SOURCES.flatMap(s => s.keys.map(k => k[0]));
const env = {}, bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
function sign512(key, path, nonce, body) { const a = utf8ToBytes(path), b = sha256(utf8ToBytes(nonce + body)), m = new Uint8Array(a.length + b.length); m.set(a); m.set(b, a.length); return btoa(String.fromCharCode(...hmac(sha512, bytes(key), m))); }
export const live = createLive({ env, hmac: (secret, text) => bytesToHex(hmac(sha256, utf8ToBytes(secret), utf8ToBytes(text))), sign512 });

// Readable only on this phone while it is unlocked, and never part of a backup or sync.
const opt = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
export async function loadKeys() {
  for (const k of KEYS) env[k] = (await SecureStore.getItemAsync(k, opt)) || '';
  return hasKeys();
}
// Which server this phone is connected to, if any. Without one everything stays here.
export async function loadServer() { try { return JSON.parse(await SecureStore.getItemAsync('SERVER', opt)) || null; } catch { return null; } }
export const saveServer = s => s ? SecureStore.setItemAsync('SERVER', JSON.stringify(s), opt) : SecureStore.deleteItemAsync('SERVER', opt);
export async function saveKey(k, v) {
  const s = SOURCES.find(s => s.keys.some(x => x[0] === k)), next = { ...env, [k]: v };
  if (v && s.check && s.need.includes(k) && s.need.every(n => next[n])) { const old = env[k]; env[k] = v; try { await live[s.id]('check'); } catch (e) { env[k] = old; throw e; } }
  if (v) await SecureStore.setItemAsync(k, v, opt); else await SecureStore.deleteItemAsync(k, opt);
  env[k] = v;
}
export const hasKeys = () => Object.fromEntries(SOURCES.map(s => [s.id, s.need.every(k => env[k])]));

const main = () => new File(Paths.document, 'portfolio.json'), fresh = () => new File(Paths.document, 'portfolio.new.json');
export async function loadState() {
  for (const f of [main(), fresh()]) if (f.exists) try { return JSON.parse(await f.text()); } catch { /* cut-off write: try the other copy */ }
  if (main().exists || fresh().exists) throw new Error('Your saved portfolio could not be read.');
  return null;
}
// The new copy is complete before the old one goes.
export async function saveState(d) {
  const f = fresh(); if (!f.exists) f.create(); await f.write(JSON.stringify(d));
  const m = main(); if (m.exists) m.delete(); f.rename('portfolio.json');
}
export async function saveFile(name, text) {
  const f = new File(Paths.cache, name); if (f.exists) f.delete(); f.create(); await f.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(f.uri, { mimeType: name.endsWith('.csv') ? 'text/csv' : 'application/json', dialogTitle: name });
  return '';
}
export async function savePdf(name, html) {
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842, margins: { top: 40, bottom: 40, left: 36, right: 36 } }), f = new File(Paths.cache, name + '.pdf'); if (f.exists) f.delete(); await new File(uri).move(f);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(new File(Paths.cache, name + '.pdf').uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name }); return '';
}
export async function pickFile() {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true }); if (r.canceled) return null;
  const f = new File(r.assets[0].uri); try { return { name: r.assets[0].name, bytes: await f.bytes() }; } finally { try { f.delete(); } catch { } }
}
