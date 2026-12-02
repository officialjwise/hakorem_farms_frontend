// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The step-up dialog is a form in a portal, and React sends a submit up the component tree, through the
 * portal. Rendered inside a screen's own `<form>`, submitting the code also submits that form: the write
 * is sent a second time while the step-up is still being made (F10s found it on the accounting export,
 * refused twice before it went through). Every `{….dialog}` is rendered outside any `<form>`.
 */
const root = fileURLToPath(new URL('../', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith('.tsx') && !name.includes('.test.') ? [path] : [];
  });
}

describe('the step-up dialog sits outside every form', () => {
  it('no screen renders a step-up dialog inside its own <form>', () => {
    const inside = sources(root).flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      return [...text.matchAll(/\{\w+\.dialog\}/g)]
        .filter((match) => {
          const before = text.slice(0, match.index);
          return (before.match(/<form\b/g) ?? []).length > (before.match(/<\/form>/g) ?? []).length;
        })
        .map((match) => `${relative(root, path)}:${text.slice(0, match.index).split('\n').length}`);
    });
    expect(inside).toEqual([]);
  });
});
