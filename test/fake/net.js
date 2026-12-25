// Stand-ins for the exchanges, loaded into the server under test. No request leaves the machine.
const fs = require('fs'), J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
const world = () => JSON.parse(fs.readFileSync(process.env.WORLD, 'utf8'));
globalThis.fetch = async (url, opt = {}) => {
  const u = new URL(url), w = world(), h = opt.headers || {};
  if (u.host === 'api.bb.no') {
    if (h['x-bb-api-key'] !== 'bb/public/good') return J({ message: 'no' }, 401); if (u.pathname.endsWith('/balance')) return J({ balanceNok: 0, bitcoinAccounts: [{ id: 'a', balanceBtc: w.btc }] });
    const t = (id, type, day, x) => ({ id, type: 'TAX_TRANSACTION_TYPE_' + type, createTime: `2024-01-${day}T10:00:00Z`, finalizeTime: `2024-01-${day}T10:01:00Z`, ...x }), a = [t('1', 'BTC_BUY', '02', { inAmount: 0.01, inCurrency: 'BTC', outAmount: 5050, outCurrency: 'NOK', feeAmount: 50, feeCurrency: 'NOK' }), t('2', 'BTC_SELL', '03', { inAmount: 2000, inCurrency: 'NOK', outAmount: 0.004, outCurrency: 'BTC', feeAmount: 0.0001, feeCurrency: 'BTC' })], b = [t('3', 'BTC_WITHDRAWAL', '04', { outAmount: 0.002, outCurrency: 'BTC', feeAmount: 0.00001, feeCurrency: 'BTC' }), { ...t('4', 'BTC_BUY', '05', { inAmount: 9, inCurrency: 'BTC' }), finalizeTime: undefined }];
    return u.searchParams.get('after') ? J({ transactions: b, hasMore: false }) : J({ transactions: a, hasMore: true, nextAfter: 'x y', nextAfterId: '2' });
  }
  if (u.host === 'api.binance.com' && u.pathname.endsWith('/apiRestrictions')) return J({ enableReading: true, enableWithdrawals: !!w.wide });
  if (u.pathname.endsWith('/api/v3/time')) return J({ serverTime: Date.now() });
  if (u.host === 'api.binance.com' && u.pathname.endsWith('/account')) return J({ balances: [] });
  return J({}, 404);
};
