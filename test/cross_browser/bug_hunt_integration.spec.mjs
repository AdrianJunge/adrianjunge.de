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
    state.colony = createColony({ bugSprite, createBugHunt,
      createToxicBugs(options) {
        state.bugs = options.bugs;
        state.toxic = createToxicBugs(options);
        return state.toxic;
      },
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
    if (state.attackObservation) cancelAnimationFrame(state.attackObservation);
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

async function readColony(page) {
  return page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    return {
      now: performance.now(),
      coolingDown: state.toxic.coolingDown,
      captures: state.replies.filter(([reply]) => reply === 'toxic-caught').length,
      bugs: [...state.bugs].map(bug => ({
        x: bug.x, y: bug.y, life: bug.life, stamina: bug.stamina,
        exhausted: Boolean(bug.exhausted), recovery: bug.recovery,
        state: bug.button.dataset.toxicState, activity: bug.button.dataset.activity,
        fleeing: bug.button.dataset.fleeing === 'true', controls: state.toxic.controls(bug)
      }))
    };
  });
}

async function waitForPhase(page, phase, maximum) {
  for (let elapsed = 0; elapsed <= maximum; elapsed += 50) {
    const state = await readColony(page);
    if (state.bugs.length === 2 && state.bugs.every(bug => bug.state === phase)) return;
    await page.clock.runFor(50);
  }
  throw new Error(`The real toxic colony did not reach ${phase} within ${maximum}ms.`);
}

async function waitForRelease(page) {
  for (let elapsed = 0; elapsed <= 2500; elapsed += 50) {
    if (await page.locator('.bug-net-carried').count() === 0) return;
    await page.clock.runFor(50);
  }
  throw new Error('The real toxic colony did not finish carrying the net.');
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

test('a real toxic attack reserves every phase for the raid until cooldown', async ({ page }) => {
  await fixture(page, { release: false });
  await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    const resume = { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 1.5, life: 80 };
    state.colony.release(30, 400, { resume });
    state.colony.release(30, 400, { resume });
    state.attackFrames = [];
    state.attackStamina = [...state.bugs].map(bug => bug.stamina);
    for (const bug of state.bugs) {
      // Fitting the gathering center inside the viewport leaves one beetle
      // already at its target while its partner still has to walk there.
      // The ordinary controller would choose a fresh action on its next frame.
      bug.goal = null;
      bug.remaining = 0;
      bug.socialWait = 0;
    }
    const phases = new Set(['gathering', 'discussing', 'hunting', 'carrying']);
    const ordinaryProps = '.bug-music, .bug-shades, .bug-telescope, .bug-cap, .bug-dream, ' +
      '.bug-shower, .bug-suds, .bug-bubbles, .bug-rain, .bug-snack, .bug-sip';
    function observeAttack() {
      const bugs = [...state.bugs];
      const phase = bugs[0]?.button.dataset.toxicState;
      if (phases.has(phase) && bugs.every(bug => bug.button.dataset.toxicState === phase)) {
        state.attackFrames.push({ phase, bugs: bugs.map((bug, index) => ({
          activity: bug.button.dataset.activity,
          pose: bug.button.firstElementChild?.dataset.pose,
          props: [...bug.button.querySelectorAll(ordinaryProps)].map(prop => prop.getAttribute('class')),
          staminaDelta: bug.stamina - state.attackStamina[index],
          fleeing: Boolean(bug.fleeing || bug.button.dataset.fleeing === 'true'),
          exhausted: Boolean(bug.exhausted),
          interacting: Boolean(bug.interaction || bug.button.dataset.interaction),
          controls: state.toxic.controls(bug),
          held: bug.remaining === Infinity,
          speed: Math.hypot(bug.toxicVx, bug.toxicVy)
        })) });
      }
      if (!state.toxic.coolingDown) state.attackObservation = requestAnimationFrame(observeAttack);
    }
    state.attackObservation = requestAnimationFrame(observeAttack);
  });
  // Both the gathering and discussion happen close enough to provoke the
  // ordinary controller's escape and stamina rules if it receives control.
  await page.mouse.move(30, 400);
  await waitForCarry(page, 8000);
  await waitForRelease(page);
  const frames = await page.evaluate(() => window.__bugHuntIntegration.attackFrames);
  for (const [phase, activities] of Object.entries({
    gathering: ['ready', 'walk'], discussing: ['discuss'], hunting: ['panic'], carrying: ['panic']
  })) {
    const samples = frames.filter(frame => frame.phase === phase);
    expect(samples.length, `${phase} must be observed`).toBeGreaterThan(0);
    const bugs = samples.flatMap(frame => frame.bugs);
    expect([...new Set(bugs.map(bug => bug.activity))].sort(), `${phase} activities`).toEqual(activities);
    expect([...new Set(bugs.map(bug => bug.pose))].sort(), `${phase} sprite poses`).toEqual(activities);
    expect(bugs.flatMap(bug => bug.props), `${phase} ordinary activity props`).toEqual([]);
    expect([...new Set(bugs.map(bug => bug.staminaDelta))], `${phase} stamina`).toEqual([0]);
    for (const field of ['fleeing', 'exhausted', 'interacting']) {
      expect([...new Set(bugs.map(bug => bug[field]))], `${phase} ${field}`).toEqual([false]);
    }
    for (const field of ['controls', 'held']) {
      expect([...new Set(bugs.map(bug => bug[field]))], `${phase} ${field}`).toEqual([true]);
    }
  }
  expect(frames.some(frame => frame.phase === 'gathering' &&
    frame.bugs.some(bug => bug.activity === 'ready' && bug.speed === 0) &&
    frame.bugs.some(bug => bug.activity === 'walk' && bug.speed > 0)),
  'an arrived beetle waits for a gathering laggard').toBe(true);
  expect((await readColony(page)).coolingDown).toBe(true);
});

test('a recovering toxic beetle returns to raid control before ordinary escape logic', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.clock.runFor(6000);
  await expect(page.locator('.escaped-bug[data-toxic="true"]')).toHaveCount(2);
  const phase = await page.locator('.escaped-bug').first().getAttribute('data-toxic-state');
  await page.evaluate(async () => {
    const { bugSprite } = await import('bug_sprite');
    const bug = [...window.__bugHuntIntegration.bugs][0];
    Object.assign(bug, { x: 30, y: 400, exhausted: true, recovery: .001,
      stamina: 0, goal: null, remaining: Infinity, socialWait: 0 });
    bug.button.dataset.activity = 'exhausted';
    bug.button.replaceChildren(bugSprite('exhausted', { toxic: true }));
  });
  await page.mouse.move(30, 400);
  await page.clock.runFor(16);
  const recovered = await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    const bug = [...state.bugs][0];
    return { x: bug.x, y: bug.y, exhausted: bug.exhausted, stamina: bug.stamina,
      capacity: bug.capacity, goal: bug.goal, held: bug.remaining === Infinity,
      controls: state.toxic.controls(bug), state: bug.button.dataset.toxicState,
      activity: bug.button.dataset.activity, pose: bug.button.firstElementChild?.dataset.pose,
      fleeing: Boolean(bug.fleeing || bug.button.dataset.fleeing === 'true') };
  });
  expect(recovered).toMatchObject({ x: 30, y: 400, exhausted: false, goal: null,
    held: true, controls: true, state: phase, activity: 'ready', pose: 'ready', fleeing: false });
  expect(recovered.stamina).toBeGreaterThan(0);
  expect(recovered.stamina).toBe(recovered.capacity);
});

test('real cooldown social activity ends when raid control returns', async ({ page }) => {
  const point = await startToxicCapture(page);
  for (let click = 0; click < 3; click++) await page.mouse.click(point.x, point.y);
  await page.clock.runFor(7800);
  await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    state.colony.release(600, 500, { resume: { toxicEligible: false,
      toxicIn: Infinity, toxic: false, toxicCooldown: 0, life: 30 } });
    const [toxic, other, normal] = [...state.bugs];
    for (const [bug, x, y] of [[toxic, 500, 500], [other, 1100, 800], [normal, 600, 500]]) {
      Object.assign(bug, { x, y, exhausted: false, fleeing: false, goal: null,
        stamina: bug.capacity, remaining: 100, socialWait: 100 });
      delete bug.button.dataset.fleeing;
    }
    toxic.remaining = 0;
    toxic.socialWait = normal.socialWait = 0;
    state.pointer.type = 'touch';
    // The first sample starts a meeting; the next selects sharing a snack.
    let samples = 0;
    Math.random = () => samples++ === 0 ? 0 : .75;
  });
  await page.clock.runFor(16);
  await expect(page.locator('.escaped-bug[data-toxic="true"][data-interaction="snack"]')).toHaveCount(1);
  await expect(page.locator('.bug-gift')).toHaveCount(1);
  await page.evaluate(() => { Math.random = () => 0; });
  await page.clock.runFor(200);
  await expect(page.locator('.bug-gift')).toHaveCount(0);
  await expect(page.locator('.escaped-bug[data-toxic="true"][data-interaction]')).toHaveCount(0);
  await expect(page.locator('.escaped-bug[data-toxic="true"][data-toxic-state="waiting"][data-activity="ready"]')).toHaveCount(2);
  expect(await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    return [...state.bugs].filter(bug => bug.toxic).every(bug =>
      !bug.interaction && state.toxic.controls(bug) && bug.remaining === Infinity &&
      !bug.button.querySelector('.bug-music, .bug-shades, .bug-snack'));
  })).toBe(true);
});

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
  await expect(page.locator('.escaped-bug[data-toxic-state="roaming"]')).toHaveCount(2);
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

for (const release of ['natural completion', 'three escape clicks']) {
  test(`a real pack roams during cooldown and attacks again after ${release}`, async ({ page }) => {
    const point = await startToxicCapture(page);
    if (release === 'three escape clicks') {
      for (let click = 0; click < 3; click++) await page.mouse.click(point.x, point.y);
    } else await waitForRelease(page);
    await expect(page.locator('.bug-net-carried')).toHaveCount(0);
    const released = await readColony(page);
    expect(released.captures).toBe(1);
    expect(released.coolingDown).toBe(true);
    expect(released.bugs).toHaveLength(2);
    expect(released.bugs.every(bug => bug.state === 'roaming' && !bug.controls)).toBe(true);

    await page.clock.runFor(500);
    let roaming = await readColony(page);
    expect(roaming.bugs.every((bug, index) => Math.hypot(bug.x - released.bugs[index].x, bug.y - released.bugs[index].y) > 10)).toBe(true);
    expect(roaming.bugs.every(bug => bug.state === 'roaming' && !bug.controls)).toBe(true);
    if (release === 'three escape clicks') {
      const before = roaming.bugs[0];
      await page.mouse.move(before.x, before.y);
      await page.clock.runFor(100);
      roaming = await readColony(page);
      expect(roaming.bugs[0].fleeing).toBe(true);
      expect(roaming.bugs[0].stamina).toBeLessThan(before.stamina);
      expect(Math.hypot(roaming.bugs[0].x - before.x, roaming.bugs[0].y - before.y)).toBeGreaterThan(1);
      // Following the same beetle exercises the colony's original stamina logic.
      for (let elapsed = 0; elapsed < 4100 && !roaming.bugs[0].exhausted; elapsed += 100) {
        await page.mouse.move(roaming.bugs[0].x, roaming.bugs[0].y);
        await page.clock.runFor(100);
        roaming = await readColony(page);
      }
      expect(roaming.bugs[0].exhausted).toBe(true);
      expect(roaming.bugs[0].activity).toBe('exhausted');
      expect(roaming.bugs[0].stamina).toBe(0);
      expect(roaming.bugs[0].recovery).toBeGreaterThan(3.9);
      expect(roaming.bugs[0].recovery).toBeLessThanOrEqual(7);
    }
    await page.mouse.move(point.x, point.y);
    const now = (await readColony(page)).now;
    await page.clock.runFor(7800 - (now - released.now));
    const cooling = await readColony(page);
    expect(cooling.captures).toBe(1);
    expect(cooling.coolingDown).toBe(true);
    expect(cooling.bugs.every(bug => bug.state === 'roaming' && !bug.controls)).toBe(true);
    await waitForPhase(page, 'discussing', 8000);
    await page.clock.runFor(1000);
    await expect(page.locator('.escaped-bug[data-toxic-state="discussing"]')).toHaveCount(2);
    await waitForCarry(page, 8000);
    const second = await readColony(page);
    expect(second.captures).toBe(2);
    expect(second.bugs.every(bug => bug.state === 'carrying' && bug.life > 0)).toBe(true);
    await expect(page.locator('.bug-net-carried')).toBeVisible();
  });
}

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

test('a late toxic arrival keeps the real hunters moving before their new coordinated discussion', async ({ page }) => {
  await fixture(page, { release: false });
  await page.mouse.move(1200, 700);
  await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    const resume = { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 0, life: 80 };
    state.colony.release(100, 350, { resume });
    state.colony.release(240, 450, { resume });
  });
  await waitForPhase(page, 'hunting', 6000);
  await page.clock.runFor(320);
  await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    const hunters = [...state.bugs];
    let previous = hunters.map(({ x, y }) => ({ x, y }));
    state.joinFrames = [];
    function observeJoin() {
      state.joinFrames.push(hunters.map((bug, index) => ({
        distance: Math.hypot(bug.x - previous[index].x, bug.y - previous[index].y),
        state: bug.button.dataset.toxicState,
        activity: bug.button.dataset.activity,
        controls: state.toxic.controls(bug),
        ordinaryProps: Boolean(bug.button.querySelector('.bug-music, .bug-shades, .bug-telescope, .bug-dream, .bug-snack, .bug-sip')),
        fleeing: Boolean(bug.fleeing || bug.button.dataset.fleeing)
      })));
      previous = hunters.map(({ x, y }) => ({ x, y }));
      state.attackObservation = requestAnimationFrame(observeJoin);
    }
    state.colony.release(180, 600, {
      resume: { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 1.5, life: 80 }
    });
    state.attackObservation = requestAnimationFrame(observeJoin);
  });
  await page.clock.runFor(1200);
  const frames = await page.evaluate(() => {
    const state = window.__bugHuntIntegration;
    cancelAnimationFrame(state.attackObservation);
    return state.joinFrames;
  });
  expect(frames.length).toBeGreaterThan(50);
  for (const sample of frames.slice(1).flat()) {
    expect(sample.distance).toBeGreaterThan(.5);
    expect(sample.distance).toBeLessThan(5);
    expect(sample.state).toBe('hunting');
    expect(sample.activity).toBe('panic');
    expect(sample.controls).toBe(true);
    expect(sample.ordinaryProps).toBe(false);
    expect(sample.fleeing).toBe(false);
  }
  await expect(page.locator('.bug-net-carried')).toHaveCount(0);
  expect(await page.evaluate(() => [...window.__bugHuntIntegration.bugs].at(-1).toxicCooldown)).toBeGreaterThan(0);

  for (let elapsed = 0; elapsed < 16000; elapsed += 50) {
    const state = await readColony(page);
    if (state.bugs.every(bug => bug.state === 'discussing')) break;
    await page.clock.runFor(50);
  }
  await expect(page.locator('.escaped-bug[data-toxic-state="discussing"]')).toHaveCount(3);
  await page.clock.runFor(1000);
  await expect(page.locator('.escaped-bug[data-toxic-state="discussing"]')).toHaveCount(3);
  await waitForCarry(page, 6000);
  await expect(page.locator('.escaped-bug[data-toxic-state="carrying"]')).toHaveCount(3);
  expect((await readColony(page)).captures).toBe(1);
});
