import { test, expect } from '@playwright/test';

async function createFixture(page, { sample = .5, positions = [[500, 500], [900, 600]] } = {}) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(async ({ sample, positions }) => {
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const pointer = { x: -1000, y: -1000, type: 'mouse' };
    const state = window.__bugLiveReport = { pointer, replies: [], originalRandom: Math.random };
    Math.random = () => sample;
    state.colony = createColony({ bugSprite, createBugHunt, createToxicBugs,
      pointer,
      toxicProbability: 0,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
      react: (...reply) => state.replies.push(reply)
    });
    for (const [x, y] of positions) state.colony.release(x, y);
  }, { sample, positions });
  await page.mouse.move(1100, 900);
  await page.clock.runFor(32);
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    const state = window.__bugLiveReport;
    if (!state) return;
    state.colony.clear();
    Math.random = state.originalRandom;
  });
});

async function holdBug(page, index = 0) {
  await page.locator('.escaped-bug').nth(index).evaluate(button => button.click());
  const report = page.locator('.bug-report');
  await expect(report).toBeVisible();
  await expect(report.getByRole('button', { name: 'Fix bug' })).toBeFocused();
  return report.evaluate(dialog => ({
    title: dialog.querySelector('h2').textContent,
    reason: dialog.querySelector('p').textContent,
    pose: dialog.querySelector('.bug-specimen .bug-sprite').dataset.pose
  }));
}

async function expectHeldReport(page, held) {
  const report = page.locator('.bug-report');
  await expect(report).toBeVisible();
  await expect(report).toHaveAccessibleName(held.title);
  await expect(report.locator('p')).toHaveText(held.reason);
  await expect(report.locator('.bug-specimen .bug-sprite')).toHaveAttribute('data-pose', held.pose);
  await expect(report.getByRole('button', { name: 'Fix bug' })).toBeFocused();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
}

async function centerOf(bug) {
  return bug.evaluate(button => {
    const box = button.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
}

test('other bugs keep moving while the captured report retains its specimen and focus', async ({ page }) => {
  await createFixture(page);
  const held = await holdBug(page);
  const remaining = page.locator('.escaped-bug');
  await expect(remaining).toHaveCount(1);
  const before = await centerOf(remaining);
  await page.clock.runFor(2000);
  const after = await centerOf(remaining);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(30);
  await expect(remaining).toHaveCount(1);
  await expectHeldReport(page, held);

  await page.keyboard.press('Escape');
  await expect(page.locator('.bug-report')).toBeHidden();
  await expect(page.locator('.escaped-bug')).toHaveCount(2);
  await page.clock.runFor(1000);
  await expect(page.locator('.bug-report')).toBeHidden();
  await expect(page.locator('.escaped-bug')).toHaveCount(2);
});

test('an uncaptured bug can leave naturally without releasing the held specimen', async ({ page }) => {
  await createFixture(page, { sample: 0 });
  const held = await holdBug(page);
  await expect(page.locator('.escaped-bug')).toHaveCount(1);
  await page.clock.runFor(26000);
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await expectHeldReport(page, held);
  await expect(page.locator('.bug-hunt-stats')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/bug-net-active/);
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('0');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('0');

  await page.keyboard.press('Escape');
  await expect(page.locator('.bug-report')).toBeHidden();
  await expect(page.locator('.escaped-bug')).toHaveCount(1);
  await page.clock.runFor(200);
  await expect(page.locator('.escaped-bug')).toHaveCount(1);
  await holdBug(page);
  await page.locator('.bug-report').evaluate(async dialog => {
    const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    dialog.querySelector('[value="feed"]').click();
    await closed;
  });
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  expect(await page.evaluate(() => window.__bugLiveReport.replies.at(-1)?.[0])).toBe('bug-fed');
});

test('a shared snack and its social animation continue behind an unrelated report', async ({ page }) => {
  await createFixture(page, { sample: 0, positions: [[500, 500], [600, 500]] });
  await page.clock.runFor(7000);
  await expect(page.locator('.escaped-bug[data-interaction="inspect"]')).toHaveCount(2);
  await page.evaluate(() => {
    const state = window.__bugLiveReport;
    state.colony.clear();
    state.colony.release(500, 500);
    state.colony.release(600, 500);
    state.colony.release(1000, 800);
  });
  await page.clock.runFor(6600);
  await expect(page.locator('.escaped-bug[data-interaction="snack"]')).toHaveCount(2);
  await expect(page.locator('.bug-gift')).toHaveCount(1);
  const held = await holdBug(page, 2);
  await expect(page.locator('.escaped-bug')).toHaveCount(2);

  await page.clock.runFor(1000);
  await expect(page.locator('.bug-gift')).toHaveCount(0);
  await expectHeldReport(page, held);
  await page.clock.runFor(2200);
  await expect(page.locator('.escaped-bug[data-interaction]')).toHaveCount(0);
  await expect(page.locator('.escaped-bug')).toHaveCount(2);
  await expectHeldReport(page, held);
});
