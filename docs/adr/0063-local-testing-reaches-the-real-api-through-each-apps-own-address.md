# 0063. Local testing reaches the real API through each app's own address, as production does

- Status: accepted (F13, the owner's brief of 2026-12-03: the deployment is on hold and the owner tests everything locally first)
- Date: 2026-12-03
- Session: F13 (local testing)
- Extends: ADR 0019 (one variable decides the API), ADR 0025 (the mock in a browser), ADR 0058 (the portal's own host), DEPLOYMENT section 4 (no CORS)

## Context

The owner will test the console, the till, the shop and the investor portal on a Mac against the API running locally with the backend's demo data, before anything is deployed. Online, every app calls the API at `/api/v1` on its own host, through the reverse proxy: same-origin, no CORS, each app's session cookies host-only on its own host (DEPLOYMENT sections 4 and 7). Three facts shape a local copy of that:

- The API listens on `http://localhost:3000/v1`, the contract's local server, which is also the port Next's dev server takes by default.
- The investor portal's build refuses any API address but a path on its own host (`ownAddress.ts`), and since 2.63.0 the API signs an investor in only on the portal's own host where it is configured to.
- Cookies are kept per host name, not per port: two apps on `localhost` share one cookie jar.

## Options considered

1. **Each build calls the API's absolute address, `http://localhost:3000/v1`.** Cross-origin from every app, so the API would need CORS, which the system has nowhere (DEPLOYMENT section 4), and the portal's build refuses it.
2. **A local reverse proxy in front of everything (Caddy or a Node script).** The closest copy of production, and one more program for the owner to install and run.
3. **Each app's own server forwards `/api` to the local API, as Caddy's `handle_path /api/*` does.** The console's and the portal's Vite preview servers already forward `/mock` to Prism (ADR 0025); `/api` is a second rule beside it. The shop's `next start` forwards it with a rewrite.

## Decision

Option 3.

- **Builds:** `pnpm build:local` builds the console and the portal with `HK_API_BASE_URL=/api/v1` (production's value) and the shop with `http://localhost:3100/api/v1`, its own address, as production's shop uses its own absolute address (DEPLOYMENT section 4). The console's `HK_SHOP_URL` is `http://localhost:3100`. HK_API_BASE_URL still decides the API (ADR 0019): the forwarding answers only a build that calls `/api`.
- **Forwarding:** `localApiProxy()` in `apps/console/vite.shared.ts` adds `/api/...` to `http://localhost:3000/...` on both Vite builds' dev and preview servers, keeping the browser's `Host` as Caddy does. The portal's page routing lets `/api` through as it lets `/mock`. `apps/storefront/next.config.ts` adds the same rewrite only when the build's API is exactly `http://localhost:3100/api/v1`; no other build forwards anything.
- **Addresses:** the console (back office and till) on `http://localhost:4173`, the investor portal on `http://127.0.0.1:4174`, a host name of its own so its cookies never meet the console's (as in the e2e run, `e2e/support/hosts.ts`), the shop on `http://localhost:3100`. `pnpm serve:local` serves the three. Chrome keeps the API's `__Host-` cookies on `http://localhost` and `http://127.0.0.1` (checked in this session), so no certificate is needed.
- **The e2e command:** `pnpm test:e2e:local` runs `e2e/local/` with `playwright.local.config.ts` against those builds and the real API: every staff role opens every page of its own menu, the till sets up, opens a shift and sends one cash sale, the investor opens every portal page, and a visitor reaches checkout with a real cart. The mock suite (`pnpm test:e2e`) cannot run against real data: it scripts the API's answers. Logins come from `e2e/.env.local`, which git ignores; nothing secret is committed. `HK_LOCAL_REHEARSAL=1` runs the same specs against the mock builds and the fake API, so a session with no backend can prove they drive the screens.

## Consequences

- The local API must allow the three origins for its `Origin` check on writes: `http://localhost:4173`, `http://127.0.0.1:4174` and `http://localhost:3100` (and the dev servers' `http://localhost:5173` and `http://127.0.0.1:5174` if used). That is the backend's guide's to configure.
- The shop and the console share the host name `localhost`, so their cookies share one jar on the Mac, which never happens online. Their cookie names differ, so nothing breaks; the guide says to use a separate Chrome profile per person played, which also keeps two staff sessions apart.
- Each run of the till test enrols a new device and opens a shift on it; a manager revokes test devices in the back office.
- Revisit if the backend's local API moves off `http://localhost:3000`, or if staging's end-to-end run (`test:e2e:staging`, F13 part two) wants the same specs: they take their addresses from the config, so pointing them at staging is a second config, not new specs.
