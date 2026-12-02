# F10s: contract 2.63.0, the reports, the public API, the investor's code and the waiting approval

- **Session:** F10 continued, on branch `claude/compassionate-bell-lntn32`, from `main` at `531d99d` (CR-067's request, PR #43).
- **Date:** 2026-12-02.
- **Numbers taken from `main` just before committing:** assumptions A-F10-35 to A-F10-43. No ADR and no contract request.
- **Scope, the owner's five items:**
  1. Price lookups now answer 403 for a channel the person may not sell on: the till and the shop ask only for their own, and a 403 reads in words.
  2. The investor portal's sign-in asks for an authenticator code, and investors sign in only on the portal's own address, proved end to end.
  3. Every report, the egg reports, the VAT return and the exports the contract lists, a step-up where an export asks for one.
  4. The public API: integrations, their keys (made, scoped, rotated, revoked, a secret shown once) and webhooks (endpoint, events, delivery history, sending a failed delivery again).
  5. CR-067, the waiting approval on a payment.
- **Screenshots:** none were taken, opened or committed (CLAUDE.md). Every screen is checked by its spec at 360 px, with no sideways scroll and axe.

## 1. The sync: 2.52.0 to 2.63.0

`pnpm sync-contract:github` (main) wrote backend `8644bcf`, **2.63.0**. The type check passed at once: no breaking change. The changelog since 2.52.0:

| Version | What it brought                                                                          | Here                     |
| ------- | ---------------------------------------------------------------------------------------- | ------------------------ |
| 2.53.0  | A Manager approves a bad-debt write-off; the card 503 names its order (CR-065)           | CR-065 not built (below) |
| 2.54.0  | `listReportDefinitions`, `runReport`, `listReportRuns`, `getReportRun`; CR-066 described | Built                    |
| 2.55.0  | Six operational reports                                                                  | Built                    |
| 2.56.0  | Report schedules                                                                         | Not built (below)        |
| 2.57.0  | The VAT return (CR-061) and four exports (CR-062)                                        | Built                    |
| 2.58.0  | The four egg reports (CR-060)                                                            | Built                    |
| 2.59.0  | `Payment.pendingApproval` and `ReconciliationBreak.pendingApproval` (CR-067)             | Built                    |
| 2.60.0  | Integrations and their API keys                                                          | Built                    |
| 2.61.0  | Outbound webhooks                                                                        | Built                    |
| 2.62.0  | The accounting export                                                                    | Built                    |
| 2.63.0  | `resolvePrices` by selling channel; the investor's second factor; the portal's own host  | Built                    |

**The nine codes F10r waited for all landed.** `reports/waiting.test.ts` is deleted; `reports/codes.test.ts` now fails if the console asks for a code the contract does not answer, or the contract lists one the console does not show. The screens read each report's columns from the API, so the contract's columns stand where they differ from the requests: the margin per crate comes without its sign, beside a "Negative margin" column (`marginIsNegative`).

## 2. Price lookups by selling channel (item 1)

| Surface          | How it prices                                     | Calls `resolvePrices`                            |
| ---------------- | ------------------------------------------------- | ------------------------------------------------ |
| The till         | Its offline pack (`getOfflinePack`)               | Never                                            |
| The shop         | `listCatalogue`, re-priced by the server at order | Never                                            |
| The quote editor | "Get the API's prices"                            | On `QUOTE` only, offered with `quo.quote.create` |

So the till and the shop cannot be refused for a channel: they never look a price up. `pricing/channels.test.ts` fails if either starts to, or if a lookup anywhere names a channel other than `QUOTE`. The quote editor offers the button only to someone holding `mdm.price.resolve` and `quo.quote.create` (otherwise it says why, and the agreed prices are typed); a branch where they hold no quoting grant answers 403, which stays in the form: "The API did not give prices for this quote's branch. Prices are looked up only on a channel you sell on, at that branch…" (A-F10-35).

## 3. The investor's code and the portal's own address (item 2)

- **Never a password alone.** `loginInvestor` answers `TOTP_ENROLMENT_REQUIRED` at the first sign-in and `TOTP_REQUIRED` after. The portal runs the shared enrolment (QR, key in text, recovery codes kept before going on) and code screens, in the investor's words: "HaKorem Farms investors", "You will also need the six-digit code from your authenticator app", "Investors sign in with a code from an authenticator app as well as their password."
- **The portal's own address.** A sign-in the API refuses off its host (401 `UNAUTHENTICATED`) says "Investors sign in only on the investor portal's own address. Open the portal from the link the Owner gave you", never "your session ended"; a staff sign-in refused on the portal's host says to use the console's. The portal's build fails unless `HK_API_BASE_URL` is a path on its own host (`investor/ownAddress.ts`, A-F10-36). DEPLOYMENT.md section 7 now sets `INVESTOR_PORTAL_HOST` on the API and keeps Caddy's `Host` header.
- **The fake** answers as 2.63.0 does: Esi Bonsu is asked for a code, Kofi Asare enrols at his first sign-in, and the e2e API refuses `loginInvestor` off the portal's host and `loginStaff` on it.

**Proved end to end** (`investor/portal.spec.ts`, 2 new tests and every old one through the code step): Kofi's first sign-in enrols, a wrong first code stays in words with the key still shown, the recovery codes must be kept, the portal opens; signed out, the next sign-in asks for a code, a wrong one is refused in words, the right one opens the portal; every request went to the portal's host. A second test sends each sign-in to the other's host and gets the 401, and each on its own host goes on.

## 4. The reports (item 3)

**Every code `runReport` answers has a screen**, 15 reports and the 3 ledger statements, in six groups: sales, customers and deliveries; stock; the farm; the ledger; eggs; tax. New this session: the sales summary, the customer list, delivery performance, ageing stock, mortality rate, feed conversion.

- **Parameters from the API.** Each report sends what its definition's JSON schema lists: a period, or nothing for a stock report read today (`to` only when required), and the branch chosen in the header. A report that needs one branch (the VAT return) says "Choose one branch for this report" instead of running across all (A-F10-37).
- **Who may run it is the API's.** A report the listing leaves out for this person (the operational ones for the Accountant, the VAT return for the Manager) is the denied state in words, "This report is not open to you", and is never run; its card says "Not open to your role".
- **Codes in words** where the API sends one in a text column: the VAT return's due ("To pay", "To reclaim", "Nothing due") and a sale's channel.
- **A run the API stopped** (201 `FAILED`) says so, never an empty table.

**Exports:**

- Each report offers the formats its definition lists, and only with `canExport` and `rpt.report.export`. A bulk export (the customer list at any size, or a report over a hundred rows) is named "(asks for your authenticator code)"; the API's 403 `STEP_UP_REQUIRED` opens the step-up dialog, and the same export, with the same key, is asked again.
- A queued file (202) is followed until the worker has made it, every four seconds, then the API's link with "The link works for five minutes" (A-F10-38). A failed file says so in words.
- **Your report files** (`/reports/runs`, `listReportRuns`), the person's own runs, and **a report file** (`/reports/runs/:id`, `getReportRun`) with a fresh link on asking. This is where a scheduled report's notification lands.
- **The accounting export** (`/accounting-exports`, the Reports menu): a locked or closed month's journal lines as one CSV, for every branch or one. Only locked and closed months are offered; it asks for the code; the file opens through a five-minute link, with its SHA-256 beside it; a refusal stays in words ("Only a locked or closed month is exported. Lock the month first.").

**Refusal words** for the ten new codes and their rules (`ACCOUNTING_EXPORT_INVALID`, `REPORT_SCHEDULE_INVALID`, the integration, key and webhook codes, `BEFORE_TODAY`, `IN_THE_FUTURE`).

## 5. The public API (item 4)

`/integrations`, "Public API" in the People menu, for `api.integration.read`:

- **The integrations:** name, purpose, on or suspended, keys and webhooks counted by the API. **Adding one** (`api.integration.manage`): name, who answers for it, purpose, roles, whole branches. A role that signs in with a code is never offered (A-F10-39); every other rule is the server's, all named at once in words ("You can give an integration only what you hold yourself…", "The till cannot be given to an integration.").
- **One integration:** its facts, suspend and resume with a reason.
- **API keys** (`iam.api_credential.*`): masked to their prefix (`hk_live_7Qm2…`), the limit, last used, when it ends, and a key being replaced is marked until its 24 hours are up. Make a key (1 to 600 calls a minute, an end date within a year), rotate it, revoke it with a reason.
- **Shown once.** A new or rotated key's whole value, and a webhook's signing secret, appear in a dialog titled for what it is, with "Shown only now: This is the only time it is shown. When this closes it is gone from this page, and nobody at HaKorem Farms can show it again." and a copy button. "Done" waits until "I have copied it and kept it somewhere safe" is ticked; closing drops the secret from the page and the mutation cache (A-F10-41). If the one answer was lost, the replay's `API_KEY_SHOWN_ONCE` says "Revoke this key and make a new one."
- **Webhooks** (`api.webhook.*`): each endpoint's address and events, on, paused or stopped after failing (and since when), last delivered; add one (https only, the events from `listEventTypes`), pause, resume, send a test. A refused address names its rule ("The address is in a private network range.").
- **Delivery history:** per endpoint and status, each event's tries, the receiver's last answer, the next try or when it was delivered. A delivery out of tries (`DEAD`) has "Send it again", which keeps its delivery and event ids.
- **Every change asks for the authenticator code**, as the contract marks each one.

## 6. A payment's waiting approval (item 5, CR-067)

`Payment.pendingApproval` and `ReconciliationBreak.pendingApproval` (2.59.0) show as a lasting warning on the payment and on the payment check, read from the record, so a reload keeps it: what was asked (its title by action), the request's summary and amount, "Asked by … on …", "A different Manager or Owner decides it: never the person who asked" (role names from `waitsOn.roleCodes`; "Nobody else at this branch can decide it yet" when the list is empty), the expiry when there is one, and the link to the request for a reader of approvals. While it waits, nothing more is offered to ask (A-F10-43); an expired one says so and offers the action again. F10r's "For the owner" item 2 is closed by this.

## Proved by

**e2e**, 431 tests (F10r: 415), at 360 px, axe-clean, no sideways scroll. New and changed:

- `public-api.spec.ts`, 7 tests: making a key (a limit out of range in words, the step-up, the exact body, the secret once with its copy button, gone after); `API_KEY_SHOWN_ONCE` in words; rotating and revoking; adding a webhook with its signing secret once, and a private address refused in words; sending a dead delivery again; a scope too wide, every rule in words; a cashier denied.
- `reports.spec.ts`: the margin per crate in the contract's columns and the parameters its definition names; the VAT return; the customer list's file through the step-up and the worker; profit and loss in the listed formats; the accounting export with the code, its refusal in words, a cashier denied.
- `portal.spec.ts`: 2 new tests (above); `payment-checks.spec.ts`: 2 new (CR-067); `quotes-credit.spec.ts`: 1 new (a channel's 403 in words).

**Unit:** console 426 (F10r 400): `pricing/channels.test.ts`, `reports/codes.test.ts`, `investor/ownAddress.test.ts`, `auth/stepUpPlacement.test.ts`, portal sign-in words and the wrong-host refusals in `auth/screens/screens.test.tsx`; data 34 (polling by the latest answer).

**Integration** (the real Prism): console 294 (F10r 287): new `integrations/screens.integration.test.tsx`; reports rewritten (an egg report runs, a report not listed is denied, report files, the accounting export); payments read the contract's waiting examples; the portal signs in with a code.

## Moved from the mock to the real API

- The reports: `listReportDefinitions`, `runReport` (every listed code, screen and file), `listReportRuns`, `getReportRun`.
- The accounting export: `listAccountingExports`, `createAccountingExport`, with `listAccountingPeriods` and `createFileSignedUrl`.
- The public API: `listIntegrations`, `createIntegration`, `getIntegration`, `suspendIntegration`, `resumeIntegration`, `listApiCredentials`, `createApiCredential`, `rotateApiCredential`, `revokeApiCredential`, `listEventTypes`, `listWebhookEndpoints`, `createWebhookEndpoint`, `updateWebhookEndpoint`, `testWebhookEndpoint`, `listWebhookDeliveries`, `redeliverWebhook`.
- `Payment.pendingApproval` and `ReconciliationBreak.pendingApproval`.
- `loginInvestor`'s second factor, through `verifyTotp`, `startTotpEnrolment` and `confirmTotpEnrolment`.

## Contract requests added or changed

None added. Marked answered: CR-060, CR-061, CR-062, CR-067 (built), CR-065 (answered, the shop's part not built), CR-066 (nothing to build).

## Decisions recorded

- **A-F10-35:** the quote editor's price lookup is offered only with `quo.quote.create`; a branch's 403 stays in the form in words.
- **A-F10-36:** the portal's build fails unless its API is a path on its own host.
- **A-F10-37:** a report's parameters come from its definition's schema; a report not listed to the person is the denied state; one that needs a branch asks for one.
- **A-F10-38:** `refetchInterval` in the data layer also takes a function of the latest answer (TanStack Query's own form), for following a queued file; nothing else polls.
- **A-F10-39:** a role that signs in with a code is not offered to an integration.
- **A-F10-40:** the public API sits in the People menu; the Manager reaches it as seeded (below).
- **A-F10-41:** a secret shown once closes only after the person says they kept it, and is dropped from the cache on closing.
- **A-F10-42:** report files and the accounting export sit in the Reports menu.
- **A-F10-43:** while a request waits on a payment or a check, nothing more is offered to ask; an expired one may be asked again.

## Gates, each run on its own

| Check                                        | Exit | Count                                                                                                                       |
| -------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------- |
| `format:check`, `lint`, `typecheck`          | 0    |                                                                                                                             |
| `sync-contract:check`                        | 0    | backend `8644bcf`, 2.63.0                                                                                                   |
| `tokens:check`, `fonts:check`, `icons:check` | 0    |                                                                                                                             |
| `test:unit`                                  | 0    | console 426 (F10r 400), ui 901, storefront 57, data 34, api-client 33, i18n 6                                               |
| `test:integration`                           | 0    | console 294 (F10r 287), storefront 25                                                                                       |
| `test:e2e`, full run                         | 1    | 430 of 431 in 11.3 minutes, none flaky. The one failure was a real bug: fixed (below), and the affected specs then 39 of 39 |
| `budget:console`                             | 0    | till 239.5 of 250 kB (F10r 239.3); back office 288.2 of 300 kB (F10r 286.2); investor 208.5 of 250 kB                       |
| `budget:storefront`                          | 0    | unchanged: `/r/[token]` 111.8 of 120 kB, listings 112.2 of 120 kB                                                           |
| `test:a11y`                                  | 0    | 322 stories, 65 files                                                                                                       |
| `screenshots`                                | n/r  | not run: no screenshots until F13                                                                                           |

**The one e2e failure, named:** the accounting export's spec asserts the export is asked once, and saw it refused for a step-up twice before it went through. The step-up dialog was rendered inside the export's `<form>`; React sends a submit up through the dialog's portal, so entering the code also submitted the export form a second time. The new integration form had the same shape, and so had the till's device setup (from F9), where the bubbled submit reset the enrolment while it was being sent. All three dialogs now sit outside their forms, `auth/stepUpPlacement.test.ts` fails if any step-up dialog is rendered inside a form again, and the integration spec asserts one request. CI runs the full suite on the pushed branch.

## For the owner

Each item has my recommendation.

1. **The Manager can manage the public API, as seeded.** You asked for a screen for the Owner; the seed gives the Manager `api.integration.manage`, `api.webhook.manage` and `iam.api_credential.manage` too. A key acts with no second factor, so I recommend narrowing all three to the Owner in the seed (a backend change; the screen then follows by itself).
2. **CR-065, the shop's return from the card page, is answered and not built.** It was outside this session's five items. I recommend it as the next session's first item: a `/checkout/return` page reading the order with `trackOrder`, and naming the order on a card 503. It is small and sits on the checkout F13 measures.
3. **Report schedules (2.56.0) have no screen.** The schedule's file lands on "Your report files", built here, but nobody can make a schedule from the console. I recommend building it with CR-065, before F13's measurements: one list and one form.
4. **The margin per crate is shown without its sign, beside "Negative margin: Yes or No".** That is how the contract states it. I recommend keeping it: the column says it in words, not colour.

## Opening message for F13

```text
Read CLAUDE.md, docs/SHARED_BRIEF.md, docs/BUILD_PROMPT.md (F13) and
docs/sessions/F10s-contract-2-63-0-reports-public-api-investor-totp.md.

1. pnpm sync-contract:github (main) and read .contract-upstream/CONTRACT_CHANGELOG.md after 2.63.0.
2. Before measuring, the two small items F10s left (its "For the owner" 2 and 3, if the owner agrees):
   the shop's /checkout/return and the order named on a card 503 (CR-065), and report schedules
   (listReportSchedules, createReportSchedule, updateReportSchedule).
3. Then F13 as BUILD_PROMPT.md states it: Lighthouse on simulated 3G (LCP under 2.5 s, a listing under
   300 KB), axe on every route with a manual keyboard pass and a screen reader pass on checkout and the
   till's sale, the service worker per route class, the fifty-sale offline test, e2e against staging,
   and the deploy with DEPLOYMENT.md's rules, INVESTOR_PORTAL_HOST included.
4. Screenshots are F13's: one full set at 360 and 1280 px for the owner (pnpm screenshots).

The till has 10.5 kB of headroom (239.5 of 250 kB) and the back office 11.8 kB (288.2 of 300 kB).
```
