export const f0 = (n, d = 0) => { if (n == null || !isFinite(n)) return '–'; const [a, b] = Math.abs(n).toFixed(d).split('.'); return (n < 0 && +n.toFixed(d) !== 0 ? '−' : '') + a.replace(/\B(?=(\d{3})+$)/g, '\u00a0') + (b ? ',' + b : ''); };
export const pct = (n, d = 1) => n == null || !isFinite(n) ? '–' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${f0(Math.abs(n) * 100, d)} %`;
export const px = (n, c) => n == null ? '–' : `${f0(n, n < 1 ? 5 : n < 1000 ? 2 : 0)} ${c}`;
export const qt = n => { const [a, b] = (+(+n).toPrecision(7)).toFixed(8).split('.'), t = b.replace(/0+$/, ''); return a.replace(/\B(?=(\d{3})+$)/g, '\u00a0') + (t ? ',' + t : ''); };
export const krn = n => f0(n) + ' kr';
const MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const month = k => `${MN[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
