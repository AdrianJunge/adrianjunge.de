import { test, expect } from '@playwright/test';

async function fixture(page, { reducedMotion = 'no-preference', arrival, y = 400 } = {}) {
  await page.emulateMedia({ reducedMotion });
  await page.clock.install({ time: new Date('2026-12-31T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-31T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(async ({ arrival, y }) => {
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const state = window.__mobileRoaming = {
      pointer: { x: -1000, y: -1000, type: 'unknown', touchAt: 0 }, originalRandom: Math.random
    };
    Math.random = () => 0;
    state.colony = createColony({
      react() {}, pointer: state.pointer, toxicProbability: 0,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'), bugSprite, createBugHunt,
      createToxicBugs(options) {
        state.bugs = options.bugs;
        return createToxicBugs(options);
      }
    });
    const spacer = document.createElement('div');
    spacer.style.cssText = 'height:5000px;pointer-events:none';
    document.body.append(spacer);
    state.spacer = spacer;
    const source = document.createElement('span');
    source.style.cssText = `position:fixed;left:175px;top:${y - 20}px;width:40px;height:40px;pointer-events:none`;
    document.body.append(source);
    state.source = source;
    state.colony.release(195, y, arrival === 'launch' ? { source } : arrival === 'split' ? { split: true, count: 3 } : {});
  }, { arrival, y });
  await page.clock.runFor(32);
  return page.getByRole('button', { name: 'Catch escaped bug' });
}

async function snapshot(page) {
  return page.evaluate(() => [...window.__mobileRoaming.bugs].map(bug => ({
    x: bug.x, y: bug.y, goal: bug.goal && { ...bug.goal },
    jump: bug.jump && { ...bug.jump }, arriving: bug.arriving,
    translate: bug.button.style.translate, scale: bug.button.style.scale,
    rotate: bug.button.style.rotate, activity: bug.button.dataset.activity
  })));
}

async function heightAndScroll(page, height, top) {
  await page.setViewportSize({ width: 390, height });
  await page.evaluate(top => {
    scrollTo({ top, behavior: 'instant' });
    // Both engines dispatch resize asynchronously; deliver the final viewport
    // dimensions before comparing a paused animation's state.
    window.dispatchEvent(new Event('resize'));
  }, top);
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    const state = window.__mobileRoaming;
    if (!state) return;
    state.colony.clear();
    state.spacer.remove();
    state.source.remove();
    Math.random = state.originalRandom;
  });
});

test('phone artwork is smaller inside a centered 60px touch target', async ({ page }) => {
  const bug = await fixture(page, { reducedMotion: 'reduce' });
  const geometry = await bug.evaluate(button => {
    const target = button.getBoundingClientRect();
    const sprite = button.querySelector('svg').getBoundingClientRect();
    return {
      width: target.width, height: target.height,
      spriteWidth: sprite.width, spriteHeight: sprite.height,
      centerOffsetX: sprite.x + sprite.width / 2 - target.x - target.width / 2,
      centerOffsetY: sprite.y + sprite.height / 2 - target.y - target.height / 2,
      x: target.x, y: target.y
    };
  });
  expect(geometry).toMatchObject({ width: 60, height: 60, spriteWidth: 36, spriteHeight: 36 });
  expect(Math.abs(geometry.centerOffsetX)).toBeLessThan(.5);
  expect(Math.abs(geometry.centerOffsetY)).toBeLessThan(.5);
  // The transparent padding remains part of the target.
  await page.touchscreen.tap(geometry.x + 5, geometry.y + geometry.height / 2);
  await expect(page.locator('.bug-report')).toBeVisible();
});

test('rapid scroll and browser bar height changes keep a focused bug in place', async ({ page }) => {
  const bug = await fixture(page);
  await bug.focus();
  const before = await snapshot(page);
  // Touch emulation has no browser chrome. Alternate the real viewport height
  // with fast document scrolling to reproduce its resize sequence explicitly.
  for (const [height, top] of [[760, 500], [800, 1400], [724, 2600], [844, 3500], [780, 1000], [844, 0]]) {
    await heightAndScroll(page, height, top);
    await page.clock.runFor(32);
    expect(await snapshot(page)).toEqual(before);
    expect(await page.evaluate(() => scrollY)).toBe(top);
    await expect(bug).toBeFocused();
  }
  await bug.press('Enter');
  await expect(page.locator('.bug-report')).toBeVisible();
});

test('height changes keep an exhausted bug still and preserve its recovery', async ({ page }) => {
  const bug = await fixture(page);
  for (let elapsed = 0; elapsed < 4300; elapsed += 100) {
    await bug.evaluate(button => {
      const box = button.getBoundingClientRect();
      const x = box.x + box.width / 2;
      Object.assign(window.__mobileRoaming.pointer, {
        type: 'mouse', x: x + (x < innerWidth / 2 ? -45 : 45), y: box.y + box.height / 2
      });
    });
    await page.clock.runFor(100);
  }
  await expect(bug).toHaveAttribute('data-activity', 'exhausted');
  const before = await snapshot(page);
  const recovery = await page.evaluate(() => [...window.__mobileRoaming.bugs][0].recovery);
  await heightAndScroll(page, 760, 2000);
  expect(await snapshot(page)).toEqual(before);
  expect(await page.evaluate(() => [...window.__mobileRoaming.bugs][0].recovery)).toBe(recovery);
  await bug.evaluate(button => button.click());
  await expect(page.locator('.bug-report .bug-specimen .bug-sprite')).toHaveAttribute('data-pose', 'exhausted');
});

test('browser bar height changes preserve a meeting between bugs', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => {
    const { colony } = window.__mobileRoaming;
    colony.clear();
    colony.release(70, 400);
    colony.release(170, 400);
  });
  await page.clock.runFor(7000);
  const meeting = page.locator('.escaped-bug[data-interaction]');
  await expect(meeting).toHaveCount(2);
  const before = await snapshot(page);
  await heightAndScroll(page, 760, 2000);
  await expect(meeting).toHaveCount(2);
  expect(await snapshot(page)).toEqual(before);
});

for (const arrival of ['launch', 'split']) {
  test(`browser bar changes preserve an active ${arrival} and its chosen motion`, async ({ page }) => {
    const bugs = await fixture(page, { arrival });
    await page.clock.runFor(160);
    await bugs.evaluateAll(buttons => {
      window.__mobileRoaming.arrivals = buttons.flatMap(button => button.getAnimations());
      window.__mobileRoaming.arrivals.forEach(animation => animation.pause());
    });
    const before = await snapshot(page);
    const chosenMotion = await bugs.evaluateAll(buttons => buttons.map(button => button.dataset.arrival));
    await heightAndScroll(page, 760, 1400);
    expect(await snapshot(page)).toEqual(before);
    if (arrival === 'split') {
      expect(await page.evaluate(() => window.__mobileRoaming.arrivals.every(animation => animation.playState === 'paused'))).toBe(true);
      await page.evaluate(() => window.__mobileRoaming.arrivals.forEach(animation => animation.finish()));
    }
    await page.clock.runFor(900);
    expect(await bugs.evaluateAll(buttons => buttons.map(button => button.dataset.arrival))).toEqual(chosenMotion);
    expect(await bugs.evaluateAll(buttons => buttons.every(button => {
      const box = button.getBoundingClientRect();
      return box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
    }))).toBe(true);
  });
}

test('a shorter phone viewport only moves a bug that would be clipped', async ({ page }) => {
  const bug = await fixture(page, { reducedMotion: 'reduce', y: 760 });
  await heightAndScroll(page, 700, 800);
  expect((await snapshot(page))[0]).toMatchObject({ x: 195, y: 670, activity: 'chill' });
  await heightAndScroll(page, 844, 0);
  expect((await snapshot(page))[0]).toMatchObject({ x: 195, y: 670, activity: 'chill' });
  const bounds = await bug.boundingBox();
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(700);
});

test('a phone orientation change still fits bugs after browser bar resizing', async ({ page }) => {
  const bug = await fixture(page);
  await bug.focus();
  await heightAndScroll(page, 760, 0);
  const [before] = await snapshot(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  const [after] = await snapshot(page);
  expect(after.x).toBeCloseTo(before.x * 844 / 390, 2);
  expect(after.y).toBeCloseTo(before.y * 390 / 760, 2);
  await expect(bug).toBeFocused();
  await bug.press('Enter');
  await expect(page.locator('.bug-report')).toBeVisible();
});
