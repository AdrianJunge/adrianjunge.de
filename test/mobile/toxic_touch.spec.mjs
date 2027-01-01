import { test, expect } from '@playwright/test';

// Real colony and controllers, with long-lived converted visitors so random
// conversion and departure cannot mask an input regression.
async function fixture(page, { count = 2, path = '/', viewport } = {}) {
  if (viewport) await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto(path);
  await page.evaluate(async count => {
    const [{ createColony }, { createBugHunt }, { createToxicBugs }, { bugSprite }] = await Promise.all([
      import('roaming_bugs'), import('bug_hunt'), import('toxic_bugs'), import('bug_sprite')
    ]);
    const state = window.__touchToxic = { point: {}, grabAllowed: true, replies: [] };
    state.colony = createColony({
      pointer: state.point, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'), bugSprite,
      react: (...reply) => state.replies.push(reply),
      createBugHunt(options) { return state.hunt = createBugHunt(options); },
      createToxicBugs(options) {
        state.bugs = options.bugs;
        return state.controller = createToxicBugs({ ...options, canGrab: () => state.grabAllowed && options.canGrab() });
      }
    });
    for (let index = 0; index < count; index++) state.colony.release(90 + index * 45, Math.min(innerHeight - 80, 460), {
      resume: { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 0, life: 80 }
    });
    state.step = seconds => {
      for (let time = 0; time < seconds - .000001; time += .02) state.controller.update(Math.min(.02, seconds - time));
    };
    state.until = (wanted, maximum) => {
      for (let time = 0; time <= maximum; time += .02) {
        if ([...state.bugs].every(bug => bug.button.dataset.toxicState === wanted)) return true;
        state.step(.02);
      }
      return false;
    };
  }, count);
  await expect(page.locator('.escaped-bug')).toHaveCount(count);
}

async function until(page, state, maximum = 12) {
  expect(await page.evaluate(({ state, maximum }) => window.__touchToxic.until(state, maximum), { state, maximum }), `Pack should reach ${state}`).toBe(true);
}

async function challenge(page) {
  await page.touchscreen.tap(2, Math.min(380, page.viewportSize().height - 20));
  await until(page, 'challenge');
  await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
}

async function counts(page) {
  return page.evaluate(() => ({ stored: sessionStorage.getItem('bug-hunt-counts'),
    displayed: [...document.querySelectorAll('[data-bugs-fixed], [data-bugs-fed]')].map(node => node.textContent) }));
}

test.afterEach(async ({ page }) => {
  if (!page.isClosed()) await page.evaluate(() => window.__touchToxic?.colony.clear());
});

test('a toxic pack gathers, discusses and follows the latest finger position after lift', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => { window.__touchToxic.grabAllowed = false; });
  await page.touchscreen.tap(2, 380);
  await until(page, 'gathering');
  await until(page, 'discussing');
  await until(page, 'hunting');
  await page.touchscreen.tap(388, 650);
  const movement = await page.evaluate(() => {
    const state = window.__touchToxic;
    const distance = () => [...state.bugs].reduce((sum, bug) => sum + Math.hypot(bug.x - state.point.x, bug.y - state.point.y), 0);
    const before = distance();
    state.step(1);
    return { before, after: distance(), point: state.point, now: performance.now() };
  });
  expect(movement.point.type).toBe('touch');
  expect(movement.point.y).toBeCloseTo(650, 0);
  expect(movement.point.touchAt).toBe(movement.now);
  expect(movement.after).toBeLessThan(movement.before - 80);
  await page.evaluate(() => { window.__touchToxic.grabAllowed = true; });
  await until(page, 'challenge');
  await expect(page.locator('.bug-challenge-title')).toHaveText('Bug coup');
  await expect(page.locator('.bug-challenge-count')).toHaveText('0/2');
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active|bug-net-captured|bug-catcher-pinching/);
  await expect(page.locator('.bug-carry-overlay, .bug-tap-carried, .bug-tweezer-upper, .bug-net-swing, .bug-net-return')).toHaveCount(0);
});

test('genuine target taps count once each and only the final target wins the coup', async ({ page }) => {
  await fixture(page, { count: 3, viewport: { width: 320, height: 568 } });
  await challenge(page);
  const totals = await counts(page);
  await page.evaluate(() => window.__touchToxic.step(.8));
  await page.clock.runFor(150);
  const targets = page.locator('.escaped-bug');
  const centers = [];
  for (const target of await targets.all()) {
    const bounds = await target.boundingBox();
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(568);
    centers.push(bounds.x + bounds.width / 2);
  }
  expect(Math.max(...centers) - Math.min(...centers)).toBeGreaterThan(70);
  const hud = page.locator('.bug-challenge-overlay');
  const hudBounds = await hud.boundingBox();
  expect(hudBounds.x).toBeGreaterThanOrEqual(0);
  expect(hudBounds.x + hudBounds.width).toBeLessThanOrEqual(320);
  expect(hudBounds.y + hudBounds.height).toBeLessThanOrEqual(568);
  expect(await hud.evaluate(node => getComputedStyle(node).pointerEvents)).toBe('none');
  const first = targets.first();
  await first.tap();
  await expect(first).toHaveAttribute('data-toxic-state', 'challenge-hit');
  await expect(page.locator('.bug-challenge-count')).toHaveText('1/3');
  await first.tap();
  await expect(page.locator('.bug-challenge-count')).toHaveText('1/3');
  await expect(hud).toHaveAttribute('data-state', 'active');
  await expect(page.locator('.bug-report')).not.toBeVisible();
  await page.locator('.escaped-bug[data-toxic-state="challenge"]').first().tap();
  await expect(page.locator('.bug-challenge-count')).toHaveText('2/3');
  await expect(hud).toHaveAttribute('data-state', 'active');
  await page.locator('.escaped-bug[data-toxic-state="challenge"]').tap();
  await expect(hud).toHaveAttribute('data-state', 'won');
  await expect(page.locator('.bug-challenge-title')).toHaveText('Coup squashed');
  await expect(page.locator('.bug-challenge-count')).toHaveText('3/3');
  await expect(page.locator('.bug-report')).not.toBeVisible();
  await expect(targets).toHaveCount(3);
  expect(await counts(page)).toEqual(totals);
  expect(await page.evaluate(() => window.__touchToxic.replies.filter(([reply]) => reply === 'coup-won').length)).toBe(1);
  await page.evaluate(() => window.__touchToxic.step(7.7));
  expect(await page.evaluate(() => window.__touchToxic.controller.coolingDown)).toBe(true);
  await page.evaluate(() => window.__touchToxic.step(.4));
  expect(await page.evaluate(() => window.__touchToxic.controller.coolingDown)).toBe(false);
  await page.clock.runFor(1850);
  await expect(hud).toHaveCount(0);
});

test('background taps leave the challenge active and navigation underneath still works', async ({ page }) => {
  await fixture(page, { viewport: { width: 320, height: 568 } });
  await challenge(page);
  await page.touchscreen.tap(2, 540);
  await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
  await expect(page.locator('.bug-challenge-count')).toHaveText('0/2');
  await page.locator('.taskbar-page-toggle').tap();
  await expect(page.locator('#taskbar-pages')).toBeVisible();
  await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
  await expect(page.locator('.bug-challenge-count')).toHaveText('0/2');
  await page.locator('#taskbar-pages').getByRole('link', { name: 'Timeline' }).tap();
  await expect(page).toHaveURL(/\/timeline$/);
  await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
});

test('eight seconds without all targets produces a loss even after the starting touch goes stale', async ({ page }) => {
  await fixture(page);
  await challenge(page);
  const totals = await counts(page);
  await page.evaluate(() => { window.__touchToxic.point.touchAt = performance.now() - 15001; });
  await page.clock.runFor(7600);
  await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
  await expect(page.locator('.bug-challenge-count')).toHaveText('0/2');
  const remaining = await page.locator('.bug-challenge-progress').evaluate(node => node.value);
  expect(remaining).toBeGreaterThan(0);
  expect(remaining).toBeLessThan(.5);
  await page.clock.runFor(500);
  await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'lost');
  await expect(page.locator('.bug-challenge-title')).toHaveText('The bug union wins');
  await expect(page.locator('.escaped-bug')).toHaveCount(2);
  await expect(page.locator('.bug-report')).not.toBeVisible();
  expect(await counts(page)).toEqual(totals);
  expect(await page.evaluate(() => ({ cooling: window.__touchToxic.controller.coolingDown,
    results: window.__touchToxic.replies.filter(([reply]) => reply === 'coup-lost').length }))).toEqual({ cooling: true, results: 1 });
  await page.clock.runFor(1850);
  await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
});

test('a genuine ordinary tap outside a challenge still catches a toxic bug for its report', async ({ page }) => {
  await fixture(page, { count: 1 });
  await page.locator('.escaped-bug').tap();
  await expect(page.locator('.bug-report')).toBeVisible();
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
});

test('a bug converting during a coup keeps roaming without joining or restarting the round', async ({ page }) => {
  await fixture(page);
  await challenge(page);
  await page.evaluate(() => {
    const state = window.__touchToxic;
    state.originalCohort = [...state.bugs];
    state.outsiderRandom = Math.random;
    Math.random = () => .5;
    state.colony.release(330, 720, {
      resume: { toxic: false, toxicEligible: true, toxicIn: .1, toxicCooldown: 1.5, life: 80, socialWait: 100 }
    });
    state.outsider = [...state.bugs].at(-1);
    state.outsiderFrames = [];
    function observe() {
      const bug = state.outsider;
      if (bug.toxic) state.outsiderFrames.push({ x: bug.x, y: bug.y,
        state: bug.button.dataset.toxicState, activity: bug.button.dataset.activity,
        finiteAction: Number.isFinite(bug.remaining), controls: state.controller.controls(bug) });
      state.outsiderFrame = requestAnimationFrame(observe);
    }
    state.outsiderFrame = requestAnimationFrame(observe);
  });
  await page.clock.runFor(1200);
  const result = await page.evaluate(() => {
    const state = window.__touchToxic;
    cancelAnimationFrame(state.outsiderFrame);
    Math.random = state.outsiderRandom;
    return { frames: state.outsiderFrames,
      cohortStates: state.originalCohort.map(bug => bug.button.dataset.toxicState),
      outsiderLabel: state.outsider.button.getAttribute('aria-label') };
  });
  expect(result.frames.length).toBeGreaterThan(50);
  for (const [index, frame] of result.frames.entries()) {
    expect(frame.state).toBe('roaming');
    expect(frame.activity).toBe('walk');
    expect(frame.finiteAction).toBe(true);
    expect(frame.controls).toBe(false);
    if (index) {
      const previous = result.frames[index - 1];
      expect(Math.hypot(frame.x - previous.x, frame.y - previous.y)).toBeGreaterThan(.1);
    }
  }
  const first = result.frames[0], last = result.frames.at(-1);
  expect(Math.hypot(last.x - first.x, last.y - first.y)).toBeGreaterThan(30);
  expect(result.cohortStates).toEqual(['challenge', 'challenge']);
  expect(result.outsiderLabel).toBe('Catch escaped bug');
  await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
  await expect(page.locator('.bug-challenge-count')).toHaveText('0/2');
  await expect(page.locator('.escaped-bug[data-toxic-state="challenge"]')).toHaveCount(2);
});

test('stale finger positions and focus loss stop pursuit until another finger arrives', async ({ page }) => {
  await fixture(page, { count: 1 });
  await page.touchscreen.tap(2, 380);
  await page.evaluate(() => {
    const state = window.__touchToxic;
    state.point.touchAt = performance.now() - 15001;
    state.step(1);
  });
  await expect(page.locator('.escaped-bug')).toHaveAttribute('data-toxic-state', 'waiting');
  await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
  await challenge(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => window.__touchToxic.point.type)).toBe('unknown');
  await page.evaluate(() => window.__touchToxic.step(9));
  await expect(page.locator('.escaped-bug')).toHaveAttribute('data-toxic-state', 'waiting');
  await challenge(page);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
});

for (const interruption of ['hidden page', 'modal dialog', 'blocked colony', 'swarm', 'clear', 'mouse input']) {
  test(`${interruption} cancels the coup and removes its hit state`, async ({ page }) => {
    await fixture(page);
    await challenge(page);
    await page.locator('.escaped-bug').first().tap();
    await expect(page.locator('.escaped-bug[data-toxic-state="challenge-hit"]')).toHaveCount(1);
    if (interruption === 'mouse input') {
      await page.mouse.move(170, 250);
      await page.clock.runFor(30);
    }
    else await page.evaluate(interruption => {
      if (interruption === 'hidden page') {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      } else if (interruption === 'modal dialog') document.querySelector('.cookie-banner').showModal();
      else if (interruption === 'blocked colony') window.__touchToxic.grabAllowed = false;
      else if (interruption === 'swarm') document.documentElement.classList.add('swarm-active');
      else window.__touchToxic.colony.clear();
      window.__touchToxic.step(.02);
    }, interruption);
    await expect(page.locator('.bug-challenge-overlay, .bug-net-return')).toHaveCount(0);
    await expect(page.locator('.escaped-bug[data-toxic-state="challenge"], .escaped-bug[data-toxic-state="challenge-hit"]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__touchToxic.replies.some(([reply]) => ['coup-won', 'coup-lost'].includes(reply)))).toBe(false);
  });
}

test('height changes keep a round and width changes cancel it', async ({ page }) => {
  await fixture(page, { count: 1 });
  await page.touchscreen.tap(2, 820);
  await until(page, 'challenge');
  await page.setViewportSize({ width: 390, height: 760 });
  await page.clock.runFor(30);
  await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
  const bounds = await page.locator('.escaped-bug').boundingBox();
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(760);
  await page.setViewportSize({ width: 430, height: 760 });
  await page.clock.runFor(30);
  await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
  await expect(page.locator('.escaped-bug[data-toxic-state="challenge"]')).toHaveCount(0);
});

test('reduced motion cancels the challenge and keeps toxic bugs still', async ({ page }) => {
  await fixture(page, { count: 1 });
  await challenge(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(async () => {
    await page.clock.runFor(20);
    return page.locator('.bug-challenge-overlay').count();
  }).toBe(0);
  const positions = await page.evaluate(() => {
    const state = window.__touchToxic;
    const point = () => [...state.bugs].map(({ x, y }) => ({ x, y }));
    const before = point();
    state.step(6);
    return { before, after: point() };
  });
  expect(positions.after).toEqual(positions.before);
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active|bug-net-captured/);
});

test('native page and navigation swipes stay scrollable without scoring challenge hits', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium exposes native swipe injection through CDP; WebKit exposes taps only.');
  await fixture(page, { path: '/blog/java-strings' });
  await challenge(page);
  const cdp = await context.newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 2, y: 700 }] });
    for (const y of [660, 600, 520, 440, 350, 250]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 2, y }] });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(200);
    await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
    await expect(page.locator('.bug-challenge-count')).toHaveText('0/2');
    await page.setViewportSize({ width: 390, height: 320 });
    await page.clock.runFor(30);
    // Entering landscape cancels the portrait round. Start another round
    // before exercising the shorter navigation menu's own scroll surface.
    await expect(page.locator('.bug-challenge-overlay')).toHaveCount(0);
    await page.touchscreen.tap(2, 300);
    await until(page, 'challenge', 20);
    await page.evaluate(() => window.__touchToxic.step(1));
    await page.clock.runFor(150);
    await page.locator('.taskbar-page-toggle').tap();
    const menu = page.locator('#taskbar-pages');
    await expect(menu).toBeVisible();
    const bounds = await menu.boundingBox();
    expect(await menu.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
    const position = await page.evaluate(() => scrollY);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bounds.x + 8, y: bounds.y + bounds.height - 12 }] });
    for (let index = 1; index <= 6; index++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bounds.x + 8, y: bounds.y + bounds.height - 12 - (bounds.height - 35) * index / 6 }] });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await menu.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(position);
    await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
    await expect(page.locator('.bug-challenge-count')).toHaveText('0/2');
    await expect(page.locator('.bug-report')).not.toBeVisible();
  } finally {
    await cdp.detach();
  }
});

test('the actual sanctuary pursues the final native-scroll touch and Pause bugs clears the coup', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Native swipe injection requires Chromium CDP.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(() => {
    Math.random = () => .01;
    window.__touchCancels = 0;
    document.addEventListener('pointercancel', () => window.__touchCancels++);
    new MutationObserver(() => {
      const target = document.querySelector('.escaped-bug[data-toxic-state="challenge"]');
      if (!target || window.__challengeOrigin) return;
      const bounds = target.getBoundingClientRect();
      window.__challengeOrigin = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-toxic-state'] });
  });
  await page.getByRole('button', { name: 'Let a bug escape' }).tap();
  await expect(page.locator('.escaped-bug')).toHaveCount(1);
  await page.clock.runFor(6200);
  await expect(page.locator('.escaped-bug')).toHaveAttribute('data-toxic', 'true');
  const cdp = await context.newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 2, y: 700 }] });
    for (const y of [660, 600, 520, 440, 350, 250]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 2, y }] });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await page.evaluate(() => window.__touchCancels)).toBeGreaterThan(0);
    for (let time = 0; time < 8000 && !await page.locator('.bug-challenge-overlay').count(); time += 80) await page.clock.runFor(80);
    await expect(page.locator('.bug-challenge-overlay')).toHaveAttribute('data-state', 'active');
    // Pointer Events stop near the start of the pan; the final touch is at 250.
    const origin = await page.evaluate(() => window.__challengeOrigin);
    expect(origin.x).toBeLessThan(90);
    expect(origin.y).toBeGreaterThan(190);
    expect(origin.y).toBeLessThan(310);
    await expect(page.locator('.bug-challenge-count')).toHaveText('0/1');
    await page.getByRole('button', { name: 'Resume bugs', exact: true }).tap();
    await page.getByRole('button', { name: 'Pause bugs', exact: true }).tap();
    await expect(page.locator('.bug-challenge-overlay, .escaped-bug')).toHaveCount(0);
  } finally {
    await cdp.detach();
  }
});
