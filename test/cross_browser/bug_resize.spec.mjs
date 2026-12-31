import { test, expect } from '@playwright/test';

async function fixture(page, { reducedMotion = 'no-preference', launch = false, split = false } = {}) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion });
  await page.clock.install({ time: new Date('2026-12-31T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-31T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(async ({ launch, split }) => {
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const state = window.__bugResize = { pointer: { x: -1000, y: -1000, type: 'mouse' }, originalRandom: Math.random };
    Math.random = () => 0;
    state.colony = createColony({
      react() {}, pointer: state.pointer, toxicProbability: 0,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'), bugSprite, createBugHunt, createToxicBugs
    });
    const source = document.createElement('span');
    source.style.cssText = 'position:fixed;left:1120px;top:710px;width:40px;height:40px;pointer-events:none';
    document.body.append(source);
    state.source = source;
    state.colony.release(1140, 730, launch ? { source } : split ? { split: true, count: 7 } : {});
  }, { launch, split });
  await page.clock.runFor(32);
  return page.getByRole('button', { name: 'Catch escaped bug' });
}

async function expectOnScreen(page, count = 1) {
  const bugs = page.getByRole('button', { name: 'Catch escaped bug' });
  await expect(bugs).toHaveCount(count);
  await expect.poll(() => bugs.evaluateAll(nodes => nodes.every(node => {
    const box = node.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.left >= -1 && box.top >= -1 &&
      box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
  }))).toBe(true);
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    const state = window.__bugResize;
    state?.colony.clear();
    state?.source.remove();
    if (state) Math.random = state.originalRandom;
  });
});

for (const reducedMotion of ['reduce', 'no-preference']) {
  test(`a focused ${reducedMotion} beetle stays catchable when the viewport shrinks`, async ({ page }) => {
    const bug = await fixture(page, { reducedMotion });
    await bug.focus();
    await page.setViewportSize({ width: 390, height: 600 });
    await expectOnScreen(page);
    await expect(bug).toBeFocused();
    await bug.press('Enter');
    await expect(page.locator('.bug-report')).toBeVisible();
    await page.keyboard.press('Escape');
    await expectOnScreen(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expectOnScreen(page);
  });
}

test('an exhausted beetle stays visible without losing its exhausted pose on resize', async ({ page }) => {
  const bug = await fixture(page);
  for (let elapsed = 0; elapsed < 4300; elapsed += 100) {
    await bug.evaluate(node => {
      const box = node.getBoundingClientRect();
      Object.assign(window.__bugResize.pointer, { x: box.x + box.width / 2 - 45, y: box.y + box.height / 2 });
    });
    await page.clock.runFor(100);
  }
  await expect(bug).toHaveAttribute('data-activity', 'exhausted');
  await page.setViewportSize({ width: 390, height: 600 });
  await expectOnScreen(page);
  await expect(bug).toHaveAttribute('data-activity', 'exhausted');
});

test('a departing beetle already outside the resized viewport does not keep the patrol visible', async ({ page }) => {
  const bug = await fixture(page);
  for (let elapsed = 0; elapsed < 4300; elapsed += 100) {
    await bug.evaluate(node => {
      const box = node.getBoundingClientRect();
      Object.assign(window.__bugResize.pointer, { x: box.x + box.width / 2 - 45, y: box.y + box.height / 2 });
    });
    await page.clock.runFor(100);
  }
  await expect(bug).toHaveAttribute('data-activity', 'exhausted');
  await page.clock.runFor(15000);
  await page.evaluate(() => Object.assign(window.__bugResize.pointer, { x: -1000, y: -1000 }));
  await page.clock.runFor(32);
  await expect(bug).toHaveAttribute('data-departure', 'scurry');
  await page.setViewportSize({ width: 390, height: 600 });
  await expect(bug).toHaveCount(0);
  await page.clock.runFor(800);
  await expect(page.locator('.bug-hunt-stats')).toBeHidden();
});

for (const launch of [true, false]) {
  test(`resizing during a ${launch ? 'launch' : 'seven-bug split'} cannot send bugs back off screen`, async ({ page }) => {
    await fixture(page, { launch, split: !launch });
    await page.clock.runFor(160);
    await page.setViewportSize({ width: 390, height: 600 });
    await expectOnScreen(page, launch ? 1 : 7);
    const positions = await page.locator('.escaped-bug').evaluateAll(nodes => nodes.map(node => node.style.translate));
    expect(new Set(positions).size).toBe(launch ? 1 : 7);
    await page.clock.runFor(900);
    await expectOnScreen(page, launch ? 1 : 7);
  });
}

test('fixing a held beetle after resizing puts its puff inside the new viewport', async ({ page }) => {
  const bug = await fixture(page);
  await bug.focus();
  await bug.press('Enter');
  await expect(page.locator('.bug-report')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 600 });
  await page.getByRole('button', { name: 'Fix bug' }).click();
  const puff = page.locator('.bug-puff');
  await expect(puff).toBeAttached();
  expect(await puff.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.x >= 0 && box.x <= innerWidth && box.y >= 0 && box.y <= innerHeight;
  })).toBe(true);
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
});

for (const departed of ['blur', 'pointerleave']) {
  test(`bugs stop fleeing a pointer after ${departed} and resume after it returns`, async ({ page }) => {
    const bug = await fixture(page);
    const pointNearBug = () => bug.evaluate(node => {
      const box = node.getBoundingClientRect();
      const point = { x: box.x + box.width / 2 - 45, y: box.y + box.height / 2 };
      Object.assign(window.__bugResize.pointer, point);
      return point;
    });
    await pointNearBug();
    await page.clock.runFor(100);
    await expect(bug).toHaveAttribute('data-fleeing', 'true');
    await page.evaluate(departed => {
      if (departed === 'blur') window.dispatchEvent(new Event('blur'));
      else document.documentElement.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    }, departed);
    await page.clock.runFor(100);
    await expect(bug).not.toHaveAttribute('data-fleeing');
    await expect(bug).not.toHaveAttribute('data-activity', 'panic');

    const point = await pointNearBug();
    await page.evaluate(point => document.dispatchEvent(new PointerEvent('pointerover', {
      pointerType: 'mouse', clientX: point.x, clientY: point.y
    })), point);
    await page.clock.runFor(100);
    await expect(bug).toHaveAttribute('data-fleeing', 'true');
  });
}
