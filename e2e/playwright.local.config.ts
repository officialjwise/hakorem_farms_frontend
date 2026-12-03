import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import mockRun from './playwright.config';
import { CONSOLE_URL, INVESTOR_URL } from './support/hosts';

/**
 * `pnpm test:e2e:local`: the local suite (`local/`) against the API running on this computer, with the
 * backend's demo data, instead of the mock (docs/LOCAL_TESTING.md, ADR 0063). `pnpm build:local` builds
 * the three apps for it first: each calls `/api/v1` on its own address, and its server forwards `/api` to
 * the API at http://localhost:3000, as the reverse proxy does online. The logins come from
 * `e2e/.env.local`, which git ignores (`e2e/.env.example` lists what to set).
 *
 * The same addresses as the mock run: the console on localhost:4173, the investor portal on its own host
 * name, 127.0.0.1:4174, so its cookies never meet the console's, and the shop on localhost:3100.
 *
 * One worker, no retries: the specs share one database and one sign-in limit, and a failure on real data
 * is read, not retried.
 *
 * `HK_LOCAL_REHEARSAL=1` runs the same specs against the mock builds and the fake API (`local/test.ts`),
 * for a session with no backend. It proves the specs drive the screens, nothing about the real API.
 */
const REHEARSAL = process.env['HK_LOCAL_REHEARSAL'] === '1';
const LOGINS = new URL('./.env.local', import.meta.url).pathname;
if (!REHEARSAL && existsSync(LOGINS)) process.loadEnvFile(LOGINS);

export default defineConfig({
  testDir: './local',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  globalSetup: REHEARSAL ? undefined : './local/preflight.ts',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 360, height: 740 },
    trace: 'retain-on-failure',
    // As the mock run: the worker never answers the API, and specs not about it run without it.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'console', testMatch: /(back-office|till)\.spec\.ts/, use: { baseURL: CONSOLE_URL } },
    { name: 'investor', testMatch: /investor\.spec\.ts/, use: { baseURL: INVESTOR_URL } },
    { name: 'storefront', testMatch: /shop\.spec\.ts/, use: { baseURL: 'http://localhost:3100' } },
  ],
  webServer: REHEARSAL
    ? mockRun.webServer
    : [
        {
          command: 'pnpm exec vite preview --port 4173 --strictPort',
          cwd: '../apps/console',
          url: CONSOLE_URL,
          reuseExistingServer: true,
          timeout: 60_000,
        },
        {
          command:
            'pnpm exec vite preview --config vite.investor.config.ts --host 127.0.0.1 --port 4174 --strictPort',
          cwd: '../apps/console',
          url: INVESTOR_URL,
          reuseExistingServer: true,
          timeout: 60_000,
        },
        {
          command: 'pnpm exec next start --port 3100',
          cwd: '../apps/storefront',
          url: 'http://localhost:3100',
          reuseExistingServer: true,
          timeout: 60_000,
        },
      ],
});
