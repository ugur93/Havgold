# Havgold (Expo)

Shares and crypto in one portfolio, with imports, wallets, charts, a simulator, signals and Norwegian tax. One codebase for iPhone, Android and web (Expo SDK 58).

## Try it on your phone

1. Install Node 22 or newer, then run `npm install` in this folder.
2. Install Expo Go on your phone.
3. Run `npx expo start` and scan the code. Phone and computer must be on the same Wi-Fi.

Web: `npx expo start --web`. iPhone simulator on a Mac: `npx expo start --ios`.

Everything used here is part of Expo Go, so no native build is needed to try it.

## Where things run

| | iPhone and Android | Web |
| --- | --- | --- |
| Prices and wallets | Straight from the phone | Through `src/app/api`, because browsers may not call those services |
| Tax PDF | Made on the phone and shared | From the print window |
| Your data | A file on the phone | This browser |
| Firi and Binance keys | The phone's key store, never in backups | Not available, import files instead |

There is no account and no sync between devices. Move data with Save a backup and Restore a backup under Add. Backups from the earlier web version (called Samlet) work too.

## Making it a store app

1. Change `com.example.havgold` in `app.json` to your own identifier, twice.
2. `npx eas-cli@latest build --platform ios` (or `android`), then `npx eas-cli@latest submit`.
3. The web version needs a server for its API routes: `npx expo export --platform web`, then `npx eas-cli@latest deploy`. Those routes hold no keys and no personal data, but they are open to anyone who knows the address.

Before a public release: Yahoo Finance has no official API and its terms are for personal use, so swap it for a licensed price source in `src/core/live.js`. Check the terms of the other sources too. Have a professional look at the tax part.

## Code

- `src/core/engine.js`: importers, holdings, tax, indicators, simulator. No screen or network code.
- `src/core/live.js`: prices, wallets, exchanges.
- `src/lib/report.js`: the yearly PDF for Skatteetaten.
- `src/lib/store.js`: app state. `platform.native.js` and `platform.web.js` hold what differs.
- `src/core/chart-page.js`: TradingView's lightweight-charts in a web view. After updating that package run `npm run chart-lib`.
- `npm test` checks the engine and the live data code against stand-in services.
