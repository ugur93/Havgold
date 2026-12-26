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

Ideas for later, including how Havgold could earn money, are in [IDEAS.md](IDEAS.md).

## Two ways to run Havgold

**Private phone app (the default).** No server, no account. The portfolio is a file on the phone and exchange keys are in the phone's key store. The phone talks straight to the exchanges and price sources. New trades are read when you press sync.

**Your own server.** The same app in the browser, with sign-in. The server keeps each person's portfolio and keys encrypted, and reads the exchanges every ten minutes and the wallets every three hours. The phone app can use it too: Add, then Use my own server.

### Start it with Docker

On a Synology NAS, go straight to [Synology NAS, step by step](#synology-nas-step-by-step).

Needs Docker with Compose, and about 2 GB of memory while building. The repository is private, so `git clone` asks for your GitHub name and an access token.

    git clone https://github.com/ugur93/Havgold.git && cd Havgold
    docker compose up -d --build
    docker compose logs havgold     # shows the code for the first account

Open `http://your-nas:8080`, type the code and make your account. You are then the administrator and can invite others from Account and server, Administration.

- Reach it from outside through a VPN. Do not open the port to the internet.
- The phone app needs https for a server when it is installed as a real app, so put a reverse proxy with a certificate in front, and set `PUBLIC_URL` and `TRUST_PROXY=1` in `docker-compose.yml`. Only set `TRUST_PROXY` when nothing can reach Havgold except through the proxy.
- Back up the `havgold` volume. `secret.key` opens the encrypted data: keep a copy apart from the database. A thief who gets both can read everything.
- Update with `git pull && docker compose up -d --build`.

### Synology NAS, step by step

You need DSM 7.2 or newer and the package Container Manager (earlier called Docker). Building takes about 2 GB of free memory. If your NAS has less, see "Build on a computer" below.

**1. Put the files on the NAS**

1. On a computer, sign in to GitHub, open this repository and choose Code, Download ZIP.
2. Unpack it. You get a folder called `Havgold-main`. Rename it to `havgold`.
3. In DSM, open Package Center and install Container Manager. It makes a shared folder called `docker`.
4. In File Station, upload the `havgold` folder into `docker`. `Dockerfile` and `docker-compose.yml` must lie directly in `docker/havgold`.

**2. Start it**

1. Open Container Manager, Project, Create.
2. Project name: `havgold`. Keep this name for good: the data is stored under it, and a new name starts empty.
3. Path: `/docker/havgold`. Container Manager finds the `docker-compose.yml` there. Choose to use it.
4. Skip the web portal step, then finish. The first build can take a good while.

If port 8080 is taken, change the left number in `ports`, for example `"8090:8080"`, and use that port below.

**3. Make your account**

1. In Container Manager, open Container, `havgold`, Log. Find the line that starts with "First start" and copy the code.
2. In a browser at home, open `http://` + the NAS address + `:8080`, for example `http://192.168.1.20:8080`.
3. Type the code, your email and a password. This first account is the administrator.
4. Go to Add, Connect an exchange, and paste your read-only keys.

If the page does not open, check Control Panel, Security, Firewall on the NAS, and allow the port for your home network only.

**4. Use it away from home**

Use a VPN to your home, for example Synology's VPN Server package or Tailscale. Do not forward the port in your router: this box holds your exchange keys.

**5. https, needed for the phone app**

A browser at home works without this. An installed phone app needs https.

1. You need a name for the NAS, such as `havgold.yourname.synology.me`, that leads to the NAS at home and over the VPN, and a certificate for it under Control Panel, Security, Certificate.
2. Control Panel, Login Portal, Advanced, Reverse Proxy, Create. Source: HTTPS, that name, port 443. Destination: HTTP, `localhost`, port 8080.
3. In Control Panel, Security, Certificate, Settings, choose the certificate for that name.
4. In `docker-compose.yml`, change these lines, then stop the project and build it again:

        ports: ["127.0.0.1:8080:8080"]   # only the NAS itself, so everyone goes through https
        environment:
          SCAN_MINUTES: 10
          PUBLIC_URL: https://havgold.yourname.synology.me
          TRUST_PROXY: "1"

5. In the phone app: Add, Use my own server, and type the name.

**Backup**

The data is in a Docker volume, which a normal copy of the `docker` folder does not include. Turn on SSH (Control Panel, Terminal & SNMP), sign in, and run:

    sudo docker stop havgold
    sudo docker cp havgold:/data ./havgold-data
    sudo docker start havgold

Keep `secret.key` from that folder in another place than the rest, such as a password manager. Without it the data cannot be opened, and with both anyone can open it. Turn SSH off again if you do not use it. Save a backup inside the app also works, but it does not hold your exchange keys.

**Update**

1. Take a backup.
2. If you changed `docker-compose.yml`, keep a copy of your version.
3. Download the new ZIP, replace the files in `docker/havgold`, and put your `docker-compose.yml` back.
4. In Container Manager, Project, `havgold`: Stop, then Build. Your data stays, as long as the project name is the same and you do not delete the volume.

**Build on a computer, for a NAS with little memory**

On a computer with Docker, in the project folder. Use `linux/arm64` instead if your NAS has an ARM processor:

    docker build --platform linux/amd64 -t havgold .
    docker save havgold -o havgold.tar

In Container Manager, Image, import `havgold.tar`. Then delete the line `build: .` from `docker-compose.yml` and go on with step 2.

**If the container stops by itself**, open its log. Some older Synology models have a Linux kernel older than what Node 24 officially supports. If the log points that way, try `node:22-alpine` in both `FROM` lines of the `Dockerfile`.

### Other ways to run it

Without Docker: Node 22.13 or newer, `npm ci && npm run build:web && npm run server`.

### On GitHub Pages

`npm run build:pages` makes a version for `https://ugur93.github.io/Havgold/`, and the `gh-pages` branch holds the built files. There is no server and no sign-in: data stays in the visitor's browser. File import, tax, charts and crypto prices are meant to work there. Share prices, share search and exchange keys do not, and some wallets may not. Anyone with the address can open the empty app, but nobody can see what you put in it.

### What the administrator can do

Invite, turn off and delete accounts, and make new-password links. The panel never shows a portfolio or a key. Whoever controls the machine holds the encryption key, though, so users have to trust that person.

### Add an exchange

Write a function in `src/core/live.js` that returns `{ lines, balances }`, and add a row in `src/core/sources.js`. Phone, server and screens pick it up from there.
