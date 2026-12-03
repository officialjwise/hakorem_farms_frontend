# Performance budgets

Two budgets: the storefront's (below, first) and the console's ("Console", at the end).

## Storefront

Recorded in F0c so every later session inherits it. **These numbers are provisional, not confirmed** (owner, 2026-11-14): a budget set before a page exists is a guess. F7 builds the real catalogue listing page, so **F7 re-measures against it and adjusts the budget there** (assumption A-F0-06 stays open until then). It is also **not enforced yet**, because `apps/storefront` does not exist. F1 builds the first page and F13 wires `lhci autorun` into CI against the real storefront and against staging. Until then the numbers live here and in `lighthouse/`, and a unit test (`packages/ui/src/test/budgets.test.ts`) fails if they drift from the shared brief.

### The numbers

| Target                            | Budget                     | Source                                          |
| --------------------------------- | -------------------------- | ----------------------------------------------- |
| Largest contentful paint          | under 2.5 s                | Shared brief, NFR "Storefront load"             |
| Listing page, compressed transfer | under 300 KB               | Shared brief, NFR "Catalogue page weight"       |
| Accessibility category            | 100 (axe findings fail CI) | Shared brief, NFR "Accessibility" (WCAG 2.2 AA) |
| Script, of that 300 KB, listing   | under 120 KB               | The owner, 2026-12-03 (was A-F0-06), enforced   |
| Script, product page              | under 160 KB               | The owner, 2026-12-03, enforced                 |
| Fonts, of that 300 KB             | under 20 KB                | Set here (assumption A-F0-06)                   |
| Stylesheets, of that 300 KB       | under 30 KB                | Set here (assumption A-F0-06)                   |

The remaining 130 KB or more is for images, which are the point of a photo-heavy catalogue and must be responsive and lazy (shared brief, low-bandwidth discipline).

### The simulated connection

Lighthouse's `simulate` throttling at **300 ms round trip, 700 Kbps down, 4x CPU slowdown**, on a **360 px** wide mobile viewport. That is a slow 3G link on a cheap Android phone, the floor the brief names. Three runs per URL, median taken.

### How it is run (F13)

`pnpm lighthouse` (ADR 0062) runs `lighthouse/run.ts`: it starts Prism, the shop's API and `next start` as the e2e run does (reusing any already up), turns `budget.json` into assertions on `lighthouserc.json`, and runs `lhci autorun` on `/`, `/c/meat` and `/p/goat-meat-15-kg-pack`, three runs each. Build the shop first: `HK_API_BASE_URL=http://127.0.0.1:4011 pnpm build:storefront`. `--base <url>` measures staging with nothing started (part two).

- Fails: accessibility below 100, the largest paint over 2,500 ms, a page over 300 KB in total, and **script over 120 KB on a listing or 160 KB on a product page** (the owner, 2026-12-03).
- Warns: the font (20 KB) and stylesheet (30 KB) sizes in `budget.json`, still F0's provisional numbers (A-F0-06).
- `budget.json` holds one budget per page kind in Lighthouse's own format: `/*` (every page, the listing's numbers) and `/p/*` (a product page). The runner turns each into an entry of Lighthouse CI's assertion matrix, and a page takes the last budget whose path matches it, as Lighthouse's budgets do.
- Lighthouse CI refuses a budgets file beside assertions, so `budget.json` is not passed to it as one; it stays the one place its numbers live, read by the runner and by `budgets.test.ts`.

### What costs bytes in `packages/ui` today

- The cedi glyph face is 1.3 KB and downloads only when `GH₵` appears (ADR 0007).
- UI type is the system font stack, so there are no web fonts (ADR 0001).
- Components are tree-shakeable named exports. The storefront must import only what a page uses, and server components stay the default (F1).

### First measurement (F1, 2026-11-14)

`next build` of `apps/storefront`, first-load JavaScript, gzipped: **103 kB shared** by every page (React 19 and the Next runtime) and **181 kB** on the home, category and checkout pages, which carry the one `UIProvider` with its Radix toast, tooltip and dialog code and the cart Sheet. That is about 60 kB over the provisional 120 KB script sub-budget (A-F0-06). Nothing is enforced before F13, and a Lighthouse run against a listing page is the real test. Levers, in order: load the cart drawer on first use, split the toast viewport so a page that never toasts does not pay for it, and review what the Radix packages pull in. The 300 KB listing page total is not measured yet.

### Re-measured in F7, against the real listing page (2026-11-16)

`/c/meat` at 360 px in Chromium on the Prism mock, a first visit, transfer as encoded on the wire:

| Part                                                                      | Before F7's cuts | After      | Budget               |
| ------------------------------------------------------------------------- | ---------------- | ---------- | -------------------- |
| Script                                                                    | 231 KB           | 202 KB     | 120 KB (provisional) |
| Document (HTML with its inline data)                                      | 31 KB            | 31 KB      |                      |
| Stylesheet                                                                | 11 KB            | 11 KB      | 30 KB                |
| Font (the cedi glyph only)                                                | 2 KB             | 2 KB       | 20 KB                |
| **Without photographs**                                                   | 275 KB           | **246 KB** |                      |
| Photographs: twelve `thumb` WebPs, at the API's declared 9,214 bytes each | 111 KB           | 111 KB     |                      |
| **The page**                                                              | 386 KB           | **357 KB** | **300 KB**           |

Twelve photographs load at once although they are `loading="lazy"`: on a slow connection Chrome fetches lazy images well below the fold, and a phone listing is three screens tall.

**The largest paint is under 2.5 s** on the 3G profile (300 ms, 700 Kbps, 4x CPU): the e2e spec asserts it on `/c/meat`. The paint is the page's own text, which arrives with the HTML; the script does not block it.

**F7's cuts** (ADR 0041): the data layer loads with the basket, not with every page (about 30 kB gzipped), and product links do not prefetch.

**What is left, and whose decision it is.** `next build` reports 191 kB of first-load script on a listing: 103 kB is Next and React, and nearly all of the rest is the `UIProvider` (ADR 0006), whose Radix toast and tooltip load with every page, about 85 kB with their shared Radix code and icons. The storefront shows no toast and no tooltip. Loading them on first use is a change to UIProvider, one of the reference components, so it is the owner's (CLAUDE.md). With it, the listing's script would fall to about 120 kB and the page to about 270 KB with its photographs. The other levers, smaller: a listing page of eight products instead of twelve (about 37 KB of photographs), and the generated operation table split per surface (about 12 kB, only once the basket loads).

### Re-measured in F8, after the owner's lever (2026-11-16)

The owner approved loading toast and tooltip on first use (ADR 0042). That change alone moved the listing's first-load script from 191 kB to 189 kB, because the weight was not the provider: Next bundled the whole `@hakorem/ui` index into the listing's client script. `optimizePackageImports` for `@hakorem/ui` fixed that (ADR 0042). `/c/meat` at 360 px in Chromium on the Prism mock, a first visit, measured as F7 did:

| Part                                            | F7         | F8, provider only | F8         | Budget     |
| ----------------------------------------------- | ---------- | ----------------- | ---------- | ---------- |
| First-load script, `next build`                 | 191 kB     | 189 kB            | **118 kB** | 120 kB     |
| Script, on the wire                             | 202 KB     |                   | **136 KB** |            |
| Document                                        | 31 KB      |                   | 31 KB      |            |
| Stylesheet                                      | 11 KB      |                   | 11 KB      | 30 KB      |
| **Without photographs**                         | 244 KB     |                   | **178 KB** |            |
| Photographs: twelve `thumb` WebPs (as declared) | 111 KB     |                   | 111 KB     |            |
| **The page**                                    | **357 KB** |                   | **289 KB** | **300 KB** |

The home and search pages fell the same way (`/` 176 KB without photographs). A product page's first-load script is 151 kB (was 220 kB) and the checkout's 200 kB (was 205 kB); neither is a listing.

**The console** (the same build, `pnpm budget:console`): the till's initial script 209.3 kB to **190.8 kB**, the back office's 278.5 kB to **273.9 kB**. Vite already tree-shook the package index, so the console's gain is the provider change alone.

A-F0-06 can now be judged on a page under budget: the provisional 120 kB script sub-budget holds on the listing with 2 kB to spare.

### Per route, checked in CI (F10i, 2026-11-18)

The owner's decision (2026-11-18): the two quote pages are accepted at their size, under **their own budget of 170 kB**, checked in CI; the **120 kB** target stays for listing pages. And (2026-11-18, on F10i): the listing pages do not fail CI at 120 kB yet; they are **ratcheted**, so CI fails above today's 121.7 kB and they cannot grow. The next storefront session trims them under 120 kB and then sets the limit to 120.

`pnpm budget:storefront` (`apps/storefront/scripts/check-budget.ts`) runs after `next build` in CI. It measures what `next build` reports as a route's first-load JavaScript: the page entry's files in `.next/app-build-manifest.json`, the 103 kB every page shares included, gzipped, in kilobytes of 1,000 bytes. The root layout's own chunks are printed beside it and not counted, as `next build` does not count them either.

| Route                                          | First-load script | Budget | Enforced in CI |
| ---------------------------------------------- | ----------------- | ------ | -------------- |
| `/quote`, the request-for-quote form           | 157.2 kB          | 170 kB | yes            |
| `/q/[token]`, the quote by its link            | 169.3 kB          | 170 kB | yes            |
| `/`, `/c/[slug]`, `/search`, the listing pages | 108.5 kB          | 120 kB | yes            |
| `/p/[slug]`                                    | 152.1 kB          | none   | no             |
| `/checkout`                                    | 202.8 kB          | none   | no             |

- **The quote link page has 0.7 kB left.** Anything added to it, or to what it shares, needs the budget first.
- **The listing pages are under 120 kB, enforced from F10l** (was a ratchet at 121.7 kB). Three changes in `packages/ui`:
  - `ErrorState` loads its copy button (`CopyId`) when it first shows a reference (`LazyCopyId`, as the toaster in ADR 0042). A listing page renders `ErrorState` for its error state, so the static import put `CopyId`, `Button` and `cn` in every listing's first load, and `Button` and `cn` a second time beside the layout's copies.
  - `cn` reads the colour names from `color-names.json`, not the whole token manifest.
  - `PhotoImage` takes no `className`, so it needs no `cn`.
- **What moved, and what went.** A listing page's first load, its layout's own chunks included, fell from 126.9 kB to 124.3 kB: 2.6 kB is gone. The budgeted figure fell further, from 121.7 kB to 108.5 kB, because tailwind-merge (8.7 kB), the icons' base and Radix Slot are now counted under the layout, which needs them for the header's basket button; the layout's own chunks rose from 5.2 kB to 15.8 kB. This budget counts the page entry, as `next build` does, so the layout is printed beside it and not budgeted. Whether the 120 kB should cover the layout too is the owner's.

### The whole first load, from F10m (2026-11-18)

The owner's decision (2026-11-18, on F10l): **the 120 kB limit covers the whole first load, the layout's scripts included.** `pnpm budget:storefront` counts every file of the route's page entry and of the root layout, each once, and prints the page's share (`next build`'s figure) beside it. Counted that way the listing pages loaded 124,315 bytes on F10m's first build; CI was set to exactly that first, so they could not grow, and then:

- **The header's basket button** is a plain `<button>` in `Button`'s primary classes, written out (`components/plainClasses.ts`), not `Button`: 1.8 kB.
- **The header's search box** is a plain `<input>` in `Input`'s classes, not `Input`. `Input` is a client component, so the server-rendered header still shipped it, with `cn` and tailwind-merge (8.7 kB), to every page: 10.4 kB.
- `plainClasses.test.ts` fails if either string drifts from `buttonVariants()` or `cn(inputVariants(), …)`.

| Route                                          | Whole first load          | Limit  | In CI              |
| ---------------------------------------------- | ------------------------- | ------ | ------------------ |
| `/`, `/c/[slug]`, `/search`, the listing pages | 124,315 B → **112,145 B** | 120 kB | **yes, at 120 kB** |
| `/q/[token]`, the quote by its link            | 173,365 B → **158,952 B** | 170 kB | **yes, at 170 kB** |
| `/r/[token]`, the receipt by its link (F10o)   | **111,771 B**             | 120 kB | **yes, at 120 kB** |
| `/quote`, the request-for-quote form           | 166,901 B → **165,426 B** | 170 kB | yes                |
| `/p/[slug]`                                    | 157,159 B → 155,764 B     | none   | no                 |
| `/checkout`                                    | 207,849 B → 206,274 B     | none   | no                 |

**The quote link page is under 170 kB counted whole, enforced** (the owner, 2026-11-19: its 170 kB covers the whole first load, the layout's scripts included). Counted whole it loaded 174,360 bytes on F10m's first build and 173,365 after the header's change (held by a ratchet at 173,369 B, now gone); its own page was 169.7 kB.

- **The accept and decline confirmations load when the customer starts to answer** (`components/quote/QuoteConfirm.tsx`, through `next/dynamic` from `QuoteAnswer`): on the first focus on the name or an answer button, or on the tap itself. They were Radix Dialog with its focus trap and layers (about 12 kB) and `Textarea`, in the page's first load for every customer who only reads the quote. 14.4 kB: the whole first load is 158,952 B, the page 155.3 kB.
- What did not change: the confirmation repeats the quote, its version, the API's total and the name; a refusal stays on the page in words; Radix returns focus to the button that opened the dialog.

### Measured in F13 with Lighthouse (2026-12-02)

The production build against the mock, simulated 3G (300 ms, 700 Kbps, 4x CPU), 360 px at twice the density, median of three. Bytes are transfer as Lighthouse counts them (KB of 1,024).

| Page                      | Largest paint | Script   | Page, without photographs | Accessibility |
| ------------------------- | ------------- | -------- | ------------------------- | ------------- |
| `/`                       | 1,596 ms      | 116.9 KB | 173.7 KB                  | 100           |
| `/c/meat`                 | 1,592 ms      | 116.9 KB | 169.6 KB                  | 100           |
| `/p/goat-meat-15-kg-pack` | 1,522 ms      | 157.0 KB | 198.4 KB                  | 100           |

What the first run found, and what was cut or fixed:

- **The listing asked for each card's 640 px photograph** (31.9 KB declared) where its 320 px one (9.2 KB) fills the card: the grid's `sizes` said "half the screen" for a card that is 158 px wide at 360 px. Ten cards were about 319 KB of photographs, the page about 500 KB. `GRID_PHOTO_SIZES` now gives each column's real width; with ten thumbs the listing is about 262 KB. `storefront.spec.ts` asserts a phone at twice the density asks only for thumbs. The photographs come from `media.hakoremfarms.com`, which a local run cannot reach, so their bytes are from the API's declared sizes until staging.
- **The root error boundary was in every page's first load and not counted.** It drew `ErrorState` and `Button`, which brought `cn` and tailwind-merge (10.2 kB) with them: script was 128.7 KB on the listing. It now draws the same markup in plain classes (`PlainErrorState`, its markup tested equal to `ErrorState`'s), and `pnpm budget:storefront` counts the boundary: the listing pages' whole first load is 116.2 kB of 120.
- **Accessibility was 98 on the listing:** the cards' names are level-three headings under the page's level-one. The results now carry a level-two heading for screen readers.
- The product page's script, 157 KB, warned against the provisional 120 KB. **The owner set its own limit on 2026-12-03: 160 KB, a failure above it**, and made the listing's 120 KB a failure too. Measured again the same day, all three pages passed with the script assertions as errors (product page 157.0 KB of 160, listings 116.9 KB of 120); a run against those saved results with the product limit lowered to 150 KB failed, as it should. `pnpm budget:storefront` budgets `/p/[slug]` at 160 kB the same day (156,104 B counted whole).

## Console

Set on 2026-11-14 when the till and the back office became two documents (ADR 0030). The numbers were confirmed by the owner the same day (A-F3-17, resolved), and changing one is an owner decision. Vite's 500 kB chunk warning is the bundler's default, not this budget, and it is switched off.

### The rule: the till loads its sale screen and nothing else

The till's **initial load is its shell and the sale screen** (the `/pos` index route). Every other till route is loaded on demand with `lazyScreen(...)` in `apps/console/src/pos/routes.tsx`. That includes the sign-in screens today, and in F9: hold and recall, returns, shift open and close, and anything else that is not needed to ring up an item. Set by the owner on 2026-11-14, while the till had one screen (ADR 0031).

- **The budget does not grow to fit F9.** F9 fills the till with routes, not with initial load.
- **A feature inside the sale screen** that is not needed for the first item (split tender, for example) is a candidate for loading on first use too. F9 decides that per feature, against the number below.
- **Enforced twice:**
  - `apps/console/src/routing/routes.test.ts` fails if any till route other than the sale screen and the hand-off is not a `LazyScreen`.
  - `pnpm budget:console` budgets the initial load only, so an eager screen shows up as initial bytes.
- **Offline:** an on-demand chunk must still open with the network off. The service worker precaches all of them (F13; `docs/DEPLOYMENT.md` section 2).

### The numbers

Gzipped, for each document's **initial load**: what the browser must fetch before the first screen renders. That is the entry chunk, every chunk it imports statically, the catalogue namespaces it loads at boot (`ENTRY_NAMESPACES` in `apps/console/src/app/entries.ts`) and its stylesheet. 1 kB is 1,000 bytes. What loads on demand is reported beside it, not budgeted.

| Document                                                             | Script budget | Style budget | Measured (initial script, style; on demand)             |
| -------------------------------------------------------------------- | ------------- | ------------ | ------------------------------------------------------- |
| The till, `pos.html`                                                 | 250 kB        | 15 kB        | 195.8 kB, 10.7 kB; 42.8 kB in 7 chunks                  |
| Back office, `index.html`                                            | 300 kB        | 15 kB        | 266.1 kB, 10.7 kB; none                                 |
| Investor portal, `investor.html`, its own build (ADR 0058, A-F12-02) | 250 kB        | 15 kB        | 213.3 kB, 12.7 kB; 54.8 kB in 8 chunks on demand (F12b) |

And two rules that are not numbers: **the till's initial load does not contain the back office's entry chunk**, and **the investor portal is its own build**: the console's build holds no `investor.html`, and the portal's holds no entry of the console's (ADR 0058, F12b).

How the measurement got here:

- **At the split** (whole document, namespaces not counted), the till was 229.6 kB and the back office 253.2 kB.
- **The till fell to 195.8 kB** once its sign-in screens became lazy. They took the form libraries (`zod`, `react-hook-form`) and the sign-in screens out of its initial load.
- **The back office reads higher, 266.1 kB.** It now counts the namespaces it loads at boot (about 8 kB). The shared code is also split into smaller chunks, which compress slightly less well.

- **F9: the till grew from 190.8 kB to 240.2 kB** (`pnpm budget:console`, 2026-11-16), 9.8 kB under its budget. The sale screen now sells: the offline store, queue and sync, the cart arithmetic and hash, the `pos` words, and the sale's own dialogs (an item's weight and price, payment, hold and recall), which bring Radix Select and the money and weight inputs into the initial load. They load with the document on purpose: the sale must complete with the network off even if the connection drops a second after the till starts, before anything could be fetched on demand. The till's other screens (setup, shift, the queue, returns) load on demand, 68.1 kB in 26 chunks, and are fetched once the till is ready (ADR 0043). The next till feature that adds to the sale screen should look here first: the headroom is small.
- **F10j: the till fell from 247.1 kB to 241.8 kB** (`pnpm budget:console`, 2026-11-18), with the same build switches as CI. The refusal words (`refusals`, 12 kB of sentences, out of `common`) and the shift screens' words (`posShift`, out of `pos`) are namespaces of their own, fetched with the till's other screens once the sale screen is up (`TILL_NAMESPACES` in `apps/console/src/pos/routes.tsx`). A refusal that arrives before then waits for its words. The back office loads `refusals` at boot, 279.8 kB to 281.0 kB. The shift screens on 2.5.0 then added 0.3 kB to the till's queue, which must load with it (a fresh cash movement sent alone, a refused open let go): **242.1 kB**, 7.9 kB under budget. The shift screens themselves load on demand.
- **F12: a third document costs the other two.** The investor portal (ADR 0058) shares the design system, the data layer and the sign-in screens with both. The bundler splits that shared code into more, smaller chunks, which compress less well. The till went from 244.9 kB to **247.4 kB** and the back office from 287.4 kB to **291.6 kB**, with the same build without the portal as the comparison. The portal's sign-in screens load with it, as the back office's do: on demand they cost the till 1.5 kB more. The till has 2.6 kB of headroom left. Merging the small shared chunks (Rolldown's `codeSplitting` groups) is the lever, and a decision for the owner.
- **F12b: the portal is its own build, and the till gets its headroom back** (`pnpm budget:console`, 2026-11-23, with the same build switches as CI). The owner approved ADR 0058 with one change: the portal is its own build on its own subdomain. The console's build now holds only the till and the back office, so its shared code splits as it did before F12:

  | Document                  | F12, three documents in one build | F12b, the portal on its own | Change   | Headroom          |
  | ------------------------- | --------------------------------- | --------------------------- | -------- | ----------------- |
  | The till, `pos.html`      | 247.4 kB                          | **244.9 kB**                | −2.5 kB  | 2.6 → **5.1 kB**  |
  | Back office, `index.html` | 291.6 kB                          | **287.4 kB**                | −4.2 kB  | 8.4 → **12.6 kB** |
  | Investor portal           | 225.2 kB                          | **213.3 kB**                | −11.9 kB | 24.8 → 36.7 kB    |

  Styles are 12.7 kB in each, unchanged. The till's and the back office's figures are exactly F12's "without the portal" comparison. The portal falls further because its own build no longer shares chunks with the till's sale screen. What the till loads on demand is unchanged (80.4 kB in 34 chunks); the back office's falls from 294.7 kB in 159 chunks to 293.8 kB in 156. The chunk-merging lever is not needed for this and was not tried.

- **F10o: the till grew from 244.9 kB to 246.2 kB** (`pnpm budget:console`, 2026-11-23, with the same build switches as CI), 3.8 kB under its budget. The sale screen gained the supervisor's PIN approval in the line editor (the PIN field and its check, already in the till for offline mobile money, now reached from the line editor too), the receipt token and each animal's band. The driver's cash hand-in is on the shift screen, which loads on demand. The back office is 288.0 kB (+0.6 kB, the quote links and stock words). The headroom is now small: the next sale-screen feature should look at the chunk-merging lever first.
- **F10p: the chunk-merging lever was tried and not kept** (the owner, 2026-11-24: "keep it only if none of them gets larger"). Measured on the same build before any change (`pnpm budget:console`, `pnpm budget:storefront`): the till 246.3 kB, the back office 288.4 kB, the investor portal 213.6 kB, the shop's listing pages 112.2 kB, `/quote` 165.8 kB, `/q/[token]` 159.4 kB, `/r/[token]` 111.8 kB. The till's initial load is 36 chunks, 28 of them under 2 kB gzipped: design-system components and icons that the till and different back-office screens share in different combinations. Rolldown 1.2's `output.codeSplitting.groups` was tried in eleven shapes:
  - One group of every initial module, by the documents that load it (`tags: ['$initial']`, `entriesAware`), merging subgroups under a threshold: at 16 kB the till falls to **243.1 kB** in 12 chunks and the back office to **282.5 kB**, the best of every shape. But the merge folds the sign-in code, which the till loads on demand and the back office at boot, into the back office's entry chunk. The till then reaches that entry: signing out at the till would fetch and run the back office's entry, and what the till loads on demand rises from 80.9 kB to 368.3 kB. That breaks the rule that the till never loads the back office's own code (ADR 0030; `e2e/specs/console/entries.spec.ts`). Keeping the sign-in code, the app shell and the form libraries out of the group, with or without their dependencies, does not stop it (till 243.1 to 244.9 kB, still reaching the entry).
  - The same at 4 kB and 64 kB: the same fault (the till 243.7 and 241.5 kB; the back office 286.2 and 293.6 kB). At 0 the merge does nothing useful: the till 247.4 kB, larger.
  - One group of the initial modules shared by two entries or more, or of `packages/ui` and the icons only: the till grows to 254.5 to 288.4 kB, over its budget, because the group gives it code only back-office screens use.
  - The storefront is a separate Next build and none of this touches it: its figures are unchanged.

  **So the lever is not kept, and the console's build is as it was.** The next lever is the owner's: what the sale screen loads at boot, or the till's budget, both owner decisions.

- **F10p: the till grew from 246.3 kB to 247.1 kB** (`pnpm budget:console`, 2026-11-25), 2.9 kB under its budget: a business buyer's name and TIN in the payment dialog (2.26.0), which must work with the network off, so it is in the sale screen. The invoice paid at the till is on the shift screen, on demand. The back office is 288.8 kB (+0.8 kB: the refusal words it loads at boot, and the routes of the standing orders), its on-demand code 303.9 kB in 157 chunks. The investor portal is unchanged at 213.6 kB. The shop's checkout is 207.1 kB (+0.5 kB, card), not budgeted; every budgeted shop page is unchanged.

- **F10q: the till falls from 247.0 kB to 239.3 kB, 10.7 kB under its budget** (`pnpm budget:console`, 2026-11-25, with CI's build switches; 247.0 is F10p's build on contract 2.52.0). The owner's rule (2026-11-25): before the next sale-screen feature, free at least 10 kB by moving rarely used pieces out of the till's first load, or stop and report if that cannot be done without harm. Read from the build's source maps, the till's first load is 36 chunks: `react-dom` (about 62 kB gzipped), the operation table (12 kB), `react-router` (28 kB), `i18next` (13 kB), `@tanstack/query-core` (10 kB), `tailwind-merge` (8.5 kB), Radix Select with floating-ui (about 10 kB), and the till's own code. Radix Select stays: the sale screen uses it on every weighed line (the weight's source), for a price's reason, for the mobile money network and for the supervisor's PIN. Three changes, none of which changes what the till does:

  | Change                                                                                                                                                                                                                                             | Till         | Back office  | Investor portal |
  | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------ | --------------- |
  | Before                                                                                                                                                                                                                                             | 247.0 kB     | 288.8 kB     | 213.6 kB        |
  | The operation table travels packed, its permissions in a table only the tests read (ADR 0059)                                                                                                                                                      | −4.3 kB      | −4.3 kB      | −4.4 kB         |
  | The words only the till's on-demand screens and parts read (the queue, returns, setup, the lock screen, the receipt's printer and link) move from `pos` to `posScreens`, fetched with those screens (`TILL_NAMESPACES`), as `posShift` was in F10j | −2.4 kB      | +0.1 kB      | 0               |
  | The back office's navigation words move from `shell` to `nav`, which only the back office loads at boot                                                                                                                                            | −1.0 kB      | +1.2 kB      | −0.9 kB         |
  | **After**                                                                                                                                                                                                                                          | **239.3 kB** | **285.8 kB** | **208.3 kB**    |
  - **On demand,** the till's code is unchanged, and `posScreens` arrives with the screens it serves. A part that renders before its words have arrived waits for them under its own Suspense boundary, as every lazy part already does for its code.
  - **The back office** gains one more small catalogue at boot. Its first load still falls by 3.0 kB.
  - `apps/console/src/app/entries.test.ts` fails if the moved words come back into the till's first load.

- **The receipt by its link (CR-033) is under the listing pages' 120 kB, enforced.** It is read on the server and has no island: it loads the layout's scripts and the error state's retry, 111,771 B counted whole, its own page 423 B.

Not counted: the service worker and the icons.

### How it is enforced

`pnpm budget:console`, after `pnpm build:console`, in CI and by hand.

- **What it reads:** `apps/console/dist/.vite/manifest.json` and `apps/console/dist-investor/.vite/manifest.json`, the chunk graphs Vite writes with `build.manifest` for the console's build and the portal's (`pnpm build:investor`, ADR 0058). Build both first.
- **What it does:** walks each document's static imports, adds the boot namespaces, gzips the files, and prints the initial load against the budget, with the on-demand total beside it.
- **When it fails:** exit 1 if an initial load is over budget, if the till's initial load contains the back office's entry chunk, if the console's build holds `investor.html`, or if the portal's build holds an entry of the console's.
- **Where the numbers live:** `CONSOLE_BUDGET` in `apps/console/scripts/check-budget.ts` and the table above. Change both together.
- **On the wire:** `e2e/specs/console/entries.spec.ts` checks the same rules from the requests a fresh till makes. It never requests the back office's chunk or its words, a signed-in till never fetches the sign-in chunk, and signing out fetches it.

### Where the bytes are

Most of either initial load is the foundation both documents share. The largest parts, by source size, are `react-dom`, `react-router`, `@tanstack/query-core`, the generated operation table in `packages/api-client`, `tailwind-merge` and `i18next`. The form libraries now sit only in the back office's initial load and in the till's on-demand sign-in chunk.

- **The till has 54 kB of headroom.** It is for whatever the sale screen itself needs in F9. Past that, look at the shared code first.
- **The back office has 34 kB.** It is for F4 to F6. When it gets close, each back office area loads on demand rather than the budget rising.
