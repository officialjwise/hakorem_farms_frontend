# F13, part one: measured on local production builds, the worker, the keyboard pass and the screenshots

- **Session:** F13, on branch `claude/affectionate-maxwell-pscow6`, from `main` at `4d28353` (PR #44, F10s).
- **Date:** 2026-12-02 to 2026-12-03.
- **Contract:** still 2.63.0 (backend `8644bcf`). The backend's `main` had nothing newer when this session synced, so the Owner-only narrowing of API keys and webhooks has not landed and the public API's test roles are unchanged (below).
- **Scope, the owner's four decisions:**
  1. Before measuring: the shop's `/checkout/return` with the order named on a card 503 (CR-065), and report schedules.
  2. Everything in F13 that runs against local production builds: Lighthouse on simulated 3G, axe on every route, the keyboard pass and an accessibility-tree check on checkout and the till's sale, the service worker per route class, and the fifty-sale offline test. Fix what fails.
  3. One full set of screenshots at 360 and 1280 px on the final build.
  4. Stop before staging and production. Part two runs once the backend's B13 has staging up.
- **Screenshots:** taken once, as the owner asked: `docs/screenshots/F13/`, described below. None were opened to review them.

## 1. Before measuring: the card return and report schedules

**The card return (CR-065).** Paystack sends the customer back to the shop's fixed `/checkout/return` (2.53.0). The order's number and tracking token are kept in the tab's session storage for the visit, and the page reads the order with `trackOrder`: paid, still waiting (with "Check again"), or cancelled, each in words. A card 503 with the order placed now names the order from the error's details (`ORDER_NO`, `TRACKING_TOKEN`), also after a reload. The tracking SMS link's page, `/track/<token>`, did not exist; it is built on the same view, read on the server, `noindex`, no referrer, inside the receipt page's 120 kB budget.

**Report schedules (2.56.0).** `/reports/schedules`, in the Reports menu: the list, a new schedule, pausing and changing. A schedule reads in words ("every day at 06:30", "every Saturday", "day 1 of each month"); the form asks how often, which day and what time and writes the API's cron. Only reports the person may export themself are offered, never a bulk export. Pausing and changing send the version read, and every broken rule of `REPORT_SCHEDULE_INVALID` is said on the form. Someone without `iam.user.read` (the Accountant) can send a schedule only to themself; CR-068 asks for a recipients listing.

## 2. The service worker per route class (ADR 0061, proposed)

`public/sw.js` installed and cached nothing; a till reloaded offline showed the browser's own error page. The worker is now a template in the repository (`apps/console/sw/worker.js`), filled in at build by a small Vite plugin with the build's file list and a version hashed from every file. No new dependency.

| Route class                                          | Strategy                                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A page (a navigation)                                | The network within 4 seconds and below 500; otherwise the cached document, `pos.html` for `/pos` and `/pos/...`, `index.html` else.   |
| A file the build made (scripts, styles, font, icons) | Cached at install, all or nothing, served from the cache. Every on-demand till and back-office chunk is in the list (ADR 0031, 0032). |
| The API, any other origin, anything not GET          | Not touched. A sale, a stock figure or a session never comes from a cache.                                                            |

**An update waits for the person.** The new worker installs beside the old one. The shells say "A new version of the console is ready" with "Reload to update"; on the till, while the cart has a line, the button is not offered and the words say to finish or hold the sale first. A till open all day checks for a new version every hour. DEPLOYMENT.md section 8 now gives the cache headers: the worker and the two documents revalidated, the hashed files cached for a year.

**A till reloaded with no network now starts, locked.** The till keeps a copy of the session the server last sent (who is signed in, permissions, the CSRF token; never a password, PIN or cookie). When the sign-in check cannot reach the server, the till offers that copy only if it is enrolled, a shift is open, the copy is the shift cashier's, the session's own end date has not passed and that cashier's PIN check is set and not locked out. It locks first, so the cashier's PIN opens it. The copy is forgotten at sign-out and on expiry. The back office still needs the server to start, and now says so on its own page. This is a new rule, so ADR 0061 is proposed and waits for your word (below).

**A stock conflict now shows in the till's header.** After a sync, a sale the server applied with an exception (`NEGATIVE_STOCK`, `SERIAL_CONFLICT`) or refused was listed on the queue screen, while the header said "All sent" in green. The header now says "1 record needs a manager" until a manager deals with it.

## 3. The fifty-sale offline test

`pos-offline.spec.ts`: the till goes offline, fifty cash sales are made, the network comes back. Exactly fifty reach the server, each once, with no duplicate. The fake server records sale 17 below zero stock; the conflict is named in the header and on the queue in the server's words, with axe on both. The service worker spec adds a till that starts offline, locked, takes a sale on the cashier's PIN, and sends it once on reconnect, and a till whose cashier signed out that does not start.

## 4. Lighthouse on simulated 3G (ADR 0062)

`pnpm lighthouse` runs Lighthouse CI 0.16.1 against the shop's production build on the mock: 300 ms round trip, 700 Kbps, 4x CPU, 360 px, three runs per page, the median asserted. `budget.json` stays the one place the numbers live; the runner turns them into assertions. The brief's numbers fail the run (largest paint over 2.5 s, a page over 300 KB, accessibility under 100); the per-kind sizes are F0's provisional guesses and warn.

| Page                      | Largest paint | Script   | Page, without photographs | Accessibility | Performance |
| ------------------------- | ------------- | -------- | ------------------------- | ------------- | ----------- |
| `/`                       | 1,596 ms      | 116.9 KB | 173.7 KB                  | 100           | 0.99        |
| `/c/meat`                 | 1,592 ms      | 116.9 KB | 169.6 KB                  | 100           | 0.98        |
| `/p/goat-meat-15-kg-pack` | 1,522 ms      | 157.0 KB | 198.4 KB                  | 100           | 0.98        |

What the first run found, all fixed by cutting payload:

- **Each listing card asked for the 640 px photograph** where the 320 px one fills it. Ten cards were about 319 KB, the page about 500 KB. The grid's `sizes` now gives each column's real width; with ten thumbs the listing is about 262 KB. A spec asserts a phone at twice the density asks only for thumbs.
- **The hidden error boundary was in every page's first load, and not counted.** It brought tailwind-merge with it: script was 128.7 KB. It now draws the same markup in plain classes (a test holds it equal to `ErrorState`), and `pnpm budget:storefront` counts it.
- **Accessibility was 98 on the listing** (heading order). The results carry a level-two heading for screen readers.

The photographs come from `media.hakoremfarms.com`, which a local run cannot reach, so their bytes are the API's declared sizes until staging measures them.

## 5. axe on every route

Every route the documents declare, in both themes, at 360 px, with no sideways scroll. The lists live in `e2e/support/consoleRoutes.ts` and `e2e/support/shopRoutes.ts`, and unit tests read the route trees and fail if a route is added, removed or renamed without them, so the sweep cannot miss one.

- **Back office:** 124 routes: 118 as the Owner, and the six before sign-in.
- **Till:** 12 routes, on a device that is not a till and on one with a shift open.
- **Investor portal:** 11 routes, before and after sign-in.
- **Shop:** all 10 pages, plus a page that does not exist.

All clean. Contrast is part of axe's check in both themes, beside the contrast-pair unit tests.

## 6. The keyboard pass and the accessibility tree

Two specs drive a primary flow with the keyboard alone. `tabTo` presses Tab until a control has the focus and fails at any stop where the focus cannot be seen. `expectEveryControlNamed` reads the whole tree Chromium gives a screen reader and fails on any control a person operates that has no name. `expectAnnounced` checks a message sits in a live region.

- **Checkout** (`keyboard-checkout.spec.ts`): product page, add to basket (announced), the basket drawer, checkout, the five address fields, the delivery check (announced), a slot chosen with the arrow keys and Space, the total, and payment, to the placed order. Clean, and axe on the review.
- **The till's sale** (`keyboard-sale.spec.ts`): search, add (announced), take payment, cash, review, complete, next sale. It found one real bug: **"Next sale" left the focus on the page body**, because its button leaves with the done screen, so a keyboard or a screen reader lost its place. The focus now goes to the "Find an item" heading, and the next Tab is the search. The heading rather than the search, so a touch till does not open its on-screen keyboard over the tiles.

The owner's manual pass with TalkBack on a real phone is part two, on staging.

## 7. The screenshot set

`pnpm screenshots` builds all three apps and takes every route of each, from the same lists the axe sweep uses, at 360 and 1280 px: 302 files in `docs/screenshots/F13/`.

- `back-office/` (248): every back-office route as the Owner, light theme, and the six sign-in pages.
- `till/` (12): every till route with a shift open, dark theme, as the till is used.
- `portal/` (22): the investor portal, before and after sign-in, light theme.
- `shop/` (20): every shop page with a basket remembered, the phone view at twice the density.

The earlier phases' folders are their own record and were not taken again; `pnpm screenshots` now takes only F13's set. The screens are the mock's data through the e2e fake API, so names and amounts are the contract's examples. A detail route opens the contract's example record whatever its id.

## Proved by

**e2e**, 490 tests (F10s: 431), at 360 px, axe-clean, no sideways scroll. New and changed:

- `service-worker.spec.ts`, 4 tests: the cache list, the API untouched, both documents offline, the till's locked offline start through a sale sent once, and a signed-out till that does not start. `pwa.spec.ts` now runs with the worker allowed; every other spec blocks it.
- `pos-offline.spec.ts`: the fifty sales with a stock conflict on sale 17, named in the header and on the queue.
- `axe-every-route.spec.ts` (console, 30 tests), `investor/axe-every-route.spec.ts` (2), and the shop's sweep over every page in `storefront.spec.ts`.
- `keyboard-checkout.spec.ts` and `keyboard-sale.spec.ts`, with `support/keyboard.ts`.
- `checkout-card.spec.ts` and the tracking page (CR-065); `report-schedules.spec.ts`.
- A phone at twice the density asks only for the listing's thumbs (`storefront.spec.ts`).
- The F13 screenshot specs, tagged `@screenshots` and left out of `pnpm test:e2e`.

**Unit:** console 445 (F10s 426): the worker's update flow (`update.test.ts`), the till's kept session (`till.pin.test.ts`), the device session in `AuthProvider.test.tsx`, the route lists held to the route trees (`routeSweep.test.ts`); storefront 69 (F10s 57): the page list held to the app folder (`routes.test.ts`), `PlainErrorState` equal to `ErrorState`.

**Integration** (the real Prism): console 298 (F10s 294), storefront 27 (F10s 25).

**Three fixes the e2e runs found, after the keyboard and screenshot work:**

- **A browser that blocks service workers logged an error on every page.** `register()` can answer with no registration where workers are blocked (a privacy setting, or Playwright's block), and the update watcher read from it. It now watches nothing and logs nothing. `wrong-role.spec.ts`, which fails on any console error, caught it (20 tests).
- **The till sweep sometimes aborted the till's own page load** (2 of 6 runs): sign-in hands over to `pos.html` with a full load, and the sweep visited `/pos` before it finished. It now waits for the till to draw: 10 of 10.
- **The card return's waiting state scrolled sideways on CI** (3 px, `checkout-card.spec.ts`, the wider-text check). CI's fonts are wider than this machine's, so it passed here. The "Check my payment again" button sat in the notice's action slot, and a button label does not wrap, so the slot's padding and icon column pushed the column past 360 px. The button now sits under the notice, and has room here even at 0.15em, where it overflowed by 7 px before.

## Moved from the mock to the real API

- The card return: `trackOrder` on `/checkout/return` and `/track/<token>`; the 503's `ORDER_NO` and `TRACKING_TOKEN` details.
- Report schedules: `listReportSchedules`, `createReportSchedule`, `updateReportSchedule`.

## Contract requests added or changed

- **Added CR-068** (low priority): a listing of who a scheduled report may be sent to, under `rpt.schedule.manage`, for someone who cannot read staff accounts.
- CR-065 is built.

## Decisions recorded

- **ADR 0061 (proposed):** the console's worker caches each build whole and never the API; an update waits for the person; a till reloaded with no network starts locked on the shift cashier's PIN. Supersedes ADR 0013's worker; revisits ADR 0026's note.
- **ADR 0062 (accepted):** Lighthouse CI runs the shop locally, with `budget.json` turned into assertions; the brief's numbers fail the run and the provisional per-kind sizes warn.

## Gates, each run on its own

| Check                                        | Exit | Count                                                                                                                      |
| -------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------- |
| `format:check`, `lint`, `typecheck`          | 0    |                                                                                                                            |
| `sync-contract:check`                        | 0    | backend `8644bcf`, 2.63.0                                                                                                  |
| `tokens:check`, `fonts:check`, `icons:check` | 0    |                                                                                                                            |
| `test:unit`                                  | 0    | console 445 (F10s 426), ui 901, storefront 69 (F10s 57), data 34, api-client 33, i18n 6                                    |
| `test:integration`                           | 0    | console 298 (F10s 294), storefront 27 (F10s 25)                                                                            |
| `test:e2e`, full run                         | 0    | 490 of 490 in 14.5 minutes, none flaky. An earlier run had 22 failures from two causes, and CI one more, all fixed (above) |
| `budget:console`                             | 0    | till 240.6 of 250 kB (F10s 239.5); back office 290.5 of 300 kB (F10s 288.2); investor 208.9 of 250 kB                      |
| `budget:storefront`                          | 0    | listings 116.2 of 120 kB, now counting the error boundary; `/r` and `/track` 115.7; `/q` 159.6, `/quote` 165.9 of 170      |
| `test:a11y`                                  | 0    | 322 stories, 65 files                                                                                                      |
| `lighthouse`                                 | 0    | three pages, the table in section 4                                                                                        |
| `screenshots`                                | 0    | 24 tests, 302 files                                                                                                        |

## For the owner

Each item has my recommendation.

1. **ADR 0061, the till's offline start.** A till reloaded with no network now starts, locked, from a copy of the cashier's session kept on the device, and opens only on that cashier's PIN, five wrong tries at most. Without it, the morning the router is down the till cannot start at all. I recommend accepting it.
2. **The product page's script, 157 KB, is over the provisional 120 KB.** Your limits cover the listing, quote, receipt and tracking pages, and the product page passes the brief's paint and size numbers easily (1.5 s, 198 KB). The extra is the basket's data layer and the add-to-basket button. I recommend setting the per-kind sizes now: script 120 KB for listings and 160 KB for the product page, as errors, so neither can grow unseen. Cutting tailwind-merge out of the shop's client code would save about 10 kB more, but it changes how every component builds its classes; I recommend leaving that until after launch.
3. **The install prompt is not built.** Chrome offers its own install on the console, and a custom prompt would be a new pattern. A manager installs the till once, when setting it up. I recommend a single "Install this till" button on the till's setup screen in part two, using the browser's own prompt, and nothing in the back office.
4. **The public API's test roles are unchanged.** The narrowing of keys and webhooks to the Owner has not reached the contract (still 2.63.0). When it lands, part two syncs it and changes the specs' Manager to the Owner.
5. **The screenshots are ready for your review** in `docs/screenshots/F13/`, before deployment.

## Opening message for F13 part two

```text
Read CLAUDE.md, docs/SHARED_BRIEF.md, docs/BUILD_PROMPT.md (F13) and
docs/sessions/F13-measured-on-local-builds-worker-keyboard-screenshots.md.

Staging is up from the backend's B13. Part two is everything F13 needs staging or production for.

1. pnpm sync-contract:github (main) and read .contract-upstream/CONTRACT_CHANGELOG.md after 2.63.0.
   If API key and webhook management is now the Owner's alone, change the public API specs' role from
   the Manager to the Owner.
2. Apply the owner's answers to part one's "For the owner" (ADR 0061, the per-kind script sizes, the
   till's install button).
3. pnpm test:e2e:staging: every acceptance scenario in SHARED_BRIEF with a user interface, against
   staging.
4. pnpm lighthouse --base https://<staging shop>: the same pages on simulated 3G, now with the real
   photographs from media.hakoremfarms.com. A listing must stay under 300 KB.
5. The deploy, built in CI and shipped to the VPS as SHARED_BRIEF's deployment section says, with every
   rule in docs/DEPLOYMENT.md: pos.html for /pos and /pos/... (ADR 0030), the worker precaching the
   till's chunks (ADR 0031), section 8's cache headers (the worker and the documents revalidated), and
   INVESTOR_PORTAL_HOST for the portal's own address.
6. The smoke suite: the shop loads, the catalogue renders, sign-in works, and the till's shell boots with
   the network off.
7. The owner's manual pass with TalkBack on a cheap Android phone, on checkout and the till's sale.

Budgets at the end of part one: till 240.6 of 250 kB, back office 290.5 of 300 kB, investor portal 208.9 of 250 kB, listing pages 116.2 of 120 kB.
```
