import { test as base, expect, type Page } from '@playwright/test';
import { expectNoAxeViolations, expectNoHorizontalScroll } from '../support/helpers';
import { FakeApi } from '../support/fakeApi';
import { REHEARSAL } from './people';

/**
 * The `test` the local specs import. Against the API on this computer it adds nothing: every request
 * reaches the real API through the app's own `/api` (ADR 0063). In a rehearsal it installs the e2e
 * suite's fake API, as `support/test.ts` does, so the same specs run against the mock builds.
 */
export const test = base.extend<{ api: FakeApi | null }>({
  api: [
    async ({ context }, use) => {
      if (!REHEARSAL) {
        await use(null);
        return;
      }
      const api = new FakeApi();
      await api.install(context);
      await use(api);
      await context.unrouteAll({ behavior: 'ignoreErrors' });
    },
    { auto: true },
  ],
});

export { expect };

/**
 * A page opened as a person uses it: its heading drawn, everything it reads loaded, no error or refusal on
 * it, axe clean and no sideways scroll at 360 px. On real data this is the check that a screen works with
 * what the API really sends, not with the contract's examples.
 *
 * `refusal` names the one refusal a page is designed to show this person: the dashboard tells every role
 * but the Owner that it is the Owner's. Any other refusal on a page the menu offered fails.
 */
export async function expectPageWorks(
  page: Page,
  what: string,
  { refusal }: { refusal?: string } = {},
): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 }).first(), `${what}: no heading`).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-slot="skeleton"]'), `${what}: still loading`).toHaveCount(0, {
    timeout: 20_000,
  });
  const failed = page.locator('[data-slot="error-state"]');
  for (const shown of await failed.all()) {
    const words = (await shown.innerText()).trim();
    if (refusal === undefined || !words.startsWith(refusal)) {
      throw new Error(`${what}: the page shows "${words}"`);
    }
  }
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
}
