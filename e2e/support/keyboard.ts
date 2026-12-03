import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The keyboard pass and the accessibility-tree check (F13, BUILD_PROMPT "a manual keyboard pass through each
 * primary flow, a screen reader pass on checkout and on the POS sale screen"). A spec drives a flow with
 * the keyboard alone through `tabTo`, which also proves the focus is visible at every stop on the way, and
 * reads the tree a screen reader reads through `expectEveryControlNamed`.
 */

/** Whether the focused element, or the element drawing its ring (a card around its link), shows a ring. */
async function focusShows(page: Page): Promise<{ shows: boolean; what: string }> {
  return page.evaluate(() => {
    const focused = document.activeElement;
    if (focused === null || focused === document.body) return { shows: false, what: 'nothing' };
    const what = `${focused.tagName.toLowerCase()} "${(focused.getAttribute('aria-label') ?? focused.textContent ?? '').trim().slice(0, 40)}"`;
    let element: Element | null = focused;
    for (let depth = 0; element !== null && depth < 4; depth += 1) {
      const style = getComputedStyle(element);
      const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      const ring = style.boxShadow !== 'none' && style.boxShadow !== '';
      if (outline || ring) return { shows: true, what };
      element = element.parentElement;
    }
    return { shows: false, what };
  });
}

/**
 * Presses Tab (or Shift+Tab) until `target`, or any element it matches, has the focus, checking at every
 * stop that the focus can be seen. Fails if it takes more than `max` presses: the control is not reachable by keyboard.
 */
export async function tabTo(
  page: Page,
  target: Locator,
  { max = 60, back = false }: { max?: number; back?: boolean } = {},
): Promise<number> {
  let before = (await focusShows(page)).what;
  for (let presses = 1; presses <= max; presses += 1) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    const focus = await focusShows(page);
    expect(focus.shows, `no visible focus on ${focus.what}, the stop after ${before}`).toBe(true);
    before = focus.what;
    // Any match counts, so a radio group's locator is reached by the one Tab stop it has.
    if (
      await target.evaluateAll((elements) => elements.some((e) => e === document.activeElement))
    ) {
      return presses;
    }
  }
  throw new Error(`Not reached by keyboard within ${max} presses: ${target.toString()}`);
}

/** The roles a person operates. Each must have a name a screen reader can say. */
const OPERATED = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'option',
  'radio',
  'checkbox',
  'switch',
  'spinbutton',
  'slider',
  'tab',
  'menuitem',
  'menuitemradio',
  'menuitemcheckbox',
]);

interface AxNode {
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  properties?: { name: string; value: { value: unknown } }[];
}

/**
 * Reads the whole accessibility tree Chromium builds (what a screen reader is given) and fails on any
 * control a person operates that has no name, and on anything focusable with no role worth saying.
 */
export async function expectEveryControlNamed(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: AxNode[] };
  await cdp.detach();
  const problems: string[] = [];
  for (const node of nodes) {
    if (node.ignored) continue;
    const role = node.role?.value ?? '';
    const name = (node.name?.value ?? '').trim();
    const focusable = node.properties?.some(
      (p) => p.name === 'focusable' && p.value.value === true,
    );
    if (OPERATED.has(role) && name === '') problems.push(`${role} with no name`);
    if (focusable === true && (role === 'generic' || role === 'none') && name === '') {
      problems.push(`a focusable ${role} with no name`);
    }
  }
  expect(problems).toEqual([]);
}

/** Fails unless the text is inside a live region, so a screen reader says it when it appears. */
export async function expectAnnounced(target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  const live = await target.evaluate(
    (element) =>
      element.closest(
        '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]',
      ) !== null,
  );
  expect(live, 'said in a live region').toBe(true);
}
