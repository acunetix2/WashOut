# Working on WashOut

Car wash marketplace for Kenya. Release 1 (PRD 17.1).

| Folder | What it is |
| --- | --- |
| `api/` | Node.js and Express API, PostgreSQL migrations, tests |
| `apps/customer/` | Flutter customer app (Android first) |
| `apps/business/` | React portal for car wash businesses |
| `packages/tokens/` | Design tokens. Edit `tokens.json`, then run `npm run tokens` |

## Run it locally

Needs Docker, Node 24 or later, Flutter and an Android emulator.

```sh
npm install
npm run db:up      # PostgreSQL on 5442, Redis on 6389
npm run migrate
npm run seed       # optional sample car washes, development only
npm run api        # http://localhost:4000
```

Copy `api/.env.example` to `api/.env` and set `AUTH_SECRET` first.

```sh
cd apps/customer
flutter run
```

```sh
npm run business   # http://localhost:5174, needs the API running
```

No real SMS is sent. Sign-in codes are printed in the API log.

The app calls `http://10.0.2.2:4000`, which is this computer as seen from the emulator.
Use `--dart-define=API_URL=...` for another server, and `--dart-define=MAP_TILE_URL=...`
to turn on the map view once there is a map provider.

## Test it

```sh
npm run test:api
cd apps/customer && flutter test
npm run business:screens   # from this folder
```

The last one walks the business portal in a real browser (Edge) on a throwaway database and saves pictures in `screenshots/business/`. It books times later the same day, so it stops with a message if run very late in the evening.

## Rules set per car wash

Slot interval, booking window, instant or manual confirmation, cancel cut-off, reschedule cut-off,
opening hours, bays, services and prices are all stored in the database. An empty cut-off means the
car wash has not set one, so customers are asked to call instead.

## Sign-in

Better Auth (`api/src/lib/betterAuth.ts`) owns accounts, sessions, passwords and email codes. The app uses our own `/v1/auth/*` routes, which add rate limits, Kenyan phone rules and single-use refresh tokens.

- Phone: 6-digit code by SMS. Email: code to confirm the address, then a password. Every customer needs a verified phone before booking.
- Recovery: a code to a saved email either signs in (lost number) or sets a new password.
- Fingerprint: opens the session already saved on the phone. The check is done by the phone.
- `SMS_PROVIDER` and `EMAIL_PROVIDER` only support `console` (codes appear in the API log). Real providers are needed before a pilot.
- `BETTER_AUTH_API_KEY` turns on the Better Auth dashboard (`@better-auth/infra`). It sends account and sign-in data to dash.better-auth.com, so it is off until set.

Payment and check-in are Release 2 previews. Show them with `--dart-define=PREVIEW_RELEASE_2=true`.
The M-Pesa logo comes from Wikimedia Commons and is a trademark: get Safaricom's approval before launch.

## Business portal

A business signs up, registers, adds its location, hours, bays, photo, services and prices, then sends them for review. Customers see it only after approval. Until the admin portal exists, WashOut staff review from the command line:

```sh
npm run review -w api                                      # businesses waiting
npm run review -w api -- "Business name" approved
npm run review -w api -- "Business name" info_requested "What to change"
```

| Role | Can do |
| --- | --- |
| Owner | Everything, including sending for review and choosing managers |
| Manager | Setup, services, prices, bookings, reports and the floor team |
| Front desk, supervisor | Bookings, walk-ins and bays |
| Wash bay | Moves washes along. Cannot see customer contacts |

The API enforces these in `api/src/modules/staff.ts`. The portal only hides what a role cannot do.

In production, serve `apps/business/dist` (from `npm run build -w @washout/business`) and send `/v1` and `/media` on the same address to the API, over HTTPS. All other paths return `index.html`. The sign-in cookie depends on the shared address. For Google sign-in set `VITE_GOOGLE_CLIENT_ID` (see `apps/business/.env.example`) and the same ID in the API's `GOOGLE_CLIENT_IDS`.

Pictures go to Cloudflare R2 when the five `R2_` values in `api/.env` are set, otherwise to `api/uploads/`.
