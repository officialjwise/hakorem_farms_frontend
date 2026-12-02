import { readdirSync } from 'node:fs';
import { dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHOP_ROUTES } from '../../../../e2e/support/shopRoutes';

const APP = dirname(fileURLToPath(import.meta.url));

/** Every page in the app folder, as its route: a folder with a `page.tsx`. */
function pages(): string[] {
  return readdirSync(APP, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name === 'page.tsx')
    .map(
      (entry) =>
        `/${relative(APP, entry.parentPath).split(sep).join('/')}`.replace(/\/$/, '') || '/',
    )
    .sort();
}

describe('the axe sweep covers every page of the shop (F13)', () => {
  it('lists every page the app folder serves', () => {
    expect(pages()).toEqual([...SHOP_ROUTES].sort());
  });
});
