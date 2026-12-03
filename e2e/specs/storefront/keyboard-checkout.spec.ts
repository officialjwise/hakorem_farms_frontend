import { expect, test } from '../../support/test';
import { expectAnnounced, expectEveryControlNamed, tabTo } from '../../support/keyboard';
import { expectNoAxeViolations } from '../../support/helpers';
import { refusePhotos } from '../../support/shop';

/**
 * F13: checkout with the keyboard alone, from a product page to a placed order, at 360 px. Every stop on
 * the way shows its focus, every control on each screen has a name in the accessibility tree, and what
 * changes is said in a live region or moves the focus to it (the screen reader pass, automated: the
 * owner's manual pass with TalkBack runs on staging in part two).
 */
test.beforeEach(async ({ context }) => {
  await refusePhotos(context);
});

test('product to placed order with the keyboard alone, every control named', async ({ page }) => {
  test.slow();
  await page.goto('/p/goat-meat-15-kg-pack');
  await expectEveryControlNamed(page);
  await tabTo(page, page.getByRole('button', { name: 'Add to basket' }));
  await page.keyboard.press('Enter');
  // Said in a live region, not only shown.
  await expectAnnounced(page.getByText('Added to your basket.'));

  // The basket is in the header, before the page: back with Shift+Tab, once its count has the new line.
  const basket = page.getByRole('button', { name: /^Basket \d+ items?$/ });
  await expect(basket).toBeVisible();
  await tabTo(page, basket, { back: true });
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Your basket' });
  await expect(drawer).toBeVisible();
  await expectEveryControlNamed(page);
  await tabTo(page, drawer.getByRole('link', { name: 'Go to checkout' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
  // The drawer closes and gives the focus back to the basket button, where the next Tab starts.
  await expect(drawer).toHaveCount(0);
  await expect(basket).toBeFocused();
  await expectEveryControlNamed(page);

  for (const [field, text] of [
    [/Your name/, 'Ama Serwaa Ofori'],
    [/Phone number/, '024 451 2876'],
    [/House number and street/, 'House 14, Ashaley Botwe Road'],
    [/Area or suburb/, 'Madina'],
    [/Town or city/, 'Accra'],
  ] as const) {
    await tabTo(page, page.getByRole('textbox', { name: field }));
    await page.keyboard.type(text);
  }
  await tabTo(page, page.getByRole('button', { name: 'Check delivery to this address' }));
  await page.keyboard.press('Enter');
  await expectAnnounced(page.getByText(/We deliver to Accra East/));

  // A radio group takes one Tab; the arrow keys choose within it.
  const slots = page.getByRole('radiogroup', { name: /When should we come/ });
  const slot = slots.getByRole('radio', { name: 'Saturday 14 November, 10:00 to 12:00' });
  await tabTo(page, slots.getByRole('radio'));
  for (let n = 0; n < 10 && !(await slot.isChecked()); n += 1) {
    if (await slot.evaluate((element) => element === document.activeElement)) {
      await page.keyboard.press('Space');
    } else {
      await page.keyboard.press('ArrowDown');
    }
  }
  await expect(slot).toBeChecked();

  await tabTo(page, page.getByRole('button', { name: 'Hold my items and show the total' }));
  await page.keyboard.press('Enter');
  const review = page.getByRole('region', { name: 'Your total is an estimate' });
  await expect(review).toBeVisible();
  await expectEveryControlNamed(page);
  await expectNoAxeViolations(page);

  await tabTo(page, page.getByRole('button', { name: 'Pay GH₵450.00' }));
  await page.keyboard.press('Enter');
  const placed = page.getByRole('heading', { name: /Your order SO-2026-DDW-004216 is placed/ });
  await expect(placed).toBeVisible();
  await expectEveryControlNamed(page);
});
