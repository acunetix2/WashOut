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
npm run db:up      # PostgreSQL on 5442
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

By default no real SMS is sent and sign-in codes are printed in the API log.

The app calls the live API, `https://api.aventorgo.xyz`, so sign-in codes are real SMS and bookings are real.
For the API on this computer, run it with `--dart-define=API_URL=http://10.0.2.2:4000` (the emulator's name for this computer). Use `--dart-define=MAP_TILE_URL=...`
to turn on the map view once there is a map provider.

## Test it

```sh
npm run test:api
cd apps/customer && flutter test
npm run business:screens   # from this folder
npm run admin:screens
```

The last two walk the car wash portal and the WashOut team's pages in a real browser (Edge), each on a throwaway database, and save pictures in `screenshots/business/` and `screenshots/admin/`. They can run at the same time. The first one books times later the same day, so it stops with a message if run very late in the evening.

## Rules set per car wash

Slot interval, booking window, instant or manual confirmation, cancel cut-off, reschedule cut-off,
opening hours, bays, services and prices are all stored in the database. An empty cut-off means the
car wash has not set one, so customers are asked to call instead.

## Sign-in

Better Auth (`api/src/lib/betterAuth.ts`) owns accounts, sessions, passwords and email codes. The app uses our own `/v1/auth/*` routes, which add rate limits, Kenyan phone rules and single-use refresh tokens.

- Phone: 6-digit code by SMS. Email: code to confirm the address, then a password. Every customer needs a verified phone before booking.
- Recovery: a code to a saved email either signs in (lost number) or sets a new password.
- Fingerprint: opens the session already saved on the phone. The check is done by the phone.
- `SMS_PROVIDER=console` prints texts in the API log. `mobilesasa` sends real, paid SMS through Mobile Sasa (`api/src/lib/sms.ts`) and needs `MOBILESASA_API_TOKEN` and an approved `MOBILESASA_SENDER_ID`. It covers sign-in codes, booking updates, team invites and review results. Refusals, such as no balance, are in the API log.
- `EMAIL_PROVIDER=console` prints emails in the API log. `resend` sends real email through Resend (`api/src/lib/email.ts`) and needs `RESEND_API_KEY` and `EMAIL_FROM`, on a domain verified in Resend. Production does not start with either provider set to `console`.
- `BETTER_AUTH_API_KEY` turns on the Better Auth dashboard (`@better-auth/infra`). It sends account and sign-in data to dash.better-auth.com, so it is off until set.

The wallet and vehicle check-in are Release 2. Show them with `--dart-define=PREVIEW_RELEASE_2=true`. Wallet payments are practice only: they stay in the phone's memory (`lib/data/wallet.dart`), take no money and are gone when the app closes.

Real payments go through Paystack (`api/src/lib/paystack.ts`, `api/src/modules/payments.ts`). Set `PAYSTACK_SECRET_KEY` in `api/.env`, set the webhook address in Paystack to `<API address>/v1/payments/webhook`, then turn on "Customers can pay in the app" in the admin portal under Controls. The Wallet tab then appears in normal builds. In test mode M-Pesa only accepts 0710 000 000. With an `sk_test_` key no money moves and the app says so. Cancelling a paid booking refunds it automatically.
The M-Pesa logo comes from Wikimedia Commons and is a trademark: get Safaricom's approval before launch.

## Business portal

A business signs up, registers, adds its location, hours, bays, photo, services and prices, then sends them for review. Customers see it only after approval. WashOut admins review them at `/admin` in the portal. Each decision is sent to the business by SMS and kept in its history.

The first admin is chosen from the command line. They must already have an account with that phone number:

```sh
npm run admin -w api                                       # who the admins are
npm run admin -w api -- 0712345678                         # make this person an admin
npm run admin -w api -- 0712345678 --remove
npm run admin -w api -- 0712345678 --live                  # the same, on the live site
```

Reviews also work without a browser:

```sh
npm run review -w api                                      # businesses waiting
npm run review -w api -- "Business name" approved
npm run review -w api -- "Business name" info_requested "What to change"
npm run review -w api -- --live                            # the same, on the live site
```

### Admin pages

`/admin` has an overview, businesses, bookings, customers, controls, system status, the WashOut team and the audit log. An admin adds other people under WashOut team.

| WashOut role | Can do |
| --- | --- |
| Admin | Everything, including approvals, controls and the team |
| Finance | See businesses, bookings and the audit log |
| Support | Help customers, cancel bookings, suspend accounts, see system status |

`api/src/lib/adminAccess.ts` holds this list and the API checks it on every call. Suspending, cancelling and changing controls need a reason or are logged with the old and new value.

- Controls (`api/src/lib/settings.ts`) are kept in the `settings` table and read again every 15 seconds. Maintenance mode closes everything except sign-in, accounts and `/admin`.
- System status (`api/src/lib/health.ts`) shows the last real SMS, email and photo call, not a test message. Failed requests are recorded without personal details. The bars come from hourly counts in `service_stats`, saved a few seconds after each call and kept for 100 days.

### Car wash roles

| Role | Can do |
| --- | --- |
| Owner | Everything, including sending for review and choosing managers |
| Manager | Setup, services, prices, bookings, reports and the floor team |
| Front desk, supervisor | Bookings, walk-ins and bays |
| Wash bay | Moves washes along. Cannot see customer contacts |

Under Your account, people verify an email, change their phone number, set a password, sign out other devices and delete the account. Deleting (`api/src/lib/deleteAccount.ts`) needs a fresh SMS code and no open bookings. It erases personal details, keeps booking records without the customer's name or number, and closes any business the person owns.

The API enforces the roles in `api/src/modules/staff.ts`. The portal only hides what a role cannot do.

In production, a Cloudflare Worker (`apps/business/worker`, `wrangler.jsonc`) serves the built portal and passes `/v1` to the API, because the sign-in cookie depends on one shared address. Publish with `npm run deploy -w @washout/business`. Its `PROXY_SECRET` must match the API's: the Worker uses it to pass on each person's real address for the sign-in limits. For Google sign-in set `VITE_GOOGLE_CLIENT_ID` (see `apps/business/.env.example`) and the same ID in the API's `GOOGLE_CLIENT_IDS`.

Pictures go to Cloudflare R2 when the five `R2_` values in `api/.env` are set, otherwise to `api/uploads/`.

## Hosting the API on Neon

`neon.ts` describes the API as a Neon Function in the same project and region as the live database. `api/src/function.ts` is its entry; `api/src/lib/fetchHandler.ts` lets the Express app run there unchanged.

- `neon deploy --project-id frosty-salad-82858246 --branch production --env api/.env --no-env-pull` publishes to the live project. It reads the values listed in `neon.ts` from that file and stops if one is missing. Without `--no-env-pull` it also writes to local env files.
- `NEON_DATABASE_URL` must be the pooled address of the `washout` database. Neon's own `DATABASE_URL` points to `neondb`, which is empty.
- Deploying does not run migrations. Run them first, using the address without `-pooler`, because the script holds a lock.
- `TRUST_PROXY` is 1: Neon adds the caller's real address last. Check it again after adding a custom domain or proxy: if it is wrong, all customers share the per-address limits, or callers can fake their address.
- `TEST_FETCH=1 npm run test:api` runs the API tests through the same adapter the function uses.
