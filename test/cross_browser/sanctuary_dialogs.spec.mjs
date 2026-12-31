import { test, expect } from '@playwright/test';

const rootStyles = page => page.locator('html').evaluate(root =>
  ['overflow-x', 'overflow-y', 'scrollbar-gutter'].map(name =>
    [name, root.style.getPropertyValue(name), root.style.getPropertyPriority(name)]));

async function openDialog(page, kind) {
  if (kind === 'cookie') {
    // Use the real control without scrolling the article to its footer first.
    await page.getByRole('button', { name: 'Cookie settings', exact: true }).evaluate(button => button.click());
  } else {
    await page.getByRole('button', { name: 'Resume bugs', exact: true }).evaluate(button => button.click());
    await page.getByRole('button', { name: 'Catch escaped bug' }).first().press('Enter');
  }
  const dialog = page.locator(kind === 'cookie' ? '.cookie-banner' : '.bug-report');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function articlePosition(page) {
  await page.goto('/blog/java-strings');
  await page.evaluate(() => window.scrollTo({ top: 800, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(800);
  return {
    styles: await rootStyles(page),
    left: await page.locator('.writeup-container').evaluate(node => node.getBoundingClientRect().left)
  };
}

for (const kind of ['cookie', 'report']) {
  test(`${kind} modal blocks background wheel and keyboard scrolling and restores the article`, async ({ page }) => {
    const before = await articlePosition(page);
    const dialog = await openDialog(page, kind);
    expect(await page.locator('.writeup-container').evaluate(node => node.getBoundingClientRect().left)).toBeCloseTo(before.left, 1);
    await page.mouse.move(5, 5);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(800);
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(800);

    // A script can still move a hidden-overflow root. Closing restores the
    // original reading position rather than preserving that incidental move.
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(800);
    expect(await rootStyles(page)).toEqual(before.styles);
    expect(await page.locator('.writeup-container').evaluate(node => node.getBoundingClientRect().left)).toBeCloseTo(before.left, 1);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(800);
  });
}

test('an overflowing bug report scrolls internally without moving the article at its boundary', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 320 });
  const before = await articlePosition(page);
  // Exercise overflow independently of the random verdict and the patrol
  // counters, which belong to the background page rather than the report.
  await page.locator('.bug-report').evaluate(dialog => {
    dialog.addEventListener('beforetoggle', event => {
      if (event.newState !== 'open') return;
      dialog.querySelector('p').textContent = 'Your report describes customer data returned by an endpoint that remains reachable in production. Please include each request and response, the affected account roles, the expected authorization checks and the observed result so that the triage team can reproduce the issue.';
    }, { once: true });
  });
  const report = await openDialog(page, 'report');
  expect(await report.evaluate(dialog => dialog.scrollHeight > dialog.clientHeight)).toBe(true);
  await report.evaluate(dialog => { dialog.scrollTop = 0; });
  const box = await report.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 160);
  await expect.poll(() => report.evaluate(dialog => dialog.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(800);
  await report.evaluate(dialog => { dialog.scrollTop = dialog.scrollHeight; });
  await expect(report.getByRole('button', { name: 'Feed Doge' })).toBeInViewport({ ratio: 1 });
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBe(800);
  await page.keyboard.press('Escape');
  await expect(report).toBeHidden();
  expect(await rootStyles(page)).toEqual(before.styles);
});

test('a cancelled opening and an immediate reopen cannot strand or prematurely release the modal scroll lock', async ({ page }) => {
  const before = await articlePosition(page);
  const banner = page.locator('.cookie-banner');
  await banner.evaluate(dialog => dialog.addEventListener('beforetoggle', event => {
    if (event.newState === 'open') event.preventDefault();
  }, { once: true }));
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).evaluate(button => button.click());
  await expect(banner).toBeHidden();
  await expect.poll(() => rootStyles(page)).toEqual(before.styles);

  await banner.evaluate(dialog => { dialog.showModal(); dialog.close(); dialog.showModal(); });
  await expect(banner).toBeVisible();
  await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBe(800);
  await banner.evaluate(dialog => dialog.close());
  await expect(banner).toBeHidden();
  await expect.poll(() => rootStyles(page)).toEqual(before.styles);
  expect(await page.evaluate(() => scrollY)).toBe(800);
});

for (const from of ['cookie', 'search']) {
  test(`an immediate ${from} modal handoff retains the lock until the last owner closes`, async ({ page }) => {
    const before = await articlePosition(page);
    if (from === 'cookie') {
      await openDialog(page, 'cookie');
      await page.evaluate(() => {
        document.querySelector('.cookie-banner').close();
        document.getElementById('search-taskbar-button').click();
      });
      await expect(page.locator('[data-site-search-dialog]')).toBeVisible();
    } else {
      await page.keyboard.press('Control+k');
      await expect(page.locator('[data-site-search-dialog]')).toBeVisible();
      await page.evaluate(() => {
        document.querySelector('[data-site-search-dialog]').close();
        document.querySelector('.cookie-banner').showModal();
      });
      await expect(page.locator('.cookie-banner')).toBeVisible();
    }
    await page.mouse.move(5, 5);
    await page.mouse.wheel(0, 500);
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(800);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect.poll(() => rootStyles(page)).toEqual(before.styles);
    expect(await page.evaluate(() => scrollY)).toBe(800);
  });
}

for (const width of [320, 390]) {
  test(`the real bug launcher and report remain usable at ${width}px with doubled text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 568 });
    await page.addInitScript(() => { Math.random = () => .5; });
    await page.goto('/');
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const launcher = page.getByRole('button', { name: 'Let a bug escape' });
    await launcher.click();
    const box = await launcher.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    const bug = page.getByRole('button', { name: 'Catch escaped bug' }).first();
    await expect(bug).toBeVisible();
    await bug.press('Enter');
    const report = page.locator('.bug-report');
    await expect(report).toBeVisible();
    expect(await report.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth + 1)).toBe(true);
    await report.getByRole('button', { name: 'Feed Doge' }).click();
    await expect(report).toBeHidden();
    await expect(page.getByRole('button', { name: 'Catch escaped bug' })).toHaveCount(0);
  });
}
