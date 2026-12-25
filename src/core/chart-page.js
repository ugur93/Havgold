// The page inside the chart view: TradingView's library plus one draw(spec) function. No network, no data of its own.
const lib = require('./lwc');
module.exports = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body,#c{margin:0;height:100%;background:transparent;overflow:hidden}#r{position:absolute;z-index:3;left:6px;top:2px;font:12px -apple-system,Roboto,system-ui,sans-serif;pointer-events:none}</style></head><body><div id="r"></div><div id="c"></div><script>${lib}</script><script>
var chart, L = LightweightCharts, T = { candle: L.CandlestickSeries, line: L.LineSeries, area: L.AreaSeries, bar: L.HistogramSeries };
function f(n) { var d = Math.abs(n) < 1 ? 4 : Math.abs(n) < 1000 ? 2 : 0, p = Math.abs(n).toFixed(d).split('.'); return (n < 0 ? '\\u2212' : '') + p[0].replace(/\\B(?=(\\d{3})+$)/g, '\\u00a0') + (p[1] ? ',' + p[1] : ''); }
function draw(s) {
  if (chart) chart.remove(); document.getElementById('r').textContent = '';
  chart = L.createChart(document.getElementById('c'), { autoSize: true, layout: { background: { color: 'transparent' }, textColor: s.mute, fontSize: 12, panes: { separatorColor: s.line } }, grid: { vertLines: { visible: false }, horzLines: { color: s.line } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false }, localization: { priceFormatter: f }, handleScroll: s.touch ? { vertTouchDrag: false } : false, handleScale: !!s.touch });
  var main = null;
  s.series.forEach(function (x) { var o = Object.assign({ priceLineVisible: false, lastValueVisible: false }, x.type === 'line' || x.type === 'area' ? { crosshairMarkerVisible: false } : {}, x.opts); var q = chart.addSeries(T[x.type], o, x.pane || 0); q.setData(x.data); if (x.main) main = q; if (o.priceScaleId === 'v') chart.priceScale('v').applyOptions({ scaleMargins: { top: .84, bottom: 0 } }); (x.lines || []).forEach(function (l) { q.createPriceLine(l); }); if (x.markers && x.markers.length) L.createSeriesMarkers(q, x.markers); });
  chart.priceScale('right').applyOptions({ mode: s.log ? 1 : 0, scaleMargins: { top: .08, bottom: s.vol ? .18 : .06 } });
  chart.panes().forEach(function (p, i) { p.setStretchFactor(i ? 1 : 3.2); });
  if (s.range) chart.timeScale().setVisibleLogicalRange(s.range); else chart.timeScale().fitContent();
  if (s.read && main) { var el = document.getElementById('r'), rows = main.data(); el.style.color = s.mute; var show = function (b) { if (b) el.textContent = b.time + '  O ' + f(b.open) + '  H ' + f(b.high) + '  L ' + f(b.low) + '  C ' + f(b.close); }; show(rows[rows.length - 1]); chart.subscribeCrosshairMove(function (e) { show(e.seriesData.get(main) || rows[rows.length - 1]); }); }
}
window.addEventListener('message', function (e) { if (e.source === window.parent && e.data && e.data.series) draw(e.data); });
if (window.parent !== window) window.parent.postMessage('chart-ready', '*');
</script></body></html>`;
