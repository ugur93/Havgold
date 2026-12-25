// The exchanges Havgold can read by key. To add one: a function with the same name in live.js, and a row here.
module.exports = [
  { id: 'bare', name: 'Bare Bitcoin', need: ['BARE_API_KEY'], keys: [['BARE_API_KEY', 'Public key, starting with bb/public/']], note: 'Only the public half is needed for reading. Never paste the secret half.' },
  { id: 'firi', name: 'Firi', need: ['FIRI_API_KEY'], keys: [['FIRI_API_KEY', 'API key'], ['FIRI_CLIENT_ID', 'Client ID (only if your key needs signing)'], ['FIRI_SECRET', 'Secret (only if your key needs signing)']], note: 'Choose the lowest access level when you make the key. Havgold cannot check what a Firi key may do.' },
  { id: 'binance', name: 'Binance', need: ['BINANCE_API_KEY', 'BINANCE_SECRET'], check: true, keys: [['BINANCE_API_KEY', 'API key'], ['BINANCE_SECRET', 'Secret'], ['BINANCE_COINS', 'Coins you have sold completely, like DOGE,ADA', true]], note: 'Tick only Enable Reading. Spot trades are read. Convert, Earn and card purchases are only in the transaction history file.' },
  { id: 'kraken', name: 'Kraken', need: ['KRAKEN_API_KEY', 'KRAKEN_SECRET'], check: true, keys: [['KRAKEN_API_KEY', 'API key'], ['KRAKEN_SECRET', 'Private key']], note: 'Tick only Query ledger entries.' }
];
