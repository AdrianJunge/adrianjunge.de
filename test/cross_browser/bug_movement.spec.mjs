import { test, expect } from '@playwright/test';

const idleActivities = new Set(['look', 'sleep', 'chill', 'drink', 'eat', 'shower']);

async function createFixture(page, { sample = .5, reduced = false, split = false } = {}) {
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  // Pause before the application installs its timers. Tests advance every frame.
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(async ({ sample, split }) => {
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const pointer = { x: -1000, y: -1000, type: 'mouse' };
    const originalRandom = Math.random;
    Math.random = () => sample;
    const state = window.__bugMovement = { pointer, originalRandom, replies: [], activities: [] };
    state.colony = createColony({ bugSprite, createBugHunt, createToxicBugs,
      pointer,
      toxicProbability: 0,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
      react: (...reply) => state.replies.push(reply)
    });
    state.colony.release(innerWidth / 2, innerHeight - 180, split ? { split: true, count: 7 } : {});
    const bug = document.querySelector('.escaped-bug');
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.attributeName === 'data-activity') state.activities.push(bug.dataset.activity);
      }
    });
    observer.observe(bug, { attributes: true, attributeFilter: ['data-activity'] });
    state.observer = observer;
  }, { sample, split });
  await page.clock.runFor(32);
  return page.getByRole('button', { name: 'Catch escaped bug' });
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    const state = window.__bugMovement;
    if (!state) return;
    state.observer.disconnect();
    state.colony.clear();
    Math.random = state.originalRandom;
  });
});

async function position(bug) {
  return bug.evaluate(button => {
    const box = button.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
}

async function stateOfBug(page, follow = false) {
  return page.evaluate(follow => {
    const button = document.querySelector('.escaped-bug');
    if (!button) return null;
    const box = button.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    if (follow) {
      // Pursue from alternating sides to keep clear of viewport edges.
      Object.assign(window.__bugMovement.pointer, { x: x + (x < innerWidth / 2 ? -50 : 50), y, type: 'mouse' });
    }
    return { x, y, activity: button.dataset.activity, fleeing: button.dataset.fleeing === 'true' };
  }, follow);
}

async function followFor(page, milliseconds) {
  let before = await stateOfBug(page, true);
  expect(before, 'The pursued bug must still exist.').not.toBeNull();
  let travelled = 0;
  for (let elapsed = 0; elapsed < milliseconds; elapsed += 100) {
    await page.clock.runFor(Math.min(100, milliseconds - elapsed));
    const after = await stateOfBug(page, true);
    expect(after, 'The pursued bug must still exist.').not.toBeNull();
    travelled += Math.hypot(after.x - before.x, after.y - before.y);
    before = after;
  }
  return { ...before, speed: travelled / (milliseconds / 1000) };
}

async function chaseUntilExhausted(page, maximum = 10000) {
  for (let elapsed = 100; elapsed <= maximum; elapsed += 100) {
    const state = await followFor(page, 100);
    if (state.activity === 'exhausted') return elapsed;
    expect(state.fleeing).toBe(true);
  }
  throw new Error('The pursued bug did not run out of stamina.');
}

for (const { sample, duration } of [{ sample: 0, duration: 4000 }, { sample: 1 - Number.EPSILON, duration: 9000 }]) {
  test(`random stamina permits about ${duration / 1000} seconds of pursuit before exhaustion`, async ({ page }) => {
    const bug = await createFixture(page, { sample });
    const elapsed = await chaseUntilExhausted(page);
    expect(elapsed).toBeGreaterThanOrEqual(duration - 100);
    expect(elapsed).toBeLessThanOrEqual(duration + 300);
    await expect(bug).toHaveAttribute('data-activity', 'exhausted');

    // Its normal lifespan must not remove it while the hunter remains nearby.
    const stopped = await position(bug);
    await page.clock.runFor(26000);
    await expect(bug).toHaveCount(1);
    await expect(bug).toHaveAttribute('data-activity', 'exhausted');
    const still = await position(bug);
    expect(Math.hypot(still.x - stopped.x, still.y - stopped.y)).toBeLessThan(.5);
    // A resting bug must remain catchable when a page link lies beneath it.
    await bug.evaluate(button => {
      const box = button.getBoundingClientRect();
      const link = document.createElement('a');
      link.href = '/about';
      link.style.cssText = `position:fixed;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;z-index:1`;
      link.textContent = 'Background link';
      document.body.append(link);
    });
    await page.clock.runFor(200);
    const caught = await bug.evaluate(button => {
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!button.contains(hit)) return false;
      button.click();
      return true;
    });
    expect(caught).toBe(true);
    const report = page.locator('.bug-report');
    await expect(report).toBeVisible();
    await expect(report.locator('.bug-specimen .bug-sprite')).toHaveAttribute('data-pose', 'exhausted');
    await expect(report.locator('[data-bug-report-context]')).toHaveText(/\S/);
    await expect(report.locator('[data-bug-report-context]')).not.toHaveText('Bug report');

    await page.keyboard.press('Escape');
    await expect(report).toBeHidden();
    await expect(bug).toHaveCount(1);
    await page.clock.runFor(200);
    await expect(bug).toHaveAttribute('data-activity', 'exhausted');
    await expect(bug).not.toHaveAttribute('data-fleeing', 'true');
    await bug.evaluate(button => button.click());
    await expect(report).toBeVisible();
    await expect(report.locator('.bug-specimen .bug-sprite')).toHaveAttribute('data-pose', 'exhausted');
  });
}

test('pursuit progressively slows movement and strides, then recovery needs space', async ({ page }) => {
  const bug = await createFixture(page);
  const speeds = [];
  await followFor(page, 100);
  const initialStride = await bug.evaluate(button => parseFloat(getComputedStyle(button).getPropertyValue('--bug-run-step')));
  for (let second = 0; second < 3; second++) {
    // Sum short displacements so direction changes cannot hide running speed.
    let distance = 0;
    for (let step = 0; step < 10; step++) distance += (await followFor(page, 100)).speed / 10;
    speeds.push(distance);
    await expect(bug).toHaveAttribute('data-fleeing', 'true');
    await expect(bug).toHaveAttribute('data-activity', 'panic');
  }
  expect(speeds[0]).toBeGreaterThan(speeds[1] + 8);
  expect(speeds[1]).toBeGreaterThan(speeds[2] + 8);
  const slowerStride = await bug.evaluate(button => parseFloat(getComputedStyle(button).getPropertyValue('--bug-run-step')));
  expect(slowerStride).toBeGreaterThan(initialStride);

  await chaseUntilExhausted(page);
  await page.clock.runFor(8000);
  await expect(bug).toHaveAttribute('data-activity', 'exhausted');
  await page.evaluate(() => Object.assign(window.__bugMovement.pointer, { x: -1000, y: -1000 }));
  await page.clock.runFor(200);
  await expect(bug).toHaveCount(1);
  await expect(bug).not.toHaveAttribute('data-activity', 'exhausted');
  await expect(bug).not.toHaveAttribute('data-fleeing', 'true');
});

test('touch does not trigger pursuit and keyboard focus keeps a bug still and catchable', async ({ page }) => {
  const bug = await createFixture(page);
  await bug.evaluate(button => {
    const box = button.getBoundingClientRect();
    Object.assign(window.__bugMovement.pointer, { x: box.x + 10, y: box.y + 30, type: 'touch' });
  });
  await page.clock.runFor(1000);
  await expect(bug).not.toHaveAttribute('data-fleeing', 'true');
  await bug.focus();
  const before = await position(bug);
  await followFor(page, 2000);
  const after = await position(bug);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(.5);
  await bug.press('Enter');
  await expect(page.locator('.bug-report')).toBeVisible();
});

test('reduced motion keeps nearby bugs stationary without pursuit animations', async ({ page }) => {
  const bug = await createFixture(page, { reduced: true });
  const before = await position(bug);
  await followFor(page, 9000);
  const after = await position(bug);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(.5);
  await expect(bug).not.toHaveAttribute('data-fleeing', 'true');
  expect(await bug.evaluate(button => button.getAnimations({ subtree: true }).length)).toBe(0);
  await bug.press('Enter');
  await expect(page.locator('.bug-report')).toBeVisible();
});

test('idle activities cycle without consecutive repetitions', async ({ page }) => {
  await createFixture(page);
  await page.clock.runFor(20000);
  const recorded = await page.evaluate(() => window.__bugMovement.activities);
  const idle = recorded.filter(activity => idleActivities.has(activity));
  expect(idle.length).toBeGreaterThanOrEqual(3);
  expect(new Set(idle.slice(0, 3)).size).toBe(3);
});

async function prepareMeeting(page) {
  await page.evaluate(() => {
    const state = window.__bugMovement;
    state.colony.clear();
    Object.assign(state.pointer, { x: -1000, y: -1000, type: 'mouse' });
    Math.random = () => 0;
    state.colony.release(500, 500);
    state.colony.release(600, 500);
  });
  await page.clock.runFor(7000);
  await expect(page.locator('.escaped-bug[data-interaction]')).toHaveCount(2);
}

test('bugs meet, yield to pursuit and clean up their shared snack when caught', async ({ page }) => {
  await createFixture(page, { sample: 0 });
  await prepareMeeting(page);
  await expect(page.locator('.escaped-bug[data-interaction="inspect"]')).toHaveCount(2);
  await page.locator('.escaped-bug').first().evaluate(button => {
    const box = button.getBoundingClientRect();
    Object.assign(window.__bugMovement.pointer, { x: box.x - 20, y: box.y + 30 });
  });
  await page.clock.runFor(32);
  await expect(page.locator('.escaped-bug[data-interaction]')).toHaveCount(0);
  await expect(page.locator('.escaped-bug').first()).toHaveAttribute('data-fleeing', 'true');

  // The same colony keeps its finite activity bag when a fresh pair arrives.
  await prepareMeeting(page);
  await expect(page.locator('.escaped-bug[data-interaction="snack"]')).toHaveCount(2);
  await expect(page.locator('.bug-gift')).toHaveCount(1);
  await page.locator('.escaped-bug').first().evaluate(button => button.click());
  await expect(page.locator('.bug-report')).toBeVisible();
  await expect(page.locator('.escaped-bug')).toHaveCount(1);
  await expect(page.locator('.escaped-bug[data-interaction]')).toHaveCount(0);
  await expect(page.locator('.bug-gift')).toHaveCount(0);
  await page.evaluate(() => window.__bugMovement.colony.clear());
  await page.clock.runFor(1000);
  await expect(page.locator('.escaped-bug, .bug-gift')).toHaveCount(0);
});

test('catching a splitting bug uses its visible midair position for the next puff', async ({ page }) => {
  const bugs = await createFixture(page, { split: true });
  const caught = await bugs.first().evaluate(button => {
    for (const animation of button.getAnimations()) {
      animation.pause();
      animation.currentTime = 180;
    }
    const box = button.getBoundingClientRect();
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    button.click();
    return point;
  });
  const puff = await page.locator('.bug-report').evaluate(async dialog => {
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
      const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
      dialog.querySelector('[value="fix"]').click();
      await closed;
      const box = document.querySelector('.bug-puff').getBoundingClientRect();
      return { x: box.x, y: box.y };
    } finally {
      Math.random = originalRandom;
    }
  });
  expect(Math.hypot(puff.x - caught.x, puff.y - caught.y)).toBeLessThan(2);
});
