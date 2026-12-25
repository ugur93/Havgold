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
| Exchange keys | The phone's key store, never in backups | Encrypted on your own server. Without one: not available, import files instead |

Without your own server there is no account and no sync between devices. Move data with Save a backup and Restore a backup under Add. Backups from the earlier web version (called Samlet) work too.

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

## Two ways to run Havgold

**Private phone app (the default).** No server, no account. The portfolio is a file on the phone and exchange keys are in the phone's key store. The phone talks straight to the exchanges and price sources. New trades are read when you press sync.

**Your own server.** The same app in the browser, with sign-in. The server keeps each person's portfolio and keys encrypted, and reads the exchanges every ten minutes and the wallets every three hours. The phone app can use it too: Add, then Use my own server.

### Start it on a NAS

Needs Docker with Compose, and about 2 GB of memory while building.  The repository is private, so `git clone` asks for your GitHub name and an access token.

    git clone https://github.com/ugur93/Havgold.git && cd Havgold
    docker compose up -d --build
    docker compose logs havgold     # shows the code for the first account

Open `http://your-nas:8080`, type the code and make your account. You are then the administrator and can invite others from Account and server, Administration.

- Reach it from outside through a VPN. Do not open the port to the internet.
- The phone app needs https for a server when it is installed as a real app, so put a reverse proxy with a certificate in front, and set `PUBLIC_URL` and `TRUST_PROXY=1` in `docker-compose.yml`. Only set `TRUST_PROXY` when nothing can reach Havgold except through the proxy.
- Back up the `havgold` volume. `secret.key` opens the encrypted data: keep a copy apart from the database. A thief who gets both can read everything.
- Update with `git pull && docker compose up -d --build`.

Without Docker: Node 22.13 or newer, `npm ci && npm run build:web && npm run server`.

### What the administrator can do

Invite, turn off and delete accounts, and make new-password links. The panel never shows a portfolio or a key. Whoever controls the machine holds the encryption key, though, so users have to trust that person.

### Add an exchange

Write a function in `src/core/live.js` that returns `{ lines, balances }`, and add a row in `src/core/sources.js`. Phone, server and screens pick it up from there.
