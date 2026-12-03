import { installTillServer, type SentSale } from '../support/till';
import { confirmStepUpAs, person, REHEARSAL, signInAs, tillSetting } from './people';
import { expect, expectPageWorks, test } from './test';

/**
 * The till against the API on this computer, the counter's day in one run: a manager sets this browser up
 * as a till, the cashier opens a shift, rings up one item, takes cash, completes the sale, and sees it
 * reach the server. Every till page it passes is checked as the back office's are.
 *
 * Each run is a new browser, so each run sets up a new device on the register and opens a shift on it. A
 * manager can revoke the test devices in the back office (Registers); closing the shift is a person's job
 * (the blind count and a supervisor's sign-off) and is on the checklist, not here.
 */
test('the till: set up, a shift opened, one cash sale sent to the server', async ({
  page,
  api,
}) => {
  test.slow();
  // A rehearsal needs the fake till server the e2e suite's till specs use.
  if (api !== null) {
    installTillServer(api, (sale: SentSale) =>
      sale.tenders.reduce((sum, t) => sum + t.amountPesewas, 0),
    );
  }
  const manager = person('manager');
  const cashier = person('cashier');

  await test.step('the manager sets this browser up as a till', async () => {
    await signInAs(page, manager, '/pos');
    await expect(page.getByText('This till is not set up')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Set up this till' }).first().click();
    await expectPageWorks(page, 'the till setup');
    await page.getByRole('combobox', { name: /^Register/ }).click();
    const register = tillSetting('REGISTER');
    const options = page.getByRole('option');
    await (
      register === null ? options.first() : options.filter({ hasText: register }).first()
    ).click();
    await page.getByRole('textbox', { name: /^Name for this device/ }).fill('Local test browser');
    await page.getByRole('button', { name: 'Set up this device' }).click();
    await page
      .getByRole('dialog', { name: 'Make this device a till?' })
      .getByRole('button', { name: 'Make this device a till' })
      .click();
    await confirmStepUpAs(page, manager);
    await expect(page.getByRole('heading', { name: 'This device is a till' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page
      .getByRole('dialog', { name: 'Sign out of the point of sale?' })
      .getByRole('button', { name: 'Sign out' })
      .click();
  });

  await test.step('the cashier opens a shift', async () => {
    await signInAs(page, cashier, '/pos');
    const noShift = page.getByText('No shift is open');
    const find = page.getByRole('heading', { name: 'Find an item' });
    await expect(noShift.or(find).first()).toBeVisible({ timeout: 20_000 });
    if (await noShift.isVisible()) {
      await page.getByRole('link', { name: 'Open a shift' }).click();
      await expectPageWorks(page, 'opening a shift');
      await page.getByRole('textbox', { name: /^Opening float/ }).fill('200');
      await page.getByRole('button', { name: 'Open the shift' }).click();
      await page
        .getByRole('dialog', { name: 'Open the shift with this float?' })
        .getByRole('button', { name: 'Open the shift' })
        .click();
    }
    await expect(find).toBeVisible({ timeout: 20_000 });
    await expectPageWorks(page, 'the sale screen');
  });

  await test.step('one item rung up and paid in cash', async () => {
    const item = tillSetting('ITEM');
    const cart = page.getByRole('region', { name: 'This sale' });
    const take = cart.getByRole('button', { name: 'Take payment' });
    // Payment opens once the API has priced the sale, a moment after a line goes on.
    const readyToPay = (timeout: number): Promise<boolean> =>
      expect(take)
        .toBeEnabled({ timeout })
        .then(
          () => true,
          () => false,
        );
    if (item !== null) {
      await page.getByRole('searchbox', { name: /^Search by name, SKU or tag/ }).fill(item);
      await page.getByRole('list', { name: 'Items found' }).getByRole('button').first().click();
    } else {
      // The first tile that goes onto the sale ready to pay. An animal asks for its tag and a weighed pack for
      // its weight: the dialog is closed, and a line left waiting for its weight, which blocks payment, is
      // taken off again.
      const tiles = page
        .locator('section', { has: page.getByRole('heading', { name: 'Find an item' }) })
        .getByRole('listitem')
        .getByRole('button');
      const count = await tiles.count();
      for (let n = 0; n < count && !(await take.isEnabled()); n += 1) {
        const tile = tiles.nth(n);
        const name = (await tile.innerText()).split('\n')[0]?.trim() ?? '';
        await tile.click();
        const asked = page.getByRole('dialog');
        const remove = cart.getByRole('button', { name: `Remove ${name}`, exact: true });
        await expect(asked.or(remove).first()).toBeVisible();
        if (await asked.isVisible()) {
          await page.keyboard.press('Escape');
          await expect(asked).toBeHidden();
        }
        if (!(await readyToPay(5_000)) && (await remove.count()) > 0) {
          await remove.click();
          await expect(remove).toHaveCount(0);
        }
      }
    }
    if (!(await readyToPay(5_000))) {
      throw new Error(
        'No item went onto the sale with a tap: each asked for a weight, a tag or a unit. Set HK_LOCAL_TILL_ITEM in e2e/.env.local to an item sold by count.',
      );
    }
    await take.click();
    const pay = page.getByRole('dialog', { name: 'Take payment' });
    // The cash handed over is the amount the till shows to pay, copied as shown: nothing is worked out here.
    const toPay = await pay.getByText('To pay', { exact: true }).locator('..').innerText();
    const shown = toPay.replace('To pay', '').replace(/[^\d.]/g, '');
    await pay.getByRole('textbox', { name: /^Cash handed over/ }).fill(shown);
    await pay.getByRole('button', { name: 'Review the sale' }).click();
    await page
      .getByRole('dialog', { name: 'Complete this sale?' })
      .getByRole('button', { name: 'Complete the sale' })
      .click();
    await expect(page.getByRole('heading', { name: 'Sale complete' })).toBeVisible();
  });

  await test.step('the sale reaches the server', async () => {
    await expect(page.getByText('All sent').first()).toBeVisible({ timeout: 30_000 });
    await page.goto('/pos/queue');
    await expectPageWorks(page, 'the till queue');
    if (!REHEARSAL) {
      await expect(page.getByText(/^Sent and recorded/).first()).toBeVisible();
    }
  });
});
