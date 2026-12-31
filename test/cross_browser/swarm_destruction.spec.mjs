import { test, expect } from '@playwright/test';

async function releaseSwarm(page) {
  await page.keyboard.press('Control+k');
  await page.locator('#site-search-palette-query').fill('release the bugs');
  await expect(page.locator('.bug-swarm')).toBeVisible();
}

async function expectPageLocked(page) {
  await page.mouse.move(180, 400);
  await page.mouse.wheel(0, 1800);
  for (const key of ['PageDown', 'End', 'Space', 'ArrowDown', 'Tab']) await page.keyboard.press(key);
  await page.evaluate(() => {
    window.scrollTo({ top: 100000, left: 100000, behavior: 'instant' });
    document.documentElement.scrollTop = 100000;
    document.body.scrollTop = 100000;
  });
  await expect.poll(() => page.evaluate(() => ({
    x: scrollX, y: scrollY,
    range: Math.max(0, document.scrollingElement.scrollHeight - innerHeight)
  }))).toEqual({ x: 0, y: 0, range: 0 });
}

test('the swarm destroys offscreen content and blocks the site until reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/blog/java-strings');
  const navigationToggle = page.locator('.taskbar-page-toggle');
  await expect(navigationToggle).toBeVisible();
  const navigation = await navigationToggle.boundingBox();
  const background = await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage);
  await page.evaluate(() => {
    const video = document.createElement('video');
    video.autoplay = true;
    const pause = video.pause.bind(video);
    video.pause = () => { video.dataset.pauses = String(Number(video.dataset.pauses || 0) + 1); pause(); };
    document.body.append(video);
    const frame = document.createElement('iframe');
    frame.srcdoc = '<p>Embedded content</p>';
    document.body.append(frame);
    window.scrollTo(0, 800);
  });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await releaseSwarm(page);
  await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
  await expect(page.locator('.bug-swarm .doge-thought')).toContainText(/reload/i);
  expect(await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage)).toBe(background);
  expect(await page.evaluate(() => [...document.body.children].every(node =>
    node.matches('.bug-swarm') || getComputedStyle(node).display === 'none'))).toBe(true);
  expect(await page.evaluate(() => [...document.body.children].every(node =>
    node.matches('.bug-swarm') || node.inert))).toBe(true);
  await expect(page.locator('iframe')).toHaveCount(0);
  const video = page.locator('video');
  expect(await video.evaluate(node => !node.autoplay && Number(node.dataset.pauses) > 0)).toBe(true);
  expect(await video.evaluate(node => {
    const before = Number(node.dataset.pauses);
    node.dispatchEvent(new Event('play'));
    return Number(node.dataset.pauses) > before;
  })).toBe(true);

  // Late portals and descendants with explicit visibility cannot uncover the site.
  await page.evaluate(() => {
    const portal = document.createElement('div');
    portal.innerHTML = '<button style="visibility:visible;position:fixed;inset:0">Late control</button>';
    document.body.append(portal);
  });
  await expect(page.getByRole('button', { name: 'Late control', includeHidden: true })).toBeHidden();
  await expectPageLocked(page);
  await page.keyboard.press('Control+k');
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await page.mouse.click(navigation.x + navigation.width / 2, navigation.y + navigation.height / 2);
  await expect(navigationToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL(/\/blog\/java-strings$/);
  await page.evaluate(() => document.getElementById('search-taskbar-button').focus());
  await expect(page.locator('.bug-swarm')).toBeFocused();
  const cancelled = await page.evaluate(() => !window.dispatchEvent(new Event('touchmove', { cancelable: true })));
  expect(cancelled).toBe(true);
  expect(await page.evaluate(() => [
    { key: 'r', ctrlKey: true }, { key: 'F5' }, { key: 'ArrowLeft', altKey: true }
  ].every(options => window.dispatchEvent(new KeyboardEvent('keydown', { ...options, cancelable: true }))))).toBe(true);

  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/swarm-active/);
  await expect(page.locator('.bug-swarm')).toHaveCount(0);
  await expect(page.locator('#search-taskbar-button')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 800));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.keyboard.press('Control+k');
  await expect(page.locator('#site-search-palette-query')).toBeFocused();
});

test('the animated swarm keeps its viewport position and survives Escape and cached restoration', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/blog/java-strings');
  await page.evaluate(() => window.scrollTo(0, 800));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  const before = await page.locator('body').evaluate(body => ({ top: body.getBoundingClientRect().top, width: body.getBoundingClientRect().width }));
  await releaseSwarm(page);
  await expect(page.locator('.swarm-arena')).toBeVisible();
  const during = await page.locator('body').evaluate(body => ({ top: body.getBoundingClientRect().top, width: body.getBoundingClientRect().width }));
  expect(Math.abs(before.top - during.top)).toBeLessThan(1);
  expect(Math.abs(before.width - during.width)).toBeLessThan(1);
  await expectPageLocked(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
  await expect(page.locator('.swarm-arena')).toHaveCount(0);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape');
  await expect(page.locator('.bug-swarm')).toBeVisible();
  await page.evaluate(() => document.querySelector('.bug-swarm').close());
  await expect(page.locator('.bug-swarm')).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await expectPageLocked(page);
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
});

for (const cached of [false, true]) {
  test(`reload advice survives destruction while hidden${cached ? ' and a cached restoration' : ''}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await releaseSwarm(page);
    if (!cached) await expect(page.locator('.swarm-bite').first()).toBeVisible();
    await page.evaluate(cached => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      if (cached) window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    }, cached);
    await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
    await expect(page.locator('.bug-swarm .doge-cameo')).toHaveCount(0);

    await page.evaluate(cached => {
      delete document.hidden;
      delete document.visibilityState;
      if (cached) window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      document.dispatchEvent(new Event('visibilitychange'));
    }, cached);
    const advice = page.locator('.bug-swarm .doge-thought');
    await expect(advice).toBeVisible();
    await expect(advice).toContainText(/reload/i);
    const reply = await advice.textContent();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(advice).toHaveText(reply);
    await expectPageLocked(page);
    await expect(page.locator('.bug-swarm .doge-cameo')).toHaveCount(0);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('.bug-swarm .doge-cameo')).toHaveCount(0);
  });
}
