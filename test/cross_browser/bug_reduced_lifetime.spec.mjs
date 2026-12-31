import { test, expect } from '@playwright/test';

async function createFixture(page) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(async () => {
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const state = window.__reducedLifetime = { originalRandom: Math.random };
    Math.random = () => .5;
    state.colony = createColony({ bugSprite, createBugHunt, createToxicBugs,
      pointer: { x: -1000, y: -1000, type: 'mouse' },
      toxicProbability: 0,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
      react() {}
    });
    // The fixed random sample gives this beetle a 22-second life.
    state.colony.release(240, 500);
  });
  return page.getByRole('button', { name: 'Catch escaped bug' });
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    const state = window.__reducedLifetime;
    if (!state) return;
    state.colony.clear();
    Math.random = state.originalRandom;
  });
});

test('a reduced-motion bug resumes its remaining lifetime after a keyboard catch and dismissal', async ({ page }) => {
  const bug = await createFixture(page);
  await page.clock.runFor(18000);
  await expect(bug).toHaveCount(1);
  await bug.focus();
  await bug.press('Enter');
  const report = page.locator('.bug-report');
  await expect(report).toBeVisible();
  await expect(report.getByRole('button', { name: 'Fix bug' })).toBeFocused();
  await expect(bug).toHaveCount(0);

  // Captivity pauses the remaining four seconds, rather than resetting them.
  await page.clock.runFor(5000);
  await expect(report).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(report).toBeHidden();
  await expect(bug).toHaveCount(1);
  await page.clock.runFor(3000);
  await expect(bug).toHaveCount(1);
  await page.clock.runFor(1200);
  await expect(bug).toHaveCount(0);
});

test('a focused reduced-motion bug stays catchable at expiry without receiving another full lifetime', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const bug = await createFixture(page);
  await page.clock.runFor(21000);
  await bug.focus();
  await page.clock.runFor(2000);
  await expect(bug).toHaveCount(1);
  await expect(bug).toBeFocused();
  await bug.press('Enter');
  const report = page.locator('.bug-report');
  await expect(report).toBeVisible();
  await page.clock.runFor(2000);
  await expect(report).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(report).toBeHidden();
  await page.clock.runFor(32);
  await expect(bug).toHaveCount(0);
  expect(errors).toEqual([]);
});
