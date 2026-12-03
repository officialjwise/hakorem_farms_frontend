import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signInWithTotp,
  USERS,
} from '../../support/helpers';
import { expect, test, type Page } from '../../support/test';

/**
 * "Install this till" on the till's setup screen (the owner, 2026-12-03). Chromium offers no install to a
 * test browser, so the spec plays the browser's part: it fires `beforeinstallprompt` with a prompt that
 * records being opened and answers as the person would.
 */

/** Fires the browser's install offer on the page; the person will answer `outcome`. */
async function offerInstall(page: Page, outcome: 'accepted' | 'dismissed') {
  await page.evaluate((answer) => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        (window as unknown as { prompted: number }).prompted =
          ((window as unknown as { prompted?: number }).prompted ?? 0) + 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: answer }),
    });
    window.dispatchEvent(event);
  }, outcome);
}

test('a manager installs the till from its setup screen with the browser’s own prompt', async ({
  page,
}) => {
  await signInWithTotp(page, USERS.manager, '/pos/setup');
  const section = page.getByRole('region', { name: 'Install this till' });
  await expect(section).toContainText('This browser has not offered to install the till.');
  await expect(section.getByRole('button')).toHaveCount(0);

  await offerInstall(page, 'accepted');
  await expect(section).toContainText('opens from its own icon, full screen, straight to the sale');
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);

  await section.getByRole('button', { name: 'Install this till' }).click();
  await expect(section.getByRole('status')).toHaveText(
    'The till is installed on this device. Open it from its icon on the home screen.',
  );
  expect(await page.evaluate(() => (window as unknown as { prompted: number }).prompted)).toBe(1);
  await expectNoAxeViolations(page);
});

test('declining the prompt takes the button away and says how to install from the menu', async ({
  page,
}) => {
  await signInWithTotp(page, USERS.manager, '/pos/setup');
  const section = page.getByRole('region', { name: 'Install this till' });
  // Sign-in hands over to the till's document with a full load: offer only once it has drawn.
  await expect(section).toContainText('This browser has not offered to install the till.');
  await offerInstall(page, 'dismissed');
  await section.getByRole('button', { name: 'Install this till' }).click();
  await expect(section).toContainText('In Chrome, open the browser menu and choose Install');
  await expect(section.getByRole('button')).toHaveCount(0);
});
