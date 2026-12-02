/**
 * The API as the end-to-end suite sees it (ADR 0026). The console build under test talks to `/mock`
 * (`HK_API_BASE_URL=/mock`, ADR 0025), and every request to it comes through here first:
 *
 * 1. **The eight auth operations** are answered by the fake auth server, the same one the console's unit
 *    tests use (`apps/console/src/test/fakeAuthServer.ts`). It keeps sessions, rotation, lockout, TOTP and
 *    CSRF, which Prism cannot, because Prism keeps no state.
 * 2. **Any other operation** is found in the generated `operationManifest` by method and path, then:
 *    - public: sent on to Prism;
 *    - no live session behind this browser's cookies: Prism with `Prefer: code=401`, so the contract's own
 *      401 comes back;
 *    - the session lacks the operation's `x-permission`: Prism with `Prefer: code=403`, the contract's own 403;
 *    - the operation needs step-up and the session has none in the last five minutes: the fake's own 403
 *      `STEP_UP_REQUIRED` (API.md 3.4), because step-up is session state Prism does not keep;
 *    - otherwise: on to Prism through the `/mock` proxy, which answers from the contract's examples.
 *      Prism's lists never end: every page says `hasMore: true` with the SAME `nextCursor`, whatever cursor
 *      it was asked with. A page whose `nextCursor` is the cursor it was asked with comes back as the last
 *      page, or `useApiAllPages` would meet its hard cap on every read (ADR 0028). The integration
 *      tests' harness does the same.
 *
 * The cookie jar is the fake's, one per browser context and host, so nothing depends on how Chromium treats
 * a Set-Cookie on a fulfilled response. A reload keeps it; a new context starts empty, like a new browser.
 * The session cookies are host-only (`__Host-`), so a session signed in on the console's host is never sent
 * from the investor portal's, and the other way round (ADR 0058): each host has its own jar.
 */
import {
  operationManifest,
  operationPermissions,
  type RequestedOperation,
  type components,
} from '@hakorem/api-client';
import type { BrowserContext, Page, Route } from '@playwright/test';
import {
  createFakeAuthServer,
  type CookieJar,
  type FakeAuthServer,
} from '../../apps/console/src/test/fakeAuthServer';
import { CONSOLE_URL, INVESTOR_URL } from './hosts';

/** One broken rule of an error envelope, as the contract's `ErrorDetail` writes it. */
type ErrorDetail = components['schemas']['ErrorDetail'];

/** The same-origin path the e2e build's HK_API_BASE_URL names. */
export const API_PATH = '/mock';

interface Operation {
  id: string;
  method: string;
  /** The contract's path template, for example `/investor/me`. */
  path: string;
  pattern: RegExp;
  /** Path parameters in the template: fewer is a more literal match. */
  params: number;
  permission: string | null;
  public: boolean;
}

const OPERATIONS: Operation[] = Object.entries(operationManifest).map(([id, row]) => ({
  id,
  method: row.method.toUpperCase(),
  path: row.path,
  pattern: new RegExp(`^${row.path.replace(/\{[^}]+\}/g, '[^/]+')}$`),
  params: (row.path.match(/\{/g) ?? []).length,
  permission: operationPermissions[id as keyof typeof operationPermissions],
  public: row.public,
}));

/** The operation a request is for. `/iam/users/me`-style literals beat `{id}` templates. */
export function findOperation(method: string, path: string): Operation | undefined {
  return OPERATIONS.filter((op) => op.method === method && op.pattern.test(path)).sort(
    (a, b) => a.params - b.params,
  )[0];
}

/**
 * Operations whose description grants a second permission besides `x-permission`. `uploadFile` takes
 * `platform.file.upload.evidence` for an `EVIDENCE` file (1.31.0, the Farm hand). The fake does not read
 * the multipart body, so it lets that holder through for any purpose; the console only asks it for
 * evidence.
 */
const ALTERNATIVE_PERMISSIONS: Record<string, readonly string[]> = {
  uploadFile: ['platform.file.upload.evidence'],
};

/** A permission code as `x-permission` writes one (`iam.user.read`), not a sentence about one. */
const PERMISSION_CODE = /^[a-z]+(\.[a-z_]+)+$/;

export type Outcome =
  | 'fake'
  | 'prism'
  | 'prism-401'
  | 'prism-403'
  | 'step-up-403'
  | 'requested'
  | 'requested-401'
  | 'requested-403';

export class FakeApi {
  /** The API is configured with the portal's host (2.63.0): each sign-in is refused on the other's. */
  readonly server: FakeAuthServer = createFakeAuthServer({
    investorPortalHost: new URL(INVESTOR_URL).host,
  });
  /** This browser's cookies for the API, one jar per host the page was served from (ADR 0058). */
  private readonly jars = new Map<string, CookieJar>();

  /** The cookies this browser holds on one host, for example `127.0.0.1:4174`. */
  jarFor(host: string): CookieJar {
    let jar = this.jars.get(host);
    if (jar === undefined) {
      jar = {};
      this.jars.set(host, jar);
    }
    return jar;
  }

  /** This browser's cookies on the console's host. */
  get jar(): CookieJar {
    return this.jarFor(new URL(CONSOLE_URL).host);
  }
  /** Every request seen, in order, and what answered it. */
  readonly log: { method: string; path: string; operationId: string | null; outcome: Outcome }[] =
    [];

  private readonly rewrites = new Map<string, (body: unknown, path: string) => unknown>();
  private readonly responders = new Map<
    string,
    { answer: (request: unknown, path: string) => unknown; status: number }
  >();
  private readonly losing = new Set<string>();
  private networkOff = false;

  /**
   * Turns this browser's network off or on (F9). Playwright's offline mode still lets a request reach a
   * route handler, so the fake would answer it; with the network off every API request fails here as it
   * would on a dead connection, before anything is answered. `context.setOffline` is set too, so the
   * browser says it is offline and files fail to load.
   */
  async setNetwork(context: BrowserContext, on: boolean): Promise<void> {
    this.networkOff = !on;
    await context.setOffline(!on);
  }

  /** The next answer to this operation is lost after the server acted on it: the connection resets. */
  loseNextAnswer(operationId: string): void {
    this.losing.add(operationId);
  }
  private readonly requested: {
    operation: RequestedOperation;
    pattern: RegExp;
    answer: (request: unknown, path: string) => unknown;
    status: number;
  }[] = [];
  private readonly prefers = new Map<string, string>();
  private readonly refusals = new Map<
    string,
    { status: number; code: string; message: string; details: ErrorDetail[] }
  >();

  /**
   * Rewrites Prism's answer to one operation for this test only, for a state the contract's single
   * example cannot show (for example a draft whose prices differ from the version in force).
   */
  rewrite(operationId: string, change: (body: unknown, path: string) => unknown): void {
    this.rewrites.set(operationId, change);
  }

  /**
   * Answers one operation from the request it received, after the same session and permission checks, for
   * an answer that depends on what was sent: `syncOfflineSales` answering for the sale ids the till sent,
   * as the server does (the contract's example names other sales). The answer must be the contract's shape.
   */
  respond(
    operationId: string,
    answer: (request: unknown, path: string) => unknown,
    /** The answer's status: 200, or 202 for a write that waits for a second person. */
    status = 200,
  ): void {
    if (!(operationId in operationManifest))
      throw new Error(`${operationId} is not in the contract.`);
    this.responders.set(operationId, { answer, status });
  }

  /**
   * Answers an operation a contract request asks for and the contract does not list yet (ADR 0046), in the
   * requested shape, after the same session and permission checks as every other operation. Prism does
   * not know it, so with no answer installed the request is Prism's 404, as a real API without it would be.
   */
  respondRequested(
    operation: RequestedOperation,
    answer: (request: unknown, path: string) => unknown,
    /** The answer's status: 200, or 202 for a write that waits for a second person. */
    status = 200,
  ): void {
    if (operation.operationId in operationManifest) {
      throw new Error(`${operation.operationId} is in the contract now: use respond().`);
    }
    const pattern = new RegExp(`^${operation.path.replace(/\{[^}]+\}/g, '[^/]+')}$`);
    // The latest answer installed wins, as `respond` replaces an earlier one.
    this.requested.unshift({ operation, pattern, answer, status });
  }

  private readonly stepUpsWhen = new Map<string, (request: unknown) => boolean>();

  /**
   * Asks for a fresh step-up on the requests this says, as the API decides it when asked: `runReport`
   * for a bulk export (the customer list, or any report above 100 rows; 2.54.0), never for the screen.
   */
  requireStepUpWhen(operationId: string, when: (request: unknown) => boolean): void {
    if (!(operationId in operationManifest))
      throw new Error(`${operationId} is not in the contract.`);
    this.stepUpsWhen.set(operationId, when);
  }

  /** Asks Prism for one of the operation's own documented answers, for example `code=202`. */
  prefer(operationId: string, value: string): void {
    this.prefers.set(operationId, value);
  }

  /**
   * Answers one operation with the contract's error envelope for a code it lists in `x-error-codes`, when
   * none of its examples carries that code: for example `approveRequest` refusing the maker
   * (MAKER_CANNOT_CHECK). The test names the code; the screen's words are its own (ADR 0038).
   */
  refuse(
    operationId: string,
    status: number,
    code: string,
    message: string,
    /** The broken rules, as a 422's `details[]` names them (`FULFILMENT_INVALID` with `INEXACT_QUANTITY`). */
    details: ErrorDetail[] = [],
  ): void {
    const manifest = operationManifest[operationId as keyof typeof operationManifest];
    if (manifest === undefined) throw new Error(`${operationId} is not in the contract.`);
    this.refusals.set(operationId, { status, code, message, details });
  }

  async install(context: BrowserContext): Promise<void> {
    await context.route(`**${API_PATH}/**`, (route) => this.answer(route));
  }

  /** Starts Playwright's clock and the fake's together, at the same instant. */
  async installClock(page: Page, time: Date): Promise<void> {
    await page.clock.install({ time });
    this.server.clock.set(time.getTime());
  }

  /** Jumps both clocks. The server's moves first, so a timer the jump fires is answered at the new time. */
  async fastForward(page: Page, ms: number): Promise<void> {
    this.server.clock.advance(ms);
    await page.clock.fastForward(ms);
  }

  private async answer(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith(`${API_PATH}/`)) return route.continue();
    if (this.networkOff) return route.abort('internetdisconnected');
    const path = url.pathname.slice(API_PATH.length);
    const method = request.method();
    // The API is same-origin on each host (DEPLOYMENT.md section 4): its cookies are that host's.
    const jar = this.jarFor(url.host);
    // A file upload (multipart/form-data) is not the fake's business and is not JSON: only JSON is parsed.
    const isJson = (request.headers()['content-type'] ?? '').startsWith('application/json');
    const text = isJson ? (request.postData() ?? '') : '';

    const answer = this.server.handle(
      {
        method,
        path,
        headers: await request.allHeaders(),
        body: text === '' ? undefined : (JSON.parse(text) as unknown),
        host: url.host,
      },
      jar,
    );
    if (answer !== null) {
      this.log.push({ method, path, operationId: null, outcome: 'fake' });
      return route.fulfill({
        status: answer.status,
        headers: answer.headers ?? {},
        body: answer.body === undefined ? '' : JSON.stringify(answer.body),
      });
    }

    const requested = this.requested.find(
      (r) => r.operation.method.toUpperCase() === method && r.pattern.test(path),
    );
    if (requested !== undefined) return this.answerRequested(route, requested, path, text, jar);

    const operation = findOperation(method, path);
    const record = (outcome: Outcome) =>
      this.log.push({ method, path, operationId: operation?.id ?? null, outcome });
    if (operation === undefined || operation.public) {
      record('prism');
      return route.continue();
    }
    const session = this.server.sessionFor(jar);
    // The investor operations take the investor's cookie and nothing else takes it (ADR 0058): a session of
    // the other realm is the contract's 401, as the real API's cookie check gives it.
    const investorOnly = operation.path.startsWith('/investor/');
    if (session === null || (session.realm === 'INVESTOR') !== investorOnly) {
      record('prism-401');
      return route.continue({ headers: { ...request.headers(), prefer: 'code=401' } });
    }
    const needed = operation.permission;
    const alternatives = ALTERNATIVE_PERMISSIONS[operation.id] ?? [];
    const holds = (code: string) => session.permissions.includes(code);
    if (
      needed !== null &&
      PERMISSION_CODE.test(needed) &&
      !holds(needed) &&
      !alternatives.some(holds)
    ) {
      record('prism-403');
      return route.continue({ headers: { ...request.headers(), prefer: 'code=403' } });
    }
    const stepUpWhen = this.stepUpsWhen.get(operation.id);
    const refusal = this.server.stepUpRefusal(
      jar,
      operation.id,
      stepUpWhen !== undefined && stepUpWhen(text === '' ? null : (JSON.parse(text) as unknown)),
    );
    if (refusal !== null) {
      record('step-up-403');
      return route.fulfill({
        status: refusal.status,
        headers: refusal.headers ?? {},
        body: JSON.stringify(refusal.body),
      });
    }
    const refused = this.refusals.get(operation.id);
    if (refused !== undefined) {
      record('prism');
      return route.fulfill({
        status: refused.status,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: refused.code,
            message: refused.message,
            correlationId: '019a7b1d-5a33-73ab-98e3-438b35eabc69',
            details: refused.details,
          },
        }),
      });
    }
    const responder = this.responders.get(operation.id);
    if (responder !== undefined) {
      record('prism');
      const body = JSON.stringify(
        responder.answer(text === '' ? null : (JSON.parse(text) as unknown), path),
      );
      if (this.losing.delete(operation.id)) return route.abort('connectionreset');
      return route.fulfill({ status: responder.status, contentType: 'application/json', body });
    }
    record('prism');
    const preferred = operation === undefined ? undefined : this.prefers.get(operation.id);
    if (preferred !== undefined) {
      return route.continue({ headers: { ...request.headers(), prefer: preferred } });
    }
    const change = this.rewrites.get(operation.id);
    const cursor = url.searchParams.get('cursor');
    if (change === undefined && (method !== 'GET' || cursor === null)) return route.continue();
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    let body = (await response.json().catch(() => null)) as {
      page?: { nextCursor?: string | null; hasMore?: boolean };
    } | null;
    // Prism answers every page with the same cursor: the page asked for with it is the last one.
    if (cursor !== null && body?.page?.nextCursor === cursor) {
      body = { ...body, page: { ...body.page, nextCursor: null, hasMore: false } };
    }
    return route.fulfill({ response, json: change === undefined ? body : change(body, path) });
  }

  private async answerRequested(
    route: Route,
    requested: FakeApi['requested'][number],
    path: string,
    text: string,
    jar: CookieJar,
  ): Promise<void> {
    const { operation } = requested;
    const method = operation.method.toUpperCase();
    const refuse = (status: number, code: string, outcome: Outcome) => {
      this.log.push({ method, path, operationId: operation.operationId, outcome });
      return route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code,
            message: 'Refused.',
            correlationId: '019a7b1d-5a33-73ab-98e3-438b35eabc69',
            details: [],
          },
        }),
      });
    };
    if (!operation.public) {
      const session = this.server.sessionFor(jar);
      if (session === null) return refuse(401, 'UNAUTHENTICATED', 'requested-401');
      if (operation.permission !== null && !session.permissions.includes(operation.permission)) {
        return refuse(403, 'FORBIDDEN', 'requested-403');
      }
      if (operation.device && route.request().headers()['x-device-credential'] === undefined) {
        return refuse(401, 'DEVICE_CREDENTIAL_INVALID', 'requested-401');
      }
    }
    this.log.push({ method, path, operationId: operation.operationId, outcome: 'requested' });
    const body = requested.answer(text === '' ? null : (JSON.parse(text) as unknown), path);
    return route.fulfill({
      status: requested.status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  }
}
