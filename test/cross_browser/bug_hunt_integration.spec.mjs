import { test, expect } from '@playwright/test';

async function initializeColony(page, { probability = 0, release = true } = {}) {
  const control = await page.getByRole('link', { name: 'About me', exact: true }).boundingBox();
  const point = { x: control.x + control.width / 2, y: control.y + control.height / 2, type: 'mouse' };
  await page.evaluate(async ({ probability, release, point }) => {
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const pointer = { ...point };
    const state = window.__bugHuntIntegration = { pointer, replies: [], originalRandom: Math.random };
    Math.random = () => 0;
    document.addEventListener('pointermove', event => {
      Object.assign(pointer, { x: event.clientX, y: event.clientY, type: event.pointerType });
    }, { capture: true, passive: true });
    state.colony = createColony({ bugSprite, createBugHunt, createToxicBugs,
      pointer,
      toxicProbability: probability,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
      react: (...reply) => state.replies.push(reply)
    });
    if (release) {
      const direction = point.x < innerWidth / 2 ? 1 : -1;
      const x = Math.max(100, Math.min(innerWidth - 100, point.x + direction * 350));
      state.colony.release(x, Math.max(100, point.y - 80));
      if (probability) state.colony.release(x, Math.min(innerHeight - 100, point.y + 80));
    }
  }, { probability, release, point });
  await page.mouse.move(point.x, point.y);
  await page.clock.runFor(32);
  return point;
}

async function fixture(page, options) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto('/');
  return initializeColony(page, options);
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    if (!state) return;
    state.colony.clear();
    Math.random = state.originalRandom;
  });
});

async function catchBug(page, index = 0) {
  await page.locator('.escaped-bug').nth(index).evaluate(button => button.click());
  await expect(page.locator('.bug-report')).toBeVisible();
}

async function choose(page, value, sample = 0) {
  await page.locator('.bug-report').evaluate(async (dialog, { value, sample }) => {
    const originalRandom = Math.random;
    Math.random = () => sample;
    try {
      const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
      dialog.querySelector(`[value="${value}"]`).click();
      await closed;
    } finally {
      Math.random = originalRandom;
    }
  }, { value, sample });
}

async function releaseOne(page) {
  await page.evaluate(() => window.__bugHuntIntegration.colony.release(900, 600));
}

async function waitForCarry(page, maximum = 12000) {
  for (let elapsed = 0; elapsed < maximum; elapsed += 200) {
    await page.clock.runFor(200);
    const carried = await page.evaluate(() => Boolean(document.querySelector('.bug-net-carried')));
    if (carried) return;
  }
  throw new Error('The real toxic colony did not capture the net.');
}

async function startToxicCapture(page) {
  const point = await fixture(page, { probability: 1 });
  await expect(page.locator('.escaped-bug[data-toxic="true"]')).toHaveCount(0);
  await page.clock.runFor(5000);
  await expect(page.locator('.escaped-bug[data-toxic="true"]')).toHaveCount(0);
  await waitForCarry(page);
  await expect(page.locator('.escaped-bug[data-toxic-state="carrying"]')).toHaveCount(2);
  await expect(page.locator('.bug-net-carried')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/bug-net-captured/);
  return point;
}

test('real report choices update the patrol once, preserve it across reentry and restore tallies after reload', async ({ page }) => {
  await fixture(page);
  const cookies = await page.context().cookies();
  await catchBug(page);
  await expect(page.locator('.bug-report .bug-hunt-stats')).toHaveCount(0);
  await expect(page.locator('body > .bug-hunt-stats')).toHaveCount(1);
  await choose(page, 'fix', 0);
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('1');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('0');
  await expect(page.locator('.bug-hunt-stats')).toHaveClass(/is-leaving/);

  await page.clock.runFor(100);
  await releaseOne(page);
  await page.clock.runFor(300);
  await expect(page.locator('.bug-hunt-stats')).toBeVisible();
  await expect(page.locator('.bug-hunt-stats')).not.toHaveClass(/is-leaving/);
  await catchBug(page);
  await choose(page, 'fix', 1 - Number.EPSILON);
  await expect(page.locator('.escaped-bug')).toHaveCount(7);
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('2');

  await catchBug(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.bug-report')).toBeHidden();
  await expect(page.locator('.escaped-bug')).toHaveCount(7);
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('2');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('0');
  await catchBug(page);
  await choose(page, 'feed');
  await expect(page.locator('.escaped-bug')).toHaveCount(6);
  await expect(page.locator('[data-bugs-fed]')).toHaveText('1');

  // Pausing/clearing a colony is not another fix or feeding action.
  await page.evaluate(() => window.__bugHuntIntegration.colony.clear());
  await releaseOne(page);
  await catchBug(page);
  await choose(page, 'feed');
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('2');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('2');
  await page.clock.runFor(300);
  await expect(page.locator('.bug-hunt-stats')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active/);

  await page.reload();
  await initializeColony(page);
  await expect(page.locator('.bug-hunt-stats')).toBeVisible();
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('2');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('2');
  expect(await page.context().cookies()).toEqual(cookies);
});

test('a real toxic pack carries the net, three clicks release it and green artwork survives report choices', async ({ page }) => {
  const point = await startToxicCapture(page);
  const location = page.url();
  const before = await page.locator('.bug-net-carried').evaluate(node => node.style.translate);
  await page.clock.runFor(300);
  expect(await page.locator('.bug-net-carried').evaluate(node => node.style.translate)).not.toBe(before);
  for (let click = 0; click < 3; click++) await page.mouse.click(point.x, point.y);
  await expect(page).toHaveURL(location);
  await expect(page.locator('.bug-net-carried')).toHaveCount(0);
  await expect(page.locator('.escaped-bug[data-toxic-state="waiting"]')).toHaveCount(2);
  await expect(page.locator('.escaped-bug[data-toxic-state="stunned"]')).toHaveCount(0);
  await expect(page.locator('.escaped-bug[data-toxic="true"] .bug-toxic-haze')).toHaveCount(2);
  await page.clock.runFor(200);
  await expect(page.locator('html')).not.toHaveClass(/bug-net-captured/);
  await expect(page.locator('html')).toHaveClass(/bug-net-active/);

  await catchBug(page);
  const specimen = page.locator('.bug-specimen');
  await expect(specimen).toHaveAttribute('data-toxic', '');
  await expect(specimen.locator('.bug-sprite')).toHaveAttribute('data-toxic', 'true');
  await expect(specimen.locator('.bug-toxic-brows')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.escaped-bug[data-toxic="true"]')).toHaveCount(2);
  await catchBug(page, 1);
  await expect(specimen.locator('.bug-sprite')).toHaveAttribute('data-toxic', 'true');
  await choose(page, 'feed');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('1');
  expect(await page.evaluate(() => {
    const reply = window.__bugHuntIntegration.replies.at(-1);
    return reply?.[0] === 'bug-fed' && reply[1].snack.matches('[data-toxic="true"]') &&
      Boolean(reply[1].snack.querySelector('.bug-toxic-brows'));
  })).toBe(true);
});

test('a modal report prevents real toxic captures while other toxic bugs keep hunting', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.clock.runFor(5000);
  await catchBug(page);
  const report = page.locator('.bug-report');
  const verdict = await report.locator('h2').textContent();
  await page.clock.runFor(10000);
  await expect(page.locator('.escaped-bug[data-toxic="true"]')).toHaveCount(1);
  await expect(page.locator('.escaped-bug')).toHaveAttribute('data-toxic-state', 'hunting');
  await expect(page.locator('.bug-net-carried')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/bug-net-captured/);
  await expect(report).toHaveAccessibleName(verdict);
  await expect(report.getByRole('button', { name: 'Fix bug' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(report).toBeHidden();
  await waitForCarry(page, 2500);
  await expect(page.locator('.bug-net-carried')).toBeVisible();
});

test('releasing the real swarm clears a stolen net and hides the patrol display', async ({ page }) => {
  await startToxicCapture(page);
  await page.keyboard.press('Control+k');
  await expect(page.locator('#site-search-palette-query')).toBeFocused();
  await expect(page.locator('.bug-net-carried')).toHaveCount(0);
  await page.locator('#site-search-palette-query').fill('release the bugs');
  await expect(page.locator('.bug-swarm')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
  await expect(page.locator('.bug-hunt-stats')).toBeHidden();
  await expect(page.locator('.bug-net-carried, .bug-net-return, .bug-net-swing')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active|bug-net-captured/);
});
