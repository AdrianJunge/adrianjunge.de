import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Keep the ordinary Doge checks separate from the dedicated toxic-bug tests.
  await page.addInitScript(() => { Math.random = () => .5; });
});

async function pauseClock(page, { showPortrait = false } = {}) {
  await page.clock.install();
  await page.goto('/');
  if (showPortrait) await page.locator('.landing-doge').scrollIntoViewIfNeeded();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  await page.mouse.move(1, 1);
}

async function sleepingThought(thought) {
  await expect(thought).toHaveAttribute('data-reaction', 'sleep');
  await expect(thought.locator('span')).toHaveText(/\S/);
  return thought.locator('span').textContent();
}

for (const width of [390, 1440]) {
  test(`${width}px short sleeping thoughts keep a rounded cloud without moving the card`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await pauseClock(page, { showPortrait: true });
    const thought = page.locator('.landing-doge .doge-thought');
    const layout = () => page.locator('.landing-profile-panel, .landing-profile-link, .landing-affiliation-link')
      .evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
    await page.clock.fastForward(59999);
    const before = await layout();
    await page.clock.fastForward(1);
    await expect(thought).toHaveAttribute('data-reaction', 'sleep');
    // The seeded first sleep reply stays short, exercising the compact outline.
    await expect(thought.locator('span')).toHaveText('Zzz…');
    const bounds = await thought.boundingBox();
    expect(bounds.width).toBeGreaterThanOrEqual(140);
    expect(bounds.width / bounds.height).toBeGreaterThanOrEqual(2);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await expect(thought.locator('.doge-cloud-compact')).toBeVisible();
    await expect(thought.locator('.doge-cloud-wide')).toBeHidden();
    expect(await layout()).toEqual(before);

    await page.mouse.move(2, 1);
    await expect(thought).toHaveAttribute('data-reaction', 'doge-woke');
    await expect(thought.locator('.doge-cloud-wide')).toBeVisible();
    await expect(thought.locator('.doge-cloud-compact')).toBeHidden();
    // Other short replies get the same minimum width with their usual outline.
    await thought.locator('span').evaluate(span => { span.textContent = 'wow'; });
    const shortReply = await thought.boundingBox();
    expect(shortReply.width).toBeGreaterThanOrEqual(140);
    expect(shortReply.x).toBeGreaterThanOrEqual(0);
    expect(shortReply.x + shortReply.width).toBeLessThanOrEqual(width);
    expect(await layout()).toEqual(before);
  });
}

for (const reducedMotion of ['reduce', 'no-preference']) {
  test(`Doge’s idle sleep cloud remains visible and survives stale timers with ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await pauseClock(page);
    const portrait = page.locator('.landing-doge');
    const thought = portrait.locator('.doge-thought');
    const welcome = await thought.locator('span').textContent();
    await expect(thought).toBeHidden();
    await page.clock.fastForward(59999);
    await expect(portrait).not.toHaveClass(/napping/);
    // This reply's timer would otherwise run after the nap begins.
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
    await page.clock.fastForward(1);
    await expect(portrait).toHaveClass(/napping/);
    await expect(thought).toBeVisible();
    const sleepingReply = await sleepingThought(thought);
    await expect(thought.locator('.doge-cookie')).toBeHidden();
    await expect(thought).toHaveCSS('rotate', 'none');
    await page.clock.fastForward(5000);
    await expect(thought.locator('span')).toHaveText(sleepingReply);
    await expect(thought).toHaveAttribute('data-reaction', 'sleep');
    await expect(thought).toBeVisible();

    await page.mouse.move(2, 1);
    await expect(portrait).not.toHaveClass(/napping/);
    await expect(thought).toBeVisible();
    await expect(thought).toHaveAttribute('data-reaction', 'doge-woke');
    await expect(thought.locator('span')).not.toHaveText(sleepingReply);
    await expect(thought.locator('.doge-cookie')).toBeHidden();
    await expect(page.locator('.doge-cameo')).toHaveCount(0);
    const wakingReply = await thought.textContent();
    if (reducedMotion === 'no-preference') {
      // Slow only the fade so the wording can be checked before it completes.
      await thought.evaluate(cloud => { cloud.style.transitionDuration = '1s'; });
    }
    await page.clock.fastForward(2799);
    await expect(thought).toHaveText(wakingReply);
    await page.clock.fastForward(1);
    if (reducedMotion === 'no-preference') expect(await thought.textContent()).toBe(wakingReply);
    await expect(thought).toBeHidden();
    await expect(thought).toHaveText(welcome);
    await expect(thought).toHaveAttribute('data-reaction', 'welcome');
    await expect(thought.locator('.doge-cookie')).not.toHaveAttribute('hidden');
    const box = await portrait.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(thought).toBeVisible();
    await expect(thought).toHaveAttribute('data-reaction', 'welcome');
    await expect(thought).not.toHaveText(wakingReply);
    await expect(thought.locator('.doge-cookie')).toBeVisible();
  });

  test(`new Doge messages animate the cloud without moving its card with ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await pauseClock(page);
    await page.evaluate(() => {
      window.dogeAnimations = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.matches('.doge-thought')) window.dogeAnimations.push({ frames, options, element: this });
        return animate.call(this, frames, options);
      };
    });
    const thought = page.locator('.landing-doge .doge-thought');
    const layout = () => page.locator('.landing-profile-panel, .landing-profile-link, .landing-affiliation-link')
      .evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
    const before = await layout();
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
    await expect(thought).toHaveAttribute('data-reaction', 'code-copied');
    const first = await thought.textContent();
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
    await expect(thought).not.toHaveText(first);
    expect(await layout()).toEqual(before);
    const animations = await page.evaluate(() => window.dogeAnimations.map(({ frames, options, element }) => ({
      frames, duration: options.duration, isCloud: element.matches('.doge-thought')
    })));
    expect(animations).toHaveLength(reducedMotion === 'reduce' ? 0 : 2);
    if (reducedMotion === 'no-preference') {
      expect(animations.every(animation => animation.isCloud && animation.duration > 0 &&
        animation.frames.every(frame => frame.transform.includes('scale(') && !frame.transform.includes('rotate')))).toBe(true);
    }
    await page.clock.fastForward(3000);
    await expect(thought).toBeHidden();
    // Welcome restoration during the fade must not trigger another pop.
    expect(await page.evaluate(() => window.dogeAnimations.length)).toBe(animations.length);
  });

  test(`a corner reply immediately replaces the hovered partial portrait’s old bubble with ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await pauseClock(page);
    const portrait = page.locator('.landing-doge');
    const homeThought = portrait.locator('.doge-thought');
    const welcome = await homeThought.textContent();
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
    await expect(homeThought).toHaveAttribute('data-reaction', 'code-copied');
    await expect(homeThought).toBeVisible();
    const firstReply = await homeThought.textContent();

    await portrait.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      const taskbarBottom = document.getElementById('top-taskbar').getBoundingClientRect().bottom;
      window.scrollTo(0, scrollY + bounds.top - taskbarBottom + 20);
    });
    await expect.poll(() => portrait.evaluate(node =>
      node.getBoundingClientRect().top < document.getElementById('top-taskbar').getBoundingClientRect().bottom)).toBe(true);
    const bounds = await portrait.boundingBox();
    const barBottom = await page.locator('#top-taskbar').evaluate(node => node.getBoundingClientRect().bottom);
    await page.mouse.move(bounds.x + bounds.width / 2, Math.max(barBottom + 10, bounds.y + bounds.height * .75));
    expect(await portrait.evaluate(node => node.matches(':hover'))).toBe(true);
    const layout = () => page.locator('.landing-profile-panel, .landing-profile-link, .landing-affiliation-link')
      .evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
    const before = await layout();
    const visibleReplies = await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('code:copied'));
      return [...document.querySelectorAll('.doge-thought')].filter(cloud => {
        const bounds = cloud.getBoundingClientRect();
        return getComputedStyle(cloud).visibility === 'visible' && bounds.width && bounds.height;
      }).map(cloud => cloud.textContent);
    });
    expect(visibleReplies).toHaveLength(1);
    expect(visibleReplies[0]).not.toBe(firstReply);
    await expect(homeThought).toBeHidden();
    await expect(portrait).toHaveClass(/cameo-active/);
    await expect(page.locator('.doge-thought:visible')).toHaveCount(1);
    await expect(page.locator('.doge-cameo .doge-thought')).toHaveAttribute('data-reaction', 'code-copied');
    expect(await layout()).toEqual(before);

    await page.clock.fastForward(3000);
    await expect(page.locator('.doge-cameo')).toHaveCount(0);
    await expect(portrait).not.toHaveClass(/cameo-active/);
    await expect(homeThought).toHaveText(welcome);
    await expect(homeThought).toHaveAttribute('data-reaction', 'welcome');
    await expect(homeThought.locator('.doge-cookie')).toBeVisible();
    await expect(page.locator('.doge-thought:visible')).toHaveCount(1);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
    await expect(homeThought).toHaveAttribute('data-reaction', 'code-copied');
    await expect(homeThought).toBeVisible();
    await expect(page.locator('.doge-cameo')).toHaveCount(0);
    await expect(page.locator('.doge-thought:visible')).toHaveCount(1);
  });
}

test('hidden and cached pages cannot leave Doge in a stale sleeping state', async ({ page }) => {
  await pauseClock(page);
  const portrait = page.locator('.landing-doge');
  const thought = portrait.locator('.doge-thought');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(120000);
  await expect(portrait).not.toHaveClass(/napping/);
  await expect(thought).toBeHidden();
  await expect(page.locator('[data-reaction="doge-woke"]')).toHaveCount(0);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(59999);
  await expect(portrait).not.toHaveClass(/napping/);
  await page.clock.fastForward(1);
  await sleepingThought(thought);
  await expect(thought).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(portrait).not.toHaveClass(/napping/);
  await expect(thought).toBeHidden();
  await expect(page.locator('[data-reaction="doge-woke"]')).toHaveCount(0);
  await page.clock.fastForward(60000);
  await expect(thought).toHaveAttribute('data-reaction', 'sleep');
  await expect(thought).toBeVisible();
});

test('Doge cycles through copy replies before repeating and keeps the corner bubble on screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/blog/java-strings');
  const thought = page.locator('.doge-cameo .doge-thought');
  const messages = [];
  const repliesPerCycle = 10;
  for (let attempt = 0; attempt <= repliesPerCycle; attempt++) {
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
    await expect(thought).toHaveAttribute('data-reaction', 'code-copied');
    await expect(thought).toHaveText(/\S/);
    messages.push(await thought.textContent());
    const bounds = await thought.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  }
  expect(new Set(messages.slice(0, repliesPerCycle)).size).toBe(repliesPerCycle);
  expect(messages[repliesPerCycle]).not.toBe(messages[repliesPerCycle - 1]);
  expect(new Set(messages.slice(0, repliesPerCycle).map(message => message.trim().split(/\s+/)[0].toLowerCase())).size)
    .toBe(repliesPerCycle);
  expect(messages.map(message => message.replace(/\s+/g, ' ').trim())).toEqual(expect.arrayContaining([
    'Much hacker. Very paste.',
    'I hope you copied the imports.'
  ]));
});

for (const count of [0, 1, 7]) {
  test(`Doge varies ${count}-replacement replies while retaining the actual count`, async ({ page }) => {
    await page.goto('/');
    const thought = page.locator('.doge-thought:visible');
    const messages = [];
    for (let attempt = 0; attempt < 7; attempt++) {
      await page.getByRole('button', { name: 'Let a bug escape' }).click();
      await page.locator('.escaped-bug').last().press('Enter');
      await page.locator('.bug-report').evaluate(async (dialog, count) => {
        const original = Math.random;
        Math.random = () => (count + .5) / 8;
        try {
          const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
          dialog.querySelector('[value="fix"]').click();
          await closed;
        } finally { Math.random = original; }
      }, count);
      await expect(thought).toHaveAttribute('data-reaction', 'bug-fixed');
      await expect(thought).toHaveAttribute('data-count', String(count));
      await expect(thought).toContainText(`1 bug fixed ${count} new bug${count === 1 ? '' : 's'}`);
      messages.push(await thought.textContent());
    }
    expect(new Set(messages.slice(0, 6)).size).toBe(6);
    expect(messages[6]).not.toBe(messages[5]);
    expect(new Set(messages.slice(0, 6).map(message => message.trim().split(/\s+/)[0].toLowerCase())).size)
      .toBe(6);
  });
}

for (const input of ['keyboard', 'scroll']) {
  test(`trusted ${input} wakes Doge with a new visible reply`, async ({ page }) => {
    await pauseClock(page);
    await page.mouse.move(100, 300);
    await page.clock.fastForward(60000);
    const thought = page.locator('.landing-doge .doge-thought');
    await sleepingThought(thought);
    if (input === 'keyboard') await page.keyboard.press('Shift');
    else await page.mouse.wheel(0, 32);
    await expect(thought).toHaveAttribute('data-reaction', 'doge-woke');
    await expect(thought).toBeVisible();
    await expect(page.locator('.doge-cameo')).toHaveCount(0);
  });
}

test('wake replies cycle without repeats and return to the hovered cookie welcome', async ({ page }) => {
  await pauseClock(page);
  const portrait = page.locator('.landing-doge');
  const thought = portrait.locator('.doge-thought');
  const welcome = await thought.textContent();
  const messages = [];
  const repliesPerCycle = 14;
  for (let attempt = 0; attempt <= repliesPerCycle; attempt++) {
    await page.clock.fastForward(60000);
    await sleepingThought(thought);
    const bounds = await portrait.boundingBox();
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(thought).toHaveAttribute('data-reaction', 'doge-woke');
    await expect(thought).toBeVisible();
    messages.push(await thought.textContent());
    await page.clock.fastForward(2800);
    await expect(thought).toHaveAttribute('data-reaction', 'welcome');
    await expect(thought).toHaveText(welcome);
    await expect(thought.locator('.doge-cookie')).toBeVisible();
    await page.mouse.move(1, 1);
    await expect(thought).toBeHidden();
  }
  expect(new Set(messages.slice(0, repliesPerCycle)).size).toBe(repliesPerCycle);
  expect(messages[repliesPerCycle]).not.toBe(messages[repliesPerCycle - 1]);
  expect(messages.map(message => message.replace(/\s+/g, ' ').trim())).toEqual(expect.arrayContaining([
    'My nap timed out. Rude.',
    'Five more minutes. I’m still booting up.'
  ]));
});

test('synthetic activity and an offscreen portrait do not create a wake cameo', async ({ page }) => {
  await pauseClock(page);
  const portrait = page.locator('.landing-doge');
  const thought = portrait.locator('.doge-thought');
  await page.clock.fastForward(60000);
  await sleepingThought(thought);
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', bubbles: true })));
  await expect(portrait).not.toHaveClass(/napping/);
  await expect(thought).toBeHidden();
  await expect(page.locator('[data-reaction="doge-woke"]')).toHaveCount(0);

  await page.clock.fastForward(60000);
  await sleepingThought(thought);
  await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
  await expect.poll(() => portrait.evaluate(node => node.getBoundingClientRect().bottom)).toBeLessThan(0);
  await expect(portrait).not.toHaveClass(/napping/);
  await expect(page.locator('.doge-cameo')).toHaveCount(0);
  await expect(page.locator('[data-reaction="doge-woke"]')).toHaveCount(0);
});

for (const modal of ['.bug-report', '.cookie-banner']) {
  test(`Doge’s idle sleep ${modal === '.bug-report' ? 'continues behind bug reports' : 'waits for the cookie dialog'}`, async ({ page }) => {
    await pauseClock(page);
    await page.locator(modal).evaluate(dialog => dialog.showModal());
    await page.clock.fastForward(60000);
    const thought = page.locator('.landing-doge .doge-thought');
    if (modal === '.bug-report') {
      await expect(thought).toHaveAttribute('data-reaction', 'sleep');
      await expect(thought).toBeVisible();
    } else {
      await expect(page.locator('.landing-doge')).not.toHaveClass(/napping/);
      await page.locator(modal).evaluate(dialog => dialog.close());
      await page.clock.fastForward(1001);
      await expect(thought).toHaveAttribute('data-reaction', 'sleep');
    }
  });
}

test('default welcome thoughts vary on new hover and focus without interrupting reactions', async ({ page }) => {
  await pauseClock(page);
  const portrait = page.locator('.landing-doge');
  const thought = portrait.locator('.doge-thought');
  const bounds = await portrait.boundingBox();
  const messages = [];
  const repliesPerCycle = 11;
  for (let attempt = 0; attempt <= repliesPerCycle; attempt++) {
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(thought).toHaveAttribute('data-reaction', 'welcome');
    await expect(thought).toBeVisible();
    await expect(thought.locator('.doge-cookie')).toBeVisible();
    const message = await thought.locator('span').textContent();
    messages.push(message);
    await thought.hover();
    await expect(thought.locator('span')).toHaveText(message);
    await page.mouse.move(1, 1);
    await expect(thought).toBeHidden();
  }
  expect(new Set(messages.slice(0, repliesPerCycle)).size).toBe(repliesPerCycle);
  expect(messages[repliesPerCycle]).not.toBe(messages[repliesPerCycle - 1]);
  expect(new Set(messages.slice(0, repliesPerCycle).map(message => message.trim().split(/\s+/)[0].toLowerCase())).size)
    .toBe(repliesPerCycle);
  expect(messages).toContain('Such bugs. Much hungry!');

  await page.keyboard.press('Tab');
  await page.locator('.landing-profile-link').focus();
  await expect(thought).toBeVisible();
  const focusedWelcome = await thought.locator('span').textContent();
  await page.keyboard.press('Tab');
  await expect(thought).toBeFocused();
  await expect(thought.locator('span')).toHaveText(focusedWelcome);
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
  await expect(thought).toHaveAttribute('data-reaction', 'code-copied');
  const reply = await thought.locator('span').textContent();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(thought.locator('span')).toHaveText(reply);
  await expect(thought.locator('.doge-cookie')).toBeHidden();
});

test('native keyboard navigation reaches the cookie thought and releases it on exit', async ({ page }) => {
  await page.goto('/');
  await page.mouse.move(1, 1);
  const profile = page.locator('.landing-profile-link');
  const thought = page.locator('.landing-doge .doge-thought');
  await page.keyboard.press('Tab');
  await profile.focus();
  await expect(thought).toBeVisible();
  const welcome = await thought.locator('span').textContent();
  await page.keyboard.press('Tab');
  await expect(thought).toBeFocused();
  await expect(thought.locator('span')).toHaveText(welcome);
  await page.keyboard.press('Tab');
  await expect(page.locator('.landing-affiliation-link').first()).toBeFocused();
  await expect(thought).toBeHidden();
  await page.keyboard.press('Shift+Tab');
  await expect(profile).toBeFocused();
  await expect(thought).toBeVisible();
  await page.mouse.click(1, 1);
  await expect(thought).toBeHidden();
  // A mouse click on the profile must not retain the keyboard-only cloud state.
  await profile.evaluate(link => link.addEventListener('click', event => event.preventDefault(), { once: true }));
  await profile.click();
  await page.mouse.move(1, 1);
  await expect(thought).toBeHidden();
});

test('an old welcome fade cannot replace a newer hover greeting', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await pauseClock(page);
  const portrait = page.locator('.landing-doge');
  const thought = portrait.locator('.doge-thought');
  const bounds = await portrait.boundingBox();
  await thought.evaluate(cloud => { cloud.style.transitionDuration = '1s'; });
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(thought).toHaveCSS('opacity', '1');
  const first = await thought.locator('span').textContent();
  await page.mouse.move(1, 1);
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(thought.locator('span')).not.toHaveText(first);
  const latest = await thought.locator('span').textContent();
  await thought.evaluate(cloud => cloud.dispatchEvent(new TransitionEvent('transitionend', {
    propertyName: 'visibility'
  })));
  await expect(thought.locator('span')).toHaveText(latest);
  await expect(thought.locator('.doge-cookie')).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(thought).toBeHidden();
  await expect(thought.locator('span')).toHaveText(latest);
});

async function offerMeal(page, location, food) {
  await page.clock.install();
  await page.goto(location === 'home' ? '/' : '/blog/java-strings');
  if (food === 'cookie') {
    if (location === 'home') {
      await page.locator('.landing-profile-link').hover();
      await page.locator('.landing-doge .doge-thought').click();
    } else await page.getByRole('button', { name: 'Cookie settings' }).click();
    await page.getByRole('button', { name: 'Accept crumbs' }).click();
  } else {
    if (location === 'home') await page.getByRole('button', { name: 'Let a bug escape' }).click();
    else await page.getByRole('button', { name: 'Resume bugs' }).click();
    await page.locator('.escaped-bug').first().press('Enter');
    await page.getByRole('button', { name: 'Feed Doge' }).click();
  }
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
}

for (const location of ['home', 'corner']) {
  for (const food of ['cookie', 'bug']) {
    test(`${location} Doge chews the ${food} after arrival and cleans up the finished meal`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await offerMeal(page, location, food);
      const doge = page.locator(location === 'home' ? '.landing-doge' : '.doge-cameo');
      const bite = doge.locator('.doge-bite');
      const thought = doge.locator('.doge-thought');
      await expect(bite).toBeAttached();
      const timing = await bite.evaluate(async meal => {
        const parts = ['.doge-mouth', '.doge-snack', '.doge-crumbs'];
        const animations = parts.map(selector => meal.querySelector(selector).getAnimations()[0]);
        for (const animation of animations) {
          animation.pause();
          animation.currentTime = 0;
        }
        await Promise.all(animations.map(animation => animation.ready));
        return { chewing: animations[0].effect.getTiming().duration, flight: animations[1].effect.getTiming().duration };
      });
      expect(timing.chewing).toBeGreaterThanOrEqual(2800);
      expect(timing.chewing).toBeLessThanOrEqual(3200);
      expect(timing.flight).toBe(1200);
      if (food === 'cookie') await expect(thought).not.toHaveAttribute('data-reaction', 'cookie-accepted');
      else await expect(thought).toHaveAttribute('data-reaction', 'bug-fed');
      await bite.locator('.doge-snack').evaluate(snack => snack.getAnimations()[0].finish());
      if (food === 'cookie') {
        await expect(thought).toHaveAttribute('data-reaction', 'cookie-accepted');
        await expect(thought.locator('span')).toHaveText(/\S/);
      }
      else await expect(thought).toHaveAttribute('data-reaction', 'bug-fed');

      const jaw = await bite.locator('.doge-mouth').evaluate(mouth => {
        const animation = mouth.getAnimations()[0];
        const values = [1500, 1750, 2050, 2350, 2650].map(time => {
          animation.currentTime = time;
          const scale = getComputedStyle(mouth).scale.split(/\s+/).map(Number);
          return scale[1] ?? scale[0];
        });
        animation.currentTime = 1850;
        return { values, opacity: getComputedStyle(mouth).opacity };
      });
      expect(jaw.opacity).toBe('1');
      expect(jaw.values[1]).toBeGreaterThan(jaw.values[0] + .3);
      expect(jaw.values[3]).toBeGreaterThan(jaw.values[2] + .3);
      expect(jaw.values[4]).toBeLessThan(jaw.values[3]);
      await expect(bite).toBeAttached();
      await bite.locator('.doge-mouth').evaluate(mouth => mouth.getAnimations()[0].finish());
      await expect(bite).toHaveCount(0);
      await page.clock.fastForward(5000);
      if (location === 'corner') await expect(page.locator('.doge-cameo')).toHaveCount(0);
      else await expect(thought).toBeHidden();
    });
  }
}

for (const [location, food] of [['home', 'cookie'], ['corner', 'bug']]) {
  test(`reduced motion keeps the ${location} ${food} reaction static`, async ({ page }) => {
    await offerMeal(page, location, food);
    const doge = page.locator(location === 'home' ? '.landing-doge' : '.doge-cameo');
    await expect(doge.locator('.doge-thought')).toBeVisible();
    await expect(page.locator('.doge-bite')).toHaveCount(0);
    await page.clock.fastForward(5000);
    if (location === 'corner') await expect(page.locator('.doge-cameo')).toHaveCount(0);
    else await expect(doge.locator('.doge-thought')).toBeHidden();
  });
}
