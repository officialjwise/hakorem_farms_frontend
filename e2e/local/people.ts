import { createHmac } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { TOTP_CODE, USERS } from '../support/helpers';

/**
 * Who the local suite signs in as (docs/LOCAL_TESTING.md, ADR 0063): one demo login per role, from
 * `e2e/.env.local`, which git ignores. Nothing secret is written in the repository.
 *
 * In a rehearsal (`HK_LOCAL_REHEARSAL=1`) the same specs run against the mock builds and the e2e suite's
 * fake API instead, as the fake's people, so a session with no backend can still prove the specs drive the
 * screens as written. A rehearsal proves nothing about the real API.
 */
export const REHEARSAL = process.env['HK_LOCAL_REHEARSAL'] === '1';

export const ROLES = [
  'owner',
  'manager',
  'accountant',
  'cashier',
  'sales',
  'storekeeper',
  'farmHand',
  'driver',
  'investor',
] as const;
export type Role = (typeof ROLES)[number];

export interface Person {
  role: Role;
  login: string;
  password: string;
  /** The authenticator's base32 secret, for a role that signs in with a code; else null. */
  totpSecret: string | null;
}

const ENV_NAME: Record<Role, string> = {
  owner: 'OWNER',
  manager: 'MANAGER',
  accountant: 'ACCOUNTANT',
  cashier: 'CASHIER',
  sales: 'SALES',
  storekeeper: 'STOREKEEPER',
  farmHand: 'FARM_HAND',
  driver: 'DRIVER',
  investor: 'INVESTOR',
};

/** The fake's people, for a rehearsal. */
const REHEARSAL_PEOPLE: Record<Role, { identifier: string; password: string }> = {
  owner: USERS.owner,
  manager: USERS.manager,
  accountant: USERS.accountantEnrolled,
  cashier: USERS.cashier,
  sales: USERS.sales,
  storekeeper: USERS.storekeeper,
  farmHand: USERS.farmHand,
  driver: USERS.driver,
  investor: { identifier: 'esi.bonsu@example.com', password: 'Cocoa-Harvest-2026!' },
};

const setting = (name: string): string | null => {
  const value = process.env[name]?.trim() ?? '';
  return value === '' ? null : value;
};

/** The role's demo login. Fails, naming what to set, when e2e/.env.local does not give it. */
export function person(role: Role): Person {
  if (REHEARSAL) {
    const fake = REHEARSAL_PEOPLE[role];
    return { role, login: fake.identifier, password: fake.password, totpSecret: null };
  }
  const prefix = `HK_LOCAL_${ENV_NAME[role]}`;
  const login = setting(`${prefix}_LOGIN`);
  const password = setting(`${prefix}_PASSWORD`);
  if (login === null || password === null) {
    throw new Error(
      `No ${role} login: set ${prefix}_LOGIN and ${prefix}_PASSWORD in e2e/.env.local, from the backend's guide (docs/LOCAL_TESTING.md).`,
    );
  }
  return { role, login, password, totpSecret: setting(`${prefix}_TOTP_SECRET`) };
}

/** A till setting from e2e/.env.local, or null. */
export const tillSetting = (name: 'REGISTER' | 'ITEM'): string | null =>
  REHEARSAL ? null : setting(`HK_LOCAL_TILL_${name}`);

function base32(secret: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/[\s=]+/g, '').toUpperCase()) {
    const value = alphabet.indexOf(char);
    if (value === -1) throw new Error('A TOTP secret holds only the letters A to Z and 2 to 7.');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** The RFC 6238 code for a secret at a 30-second step. */
export function totp(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', base32(secret)).update(counter).digest();
  const offset = (hash[hash.length - 1] ?? 0) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** The last step each secret's code was used at: the API takes a code once. */
const used = new Map<string, number>();

/** A code the API has not seen from this run: waits for the next step when this one's was used. */
export async function freshCode(who: Person): Promise<string> {
  if (REHEARSAL) return TOTP_CODE;
  if (who.totpSecret === null) {
    throw new Error(
      `The ${who.role} signs in with a code: set HK_LOCAL_${ENV_NAME[who.role]}_TOTP_SECRET in e2e/.env.local to their authenticator's secret.`,
    );
  }
  let step = Math.floor(Date.now() / 30_000);
  if (used.get(who.totpSecret) === step) {
    await wait(30_000 - (Date.now() % 30_000) + 500);
    step = Math.floor(Date.now() / 30_000);
  }
  used.set(who.totpSecret, step);
  return totp(who.totpSecret, step);
}

/**
 * Signs a person in at `path` on the document's sign-in page: the password, then a code if one is asked
 * for. Fails in words when the account is not ready for a test: an authenticator never set up, or a
 * password that must change first.
 */
export async function signInAs(page: Page, who: Person, path = '/'): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(path)}`);
  await page.getByLabel(/email or phone number/i).fill(who.login);
  await page.getByLabel(/^password/i).fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const code = page.getByLabel(/^code/i);
  const outcome = await signInOutcome(page, code, who.role);
  if (outcome === 'enrol') {
    throw new Error(
      `The ${who.role}'s account has not set up its authenticator. Sign in once by hand, set it up, and put its secret in e2e/.env.local.`,
    );
  }
  if (outcome === 'change') {
    throw new Error(
      `The ${who.role}'s account must change its password first. Sign in once by hand, change it, and put the new one in e2e/.env.local.`,
    );
  }
  if (outcome === 'refused') {
    const words = await page.getByRole('alert').first().innerText();
    throw new Error(`The ${who.role} was refused at sign-in: "${words}"`);
  }
  if (outcome === 'code') {
    await code.fill(await freshCode(who));
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page, `${who.role}'s code was not taken`).not.toHaveURL(/\/login/, {
      timeout: 20_000,
    });
  }
}

/** Where the sign-in page went: in, a code asked for, or a page that stops the test. */
async function signInOutcome(
  page: Page,
  code: Locator,
  role: Role,
): Promise<'in' | 'code' | 'enrol' | 'change' | 'refused'> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const at = new URL(page.url()).pathname;
    if (at === '/login/enrol') return 'enrol';
    if (at === '/change-password') return 'change';
    if (await code.isVisible()) return 'code';
    if (!at.startsWith('/login')) return 'in';
    if (await page.getByRole('alert').first().isVisible()) return 'refused';
    if (Date.now() > deadline) throw new Error(`The ${role} did not get past the sign-in page.`);
    await page.waitForTimeout(250);
  }
}

/** Answers the step-up dialog with a fresh code, for a write that asks for one (API.md 3.4). */
export async function confirmStepUpAs(page: Page, who: Person): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Confirm with your authenticator' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/^code from your authenticator app/i).fill(await freshCode(who));
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(dialog).toBeHidden();
}
