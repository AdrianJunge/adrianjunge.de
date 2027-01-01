import { test, expect } from '@playwright/test';

async function fixture(page, { reduced = false, probability = .1, releaseOnMotionChange = false } = {}) {
  await page.setViewportSize({ width: 960, height: 720 });
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
  await page.goto('/');
  await page.evaluate(async ({ probability, releaseOnMotionChange }) => {
    const { createToxicBugs } = await import('toxic_bugs');
    const { bugSprite } = await import('bug_sprite');
    const bugs = new Set();
    const state = window.__toxicFixture = {
      bugs, all: [], point: { x: 480, y: 360, type: 'mouse' },
      grabAllowed: true, starts: [], moves: [], ends: 0,
      startReplies: 0, endReplies: 0, captures: [], pinned: new Map()
    };
    let carrying = false, onEscape;
    const hunt = {
      get carrying() { return carrying; },
      startCarry({ point, onEscape: escape }) {
        state.starts.push({ ...point });
        state.captures.push([...bugs].filter(bug => bug.toxic).map(bug => ({ x: bug.x, y: bug.y })));
        carrying = true;
        onEscape = escape;
        return true;
      },
      moveCarry(point) { state.moves.push({ ...point }); },
      endCarry() {
        if (!carrying) return;
        carrying = false;
        state.ends++;
        onEscape?.();
      }
    };
    state.hunt = hunt;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    state.motion = motion;
    // The real net UI installs this listener before the controller does.
    if (releaseOnMotionChange) motion.addEventListener('change', () => hunt.endCarry());
    function pose(bug, activity, duration) {
      bug.remaining = duration;
      if (bug.button.dataset.activity === activity) return;
      bug.button.dataset.activity = activity;
      bug.button.replaceChildren(bugSprite(activity, { toxic: bug.toxic }));
    }
    function render(bug) {
      // A stalled member must hold up its pack, however long the others wait.
      const pinned = state.pinned.get(bug);
      if (pinned) Object.assign(bug, pinned);
      bug.button.style.translate = `${bug.x - 30}px ${bug.y - 30}px`;
      bug.button.style.setProperty('--bug-facing', bug.facing);
    }
    state.controller = createToxicBugs({
      bugs,
      pointer: () => state.point,
      reducedMotion: motion,
      canGrab: () => state.grabAllowed && !document.querySelector('dialog[open]') && !document.hidden,
      hunt, pose, render, probability,
      onCarryStart: () => state.startReplies++,
      onCarryEnd: () => state.endReplies++,
      stopInteraction(bug) { bug.interaction = null; }
    });
    state.add = ({ x = 120, y = 360, sample = .05, delaySample = .5, resume } = {}) => {
      const button = document.createElement('button');
      button.className = 'escaped-bug';
      button.setAttribute('aria-label', 'Fixture bug');
      const bug = { ...resume, x, y, button, facing: 1, life: resume?.life ?? 80, exhausted: false };
      document.body.append(button);
      bugs.add(bug);
      state.all.push(bug);
      const originalRandom = Math.random;
      let calls = 0;
      Math.random = () => ++calls === 1 ? sample : delaySample;
      try { state.controller.enroll(bug, { resume }); }
      finally { Math.random = originalRandom; }
      bug.enrollCalls = calls;
      if (!bug.toxic) pose(bug, 'chill');
      render(bug);
      return bug;
    };
    state.advance = seconds => {
      const random = Math.random;
      Math.random = () => .75;
      try {
        for (let time = 0; time < seconds - .000001; time += .02) {
          const dt = Math.min(.02, seconds - time);
          state.controller.update(dt);
          for (const bug of bugs) bug.life -= dt;
        }
      } finally { Math.random = random; }
    };
    state.remove = bug => {
      state.controller.remove(bug);
      bugs.delete(bug);
      bug.button.remove();
    };
  }, { probability, releaseOnMotionChange });
}

async function read(page) {
  return page.evaluate(() => {
    const s = window.__toxicFixture;
    return {
      bugs: s.all.map(bug => ({
        x: bug.x, y: bug.y, life: bug.life, eligible: bug.toxicEligible, delay: bug.toxicIn,
        toxic: bug.toxic, cooldown: bug.toxicCooldown,
        exhausted: bug.exhausted, recovery: bug.recovery, remaining: bug.remaining,
        hasStunState: 'toxicStun' in bug,
        activity: bug.button.dataset.activity, state: bug.button.dataset.toxicState,
        calls: bug.enrollCalls, controls: s.controller.controls(bug)
      })),
      starts: s.starts, captures: s.captures, moves: s.moves, ends: s.ends, carrying: s.hunt.carrying,
      startReplies: s.startReplies, endReplies: s.endReplies, hasSwat: 'swat' in s.controller
    };
  });
}

async function advance(page, seconds) {
  await page.evaluate(seconds => window.__toxicFixture.advance(seconds), seconds);
}

async function traceMotion(page, seconds, members) {
  return page.evaluate(({ seconds, members }) => {
    const s = window.__toxicFixture;
    const positions = () => members.map(index => ({ x: s.all[index].x, y: s.all[index].y }));
    const frames = [positions()];
    for (let time = 0; time < seconds - .000001; time += .02) {
      s.advance(Math.min(.02, seconds - time));
      frames.push(positions());
    }
    return frames;
  }, { seconds, members });
}

const displacement = (before, after) => Math.hypot(after.x - before.x, after.y - before.y);

async function advanceUntil(page, condition, maximum) {
  const elapsed = await page.evaluate(({ condition, maximum }) => {
    const s = window.__toxicFixture;
    const matches = () => {
      const bugs = [...s.bugs];
      return (!condition.state || bugs.length > 0 && bugs.every(bug => [condition.state].flat().includes(bug.button.dataset.toxicState))) &&
        (condition.starts === undefined || s.starts.length === condition.starts) &&
        (condition.carrying === undefined || s.hunt.carrying === condition.carrying);
    };
    for (let elapsed = 0; elapsed <= maximum + .000001; elapsed += .02) {
      if (matches()) return elapsed;
      s.advance(.02);
    }
    return null;
  }, { condition, maximum });
  const actual = elapsed === null ? (await read(page)).bugs.map(({ state, x, y, life, controls }) => ({ state, x, y, life, controls })) : undefined;
  expect(elapsed, `Toxic colony did not reach ${JSON.stringify(condition)} within ${maximum}s; actual ${JSON.stringify(actual)}`).not.toBeNull();
  return elapsed;
}

async function nearbyColony(page) {
  await fixture(page);
  const point = await page.evaluate(async () => {
    const state = window.__toxicFixture;
    const [{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }] = await Promise.all([
      import('roaming_bugs'), import('bug_sprite'), import('bug_hunt'), import('toxic_bugs')
    ]);
    const spot = [{ x: 460, y: 360 }, { x: 240, y: 300 }, { x: 720, y: 400 }].find(point =>
      !document.elementsFromPoint(point.x, point.y).some(node =>
        node.matches('a, button, input, textarea, select, summary, [role="button"]')));
    if (!spot) throw new Error('No clear fixture position for the catchable bug');
    Object.assign(state.point, { x: spot.x + 20, y: spot.y });
    state.colony = createColony({ bugSprite, createBugHunt, createToxicBugs,
      pointer: state.point,
      toxicProbability: 1,
      reducedMotion: state.motion,
      react() {}
    });
    const originalRandom = Math.random;
    Math.random = () => .5;
    try { state.colony.release(spot.x, spot.y); }
    finally { Math.random = originalRandom; }
    return { ...state.point };
  });
  const bug = page.getByRole('button', { name: 'Catch escaped bug' });
  // Focus keeps the new visitor beside the mouse until it converts.
  await bug.focus();
  await page.mouse.move(point.x, point.y);
  await page.clock.runFor(9100);
  await expect(bug).toHaveAttribute('data-toxic', 'true');
  await expect(page.locator('.bug-carry-overlay')).toHaveCount(0);
  return bug;
}

async function changeMotionPreference(page, preference) {
  const expected = preference === 'reduce';
  await page.evaluate(expected => {
    const state = window.__toxicFixture;
    state.motionAcknowledged = state.motion.matches === expected;
    if (!state.motionAcknowledged) state.motion.addEventListener('change', () => {
      state.motionAcknowledged = state.motion.matches === expected;
    }, { once: true });
  }, expected);
  await page.emulateMedia({ reducedMotion: preference });
  // Firefox dispatches native media changes asynchronously. Wait for that event,
  // allowing render frames, before advancing the controller's separate clock.
  await expect.poll(async () => {
    await page.clock.runFor(20);
    return page.evaluate(() => window.__toxicFixture.motionAcknowledged);
  }).toBe(true);
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    if (!s) return;
    s.colony?.clear();
    s.controller.clear();
    for (const bug of s.bugs) bug.button.remove();
  });
});

test('only the lowest ten percent of fresh bugs are eligible and conversion is delayed', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.grabAllowed = false;
    for (const sample of [0, .099999, .1, .9]) s.add({ sample });
  });
  let result = await read(page);
  expect(result.bugs.map(bug => bug.eligible)).toEqual([true, true, false, false]);
  expect(result.bugs.map(bug => bug.calls)).toEqual([2, 2, 1, 1]);
  await advance(page, 8.9);
  expect((await read(page)).bugs.every(bug => !bug.toxic)).toBe(true);
  await advance(page, .2);
  result = await read(page);
  expect(result.bugs.map(bug => bug.toxic)).toEqual([true, true, false, false]);
  await expect(page.locator('.escaped-bug[data-toxic="true"]')).toHaveCount(2);
  await expect(page.locator('.escaped-bug[data-toxic="true"] .bug-sprite').first()).toHaveAttribute('data-toxic', 'true');
});

test('dismissing a report preserves eligibility and the remaining conversion time without another roll', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => window.__toxicFixture.add());
  await advance(page, 4);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    const old = s.all[0];
    s.remove(old);
    s.add({ x: old.x, y: old.y, resume: old });
  });
  let result = await read(page);
  expect(result.bugs[1].calls).toBe(0);
  expect(result.bugs[1].delay).toBeCloseTo(5, 5);
  await advance(page, 4.9);
  expect((await read(page)).bugs[1].toxic).toBe(false);
  await advance(page, .2);
  expect((await read(page)).bugs[1].toxic).toBe(true);
});

test('active conversion extends a short visit once and report dismissal preserves its remaining life', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.grabAllowed = false;
    s.add().life = 12;
  });
  await advance(page, 9.2);
  const converted = (await read(page)).bugs[0];
  expect(converted.toxic).toBe(true);
  expect(converted.life).toBeGreaterThan(34);
  expect(converted.life).toBeLessThanOrEqual(35);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    const old = s.all[0];
    s.remove(old);
    old.life = 7;
    s.add({ x: old.x, y: old.y, resume: old });
  });
  expect((await read(page)).bugs[1].life).toBe(7);
  await advance(page, 2);
  expect((await read(page)).bugs[1].life).toBeCloseTo(5, 6);
});

test('reduced-motion conversion preserves the ordinary remaining lifetime', async ({ page }) => {
  await fixture(page, { reduced: true, probability: 1 });
  await page.evaluate(() => window.__toxicFixture.add().life = 12);
  await page.clock.runFor(9100);
  const converted = (await read(page)).bugs[0];
  expect(converted.toxic).toBe(true);
  expect(converted.life).toBe(12);
});

test('conversion delays span six to twelve seconds rather than occurring at a fixed age', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.point.type = 'touch';
    s.add({ delaySample: 0 });
    s.add({ delaySample: 1 - Number.EPSILON });
  });
  await advance(page, 5.9);
  expect((await read(page)).bugs.map(bug => bug.toxic)).toEqual([false, false]);
  await advance(page, .2);
  expect((await read(page)).bugs.map(bug => bug.toxic)).toEqual([true, false]);
  await advance(page, 5.8);
  expect((await read(page)).bugs.map(bug => bug.toxic)).toEqual([true, false]);
  await advance(page, .2);
  expect((await read(page)).bugs.map(bug => bug.toxic)).toEqual([true, true]);
});

test('toxic bugs keep hunting during an open report but cannot capture through a dialog', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.add({ x: 150, y: 340 });
    s.add({ x: 170, y: 410 });
    const dialog = document.createElement('dialog');
    dialog.id = 'fixture-report';
    dialog.textContent = 'Inspecting another bug';
    document.body.append(dialog);
    dialog.showModal();
  });
  await advance(page, 10.6);
  const before = await read(page);
  await advance(page, 4);
  const after = await read(page);
  expect(after.bugs.every(bug => bug.state === 'hunting')).toBe(true);
  expect(Math.hypot(after.bugs[0].x - before.bugs[0].x, after.bugs[0].y - before.bugs[0].y)).toBeGreaterThan(90);
  expect(after.starts).toHaveLength(0);
  await page.locator('#fixture-report').evaluate(dialog => dialog.close());
  await advance(page, .2);
  expect((await read(page)).carrying).toBe(true);
});

test('a pack waits for every member to gather, discuss and reach the net together', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.add({ x: 450, y: 350 });
    s.add({ x: 505, y: 375 });
    const laggard = s.add({ x: 90, y: 90 });
    s.pinned.set(laggard, { x: 90, y: 90 });
  });
  await advanceUntil(page, { state: 'gathering' }, 11);
  await advance(page, 5);
  let result = await read(page);
  expect(result.bugs.map(bug => bug.state)).toEqual(['gathering', 'gathering', 'gathering']);
  expect(result.starts).toHaveLength(0);
  expect(result.bugs[2].x).toBe(90);
  expect(result.bugs[2].y).toBe(90);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.pinned.delete(s.all[2]);
  });
  await advanceUntil(page, { state: 'discussing' }, 5);
  result = await read(page);
  expect(Math.hypot(result.bugs[2].x - 90, result.bugs[2].y - 90)).toBeGreaterThan(180);
  expect(result.starts).toHaveLength(0);
  await advance(page, 1);
  expect((await read(page)).bugs.map(bug => bug.state)).toEqual(['discussing', 'discussing', 'discussing']);

  // The other two reaching the pointer cannot leave this member behind.
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    Object.assign(s.all[2], { x: 90, y: 90 });
    s.pinned.set(s.all[2], { x: 90, y: 90 });
  });
  await advanceUntil(page, { state: 'hunting' }, .5);
  await advance(page, 5);
  result = await read(page);
  expect(result.starts).toHaveLength(0);
  expect(result.bugs.map(bug => bug.state)).toEqual(['hunting', 'hunting', 'hunting']);
  for (const bug of result.bugs.slice(0, 2)) expect(Math.hypot(bug.x - 480, bug.y - 360)).toBeLessThan(43);
  expect(Math.hypot(result.bugs[2].x - 480, result.bugs[2].y - 360)).toBeGreaterThan(400);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.pinned.delete(s.all[2]);
  });
  await advanceUntil(page, { starts: 1 }, 5);
  result = await read(page);
  expect(result.bugs.map(bug => bug.state)).toEqual(['carrying', 'carrying', 'carrying']);
  expect(result.captures[0]).toHaveLength(3);
  for (const bug of result.captures[0]) expect(Math.hypot(bug.x - 480, bug.y - 360)).toBeLessThan(43);
});

test('a coordinated pack carries smoothly and repeats its discussion after natural releases', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.add({ x: 450, y: 350 });
    s.add({ x: 505, y: 375 });
  });
  await advanceUntil(page, { starts: 1 }, 14);
  let result = await read(page);
  expect(result.starts).toHaveLength(1);
  expect(result.carrying).toBe(true);
  expect(result.bugs.every(bug => bug.state === 'carrying')).toBe(true);
  await advance(page, 1);
  result = await read(page);
  expect(result.moves.length).toBeGreaterThan(40);
  const jumps = result.moves.slice(1).map((point, index) =>
    Math.hypot(point.x - result.moves[index].x, point.y - result.moves[index].y));
  expect(Math.max(...jumps)).toBeLessThan(12);
  expect(result.moves.at(-1).x).toBeGreaterThan(result.starts[0].x + 80);
  await advanceUntil(page, { carrying: false }, 2);
  result = await read(page);
  expect(result.carrying).toBe(false);
  expect(result.ends).toBe(1);
  expect(result.startReplies).toBe(1);
  expect(result.endReplies).toBe(1);
  expect(result.bugs.every(bug => bug.state === 'roaming')).toBe(true);
  expect(result.bugs.every(bug => !bug.controls)).toBe(true);
  expect(result.bugs.every(bug => bug.activity === 'walk')).toBe(true);
  expect(result.bugs.every(bug => !bug.exhausted && !bug.hasStunState)).toBe(true);
  for (let capture = 2; capture <= 3; capture++) {
    await advance(page, 7.8);
    result = await read(page);
    expect(result.starts).toHaveLength(capture - 1);
    expect(result.bugs.every(bug => bug.state === 'roaming' && !bug.controls)).toBe(true);
    await advanceUntil(page, { state: ['gathering', 'discussing'] }, .3);
    await advanceUntil(page, { state: 'discussing' }, 5);
    await advance(page, 1);
    expect((await read(page)).bugs.every(bug => bug.state === 'discussing')).toBe(true);
    await advanceUntil(page, { starts: capture }, 5);
    expect((await read(page)).bugs.every(bug => bug.state === 'carrying')).toBe(true);
    await advanceUntil(page, { carrying: false }, 2.5);
  }
  result = await read(page);
  expect(result.ends).toBe(3);
  expect(result.startReplies).toBe(3);
  expect(result.endReplies).toBe(3);
});

test('toxic warnings block capture without showing a patrol hint', async ({ page }) => {
  const bug = await nearbyColony(page);
  await bug.evaluate(button => button.blur());
  await page.clock.runFor(50);
  await expect(page.locator('.bug-hunt-hint')).toHaveCount(0);
  await expect(page.locator('.bug-carry-overlay')).toHaveCount(0);
  await page.clock.runFor(900);
  await expect(page.locator('.bug-hunt-hint')).toHaveCount(0);
  await expect(page.locator('.bug-carry-overlay')).toHaveCount(0);
  await page.clock.runFor(600);
  await expect(page.locator('.bug-carry-overlay')).toBeVisible();
  await expect(page.locator('.bug-hunt-hint')).toHaveCount(0);
});

test('toxic bugs have no swat API or stun state', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.grabAllowed = false;
    s.add({ x: 150, y: 300 });
    s.add({ x: 800, y: 500 });
  });
  await advance(page, 10.6);
  const before = await read(page);
  expect(before.hasSwat).toBe(false);
  expect(before.bugs.every(bug => !bug.hasStunState)).toBe(true);
  await advance(page, 1);
  const after = await read(page);
  expect(Math.hypot(after.bugs[0].x - before.bugs[0].x, after.bugs[0].y - before.bugs[0].y)).toBeGreaterThan(30);
  expect(Math.hypot(after.bugs[1].x - before.bugs[1].x, after.bugs[1].y - before.bugs[1].y)).toBeGreaterThan(30);
  await advanceUntil(page, { state: 'hunting' }, 6);
  await expect(page.locator('.escaped-bug').first()).toHaveAttribute('data-activity', 'panic');
});

test('a caught toxic bug keeps its warning cooldown when the report is dismissed', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => window.__toxicFixture.add({ x: 360, y: 360 }));
  await advance(page, 9.2);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    const old = s.all[0];
    s.remove(old);
    s.add({ x: old.x, y: old.y, resume: old });
  });
  const resumed = (await read(page)).bugs[1];
  expect(resumed.toxic).toBe(true);
  expect(resumed.calls).toBe(0);
  expect(resumed.cooldown).toBeGreaterThan(1);
  expect(resumed.activity).toBe('ready');
  expect(resumed.hasStunState).toBe(false);
  const before = { x: resumed.x, y: resumed.y };
  await advance(page, 1);
  const after = await read(page);
  expect(displacement(before, after.bugs[1])).toBeGreaterThan(30);
  expect(displacement({ x: 480, y: 360 }, after.bugs[1])).toBeLessThan(43);
  expect(after.bugs[1].cooldown).toBeGreaterThan(0);
  expect(after.starts).toHaveLength(0);
  await advanceUntil(page, { starts: 1 }, 1);
});

for (const change of ['conversion', 'removal', 'focus']) {
  test(`a member ${change} preserves the moving pack's momentum`, async ({ page }) => {
    await fixture(page, { probability: 1 });
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      const resume = { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 0 };
      s.add({ x: 150, y: 300, resume });
      s.add({ x: 800, y: 500, resume });
      s.add({ x: 450, y: 350, resume });
    });
    await advance(page, .4);
    const before = await traceMotion(page, .02, [0, 1]);
    await page.evaluate(change => {
      const s = window.__toxicFixture;
      if (change === 'conversion') s.add({ x: 90, y: 90,
        resume: { toxic: false, toxicEligible: true, toxicIn: .02, toxicCooldown: 1.5 } });
      if (change === 'removal') s.remove(s.all[2]);
      if (change === 'focus') s.all[2].button.focus({ preventScroll: true });
    }, change);
    const frames = await traceMotion(page, .5, [0, 1]);
    for (const index of [0, 1]) {
      const precedingStep = displacement(before[0][index], before[1][index]);
      expect(precedingStep).toBeGreaterThan(2);
      expect(displacement(frames[0][index], frames[1][index])).toBeGreaterThan(precedingStep * .55);
      expect(displacement(frames[0][index], frames.at(-1)[index])).toBeGreaterThan(30);
      const jumps = frames.slice(1).map((frame, step) => displacement(frames[step][index], frame[index]));
      expect(Math.max(...jumps)).toBeLessThan(4);
    }
    const result = await read(page);
    expect(result.bugs.slice(0, 2).every(bug => bug.state === 'gathering')).toBe(true);
    expect(result.starts).toHaveLength(0);
    if (change === 'conversion') {
      expect(result.bugs[3].toxic).toBe(true);
      expect(result.bugs[3].cooldown).toBeGreaterThan(.9);
      expect(displacement({ x: 90, y: 90 }, result.bugs[3])).toBeGreaterThan(30);
    }
    if (change === 'focus') await page.evaluate(() => window.__toxicFixture.all[2].button.blur());
    await advanceUntil(page, { state: 'discussing' }, 6);
    await advance(page, 1);
    expect((await read(page)).starts).toHaveLength(0);
    await advanceUntil(page, { starts: 1 }, 6);
  });
}

test('joining, focusing and removing members preserve the existing gathering positions', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    const resume = { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 0 };
    const laggard = s.add({ x: 90, y: 90, resume });
    s.pinned.set(laggard, { x: 90, y: 90 });
    s.add({ x: 450, y: 350, resume });
    s.add({ x: 505, y: 375, resume });
  });
  await advanceUntil(page, { state: 'gathering' }, .1);
  await advance(page, 5);
  const positions = (await read(page)).bugs.slice(1, 3);
  for (const change of ['conversion', 'focus', 'blur', 'removal']) {
    await page.evaluate(change => {
      const s = window.__toxicFixture;
      if (change === 'conversion') s.add({ x: 800, y: 500,
        resume: { toxic: false, toxicEligible: true, toxicIn: .02, toxicCooldown: 1.5 } });
      if (change === 'focus') s.all[0].button.focus({ preventScroll: true });
      if (change === 'blur') s.all[0].button.blur();
      if (change === 'removal') s.remove(s.all[0]);
    }, change);
    const frames = await traceMotion(page, .5, [1, 2]);
    for (const frame of frames) {
      for (const index of [0, 1]) expect(displacement(positions[index], frame[index]), change).toBeLessThan(6);
    }
    expect((await read(page)).starts).toHaveLength(0);
  }
  await advanceUntil(page, { state: 'discussing' }, 6);
  await advance(page, 1);
  expect((await read(page)).starts).toHaveLength(0);
  await advanceUntil(page, { starts: 1 }, 6);
});

test('a member joining a discussion requires a fresh full discussion before the attack', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    const resume = { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 0 };
    s.add({ x: 450, y: 350, resume });
    s.add({ x: 505, y: 375, resume });
  });
  await advanceUntil(page, { state: 'discussing' }, 3);
  await advance(page, 1);
  await page.evaluate(() => window.__toxicFixture.add({ x: 480, y: 360,
    resume: { toxic: false, toxicEligible: true, toxicIn: .02, toxicCooldown: 1.5 } }));
  await advance(page, .02);
  expect((await read(page)).starts).toHaveLength(0);
  await advanceUntil(page, { state: 'discussing' }, 6);
  await advance(page, 1);
  const discussing = await read(page);
  expect(discussing.bugs.every(bug => bug.state === 'discussing')).toBe(true);
  expect(discussing.starts).toHaveLength(0);
  await advanceUntil(page, { starts: 1 }, .5);
  expect((await read(page)).bugs.every(bug => bug.cooldown === 0)).toBe(true);
});

for (const change of ['removal', 'focus']) {
  test(`a member ${change} preserves the discussion already in progress`, async ({ page }) => {
    await fixture(page, { probability: 1 });
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      Object.assign(s.point, { x: 850, y: 600 });
      const resume = { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 0 };
      s.add({ x: 150, y: 300, resume });
      s.add({ x: 800, y: 500, resume });
      s.add({ x: 450, y: 350, resume });
    });
    await advanceUntil(page, { state: 'discussing' }, 6);
    await advance(page, 1);
    await page.evaluate(change => {
      const s = window.__toxicFixture;
      if (change === 'removal') s.remove(s.all[0]);
      else s.all[0].button.focus({ preventScroll: true });
    }, change);
    await advance(page, .24);
    const result = await read(page);
    expect(result.bugs.slice(1).every(bug => bug.state === 'hunting')).toBe(true);
    expect(result.starts).toHaveLength(0);
  });
}

test('a member joining hunters converges on the pointer without stopping their pursuit', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    Object.assign(s.point, { x: 850, y: 600 });
    const resume = { toxic: true, toxicEligible: true, toxicIn: 0, toxicCooldown: 0 };
    s.add({ x: 150, y: 300, resume });
    s.add({ x: 200, y: 400, resume });
  });
  await advanceUntil(page, { state: 'hunting' }, 6);
  await advance(page, .4);
  const before = await traceMotion(page, .02, [0, 1]);
  await page.evaluate(() => window.__toxicFixture.add({ x: 90, y: 90,
    resume: { toxic: false, toxicEligible: true, toxicIn: .02, toxicCooldown: 1.5 } }));
  const frames = await traceMotion(page, .5, [0, 1]);
  for (const index of [0, 1]) {
    const previousStep = displacement(before[0][index], before[1][index]);
    expect(previousStep).toBeGreaterThan(2);
    expect(displacement(frames[0][index], frames[1][index])).toBeGreaterThan(previousStep * .55);
    expect(displacement({ x: 850, y: 600 }, frames.at(-1)[index])).toBeLessThan(
      displacement({ x: 850, y: 600 }, frames[0][index]) - 30);
    const jumps = frames.slice(1).map((frame, step) => displacement(frames[step][index], frame[index]));
    expect(Math.max(...jumps)).toBeLessThan(4);
  }
  const result = await read(page);
  expect(result.bugs.every(bug => bug.state === 'hunting')).toBe(true);
  expect(result.bugs[2].cooldown).toBeGreaterThan(.9);
  expect(displacement({ x: 90, y: 90 }, result.bugs[2])).toBeGreaterThan(30);
  expect(result.starts).toHaveLength(0);
  await advanceUntil(page, { state: 'discussing' }, 12);
  await advance(page, 1);
  expect((await read(page)).starts).toHaveLength(0);
  await advanceUntil(page, { starts: 1 }, .5);
  expect((await read(page)).captures[0]).toHaveLength(3);
});

test('a normal mouse click catches a toxic bug directly and dismissal resumes its pursuit', async ({ page }) => {
  const bug = await nearbyColony(page);
  await bug.click();
  const report = page.locator('.bug-report');
  await expect(report).toBeVisible();
  await expect(report.locator('.bug-specimen .bug-sprite')).toHaveAttribute('data-toxic', 'true');
  await expect(report.locator('.bug-specimen .bug-sprite')).toHaveAttribute('data-pose', 'ready');
  await expect(bug).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(report).toBeHidden();
  await expect(bug).toHaveCount(1);
  await expect(bug).toHaveAttribute('data-toxic', 'true');
  await page.mouse.move(900, 620);
  await page.clock.runFor(1800);
  await expect(bug).toHaveAttribute('data-toxic-state', 'hunting');
  await expect(bug).toHaveAttribute('data-activity', 'panic');
});

test('freeing the net returns a solo bug to ordinary roaming for eight seconds', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => window.__toxicFixture.add({ x: 460, y: 360 }));
  await advance(page, 10.7);
  expect((await read(page)).carrying).toBe(true);
  await page.evaluate(() => {
    const state = window.__toxicFixture;
    state.hunt.endCarry();
    Object.assign(state.point, { x: state.all[0].x, y: state.all[0].y });
  });
  let result = await read(page);
  expect(result.bugs[0].state).toBe('roaming');
  expect(result.bugs[0].controls).toBe(false);
  expect(result.bugs[0].exhausted).toBe(false);
  await advance(page, 7.8);
  result = await read(page);
  expect(result.starts).toHaveLength(1);
  expect(result.bugs[0].state).toBe('roaming');
  expect(result.bugs[0].controls).toBe(false);
  await advance(page, .3);
  expect((await read(page)).starts).toHaveLength(2);
});

test('escaped packs repeat their discussion and coordinated attack after each cooldown', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.add({ x: 450, y: 350 });
    s.add({ x: 505, y: 375 });
  });
  await advanceUntil(page, { starts: 1 }, 14);
  for (let capture = 2; capture <= 3; capture++) {
    await page.evaluate(() => window.__toxicFixture.hunt.endCarry());
    let result = await read(page);
    expect(result.bugs.every(bug => bug.state === 'roaming' && !bug.controls && !bug.exhausted)).toBe(true);
    await advance(page, 7.8);
    expect((await read(page)).starts).toHaveLength(capture - 1);
    await advanceUntil(page, { state: ['gathering', 'discussing'] }, .3);
    await advanceUntil(page, { state: 'discussing' }, 5);
    await advance(page, 1);
    result = await read(page);
    expect(result.bugs.every(bug => bug.state === 'discussing')).toBe(true);
    expect(result.starts).toHaveLength(capture - 1);
    await advanceUntil(page, { starts: capture }, 5);
    expect((await read(page)).bugs.every(bug => bug.state === 'carrying')).toBe(true);
  }
});

test('losing the mouse during cooldown preserves the finite action used by ordinary roaming', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => window.__toxicFixture.add({ x: 460, y: 360 }));
  await advance(page, 10.7);
  expect((await read(page)).carrying).toBe(true);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.hunt.endCarry();
    s.point = null;
  });
  await advance(page, 7.8);
  const result = await read(page);
  expect(result.starts).toHaveLength(1);
  expect(result.bugs[0].state).toBe('roaming');
  expect(result.bugs[0].controls).toBe(false);
  expect(result.bugs[0].activity).toBe('walk');
  expect(result.bugs[0].remaining).toBe(0);
});

test('a narrow viewport keeps every gathering position reachable', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.setViewportSize({ width: 100, height: 320 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    Object.assign(s.point, { x: 50, y: 160 });
    s.add({ x: 30, y: 80 });
    s.add({ x: 70, y: 240 });
  });
  await advanceUntil(page, { state: 'discussing' }, 14);
  const together = await read(page);
  expect(together.starts).toHaveLength(0);
  for (const bug of together.bugs) {
    expect(bug.x).toBeGreaterThanOrEqual(30);
    expect(bug.x).toBeLessThanOrEqual(70);
    expect(bug.y).toBeGreaterThanOrEqual(30);
    expect(bug.y).toBeLessThanOrEqual(290);
  }
  await advance(page, 1);
  expect((await read(page)).bugs.every(bug => bug.state === 'discussing')).toBe(true);
  await advanceUntil(page, { starts: 1 }, .5);
  await expect(page.locator('.escaped-bug[data-toxic-state="carrying"]')).toHaveCount(2);
});

for (const phase of ['gathering', 'discussing']) {
  test(`removing a member during ${phase} lets the remaining pack regroup`, async ({ page }) => {
    await fixture(page, { probability: 1 });
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      s.add({ x: 150, y: 300 });
      s.add({ x: 800, y: 500 });
      s.add({ x: 450, y: 350 });
    });
    await advanceUntil(page, { state: phase }, 17);
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      s.remove(s.all[0]);
    });
    await advanceUntil(page, { starts: 1 }, 8);
    await expect(page.locator('.escaped-bug')).toHaveCount(2);
    await expect(page.locator('.escaped-bug[data-toxic-state="carrying"]')).toHaveCount(2);
    expect((await read(page)).captures[0]).toHaveLength(2);
  });

  test(`clearing during ${phase} cancels the pack and its discussion`, async ({ page }) => {
    await fixture(page, { probability: 1 });
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      s.add({ x: 150, y: 300 });
      s.add({ x: 800, y: 500 });
    });
    await advanceUntil(page, { state: phase }, 17);
    await page.evaluate(() => window.__toxicFixture.controller.clear());
    const before = await read(page);
    await advance(page, 10);
    const after = await read(page);
    expect(after.starts).toHaveLength(0);
    expect(after.bugs.map(bug => ({ x: bug.x, y: bug.y }))).toEqual(before.bugs.map(bug => ({ x: bug.x, y: bug.y })));
    expect(after.bugs.every(bug => !['gathering', 'discussing'].includes(bug.state))).toBe(true);
  });

  test(`reduced motion cancels ${phase} and restoring motion starts a fresh huddle`, async ({ page }) => {
    await fixture(page, { probability: 1 });
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      s.add({ x: 150, y: 300 });
      s.add({ x: 800, y: 500 });
    });
    await advanceUntil(page, { state: phase }, 17);
    await changeMotionPreference(page, 'reduce');
    const before = await read(page);
    expect(before.bugs.every(bug => bug.state === 'waiting')).toBe(true);
    await advance(page, 5);
    const after = await read(page);
    expect(after.starts).toHaveLength(0);
    expect(after.bugs.map(bug => ({ x: bug.x, y: bug.y }))).toEqual(before.bugs.map(bug => ({ x: bug.x, y: bug.y })));
    await changeMotionPreference(page, 'no-preference');
    await advanceUntil(page, { state: ['gathering', 'discussing'] }, .1);
    await advanceUntil(page, { state: 'discussing' }, 6);
    await advance(page, 1);
    expect((await read(page)).bugs.every(bug => bug.state === 'discussing')).toBe(true);
    await advanceUntil(page, { starts: 1 }, 6);
  });

  test(`resizing during ${phase} regathers the pack inside the new viewport`, async ({ page }) => {
    await fixture(page, { probability: 1 });
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      s.add({ x: 150, y: 300 });
      s.add({ x: 800, y: 500 });
    });
    await advanceUntil(page, { state: phase }, 17);
    await page.setViewportSize({ width: 640, height: 360 });
    await page.evaluate(() => window.__toxicFixture.point.y = 240);
    await advance(page, .02);
    expect((await read(page)).bugs.every(bug => bug.state === 'gathering')).toBe(true);
    await advanceUntil(page, { state: 'discussing' }, 6);
    const regrouped = await read(page);
    expect(regrouped.starts).toHaveLength(0);
    for (const bug of regrouped.bugs) {
      expect(bug.x).toBeGreaterThanOrEqual(30);
      expect(bug.x).toBeLessThanOrEqual(610);
      expect(bug.y).toBeGreaterThanOrEqual(30);
      expect(bug.y).toBeLessThanOrEqual(330);
    }
    await advance(page, 1);
    expect((await read(page)).bugs.every(bug => bug.state === 'discussing')).toBe(true);
    await advanceUntil(page, { starts: 1 }, 6);
  });
}

for (const interruption of ['hidden page', 'touch pointer']) {
  test(`${interruption} cancels a discussion until mouse interaction can resume`, async ({ page }) => {
    await fixture(page, { probability: 1 });
    await page.evaluate(() => {
      const s = window.__toxicFixture;
      s.add({ x: 150, y: 300 });
      s.add({ x: 800, y: 500 });
    });
    await advanceUntil(page, { state: 'discussing' }, 17);
    await page.evaluate(interruption => {
      if (interruption === 'hidden page') Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      else window.__toxicFixture.point.type = 'touch';
    }, interruption);
    await advance(page, .02);
    const before = await read(page);
    expect(before.bugs.every(bug => bug.state === 'waiting')).toBe(true);
    await advance(page, 5);
    const after = await read(page);
    expect(after.starts).toHaveLength(0);
    expect(after.bugs.map(bug => ({ x: bug.x, y: bug.y }))).toEqual(before.bugs.map(bug => ({ x: bug.x, y: bug.y })));
    await page.evaluate(() => {
      delete document.hidden;
      window.__toxicFixture.point.type = 'mouse';
    });
    await advanceUntil(page, { state: 'discussing' }, 6);
    await advance(page, 1);
    expect((await read(page)).bugs.every(bug => bug.state === 'discussing')).toBe(true);
    await advanceUntil(page, { starts: 1 }, 6);
  });
}

test('conversion leaves ordinary stamina exhaustion for the colony recovery handler', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const state = window.__toxicFixture;
    const bug = state.add();
    bug.exhausted = true;
    bug.recovery = 4;
  });
  await advance(page, 9.2);
  let result = await read(page);
  expect(result.bugs[0].toxic).toBe(true);
  expect(result.bugs[0].controls).toBe(false);
  expect(result.bugs[0].exhausted).toBe(true);
  expect(result.bugs[0].recovery).toBe(4);
  expect(result.bugs[0].hasStunState).toBe(false);
  await page.evaluate(() => window.__toxicFixture.all[0].exhausted = false);
  await advance(page, 2);
  result = await read(page);
  expect(result.bugs[0].controls).toBe(true);
  expect(result.bugs[0].state).toBe('hunting');
});

test('UI escape, a modal opening, removing an attacker and clearing all bugs safely end capture', async ({ page }) => {
  await fixture(page, { probability: 1 });
  const results = await page.evaluate(() => {
    const s = window.__toxicFixture;
    const results = [];
    for (const reason of ['escape', 'modal', 'remove', 'clear']) {
      s.controller.clear();
      for (const bug of s.bugs) bug.button.remove();
      s.bugs.clear();
      s.add({ x: 460, y: 360 });
      s.advance(10.7);
      if (!s.hunt.carrying) throw new Error(`No capture before ${reason}`);
      if (reason === 'escape') s.hunt.endCarry();
      if (reason === 'modal') { s.grabAllowed = false; s.advance(.1); s.grabAllowed = true; }
      if (reason === 'remove') s.remove([...s.bugs][0]);
      if (reason === 'clear') s.controller.clear();
      results.push(s.hunt.carrying);
    }
    return results;
  });
  expect(results).toEqual([false, false, false, false]);
  expect((await read(page)).ends).toBe(4);
  expect((await read(page)).endReplies).toBe(1);
});

test('touch pointers and focused beetles cannot be pursued or carried', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.point.type = 'touch';
    s.add({ x: 460, y: 360 });
  });
  await advance(page, 11);
  let result = await read(page);
  expect(result.bugs[0].toxic).toBe(true);
  expect(result.bugs[0].x).toBe(460);
  expect(result.starts).toHaveLength(0);
  await page.locator('.escaped-bug').focus();
  await page.evaluate(() => window.__toxicFixture.point.type = 'mouse');
  await advance(page, 3);
  result = await read(page);
  expect(result.bugs[0].x).toBe(460);
  expect(result.starts).toHaveLength(0);
});

test('reduced motion still shows delayed conversion without hunting or carrying, and clear cancels timers', async ({ page }) => {
  await fixture(page, { reduced: true, probability: 1 });
  await page.evaluate(() => window.__toxicFixture.add({ x: 460, y: 360 }));
  await page.clock.runFor(8900);
  expect((await read(page)).bugs[0].toxic).toBe(false);
  await page.clock.runFor(200);
  let result = await read(page);
  expect(result.bugs[0].toxic).toBe(true);
  expect(result.bugs[0].x).toBe(460);
  expect(result.carrying).toBe(false);
  await expect(page.locator('.escaped-bug .bug-sprite')).toHaveAttribute('data-toxic', 'true');
  expect(await page.locator('.escaped-bug').evaluate(button => button.getAnimations({ subtree: true }).length)).toBe(0);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    s.add();
    s.controller.clear();
  });
  await page.clock.runFor(10000);
  result = await read(page);
  expect(result.bugs[1].toxic).toBe(false);
});

test('changing motion preference preserves the remaining conversion delay', async ({ page }) => {
  await fixture(page, { reduced: true, probability: 1 });
  await page.evaluate(() => window.__toxicFixture.add());
  await page.clock.runFor(4000);
  await changeMotionPreference(page, 'no-preference');
  const remaining = (await read(page)).bugs[0].delay;
  expect(remaining).toBeGreaterThan(4);
  expect(remaining).toBeLessThanOrEqual(5);
  await advance(page, remaining - .1);
  expect((await read(page)).bugs[0].toxic).toBe(false);
  await advance(page, .2);
  expect((await read(page)).bugs[0].toxic).toBe(true);
});

test('a reduced-motion change releases the net without an unsolicited Doge escape reply', async ({ page }) => {
  await fixture(page, { probability: 1, releaseOnMotionChange: true });
  await page.evaluate(() => window.__toxicFixture.add({ x: 460, y: 360 }));
  await advance(page, 10.7);
  expect((await read(page)).carrying).toBe(true);
  await changeMotionPreference(page, 'reduce');
  const result = await read(page);
  expect(result.carrying).toBe(false);
  expect(result.ends).toBe(1);
  expect(result.endReplies).toBe(0);
});

test('toxic movement releases expired bugs back to the colony departure handler', async ({ page }) => {
  await fixture(page, { probability: 1 });
  await page.evaluate(() => window.__toxicFixture.add());
  await advance(page, 9.2);
  await page.evaluate(() => {
    const s = window.__toxicFixture;
    const bug = s.all[0];
    bug.life = 0;
    s.controller.controls(bug);
  });
  const result = await read(page);
  expect(result.bugs[0].controls).toBe(false);
  expect(result.bugs[0].hasStunState).toBe(false);
});
