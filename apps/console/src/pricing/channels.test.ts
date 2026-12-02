// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * A price lookup (`resolvePrices`) names its channel, and since 2.63.0 the API answers only a channel the
 * person sells on at the branch: the till's `POS` needs `pos.sale.create`, `WHOLESALE` and `ONLINE` need
 * `ord.order.create`, and `QUOTE` needs `quo.quote.create`. Anything else is 403.
 *
 * The till prices from its offline pack and the shop from `listCatalogue`, so neither looks a price up.
 * The quote editor is the one screen that does, on `QUOTE`, and only for someone who holds
 * `quo.quote.create`. This fails if another file starts looking prices up, or a lookup names another
 * channel, so the session that does it decides who may and words the 403.
 */
const root = fileURLToPath(new URL('../../../../', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist' || name === '.next') return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = [
  ...sources(join(root, 'apps/console/src')),
  ...sources(join(root, 'apps/storefront/src')),
].map((path) => ({ path: relative(root, path), text: readFileSync(path, 'utf8') }));

const lookups = files.filter((file) => /['"]resolvePrices['"]/.test(file.text));

describe('price lookups ask only for a channel the person sells on', () => {
  it('only the quote editor looks prices up', () => {
    expect(lookups.map((file) => file.path)).toEqual([
      'apps/console/src/wholesale/QuoteLinesEditor.tsx',
    ]);
  });

  it('the till and the shop never look a price up', () => {
    const tillOrShop = files.filter(
      (file) =>
        (file.path.startsWith('apps/console/src/pos/') ||
          file.path.startsWith('apps/storefront/')) &&
        /resolvePrices|\/pricing\/resolve/.test(file.text),
    );
    expect(tillOrShop).toEqual([]);
  });

  it('the quote editor asks on QUOTE, and only someone who quotes is offered it', () => {
    const editor = lookups[0]?.text ?? '';
    expect([...editor.matchAll(/channel: '([A-Z]+)'/g)].map((match) => match[1])).toEqual([
      'QUOTE',
    ]);
    expect(editor).toContain("auth.can('quo.quote.create')");
  });
});
