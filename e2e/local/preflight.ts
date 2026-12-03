import { ROLES, person } from './people';

/** The API at the address the contract lists for local development (ADR 0063). */
const HEALTH = 'http://localhost:3000/v1/health';

/**
 * Before the local suite: the API answers on this computer, and every role has a login. Each failure is
 * said in words with what to do, rather than as thirty timeouts.
 */
export default async function preflight(): Promise<void> {
  let status: number;
  try {
    status = (await fetch(HEALTH)).status;
  } catch {
    throw new Error(
      `The API is not answering at ${HEALTH}. Start it with the backend's guide to running it locally, then run pnpm test:e2e:local again.`,
    );
  }
  if (status >= 500) {
    throw new Error(
      `The API at ${HEALTH} answers ${status}: it is up but unhealthy. Check its logs.`,
    );
  }
  const missing: string[] = [];
  for (const role of ROLES) {
    try {
      person(role);
    } catch (error) {
      missing.push((error as Error).message);
    }
  }
  if (missing.length > 0) throw new Error(missing.join('\n'));
}
