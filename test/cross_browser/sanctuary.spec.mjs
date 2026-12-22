import { test, expect } from '@playwright/test';

async function fixBugWithRandom(page, sample) {
  await page.locator('.bug-report').evaluate(async (dialog, sample) => {
    const originalRandom = Math.random;
    Math.random = () => sample;
    try {
      const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
      dialog.querySelector('[value="fix"]').click();
      await closed;
    } finally {
      Math.random = originalRandom;
    }
  }, sample);
}

for (let count = 0; count <= 7; count++) {
  test(`fixing a bug releases ${count} new bug${count === 1 ? '' : 's'} throughout its random interval`, async ({ page }) => {
    await page.goto('/');
    const bugs = page.getByRole('button', { name: 'Catch escaped bug' });
    let total = 0;
    // Both ends of every equally sized interval must produce the same count.
    for (const sample of [count / 8, (count + 1) / 8 - Number.EPSILON]) {
      await page.getByRole('button', { name: 'Let a bug escape' }).click();
      await bugs.last().press('Enter');
      await fixBugWithRandom(page, sample);
      total += count;
      await expect(bugs).toHaveCount(total);
      await expect(page.locator('.doge-thought:visible')).toHaveText(`1 bug fixed ${count} new bug${count === 1 ? '' : 's'}`);
    }
  });
}

test('fixing a bug preserves other bugs and Doge can eat one with reduced motion', async ({ page }) => {
  await page.goto('/');
  const bug = page.getByRole('button', { name: 'Catch escaped bug' });
  await page.getByRole('button', { name: 'Let a bug escape' }).click();
  await bug.click();
  const report = page.locator('.bug-report');
  await fixBugWithRandom(page, 0.3125);
  await expect(bug).toHaveCount(2);
  const survivor = await bug.last().elementHandle();
  await bug.first().press('Enter');
  await fixBugWithRandom(page, 0);
  await expect(bug).toHaveCount(1);
  expect(await survivor.evaluate(element => element.isConnected)).toBe(true);
  await bug.first().press('Enter');
  await report.getByText('Feed Doge').click();
  await expect(bug).toHaveCount(0);
  await expect(page.locator('.doge-thought')).toContainText('much protein');
  await expect(page.locator('.doge-thought .doge-cookie')).toBeHidden();
  await expect(page.locator('.doge-bite')).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume bugs' }).click();
  await expect(page.getByRole('button', { name: 'Pause bugs' })).toBeVisible();
  await page.getByRole('button', { name: 'Pause bugs' }).click();
  await expect(bug).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Resume bugs' })).toBeVisible();
});

test('dismissing a report frees the beetle and fixing it splits it in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Let a bug escape' }).click();
  const bug = page.getByRole('button', { name: 'Catch escaped bug' });
  const report = page.locator('.bug-report');
  await bug.press('Enter');
  await expect(report).toBeVisible();
  const verdict = await report.locator('h2').innerText();
  await page.mouse.click(10, 10);
  await expect(bug).toHaveCount(1);
  await bug.press('Enter');
  await expect(report).toHaveAccessibleName(verdict);
  await page.keyboard.press('Escape');
  await expect(bug).toHaveCount(1);
  await bug.press('Enter');
  await expect(report).toHaveAccessibleName(verdict);

  // Measure on close, before the next animation frame can move any beetle.
  const offsets = await report.evaluate(async dialog => {
    const originalRandom = Math.random;
    Math.random = () => 1 - Number.EPSILON;
    try {
      const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
      dialog.querySelector('[value="fix"]').click();
      await closed;
      const puff = document.querySelector('.bug-puff').getBoundingClientRect();
      return Array.from(document.querySelectorAll('.escaped-bug'), beetle => {
        const box = beetle.getBoundingClientRect();
        return Math.hypot(box.x + box.width / 2 - puff.x - puff.width / 2,
                          box.y + box.height / 2 - puff.y - puff.height / 2);
      });
    } finally {
      Math.random = originalRandom;
    }
  });
  expect(offsets).toHaveLength(7);
  expect(Math.max(...offsets)).toBeLessThan(2);
});

test('Doge appears after copying code and leaves the article again', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
  });
  await page.goto('/blog/java-strings');
  const cameo = page.locator('.doge-cameo');
  await expect(cameo).toHaveCount(0);
  await page.locator('.copy-btn').first().click();
  await expect(cameo).toContainText('much hacker');
  await expect(cameo).toHaveCount(0);
});

test('Doge’s thought floats above the portrait without moving the card or its links', async ({ page }) => {
  await page.goto('/');
  const portrait = page.locator('.landing-profile-link');
  const thought = page.locator('.landing-doge .doge-thought');
  const layout = () => page.locator('.landing-profile-panel, .landing-profile-link, .landing-affiliation-link')
    .evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
  await expect(thought).toBeHidden();
  const before = await layout();
  await portrait.hover();
  await expect(thought).toBeVisible();
  expect(await layout()).toEqual(before);
  await thought.hover();
  await expect(thought).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(thought).toBeHidden();
  await portrait.focus();
  await page.keyboard.press('Tab');
  await expect(thought).toBeFocused();
});

test('accepting crumbs feeds the homepage portrait without setting cookies', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const thought = page.locator('.doge-thought');
  await page.locator('.landing-profile-image').hover();
  await expect(thought).toHaveCSS('rotate', 'none');
  await expect(thought.locator('.doge-cloud')).toBeVisible();
  await expect(thought.locator('.doge-cookie')).toBeVisible();
  await thought.click();
  const dialog = await page.locator('.cookie-banner').boundingBox();
  const viewport = page.viewportSize();
  expect(Math.abs(dialog.x + dialog.width / 2 - viewport.width / 2)).toBeLessThan(1);
  expect(Math.abs(dialog.y + dialog.height / 2 - viewport.height / 2)).toBeLessThan(1);
  await page.getByText('Accept crumbs').click();
  await expect(page.locator('.landing-doge .doge-snack .doge-cookie')).toBeAttached();
  await expect(thought).toContainText('much crunch');
  await expect(thought).toBeVisible();
  await expect(thought).toHaveCSS('opacity', '1');
  await expect(thought.locator('.doge-cookie')).toBeHidden();
  await expect(thought).toBeHidden();
  expect(await page.context().cookies()).toEqual([]);
  await expect(page.locator('.landing-profile-link')).toHaveAttribute('href', /^https:\/\/discord\.com\//);
});

test('rejecting the cookie shows a temporary reply away from the portrait', async ({ page }) => {
  await page.goto('/');
  const thought = page.locator('.landing-doge .doge-thought');
  await page.locator('.landing-profile-image').hover();
  await thought.click();
  await page.getByText('Reject dietary advice').click();
  await expect(thought).toContainText('wow such willpower');
  await expect(thought).toBeVisible();
  await expect(thought.locator('.doge-cookie')).toBeHidden();
  await expect(thought).toBeHidden();
  await page.locator('.landing-profile-image').hover();
  await expect(thought).toContainText('such bugs much hungry');
  await expect(thought).toBeVisible();
  await expect(thought.locator('.doge-cookie')).toBeVisible();
});

test('bugs are paused by default and resume immediately', async ({ page }) => {
  await page.goto('/about');
  const resume = page.getByRole('button', { name: 'Resume bugs' });
  await expect(resume).toBeVisible();
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await resume.click();
  await expect(page.locator('.escaped-bug')).toHaveCount(1);
  await page.getByRole('button', { name: 'Pause bugs' }).click();
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await page.reload();
  await expect(resume).toBeVisible();
});

for (const escape of [false, true]) {
  test(`the swarm leaves the damaged homepage visible after ${escape ? 'Escape' : 'finishing the animation'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.locator('#search-taskbar-button').click();
    await page.locator('#site-search-palette-query').fill('release the bugs');
    const swarm = page.locator('.bug-swarm');
    await expect(swarm.locator('.swarm-arena')).toBeVisible();
    await expect(swarm.locator('button')).toHaveCount(0);
    if (escape) await page.keyboard.press('Escape');
    await expect(swarm.locator('.doge-thought')).toContainText('pls reload before Adrian notices');
    await expect(swarm).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(swarm.locator('.doge-cameo')).toHaveCount(0);
    await expect(page.locator('.landing-hero-copy h1')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(swarm).toBeVisible();
    await expect(page.locator('.landing-profile-panel')).toBeHidden();
  });
}

for (const reload of [false, true]) {
  test(`the whole swarm gathers around the stationary mouse ${reload ? 'after reload' : 'on the search button'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const opener = page.locator('#search-taskbar-button');
    let point;
    if (reload) {
      point = { x: 160, y: 180 };
      await page.mouse.move(point.x, point.y);
      await page.reload();
      await page.keyboard.press('Control+k');
    } else {
      const box = await opener.boundingBox();
      point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await opener.click();
    }
    await page.locator('#site-search-palette-query').fill('bugs');
    await page.keyboard.press('Enter');
    await page.waitForFunction(({ x, y }) => {
      const bugs = [...document.querySelectorAll('.swarm-arena > span')];
      return bugs.length > 0 && bugs.every(bug => {
        const box = bug.getBoundingClientRect();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        return cy > 0 && Math.hypot(cx - x, cy - y) < 115;
      });
    }, point, { timeout: 5000 });
  });
}

test('search stays usable until the swarm is released and reloading repairs the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/blog');
  const opener = page.locator('#search-taskbar-button');
  await opener.click();
  const input = page.locator('#site-search-palette-query');
  await input.fill('bug');
  await expect(page.getByText('Release the swarm')).toBeVisible();
  await input.fill('bug bounty');
  await expect(page.getByText('Release the swarm')).toBeHidden();
  await expect(page.locator('.site-search-results a').first()).toBeVisible({ timeout: 15000 });
  await input.fill('bugs');
  await input.press('Enter');
  await expect(page.locator('.bug-swarm .doge-cameo')).toBeVisible();
  await expect(opener).toBeHidden();
  await page.reload();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await opener.click();
  await expect(input).toBeFocused();
});
