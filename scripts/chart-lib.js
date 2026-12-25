// Puts TradingView's lightweight-charts into a module the chart view can load without a network.
const fs = require('fs'), path = require('path'), r = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(r, 'node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
fs.writeFileSync(path.join(r, 'src/core/lwc.js'), '// Made by scripts/chart-lib.js from lightweight-charts 5.0.8 (Apache-2.0, TradingView). Do not edit.\nmodule.exports = ' + JSON.stringify(js) + ';\n');
