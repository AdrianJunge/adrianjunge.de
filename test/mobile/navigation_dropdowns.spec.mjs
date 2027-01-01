import { test, expect } from '@playwright/test';

async function addDestinations(page) {
  await page.locator('#taskbar-pages').evaluate(list => {
    for (let index = 1; index <= 3; index += 1) {
      const item = list.lastElementChild.cloneNode(true);
      const link = item.querySelector('a');
      link.href = `/timeline?navigation_test=${index}`;
      link.setAttribute('aria-label', `More page ${index}`);
      link.removeAttribute('aria-current');
      link.classList.remove('is-active');
      link.querySelector('.taskbar-label').textContent = `More page ${index}`;
      list.append(item);
    }
  });
}

async function expectInsideViewport(locator, page) {
  const bounds = await locator.boundingBox();
  const viewport = page.viewportSize();
  expect(bounds).not.toBeNull();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
}

test('the pages dropdown shows five rows before scrolling and keeps every link reachable', async ({ page }) => {
  await page.goto('/');
  const toggle = page.locator('.taskbar-page-toggle');
  const pages = page.locator('#taskbar-pages');
  await toggle.tap();
  await expect(pages).toHaveJSProperty('tagName', 'UL');
  await expect(pages.locator(':scope > li')).toHaveCount(5);
  expect(await pages.evaluate(list => list.scrollHeight - list.clientHeight)).toBeLessThanOrEqual(1);

  await addDestinations(page);
  await expect(pages.getByRole('link')).toHaveCount(8);
  const dimensions = await pages.evaluate(list => {
    const bounds = list.getBoundingClientRect();
    const rows = [...list.children].map(item => item.getBoundingClientRect());
    return {
      completeRows: rows.filter(row => row.top >= bounds.top && row.bottom <= bounds.bottom).length,
      scrollHeight: list.scrollHeight,
      clientHeight: list.clientHeight,
    };
  });
  expect(dimensions.completeRows).toBe(5);
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);
  await expectInsideViewport(pages, page);
  await expect(page.locator('#top-taskbar [role="menu"], #top-taskbar [role="menuitem"]')).toHaveCount(0);

  await toggle.focus();
  for (const link of await pages.getByRole('link').all()) {
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
  }
  expect(await pages.evaluate(list => list.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await pages.getByRole('link', { name: 'More page 3' }).tap();
  await expect(page).toHaveURL(/\/timeline\?navigation_test=3$/);
});

test('the scrolling pages dropdown fits narrow and short touch viewports', async ({ page }) => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 600, height: 800 },
    { width: 667, height: 320 },
    { width: 720, height: 360 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await addDestinations(page);
    const toggle = page.locator('.taskbar-page-toggle');
    const pages = page.locator('#taskbar-pages');
    await toggle.tap();
    await expectInsideViewport(pages, page);
    expect(await pages.evaluate(list => list.scrollHeight - list.clientHeight)).toBeGreaterThan(0);
    for (const link of await pages.getByRole('link').all()) {
      expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await pages.getByRole('link', { name: 'More page 3' }).focus();
    expect(await pages.evaluate(list => list.scrollTop)).toBeGreaterThan(0);
    await expect(pages.getByRole('link', { name: 'More page 3' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(pages).toBeHidden();
    await expect(toggle).toBeFocused();
    await toggle.tap();
    await page.touchscreen.tap(2, viewport.height - 2);
    await expect(pages).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
});

test('Feeds keeps a visible decorative chevron in the mobile icon button', async ({ page }) => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 667, height: 320 },
    { width: 720, height: 360 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const feeds = page.locator('.taskbar-feed-menu');
    const trigger = feeds.locator('summary');
    const chevron = trigger.locator('.taskbar-feed-chevron');
    await expect(trigger).toHaveAccessibleName('Feeds');
    await expect(trigger.locator('.taskbar-label')).toBeHidden();
    await expect(chevron).toBeVisible();
    await expect(chevron).toHaveAttribute('aria-hidden', 'true');
    const appearance = await chevron.evaluate(icon => {
      const style = getComputedStyle(icon);
      const bounds = icon.getBoundingClientRect();
      const triggerBounds = icon.closest('summary').getBoundingClientRect();
      return {
        border: Number.parseFloat(style.borderInlineEndWidth),
        opacity: Number.parseFloat(style.opacity),
        inside: bounds.left >= triggerBounds.left && bounds.right <= triggerBounds.right &&
          bounds.top >= triggerBounds.top && bounds.bottom <= triggerBounds.bottom,
        transform: style.transform,
      };
    });
    expect(appearance.border).toBeGreaterThan(0);
    expect(appearance.opacity).toBeGreaterThan(0);
    expect(appearance.inside).toBe(true);
    await trigger.tap();
    await expect(feeds).toHaveAttribute('open', '');
    await expect.poll(() => chevron.evaluate(icon => getComputedStyle(icon).transform)).not.toBe(appearance.transform);
    await expect(feeds.locator('ul > li > a')).toHaveCount(3);
    await expectInsideViewport(feeds.locator('.taskbar-feed-dropdown'), page);
    await page.touchscreen.tap(2, viewport.height - 2);
    await expect(feeds).not.toHaveAttribute('open');
    await expect.poll(() => chevron.evaluate(icon => getComputedStyle(icon).transform)).toBe(appearance.transform);
    await trigger.press('Enter');
    await feeds.getByRole('link', { name: 'RSS feed', exact: true }).press('Escape');
    await expect(feeds).not.toHaveAttribute('open');
    await expect(trigger).toBeFocused();
  }
});

test.describe('desktop navigation', () => {
  test.use({ viewport: { width: 1440, height: 1000 }, isMobile: false, hasTouch: false });

  test('keeps the full link list and native Feeds keyboard disclosure', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.taskbar-page-toggle')).toBeHidden();
    const links = page.locator('#taskbar-pages').getByRole('link');
    await expect(links).toHaveCount(5);
    for (const link of await links.all()) await expect(link).toBeVisible();
    const feeds = page.locator('.taskbar-feed-menu');
    const trigger = feeds.locator('summary');
    await expect(trigger.locator('.taskbar-feed-chevron')).toBeVisible();
    await trigger.press('Space');
    await expect(feeds).toHaveAttribute('open', '');
    await page.keyboard.press('Tab');
    await expect(feeds.getByRole('link', { name: 'RSS feed', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(feeds).not.toHaveAttribute('open');
    await expect(trigger).toBeFocused();
  });
});
