/**
 * `pnpm serve:local` (docs/LOCAL_TESTING.md, ADR 0063): serves the three apps built by `pnpm build:local`
 * against the API running on this computer, on the addresses the guide gives, until Ctrl+C.
 *
 * - The console (back office and till): http://localhost:4173
 * - The investor portal, on a host name of its own so its cookies never meet the console's:
 *   http://127.0.0.1:4174
 * - The shop: http://localhost:3100 (the API has 3000)
 *
 * Each forwards `/api` to the API at http://localhost:3000, as the reverse proxy does online. It checks the
 * API answers first and says so in words when it does not.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HEALTH = 'http://localhost:3000/v1/health';

const SERVERS = [
  {
    name: 'The console (back office and till)',
    url: 'http://localhost:4173',
    built: 'apps/console/dist/index.html',
    command: 'pnpm exec vite preview --port 4173 --strictPort',
    cwd: 'apps/console',
  },
  {
    name: 'The investor portal',
    url: 'http://127.0.0.1:4174',
    built: 'apps/console/dist-investor/investor.html',
    command:
      'pnpm exec vite preview --config vite.investor.config.ts --host 127.0.0.1 --port 4174 --strictPort',
    cwd: 'apps/console',
  },
  {
    name: 'The shop',
    url: 'http://localhost:3100',
    built: 'apps/storefront/.next/BUILD_ID',
    command: 'pnpm exec next start --port 3100',
    cwd: 'apps/storefront',
  },
];

const started: ChildProcess[] = [];

function stopAll(): void {
  for (const child of started) {
    if (child.pid === undefined) continue;
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
}

async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url)).status < 500;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  if (!(await answers(HEALTH))) {
    throw new Error(
      `The API is not answering at ${HEALTH}. Start it first, with the backend's guide to running it locally.`,
    );
  }
  for (const server of SERVERS) {
    if (!existsSync(`${ROOT}${server.built}`)) {
      throw new Error(`${server.name} is not built. Run pnpm build:local first.`);
    }
  }
  for (const server of SERVERS) {
    const child = spawn(server.command, {
      cwd: `${ROOT}${server.cwd}`,
      shell: true,
      stdio: 'ignore',
      detached: true,
    });
    started.push(child);
  }
  for (const server of SERVERS) {
    let up = false;
    for (let waited = 0; waited < 60_000 && !up; waited += 500) {
      up = await answers(server.url);
      if (!up) await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!up) throw new Error(`${server.name} did not start at ${server.url} within a minute.`);
  }
  console.log('\nAgainst the API at http://localhost:3000:\n');
  for (const server of SERVERS) console.log(`  ${server.name.padEnd(36)} ${server.url}`);
  console.log(`  ${'The till'.padEnd(36)} http://localhost:4173/pos`);
  console.log('\nCtrl+C stops all three.');
}

process.on('SIGINT', () => {
  stopAll();
  process.exit(0);
});
process.on('SIGTERM', () => {
  stopAll();
  process.exit(0);
});

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  stopAll();
  process.exit(1);
});
