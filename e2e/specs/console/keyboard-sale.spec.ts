import { expectNoAxeViolations } from '../../support/helpers';
import { expectAnnounced, expectEveryControlNamed, tabTo } from '../../support/keyboard';
import { expect, test } from '../../support/test';
import { installTillServer, openTillShift, type SentSale } from '../../support/till';

/**
 * F13: a till sale with the keyboard alone (a tablet with a keyboard, or a cashier who cannot use the
 * screen), at 360 px: find an item by name, take cash, review and complete, and start the next sale. Every
 * stop shows its focus, and every control on the sale screen, the payment dialog and the review has a name
 * in the accessibility tree a screen reader is given. The owner's manual pass with TalkBack is part two.
 */

const serverTotal = (sale: SentSale) => sale.tenders.reduce((sum, t) => sum + t.amountPesewas, 0);

test('a cash sale from search to the next sale with the keyboard alone, every control named', async ({
  page,
  api,
}) => {
  test.slow();
  installTillServer(api, serverTotal);
  await openTillShift(page);
  await expectEveryControlNamed(page);

  await tabTo(page, page.getByRole('searchbox', { name: /^Search by name, SKU or tag/ }));
  await page.keyboard.type('Tomatoes');
  const found = page.getByRole('list', { name: 'Items found' });
  await tabTo(page, found.getByRole('button', { name: /^Tomatoes, crate/ }));
  await page.keyboard.press('Enter');
  const cart = page.getByRole('region', { name: 'This sale' });
  await expect(cart.locator('[data-slot="cart-total"]')).not.toHaveText('');
  await expectAnnounced(page.getByText('Added Tomatoes, crate'));
  await expectEveryControlNamed(page);

  await tabTo(page, cart.getByRole('button', { name: 'Take payment' }));
  await page.keyboard.press('Enter');
  const pay = page.getByRole('dialog', { name: 'Take payment' });
  await expect(pay).toBeVisible();
  await expectEveryControlNamed(page);
  // A dialog keeps the focus inside it: Tab reaches the cash field without leaving.
  await tabTo(page, pay.getByRole('textbox', { name: /^Cash handed over/ }));
  await page.keyboard.type('700');
  await expect(pay.locator('[data-slot="change-due"]')).not.toHaveText('');
  await tabTo(page, pay.getByRole('button', { name: 'Review the sale' }));
  await page.keyboard.press('Enter');

  const confirm = page.getByRole('dialog', { name: 'Complete this sale?' });
  await expect(confirm).toBeVisible();
  await expectEveryControlNamed(page);
  await expectNoAxeViolations(page);
  await tabTo(page, confirm.getByRole('button', { name: 'Complete the sale' }));
  await page.keyboard.press('Enter');

  // The screen changes, and the focus goes to its heading, so a screen reader says where it is.
  await expect(page.getByRole('heading', { name: 'Sale complete' })).toBeFocused();
  await expectEveryControlNamed(page);
  await tabTo(page, page.getByRole('button', { name: 'Next sale' }));
  await page.keyboard.press('Enter');
  // The button went with the done screen: the focus comes to the new sale's heading, not to the page,
  // and the next Tab is the search.
  await expect(page.getByRole('heading', { name: 'Find an item' })).toBeFocused();
  await tabTo(page, page.getByRole('searchbox', { name: /^Search by name, SKU or tag/ }), {
    max: 1,
  });
});
