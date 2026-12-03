# F13c: every role starts on its own first page

- **Session:** F13c, on branch `claude/adoring-hopper-tgfzam`, from `main` at `13ca022` (PR #46, F13b).
- **Date:** 2026-12-03
- **Contract:** 2.64.0, unchanged (`pnpm sync-contract:github` found nothing new).
- **Deployment:** still on hold. Nothing was deployed.
- **Screenshots:** none were taken, opened or committed.
- **Numbers taken:** ADR 0064.

## What the owner asked

The owner's decision on F13b's recommendation 3: after sign-in, every role lands on its own first useful page, never on "The dashboard is for the owner". The Cashier lands on the till's sale screen, the Driver on today's run, every other role on the first page of its own menu, and the Owner keeps the dashboard. Proved per role in the local suite and the mock e2e suite.

## What was built (ADR 0064)

- **One rule, from permissions, not role names.** `/` is now `StartPage`: the dashboard for a person whose menu starts with it, otherwise a replacing redirect to the first page of their own menu. Sign-in, the sidebar's name, "Go to the start page" and the not-found page all lead to `/`, so a person never meets the refusal later in the day either. A `next` the person was going to still wins.
- **The dashboard is offered only to the Owner.** Its menu item now needs `rpt.dashboard.owner`. Everyone else's breadcrumbs start at the page's own section instead of a "Dashboard" crumb that would lead somewhere else. The dashboard keeps its own permission-denied state as one of its four states; nothing leads a person without the permission to it any more.
- **The menu as data.** `routing/menu.ts` holds each destination's key, path and permission in sidebar order, with no icons; `nav.ts` adds the icons. A test keeps the two one list.
- **The till's "Back office" button** goes to the first back office page of the person's menu, not to `/`, which for a Cashier is the till itself and would come straight back. This is why the till reads the menu, and why the menu has no icons: the till grew 0.8 kB (241.7 of 250 kB).

### Where each role lands, with the fake API's roles

| Role        | Lands on                | Why                                     |
| ----------- | ----------------------- | --------------------------------------- |
| Owner       | `/`, the dashboard      | The owner's decision                    |
| Cashier     | `/pos`, the till's sale | The till is the first item they hold    |
| Driver      | `/driver`, today's run  | Today's run is the first item they hold |
| Manager     | `/approvals`            | First page of their menu                |
| Accountant  | `/approvals`            | First page of their menu                |
| Sales       | `/orders`               | First page of their menu                |
| Storekeeper | `/fulfilments`, Picking | First page of their menu                |
| Farm hand   | `/labels`               | First page of their menu                |

The real seed's roles may hold different permissions; the local suite checks each role lands on the first page of the menu the real API gives it.

## Proved by

- `routing/menu.test.ts` (new, 12 tests): each role's start, the dashboard offered only to its holder, Settings as the last resort, the till's way back, and the sidebar and the menu as one list.
- `app/StartPage.test.tsx` (new, 7 tests): signing in on the sign-in screen with no `next` as the Owner (the dashboard), the Cashier (handed to the till's document at `/pos`), the Driver (`/driver`) and the Storekeeper (`/fulfilments`); a `next` still wins; `/` later in the day; the breadcrumbs with and without the dashboard.
- Changed: the guard, sign-in screen and dashboard integration tests that expected a non-owner on the dashboard now expect their own first page.
- **The mock e2e suite:** `start-page.spec.ts` (new, 9 tests): each of the eight roles signs in with no `next` and lands on its page by heading and address, with no refusal, axe clean and no sideways scroll at 360 px; and `/` later in the day leads Sales back to Orders with no Dashboard in the menu. `entries.spec.ts` proves the till's "Back office" takes the Cashier to Orders and Back returns to the till. Eleven other spec files that signed a Cashier or a Manager in and waited for the dashboard now sign in where the test happens.
- **The local suite:** `e2e/local/back-office.spec.ts` now signs each role in with no `next`, checks the Owner lands on `/`, the Cashier on `/pos` and the Driver on `/driver`, checks every role lands on the first page of the menu the real API gives it, and that no role but the Owner is offered the dashboard. The allowance for the dashboard's refusal is gone: any refusal on any page now fails.

## Decisions recorded

- **ADR 0064 (accepted, the owner's decision):** every role starts on the first page of its own menu.

## Gates, each run on its own

| Gate                            | Result                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm format:check`             | pass                                                                                        |
| `pnpm lint`                     | pass                                                                                        |
| `pnpm typecheck`                | pass                                                                                        |
| `pnpm tokens:check`             | pass                                                                                        |
| `pnpm fonts:check`              | pass                                                                                        |
| `pnpm icons:check`              | pass                                                                                        |
| `pnpm sync-contract:check`      | pass (2.64.0)                                                                               |
| `pnpm test:unit`                | 1,514 pass (ui 902, console 470, storefront 69, data 34, api-client 33, i18n 6)             |
| `pnpm test:integration`         | 325 pass (console 298, storefront 27)                                                       |
| `pnpm test:a11y`                | 322 pass                                                                                    |
| `pnpm test:e2e`                 | 501 pass (15.8 minutes)                                                                     |
| `pnpm budget:console`           | pass: the till 241.7 of 250 kB, the back office 290.7 of 300 kB, the portal 208.9 of 250 kB |
| `pnpm budget:storefront`        | pass: listings 116.2 of 120 kB, the product page 156.1 of 160 kB                            |
| `pnpm test:e2e:local:rehearsal` | 11 pass (4.5 minutes): each of the eight roles landed on its own first page                 |
| `pnpm test:e2e:local`           | not run: no backend in this container; the owner's run                                      |

## For the owner

Each item has my recommendation.

1. **The Farm hand starts on Labels.** That is the first page of their menu, because the Stock group, which holds Labels, comes before Livestock. A farm hand's day is weights and health, so I recommend moving Labels into the Catalogue group beside Products (labels are printed from products). The Farm hand would then start on Weights, and nobody else's start changes. Your word first, since it moves a menu item every role sees.
2. **The Storekeeper starts on Picking, not Stock on hand.** Picking comes first in their menu (Selling before Stock). I recommend keeping it: picking is the work that waits on a storekeeper each morning.
3. **The Manager and the Accountant start on Approvals.** I recommend keeping it: what waits on them is the first thing they should see.
4. **The first local run is still yours** (F13b item 4): `pnpm test:e2e:local` now also proves each role's landing on the real seed.

## Opening message for the next session

> F13 part two. Read CLAUDE.md, SHARED_BRIEF, your section of BUILD_PROMPT, the F13c report and LOCAL_TESTING. Run `pnpm sync-contract:github`.
>
> 1. **The owner's local run first.** If the owner sends the output of `pnpm test:e2e:local` or notes from the LOCAL_TESTING checklist, fix what they found before anything else, each fix with a test in the mock suite as well. If the owner answered F13c's item 1 (Labels into Catalogue), make that move and update `menu.test.ts` and `start-page.spec.ts`.
> 2. **CR-069**, if the contract has `Health.minimumClientContract`: build the reload ADR 0061 describes. Read `getHealth` at start, hourly and on reconnect; when the minimum is newer than `CONTRACT_VERSION`, take the waiting worker and reload at a safe moment (the till: no line on the sale and nothing waiting to send; the back office: the next move between screens, never with a driver's run unsent); if the newest build is still too old, say so in words and stop reloading. A spec for each: during a sale, with a queue, and the too-old case.
> 3. **Staging, only once the owner says the deployment is back on:** `test:e2e:staging` (the local specs pointed at staging by a second config), `lighthouse` against staging, and the deployment checklist. Not before.
>
> No screenshots unless the owner asks for a new set. Merge on green.
