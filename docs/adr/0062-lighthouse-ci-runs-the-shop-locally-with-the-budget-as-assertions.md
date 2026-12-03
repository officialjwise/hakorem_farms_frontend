# 0062. Lighthouse CI measures the shop's production build, with `budget.json` turned into assertions

- Status: accepted (F13). PERFORMANCE_BUDGET already said F13 installs `@lhci/cli` and adds `pnpm lighthouse`; this records how.
- Date: 2026-12-02
- Session: F13
- Extends: PERFORMANCE_BUDGET ("The storefront"), A-F0-06

## Context

`lighthouse/lighthouserc.json` and `lighthouse/budget.json` were written in F0 and never run. Run now, Lighthouse CI refuses them as they stand: "Cannot use both budgets AND assertions". The numbers in `budget.json` are also read by a drift test in `packages/ui` (`budgets.test.ts`), so they should stay where they are. Of those numbers, the brief sets two: the largest paint under 2.5 s and a listing page under 300 KB. The per-kind sizes (script 120, stylesheet 30, font 20 KB) are F0's provisional guesses (A-F0-06).

## Options considered

1. **Drop `budget.json` and write every number as an assertion in `lighthouserc.json`.** Two places would then disagree with the drift test, or the test would move.
2. **`budget.json` stays the source; the runner turns it into assertions.** One small script, no second copy of a number.
3. **Assert Lighthouse's `performance-budget` audit.** It passes or fails as a whole and its report names less.

## Decision

Option 2.

- **`@lhci/cli` 0.16.1**, a root dev dependency, pinned exactly like the other tools.
- **`pnpm lighthouse`** runs `lighthouse/run.ts` (Node runs it as it is, like `e2e/support/shopApi.ts`). It starts what the e2e run starts for the shop, reusing any server already up: Prism on 4010, the shop's API on 4011, `next start` on 3100. It writes `.lighthouseci/lighthouserc.json`: `lighthouserc.json` plus one assertion per number in `budget.json`, then runs `lhci autorun` on the home, `/c/meat` and a product page, three runs each, median asserted, reports to `lighthouse/.reports/` (ignored by git). `--base <url>` measures another host with nothing started: staging in part two.
- **What fails the run:** accessibility below 100, the largest paint over 2,500 ms, and the page's total over 300 KB. **What warns:** the per-kind sizes, until the owner sets them (A-F0-06).
- **Amended 2026-12-03 (the owner, on the F13 part one report):** script fails the run too, at 120 KB on a listing and 160 KB on a product page. `budget.json` holds a budget per page kind (`/*` and `/p/*`, Lighthouse's own format), and the runner writes them as an assertion matrix in which a page takes the last budget that matches it. Font and stylesheet still warn.
- Chrome comes from `CHROME_PATH` where none is installed, and runs headless without the sandbox, which a container's root user cannot have.

## Consequences

- The photographs on the shop's pages come from `media.hakoremfarms.com`, which a local run cannot reach, so locally they count nothing. The listing's photographs are budgeted from the sizes the API declares (`ImageVariant.sizeBytes`) and checked by `storefront.spec.ts`, which asserts a phone asks for each card's 320 px `thumb`. Staging measures them for real.
- The F0 config's `"preset": "desktop"` stays: the explicit mobile emulation and 3G throttling after it override what it sets.
