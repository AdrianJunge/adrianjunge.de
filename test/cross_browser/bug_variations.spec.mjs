import { test, expect } from '@playwright/test';

async function createFixture(page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(async () => {
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const source = document.createElement('span');
    source.style.cssText = 'position:fixed;left:45%;top:65%;width:20px;height:20px;pointer-events:none';
    document.body.append(source);
    window.__bugVariations = {
      source,
      removed: [],
      colony: createColony({ bugSprite, createBugHunt, createToxicBugs, react() {}, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'), toxicProbability: 0 })
    };
  });
}

async function releaseBug(page, arrival = false, sample = 0) {
  return page.evaluate(({ arrival, sample }) => {
    const state = window.__bugVariations;
    const box = state.source.getBoundingClientRect();
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const originalRandom = Math.random;
    try {
      // Reproducible lifespan, while later idle and departure choices stay real.
      Math.random = () => sample;
      state.colony.release(point.x, point.y, arrival ? { source: state.source } : {});
    } finally {
      Math.random = originalRandom;
    }
    const button = document.querySelector('.escaped-bug');
    const remove = button.remove.bind(button);
    button.remove = () => {
      const bounds = button.getBoundingClientRect();
      state.removed.push({
        departure: button.dataset.departure,
        left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom,
        viewportWidth: innerWidth, viewportHeight: innerHeight
      });
      remove();
    };
    return point;
  }, { arrival, sample });
}

async function centreOf(bug) {
  return bug.evaluate(button => {
    const box = button.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height };
  });
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    window.__bugVariations?.colony.clear();
    window.__bugVariations?.source.remove();
  });
});

test('arrival styles shuffle without repeats and settle at the normal bug size', async ({ page }) => {
  await createFixture(page);
  const styles = [];
  for (let index = 0; index < 6; index++) {
    const origin = await releaseBug(page, true);
    const bug = page.getByRole('button', { name: 'Catch escaped bug' });
    styles.push(await bug.getAttribute('data-arrival'));
    if (index) expect(styles[index]).not.toBe(styles[index - 1]);

    await page.clock.runFor(200);
    const midair = await centreOf(bug);
    expect(Math.hypot(midair.x - origin.x, midair.y - origin.y)).toBeGreaterThan(5);
    expect(Math.hypot(midair.x - origin.x, midair.y - origin.y)).toBeLessThan(150);
    expect(midair.y).toBeLessThan(origin.y);

    await page.clock.runFor(750);
    const settled = await centreOf(bug);
    expect(settled.width).toBeCloseTo(60, 1);
    expect(settled.height).toBeCloseTo(60, 1);
    expect(await bug.evaluate(button => button.style.rotate)).toBe('');
    await page.evaluate(() => window.__bugVariations.colony.clear());
    await expect(bug).toHaveCount(0);
  }
  const arrivals = ['double-hop', 'hop', 'tumble'];
  expect([...styles.slice(0, 3)].sort()).toEqual(arrivals);
  expect([...styles.slice(3)].sort()).toEqual(arrivals);
});

test('emoji launches can travel in every direction and keep moving away after landing', async ({ page }) => {
  await createFixture(page);
  const directions = [
    { sample: 0, x: 1, y: 0 },
    { sample: .125, x: 1, y: 1 },
    { sample: .25, x: 0, y: 1 },
    { sample: .375, x: -1, y: 1 },
    { sample: .5, x: -1, y: 0 },
    { sample: .625, x: -1, y: -1 },
    { sample: .75, x: 0, y: -1 },
    { sample: .875, x: 1, y: -1 }
  ];
  for (const { sample, x, y } of directions) {
    const origin = await releaseBug(page, true, sample);
    const bug = page.getByRole('button', { name: 'Catch escaped bug' });
    const initial = await centreOf(bug);
    expect(initial.x).toBeCloseTo(origin.x, 1);
    expect(initial.y).toBeCloseTo(origin.y, 1);
    await page.clock.runFor(720);
    const landed = await centreOf(bug);
    if (x) expect((landed.x - origin.x) * x).toBeGreaterThan(30);
    else expect(Math.abs(landed.x - origin.x)).toBeLessThan(3);
    if (y) expect((landed.y - origin.y) * y).toBeGreaterThan(30);
    else expect(Math.abs(landed.y - origin.y)).toBeLessThan(3);
    await page.clock.runFor(300);
    const onward = await centreOf(bug);
    expect((onward.x - landed.x) * x + (onward.y - landed.y) * y).toBeGreaterThan(10);
    expect(onward.width).toBeCloseTo(60, 1);
    expect(onward.height).toBeCloseTo(60, 1);
    await page.evaluate(() => window.__bugVariations.colony.clear());
  }
});

test('emoji launches near each viewport corner turn inward and stay visible', async ({ page }) => {
  await createFixture(page);
  const corners = [
    { right: false, bottom: false, sample: .625 },
    { right: true, bottom: false, sample: .875 },
    { right: true, bottom: true, sample: .125 },
    { right: false, bottom: true, sample: .375 }
  ];
  for (const corner of corners) {
    await page.evaluate(({ right, bottom }) => {
      const source = window.__bugVariations.source;
      source.style.left = `${right ? innerWidth - 40 : 20}px`;
      source.style.top = `${bottom ? innerHeight - 40 : 20}px`;
    }, corner);
    const origin = await releaseBug(page, true, corner.sample);
    const bug = page.getByRole('button', { name: 'Catch escaped bug' });
    for (let frame = 0; frame < 12; frame++) {
      await page.clock.runFor(60);
      const box = await bug.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.y).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
    }
    const landed = await centreOf(bug);
    expect((landed.x - origin.x) * (corner.right ? -1 : 1)).toBeGreaterThan(30);
    expect((landed.y - origin.y) * (corner.bottom ? -1 : 1)).toBeGreaterThan(30);
    await page.evaluate(() => window.__bugVariations.colony.clear());
  }
});

test('every departure style carries its bug fully outside the viewport before removal', async ({ page }) => {
  await createFixture(page);
  const styles = [];
  for (let index = 0; index < 3; index++) {
    await releaseBug(page);
    const bug = page.getByRole('button', { name: 'Catch escaped bug' });
    await page.clock.runFor(19050);
    const departure = await bug.getAttribute('data-departure');
    expect(departure).toBeTruthy();
    styles.push(departure);
    await page.clock.runFor(6000);
    await expect(bug).toHaveCount(0);
    const removed = await page.evaluate(() => window.__bugVariations.removed.at(-1));
    expect(removed.departure).toBe(departure);
    expect(removed.right < 0 || removed.left > removed.viewportWidth ||
      removed.bottom < 0 || removed.top > removed.viewportHeight, JSON.stringify(removed)).toBe(true);
  }
  expect(styles.sort()).toEqual(['drop', 'moonwalk', 'scurry']);
});

test('catching any launch style midair places the fix puff at the visible bug centre', async ({ page }) => {
  await createFixture(page);
  const styles = new Set();
  for (let index = 0; index < 3; index++) {
    await releaseBug(page, true);
    const bug = page.getByRole('button', { name: 'Catch escaped bug' });
    styles.add(await bug.getAttribute('data-arrival'));
    await page.clock.runFor(200);
    const caught = await bug.evaluate(button => {
      const box = button.getBoundingClientRect();
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      button.click();
      return point;
    });
    const report = page.locator('.bug-report');
    await expect(report).toBeVisible();
    const puff = await report.evaluate(async dialog => {
      const originalRandom = Math.random;
      try {
        Math.random = () => 0;
        const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
        dialog.querySelector('[value="fix"]').click();
        await closed;
        const box = [...document.querySelectorAll('.bug-puff')].at(-1).getBoundingClientRect();
        return { x: box.x, y: box.y };
      } finally {
        Math.random = originalRandom;
      }
    });
    expect(Math.hypot(puff.x - caught.x, puff.y - caught.y)).toBeLessThan(2);
    await expect(bug).toHaveCount(0);
  }
  expect([...styles].sort()).toEqual(['double-hop', 'hop', 'tumble']);
});
