# 0061. The console's worker caches each build whole, never the API, and a till reloaded with no network starts locked

- Status: accepted (the owner, 2026-12-03, on the F13 part one report), with two additions below: the update notice when a new version is cached (built), and a reload at the next safe moment when the API no longer serves the running version (waits for CR-069).
- Date: 2026-12-02
- Session: F13
- Supersedes: ADR 0013's worker ("caches nothing yet"). Revisits: ADR 0026's note on the worker. Ends: ADR 0047's "a till reloaded with no network still does not start".

## Context

F13 asks for a service worker with an explicit strategy per route class, an update flow that cannot lose a cart or an open sale, and a till that boots with the network off (BUILD_PROMPT F13, DEPLOYMENT section 2, ADR 0031, ADR 0032). Until now `public/sw.js` installed and did nothing: the console needed the network to load, and a till reloaded offline showed the browser's own error page.

Three facts shape the answer. Every file a build makes has a hashed name except the two documents and the public files. The till's cart lives in memory on the sale screen, so any reload loses it. And the session lives in cookies the browser sends to the server: with no server, the console cannot learn who is signed in, so the till's sign-in check fails and it shows "We could not check your session".

## Options considered

1. **`vite-plugin-pwa` (Workbox).** Generates the worker and its precache list. A new build dependency, and its strategies would still need writing by hand for the till's rules.
2. **A worker template in the repository, filled in by a small Vite plugin.** No dependency; the whole worker is about a hundred lines anyone can read.
3. **Network only, cache the documents alone.** The on-demand chunks would be missing offline, which DEPLOYMENT section 2 forbids.

For the till's offline start:

a. **Keep the till refusing to start offline.** Safe, and useless the morning the router is down.
b. **Keep a copy of the last session on the till and start from it, locked, on the shift's cashier's PIN.**
c. **Start unlocked from the copy.** Anyone holding the tablet could sell as the cashier.

## Decision

Option 2 and option b.

**The worker** (`apps/console/sw/worker.js`, written to `dist/sw.js` by `serviceWorkerPlugin` in `vite.serviceWorker.ts`):

| Route class                                                                    | Strategy                                                                                                                                                       |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A page (a navigation)                                                          | The network, within 4 seconds and below 500; otherwise the cached document: `pos.html` for `/pos` and `/pos/...` (ADR 0030), `index.html` for everything else. |
| A file this build made: scripts, styles, the font, the manifest, the icons     | Cached at install, all or nothing, and served from the cache; fetched and kept if somehow missing.                                                             |
| The API (`HK_API_BASE_URL` on this origin), any other origin, anything not GET | Not touched: the browser sends it as if there were no worker. A sale, a stock figure or a session is never answered from a cache.                              |

- **The list** is every file in the build but source maps and Vite's manifest, plus the public files: 245 files, about 3 MB before compression, once per version. That covers every on-demand till and back-office chunk and every namespace chunk (ADR 0031, ADR 0032).
- **The version** is a hash of every listed file's name and contents, so any change makes a new worker and a new cache, and the old cache is deleted when the new worker takes over.
- **An update waits.** The new worker installs beside the old one and does not take over by itself (no `skipWaiting` at install). `app/update.ts` notices it and the shells say "A new version of the console is ready" with "Reload to update". The till's sale screen holds the update while its cart has a line: the button is not offered and the words say to finish or hold the sale first. Only the person's tap sends `SKIP_WAITING`, and the page reloads once the new worker is in charge. A till open all day asks for a new version every hour.
- **The investor portal** registers no worker (ADR 0058), and its build has no public directory, so it ships none.

**The till's offline start:**

- The till keeps the session the server last sent in its own store (`TillMeta.session`), told by `AuthProvider` through `deviceSession.keep` on every session and on its end. The copy holds who is signed in, their permissions and the CSRF token, never a password, a PIN or a cookie. It is forgotten with the PINs at sign-out, and on expiry.
- When the sign-in check cannot reach the server (a `NetworkError`, never a refusal), `AuthProvider` asks `deviceSession.restore`. The till answers with the copy only when all of these hold: an enrolled device, an open shift, the copy is the shift's cashier's, the session's own end date (`refreshExpiresAt`) has not passed, and that cashier's PIN check here is strong and not locked out (ADR 0047). It **locks the till first**, so nothing is sold until that cashier's PIN opens it. Anything less starts nothing and the words are the same as before.
- From then the silent refresh runs as for any session. When the server answers, its session replaces the copy; when it refuses, the till signs out and its queue stays (OFFLINE_SYNC section 11).
- Only the till document passes a device session (`pos/main.tsx`). The back office still needs the server to start, and now says so on its own page rather than the browser's.

**Tests.** `serviceWorkers: 'block'` is the e2e default, so no other spec runs with a worker; `pwa.spec.ts` and `service-worker.spec.ts` allow it. The second proves the list and the cache, that sign-in with the worker in charge still reaches the test's fake API, both documents offline, the till's locked offline start through a sale sent once on reconnect, and that a till whose cashier signed out does not start. `till.pin.test.ts`, `AuthProvider.test.tsx` and `update.test.ts` cover the rules.

## The owner's additions (2026-12-03)

1. **"Update ready" when a new version is cached.** Built in F13 part one, and kept: once the new worker has cached the whole build and waits, both shells say "A new version of the console is ready" with "Reload to update". The till holds the button back while a sale has a line.
2. **A reload the person does not ask for, only when the API requires it.** When the API's oldest supported client is newer than the running console, the console reloads into the new version at the next safe moment, never during a sale and never with an unsynced queue. The rule, to build once the contract carries the field (CR-069, `Health.minimumClientContract`):
   - The running version is the contract version the console's client was generated from (`CONTRACT_VERSION`), compared as a semantic version. No new build setting.
   - The console reads `getHealth` when a document starts, every hour with the worker's check, and when the network comes back.
   - **A safe moment:** on the till, no sale with a line and nothing in the offline queue waiting to send; in the back office, the next move between screens, and never with the driver's run unsent. The queue is in IndexedDB and would survive a reload, but a new version must not be the one to meet an old version's records.
   - It takes the waiting worker first (`SKIP_WAITING`), so the reload lands on the new build. If the newest build it can fetch is still older than the minimum, it says so in words on the page and does not reload again for that minimum: no reload loop.
   - Until then, nothing reloads by itself, as before.

## Consequences

- ADR 0026's note holds: the worker never answers an API request, so `context.route` still sees every one where a spec allows the worker.
- A till's first visit downloads the whole console once per version. On a weak signal the first install is slow; every later start is from the device.
- A till stolen with its cashier's session copy still needs that cashier's PIN, with five wrong tries at most (ADR 0047). A copy whose session the server ended stays on the device until the next online check, but it opens nothing the PIN does not, and the server refuses its sales' sync without a live session.
- The cart is still in memory: a reload the person chooses loses an unsaved cart, as before. The update flow never chooses one.
- Revisit if the till's cart moves to the store, or if the backend issues a device session of its own.
