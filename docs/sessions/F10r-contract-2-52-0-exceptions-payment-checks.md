# F10r: the exception report finished, the payment checks, and the reports that still wait

- **Session:** F10 continued, the reports and exceptions session, on branch `claude/eloquent-hamilton-770rca`, from `main` at `20eef59` (F10q, PR #41).
- **Date:** 2026-12-01.
- **Numbers taken from `main` just before committing:** assumptions A-F10-31 to A-F10-34. No ADR and no contract request.
- **Scope:** F10q's opening message, with the owner's four items on top:
  1. The daily exception report on the real operations: every kind in words, its source, the reviewed filter, marking an item reviewed with a note, the server's refusals in words, and the investor items the Manager does not get.
  2. The counted controls shown as a count, not a list.
  3. The reports, the egg reports, the VAT return and the four exports, each wired once the contract lists it.
  4. The payment screens deferred from F10p: confirming an unverified mobile money tender, and marking one not received, each with the approval the contract requires.
- **Also from F10q's opening message:** the `CHECKOUT_HOLDING` rule (2.49.0) and the report grants (2.49.0).
- **Screenshots:** none were taken, opened or committed (CLAUDE.md). Every screen is checked by its spec at 360 px, in both themes and both densities, with no sideways scroll and axe.

## 1. The sync: nothing new

`pnpm sync-contract:github` (main) answered that `contract/openapi.yaml` already matches backend `840a578`, **2.52.0**, F10q's. The changelog has nothing after 2.52.0. CR-065 and CR-066 have not landed.

## 2. The daily exception report (owner item 1)

| What                     | How it reads now                                                                                                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every kind in words      | All 66 `ExceptionKind` values have a name. `words.test.ts` reads the enum from the contract and fails if one is missing. An unknown kind still shows its code.                                                                                            |
| Its source               | Each item says its source (`sourceKind`) in words, for example "Void approved", "Hand-in short", "Mobile money taken offline, not yet confirmed". The contract keeps the list open, so an unknown source shows its code. The test covers every named one. |
| The reviewed filter      | "Show" in the header: every item, not reviewed yet, or reviewed. A choice other than every item lists from `listExceptions` with `reviewed`, for the day and branch, 100 a page (A-F10-31). The counts and who-how-often stay the whole day's.            |
| Marking reviewed         | Unchanged from F10q: a note of up to 500 characters through `reviewException`. Never offered to the person the item names.                                                                                                                                |
| Refusals in words        | `ALREADY_REVIEWED`: "Someone has already marked this exception reviewed. Their note stands." `REVIEWER_IS_ACTOR`: "This exception names you, so you cannot mark it reviewed." Both stay in the dialog.                                                    |
| Investor items           | The server leaves them out for a reader without `cap.capital.read`. Such a reader, the Manager as seeded, is told so on the page (A-F10-32). The Owner and the Accountant are told nothing, as they get every item.                                       |
| The record and the check | A payment's item now opens the payment (`/payments/:id`). An item a reconciliation break raised also opens its payment check, from `details.breakId`.                                                                                                     |
| The threshold of an item | A "Checkouts left unpaid" item says the rule it was judged by (`details.threshold`).                                                                                                                                                                      |

**A day with only counted controls** is no longer shown as empty: the empty state now needs no items, no counts and no counted lines.

## 3. Counted, not listed (owner item 2)

The till sales that sent no receipt token arrive as one line per branch and day (`countLines`, 2.52.0). Each line reads as a count in the console's own words, "5 till sales sent no receipt token" (one sale: "1 till sale sent no receipt token"), with its branch, the API's sentence and the threat model case. The sales are never listed. The "Show" filter leaves these lines alone: they are not items and cannot be reviewed.

## 4. The reports (owner item 3)

**Nothing landed.** At 2.52.0 the contract lists none of the nine codes, and `runReport` and `listReportDefinitions` are still planned:

| Report                                                          | Request | Says                               |
| --------------------------------------------------------------- | ------- | ---------------------------------- |
| Egg sales by shop, margin per crate, breakage, stock valuation  | CR-060  | "Waits for the backend (CR-060)"   |
| VAT return                                                      | CR-061  | "Waits for the backend (CR-061)"   |
| Profit and loss, balance sheet, trial balance, exception report | CR-062  | Export offers the page as CSV only |

Each screen already runs, or offers its file, the moment `listReportDefinitions` lists its code, with no console change (F12). The e2e spec proves both sides. New: `reports/waiting.test.ts` fails at the sync that brings any of the nine codes into the contract, so that session checks its columns against the request.

**The report grants (2.49.0, CR-062 point 2):** the test roles now hold what the seed gives. The Manager and the Accountant read the reports and export them; the Owner keeps the bulk export.

## 5. The payment checks and a customer payment (owner item 4)

Two new screens, both loaded on demand, in the Reports group of the menu beside the exception report:

- **Payment checks** (`/reconciliation`, `pay.reconciliation.read`): `listReconciliationBreaks`, open ones by default, every kind in words, filters for status and kind.
- **A payment check** (`/reconciliation/:id`): what disagrees, the amount, the branch, the payment and the record behind it, and how it was resolved.
- **A customer payment** (`/payments/:id`, `pay.payment.read`): amount, method, whether the provider confirmed it, provider and reference, the payer's masked phone, the sale, what it pays and the API's allocated, unallocated and refunded figures.

**What each role may do, as seeded:**

| Role       | Asks to settle a check | Says a tender never came | Approves either      |
| ---------- | ---------------------- | ------------------------ | -------------------- |
| Owner      | Yes                    | Yes                      | Yes, never their own |
| Manager    | No, and is told so     | Yes                      | Yes, never their own |
| Accountant | Yes                    | Yes                      | No                   |

**An unverified mobile money tender** (`UNVERIFIED_PAYMENT`, 2.22.0):

1. **Confirm the money arrived** (`resolveReconciliationBreak`, posting `VERIFIED`). The dialog shows the check and the exact amount, says a different Owner or Manager approves it with their code, and asks how you know: the wallet statement line.
2. **Mobile money not received** (`reversePayment`, `MOBILE_MONEY_NOT_RECEIVED`). The dialog shows the payment and the exact amount, says the sale is owed again once approved, and asks how you know. Offered on the check and on the payment itself.
3. **Once the payment has failed or been reversed**, only "Mark resolved" (`NONE`) is offered, as `BreakResolve` says (A-F10-33).

**Other checks:** "Mark resolved" (`NONE`) with a note; for money with no payment of ours at settlement or on a bank line, also "Hold the money in suspense" (`UNIDENTIFIED_RECEIPT`).

**Every request answers 202.** The page then says, in a warning that stays, that nothing has changed yet and a different Owner or Manager decides it, with a link to the approval request. A refusal stays on screen in words, for example "The mobile money is no longer waiting: it was confirmed or marked not received already." Ten new rule words cover `PAYMENT_REVERSAL_INVALID` and `RECONCILIATION_INVALID`.

**Nothing is computed.** Every amount is the API's, shown through `MoneyDisplay`.

## 6. The unpaid-checkout rule (2.49.0)

On the exception report, under the items: "When unpaid checkouts are raised". Anyone who reads settings sees the rule in force and who changed it last (A-F10-34). The Owner changes it with a whole number from 1 and a step-up code (`updateSetting`, `rpt.checkout_holding.unpaid_checkouts`, version 0 while the default applies). The page says a change never rewrites an earlier day.

## Proved by

**e2e**, 415 tests (F10q: 403), at 360 px, axe-clean, no sideways scroll. New and changed:

- `payment-checks.spec.ts`, 7 tests:
  - the Owner reads the open checks and confirms a tender, with the exact body sent and the 202 on screen, in every look;
  - the Owner marks a tender not received, with the body and the approval link;
  - a refusal stays in words, also after the dialog closes;
  - once the tender failed, only "Mark resolved" with `NONE`;
  - the payment says it is not confirmed, and a refused reversal stays in words;
  - the Manager cannot ask to settle but may mark a tender not received;
  - a cashier gets the permission-denied state.
- `exceptions.spec.ts`, 5 new tests: the filter sends `reviewed=false` and lists only the unreviewed, each item's source, the counted line; the Manager's investor note; `ALREADY_REVIEWED` in words; the Owner changes the rule with a step-up code; the Manager reads it.

**Unit:** new `exceptions/words.test.ts`, `exceptions/CheckoutHoldingRule.test.ts`, `reports/waiting.test.ts`; `records.test.ts` gains the payment route and the check's link.

**Integration** (the real Prism): new `payments/screens.integration.test.tsx`, 6 tests (the list, a settlement check as the Owner and the Manager, a payment, error and denied for both). The exception report's test reads each source, the check and payment links, and the rule.

## Moved from the mock to the real API

- The payment checks: `listReconciliationBreaks`, `getReconciliationBreak`, `resolveReconciliationBreak` (with `VERIFIED`, `NONE` and `UNIDENTIFIED_RECEIPT`).
- A customer payment: `getPayment`, and `reversePayment` with `MOBILE_MONEY_NOT_RECEIVED`.
- The exception report's filter: `listExceptions` with `reviewed`; each item's `sourceKind` and `details.threshold`.
- The unpaid-checkout rule: `listSettings` and `updateSetting` for `rpt.checkout_holding.unpaid_checkouts`.

## Contract requests added or changed

None. CR-060, CR-061 and CR-062 (the codes) still wait; CR-065 and CR-066 still wait.

## Decisions recorded

- **A-F10-31:** the "Show" filter changes only the items, from `listExceptions`.
- **A-F10-32:** a reader without `cap.capital.read` is told the investor items are left out.
- **A-F10-33:** which settlement an unverified check offers, by its payment's status; a waiting request is said on screen until the page is left.
- **A-F10-34:** the unpaid-checkout rule sits on the exception report.

## Gates, each run on its own

| Check                                        | Exit | Count                                                                                                                     |
| -------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------- |
| `format:check`, `lint`, `typecheck`          | 0    |                                                                                                                           |
| `sync-contract:check`                        | 0    | backend `840a578`, 2.52.0                                                                                                 |
| `tokens:check`, `fonts:check`, `icons:check` | 0    |                                                                                                                           |
| `test:unit`                                  | 0    | console 400 (F10q: 384), ui 901, storefront 57, data 33, api-client 33, i18n 6                                            |
| `test:integration`                           | 0    | console 287 (F10q: 281), storefront 25                                                                                    |
| `test:e2e`, full run                         | 1    | 414 of 415 in 10.2 minutes, none flaky. The one failure was the rule's step-up: fixed (below), and its spec then 10 of 10 |
| `budget:console`                             | 0    | till 239.3 of 250 kB (unchanged); back office 286.2 of 300 kB (F10q 285.7); investor 208.3 of 250 kB                      |
| `budget:storefront`                          | 0    | unchanged: `/r/[token]` 111.8 of 120 kB, `/q/[token]` 155.2 of 170 kB, `/quote` 161.7 of 170 kB, listings 112.2 of 120 kB |
| `test:a11y`                                  | 0    | 322 stories, 65 files                                                                                                     |
| `screenshots`                                | n/r  | not run: no screenshots until F13                                                                                         |

**The one e2e failure, named:** the unpaid-checkout rule's spec waited for the step-up dialog, which never came: the test fake did not list `updateSetting` among the operations that need a fresh code, though the contract marks it `x-requires-step-up`. The fake now asks for it, and the spec reads the saved rule as a status, which is the role a good notice has. CI runs the full suite on the pushed branch.

## For the owner

Each item has my recommendation. Nothing here blocks the next session.

1. **Approve the payment check words as built.** "Payment checks" is the menu's name for the reconciliation breaks, and "Mobile money not received" the button for the reversal. I recommend keeping them: they say what the cashier and the manager see, not the ledger's terms.
2. **A request waiting for approval is not shown after the page is reloaded.** No operation lists a check's or a payment's waiting request, so a second request is refused in words (`RESOLUTION_PENDING`, `REVERSAL_PENDING`). I recommend leaving it: the approval inbox already lists it, and the refusal says what to do.
3. **The reports still wait on the backend.** CR-060 (eggs), CR-061 (VAT return) and CR-062 (the four files) need `runReport` in code. I recommend the backend's next reports session takes all three together: the console needs no change when they land.
4. **The Manager cannot ask to settle a payment check** (as seeded: `pay.reconciliation.manage` is the Owner's and the Accountant's). I recommend keeping it: the Manager approves them, so asking too would let one person do both halves over two checks.

## Opening message for the next session

```text
Read CLAUDE.md, docs/SHARED_BRIEF.md and docs/sessions/F10r-contract-2-52-0-exceptions-payment-checks.md.
No screenshots until F13.

1. pnpm sync-contract:github (main) and read .contract-upstream/CONTRACT_CHANGELOG.md after 2.52.0.
   If reports/waiting.test.ts fails, a report code landed: check its columns against CR-060 to CR-062,
   delete its line, and say so in the report.
2. If CR-065 or CR-066 landed, build or record them.
3. QuoteVersion.approvedBy (2.50.0) beside the quote's approval, as F10q recommended.
4. The owner's answers to this report's "For the owner", if any.

The till has 10.7 kB of headroom (239.3 of 250 kB): a sale-screen feature reads PERFORMANCE_BUDGET.md first.
```
