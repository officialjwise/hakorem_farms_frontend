# F13b: the owner's decisions on part one, and testing everything locally against the real API

- **Session:** F13b, on branch `claude/laughing-wright-5gkevn`, from `main` at `18b3ee2` (PR #45, F13 part one).
- **Date:** 2026-12-03
- **Contract:** synced to **2.64.0** (backend `c77fc5d`): additive, `listReportScheduleRecipients` (CR-068). The Owner-only narrowing of API keys and webhooks has still not landed, so the public API's test roles are unchanged.
- **Deployment:** on hold, as the owner asked. Nothing was deployed and no staging or production step was run.
- **Screenshots:** none were taken, opened or committed.
- **Numbers taken:** ADR 0063; CR-069.

## What the owner asked

1. ADR 0061 accepted, plus an "update ready" notice when a new version is cached, and a reload at the next safe moment when the API's minimum supported version is newer than the running one, never during a sale or with an unsynced queue. Built against the contract once the backend adds that field.
2. The shop's script budgets become hard failures: 120 KB listings, 160 KB product page.
3. An "Install this till" button.
4. `docs/LOCAL_TESTING.md` for the owner's Mac, and a command that runs the end-to-end suite against the local real API instead of the mock.

## 1. ADR 0061 accepted, and the API's minimum version (CR-069)

- **ADR 0061 is accepted** with the owner's two additions written into it.
- **The "update ready" notice** was built in part one and is kept: once the new worker has cached the whole build, both shells say "A new version of the console is ready" with "Reload to update", and the till holds the button back while a sale has a line.
- **The reload the API requires waits for its field.** Contract 2.64.0 has no minimum client version (`Health` carries only the API's own `version`), so, as asked, nothing is built for it yet. **CR-069** asks for one required field, `Health.minimumClientContract`, a semantic version.
  - The console's running version is the contract version its client was generated from (`CONTRACT_VERSION`, 2.64.0 today): ordered, already in every build, and the version that says whether it can talk to the API. No new build setting.
  - The rule is in the ADR, ready to build: read `getHealth` at start, hourly and on reconnect; when the minimum is newer, take the waiting worker and reload at a safe moment (the till: no line on the sale and nothing waiting to send; the back office: the next move between screens, never with the driver's run unsent); if the newest build is still too old, say so in words and do not reload again.

## 2. The shop's script budgets fail the run

- **Lighthouse** (`pnpm lighthouse`): `budget.json` now holds a budget per page kind in Lighthouse's own format, `/*` (script 120 KB) and `/p/*` (script 160 KB). The runner writes them as an assertion matrix, a page taking the last budget whose path matches it, and script is an error like the total. Font and stylesheet still warn (A-F0-06).
- **Measured** on the local production build, 3G profile, median of three: `/` and `/c/meat` 116.9 KB of 120, `/p/goat-meat-15-kg-pack` 157.0 KB of 160; all three pass every assertion. The same saved results asserted with the product limit lowered to 150 KB fail ("expected ≤153600, found 160814"), so the error bites.
- **CI** (`pnpm budget:storefront`): `/p/[slug]` is budgeted at 160 kB, counted whole: 156.1 kB today.
- `budgets.test.ts` holds both numbers and the total on every page kind. PERFORMANCE_BUDGET, ADR 0062 and the storefront skill say the same.

## 3. "Install this till"

- **On the till's setup screen** (`/pos/setup`), under the enrolment or the enrolled till, a section "Install this till" with one button that opens the browser's own install prompt. Nothing in the back office.
- **The browser's offer comes once and early**, usually before the setup screen (loaded on demand) exists, so the till document keeps `beforeinstallprompt` from its first line (`pos/install.ts`, called in `pos/main.tsx`) instead of Chrome's banner.
- **Three states, each in words:** offered (the button), installed ("The till is installed on this device. Open it from its icon on the home screen", also when opened from the icon), and not offered, where the words say how to install from Chrome's menu or an iPad's Share button. Declining spends the prompt, so the button goes.
- **The till has its own manifest** (`pos.webmanifest`, linked from `pos.html`): `id` and `start_url` `/pos`, named "HaKorem Farms till". Without it, an installed till would have opened the back office at `/`. The back office keeps its manifest and its "Point of sale" shortcut. The worker caches the new file; DEPLOYMENT section 8 lists it among the files served `no-cache`.

## 4. Testing locally against the real API (ADR 0063)

**How the apps reach the API.** Online, every app calls `/api/v1` on its own host and the reverse proxy sends it on: same-origin, no CORS, each app's cookies on its own host. Locally each app's own server does the same, forwarding `/api` to the API at `http://localhost:3000` (the contract's local server):

- the console's and the portal's Vite servers (`localApiProxy()`, beside the `/mock` rule), keeping the browser's `Host` as Caddy does;
- the shop's `next start`, with a rewrite present only in a build whose API is exactly `http://localhost:3100/api/v1`.

**Addresses:** the console (back office and till) `http://localhost:4173`, the investor portal `http://127.0.0.1:4174`, a host name of its own so its cookies never meet the console's, and the shop `http://localhost:3100` (3000 is the API's). Chromium keeps a `Secure` `__Host-` cookie on both `http://localhost` and `http://127.0.0.1`: checked in this session with a small server, so no certificate is needed in Chrome.

**Commands:**

- `pnpm build:local` builds the three for the local API; `pnpm serve:local` checks the API answers and serves them, printing the addresses.
- `pnpm test:e2e:local` builds, then runs `e2e/local/` against the real API, one browser, no retries, logins from `e2e/.env.local` (git ignores it; `e2e/.env.example` lists every variable). A preflight says in words when the API is down or a login is missing.

**What the local suite does**, data-agnostic so it runs on whatever demo data the backend seeds:

- **Every staff role opens every page of its own menu.** The menu offers only what the role's permissions open, so this is each role's day as the console offers it. Each page must draw its heading, finish loading, show no error or refusal, pass axe and not scroll sideways at 360 px. The one refusal allowed is the dashboard's to roles other than the Owner, which is by design.
- **The till:** a manager sets the browser up as a till (with the step-up code), the cashier opens a shift, rings up the first item that goes onto the sale with a tap, pays cash with the amount the till shows, completes it, and sees it "Sent and recorded".
- **The investor** opens every portal page; **a visitor** adds a product to the basket, a real cart with its `__Host-hk_guest` cookie on the shop's own host, and reaches checkout. Nothing is ordered.

**Why not the mock suite itself.** `pnpm test:e2e` scripts the API's answers (the fake API and Prism's examples) to reach every state of every screen; on real demo data those answers do not exist. The local suite is a separate set of specs written for real data.

**Proved here, and not.** This container has no backend, so **the local suite has not run against the real API.** What was proved:

- **A rehearsal** (`pnpm test:e2e:local:rehearsal`): the same specs against the mock builds and the e2e fake API, as the fake's people. **11 of 11 pass** (4.7 minutes, one browser): the eight staff roles each opened every page of their menu, the till was set up, a shift opened and a cash sale sent, the investor opened every portal page, and a visitor reached checkout. The first two rehearsals found two faults in the specs, not the screens: every role but the Owner lands on the dashboard's refusal (now the one refusal allowed), and a weighed pack goes onto a sale waiting for its weight, which blocks payment (the test now takes it off and tries the next item).
- **The forwarding**, after `pnpm build:local` and `pnpm serve:local`, against a stand-in API on port 3000 that answers `/v1/health` with a `Secure` `__Host-` cookie and logs what reaches it:
  - all three apps' pages load, and `/api/v1/health` called from each page reaches the API as `/v1/health`;
  - the console and the portal keep the browser's `Host` (`localhost:4173`, `127.0.0.1:4174`); the shop's rewrite sends the API's own (`localhost:3000`), which changes nothing for a host-only cookie;
  - on a write, each sends its own `Origin` (`http://localhost:4173`, `http://127.0.0.1:4174`, `http://localhost:3100`), the three the API must allow;
  - Chromium keeps the cookie on each app's host and sends it back on the next call; in one browser profile, the portal's cookie does not reach the console.
- The guide's checklist is for the owner's hands.

**`docs/LOCAL_TESTING.md`** covers: what the Mac needs (Chrome, Node 22, pnpm through corepack, Chromium for the automated run), the three origins the API must allow, the build and serve commands with the settings behind them, one Chrome profile per person played, testing offline with Chrome's own switch (turning off Wi-Fi does not cut a till off from an API on the same Mac), a checklist of each role's main tasks, and the automated run with how to get each authenticator's key into `e2e/.env.local`.

## The report schedule's recipients (CR-068, 2.64.0)

The contract answered CR-068, so the schedule form now asks the API who may receive the chosen report at the chosen branch (`listReportScheduleRecipients`), for everyone who may schedule, instead of `listUsers`. The Accountant, who cannot read staff accounts, can now send a schedule to colleagues. Before a report is chosen the words say to choose one first; who is already on a schedule stays offered.

## Moved from the mock to the real API

- Report schedule recipients: `listReportScheduleRecipients` (CR-068).

## Contract requests added or changed

- **Added CR-069** (high): `Health.minimumClientContract`, the oldest contract version a browser client may run against the API.
- CR-068 answered in 2.64.0 and built.

## Decisions recorded

- **ADR 0061 accepted** (the owner), with the update notice and the reload rule added.
- **ADR 0062 amended:** script fails the run, per page kind.
- **ADR 0063 (accepted, the owner's brief):** local testing reaches the real API through each app's own address, as production does.

## Proved by

- `budgets.test.ts`: the two script budgets and the total on every page kind (+2 tests, one replaced).
- `pos/install.test.ts`: the offer kept, installed, declined, standalone, `appinstalled`, no offer (6 tests).
- `install-till.spec.ts`: the button with a browser offer, and the words without one (2 tests); `pwa.spec.ts`: the till's own manifest (+1); `service-worker.spec.ts`: the worker caches it.
- `report-schedules.spec.ts`: recipients from `listReportScheduleRecipients` for the chosen report, and the Accountant scheduling for a colleague with no `listUsers` call (+1, the others changed).
- `mock.integration.test.ts`: the mock covers 670 operations (2.64.0).
- The local suite: 11 specs in `e2e/local/`, rehearsed 11 of 11 against the mock; not yet run against the real API.

## Gates, each run on its own

| Gate                            | Result                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm format:check`             | pass                                                                                        |
| `pnpm lint`                     | pass                                                                                        |
| `pnpm typecheck`                | pass                                                                                        |
| `pnpm tokens:check`             | pass                                                                                        |
| `pnpm fonts:check`              | pass                                                                                        |
| `pnpm icons:check`              | pass (the till's manifest included)                                                         |
| `pnpm sync-contract:check`      | pass (2.64.0)                                                                               |
| `pnpm test:unit`                | 1,495 pass (ui 902, console 451, storefront 69, data 34, api-client 33, i18n 6)             |
| `pnpm test:integration`         | 325 pass (console 298, data 27); the mock's operation count moved to 670 for 2.64.0         |
| `pnpm test:a11y`                | 322 pass                                                                                    |
| `pnpm test:e2e`                 | 494 pass (16.0 minutes)                                                                     |
| `pnpm budget:console`           | pass: the till 240.9 of 250 kB, the back office 290.5 of 300 kB, the portal 208.9 of 250 kB |
| `pnpm budget:storefront`        | pass: listings 116.2 of 120 kB, the product page 156.1 of 160 kB                            |
| `pnpm test:e2e:local:rehearsal` | 11 pass (4.7 minutes)                                                                       |
| `pnpm test:e2e:local`           | not run: no backend in this container; the owner's first run                                |

## For the owner

Each item has my recommendation.

1. **The backend's local guide must allow three origins**: `http://localhost:4173`, `http://127.0.0.1:4174` and `http://localhost:3100`, and keep the API on `http://localhost:3000`. Please relay this to the backend session; LOCAL_TESTING section 2 says the same.
2. **CR-069 for the backend**, the API's oldest supported client. I recommend the backend adds it before the first deployment: once tills are installed, it is the only way to move a till open all day onto a version the API needs.
3. **The dashboard tells every role but the Owner "The dashboard is for the owner"**, and it is the first page every staff member sees after signing in. The local suite allows it, as it is by design, but a cashier or a storekeeper starts every day on a refusal. I recommend a later, small change: send each role to the first page of its own menu after sign-in (the Storekeeper to Stock on hand, the Driver to today's run). Your word first, since it changes what every role sees.
4. **The first local run is yours.** I could not run the local suite against the real API here. When the backend's guide is ready: fill `e2e/.env.local`, run `pnpm test:e2e:local`, and send me the output; any failure names its page and what it showed.

## Opening message for the next session

> F13 part two. Read CLAUDE.md, SHARED_BRIEF, your section of BUILD_PROMPT, the F13b report and LOCAL_TESTING. Run `pnpm sync-contract:github`.
>
> 1. **The owner's local run first.** If the owner sends the output of `pnpm test:e2e:local` or notes from the LOCAL_TESTING checklist, fix what they found before anything else, each fix with a test in the mock suite as well.
> 2. **CR-069**, if the contract has `Health.minimumClientContract`: build the reload ADR 0061 describes. Read `getHealth` at start, hourly and on reconnect; when the minimum is newer than `CONTRACT_VERSION`, take the waiting worker and reload at a safe moment (the till: no line on the sale and nothing waiting to send; the back office: the next move between screens, never with a driver's run unsent); if the newest build is still too old, say so in words and stop reloading. A spec for each: during a sale, with a queue, and the too-old case.
> 3. **Staging, only once the owner says the deployment is back on:** `test:e2e:staging` (the local specs pointed at staging by a second config), `lighthouse` against staging, and the deployment checklist. Not before.
>
> No screenshots unless the owner asks for a new set. Merge on green.
