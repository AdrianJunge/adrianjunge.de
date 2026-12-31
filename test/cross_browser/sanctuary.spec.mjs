import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Keep ordinary interaction checks separate from the dedicated toxic tests.
  await page.addInitScript(() => { Math.random = () => .5; });
});

async function fixBugWithRandom(page, sample, replySample = sample) {
  await page.locator('.bug-report').evaluate(async (dialog, { sample, replySample }) => {
    const originalRandom = Math.random;
    // The first roll decides the split. Control subsequent rolls independently.
    let rolls = 0;
    Math.random = () => rolls++ === 0 ? sample : replySample;
    try {
      const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
      dialog.querySelector('[value="fix"]').click();
      await closed;
    } finally {
      Math.random = originalRandom;
    }
  }, { sample, replySample });
}

for (let count = 0; count <= 7; count++) {
  test(`fixing a bug releases ${count} new bug${count === 1 ? '' : 's'} throughout its random interval`, async ({ page }) => {
    await page.goto('/');
    const bugs = page.getByRole('button', { name: 'Catch escaped bug' });
    let total = 0;
    // Both ends of each equally sized interval must produce the same split.
    let previousReply;
    const samples = [
      [count / 8, 0],
      [(count + 1) / 8 - Number.EPSILON, 1 - Number.EPSILON]
    ];
    for (const [sample, replySample] of samples) {
      await page.getByRole('button', { name: 'Let a bug escape' }).click();
      await bugs.last().press('Enter');
      await fixBugWithRandom(page, sample, replySample);
      const thought = page.locator('.doge-thought:visible > span');
      await expect(thought).toContainText(`${count} new bug${count === 1 ? '' : 's'}`);
      if (previousReply) await expect(thought).not.toHaveText(previousReply);
      previousReply = await thought.innerText();
      total += count;
      await expect(bugs).toHaveCount(total);
      await expect(page.locator('.doge-thought:visible')).toHaveAttribute('data-reaction', 'bug-fixed');
      await expect(page.locator('.doge-thought:visible')).toHaveAttribute('data-count', String(count));
      await expect(page.locator('.doge-thought:visible')).toContainText(`1 bug fixed ${count} new bug${count === 1 ? '' : 's'}`);
    }
  });
}

for (const module of ['roaming_bugs', 'bug_sprite', 'bug_hunt', 'toxic_bugs']) {
  test(`rapid clicks in an old tab recover a missing ${module} script together`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    const { imports } = JSON.parse(await page.locator('script[type="importmap"]').textContent());
    const original = new URL(imports[module], page.url());
    const updated = new URL(`${module}-updated.js`, original).pathname;
    let refreshes = 0;
    await page.route(`**/${module}-*.js*`, route => {
      if (new URL(route.request().url()).pathname === updated) return route.continue({ url: original.href });
      return route.fulfill({ status: 404, body: 'Not found' });
    });
    await page.route('**/importmap.json', route => {
      refreshes++;
      return route.fulfill({ json: { imports: { ...imports, [module]: updated } } });
    });

    const emoji = page.getByRole('button', { name: 'Let a bug escape' });
    await emoji.evaluate(button => { for (let i = 0; i < 3; i++) button.click(); });
    await expect(page.locator('.escaped-bug')).toHaveCount(3);
    await emoji.click();
    await expect(page.locator('.escaped-bug')).toHaveCount(4);
    expect(refreshes).toBe(1);
    expect(errors).toEqual([]);
  });

  test(`a later click can retry after both attempts to load ${module} fail`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(`**/${module}-*.js*`, route => route.abort());
    await page.goto('/');
    const emoji = page.getByRole('button', { name: 'Let a bug escape' });
    await emoji.click();
    await expect(page.locator('.doge-thought:visible')).toContainText('Try again!');
    await expect(page.locator('.escaped-bug')).toHaveCount(0);

    await page.unroute(`**/${module}-*.js*`);
    await emoji.click();
    await expect(page.locator('.escaped-bug .bug-sprite')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

}

test('rapid emoji clicks release every bug without replacing or extending the bubble', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  const emoji = page.getByRole('button', { name: 'Let a bug escape' });
  const thought = page.locator('.landing-doge .doge-thought');
  await emoji.click();
  await expect(thought).toBeVisible();
  const first = await thought.innerText();
  await expect(thought).toHaveAttribute('data-reaction', 'bug-released');
  await page.clock.fastForward(1600);
  await emoji.evaluate(button => { for (let i = 0; i < 5; i++) button.click(); });
  await expect(page.locator('.escaped-bug')).toHaveCount(6);
  await expect(thought).toHaveText(first);
  await page.clock.fastForward(1300);
  expect(await thought.isHidden()).toBe(true);
  await emoji.click();
  await expect(thought).toBeVisible();
  await expect(thought).not.toHaveText(first);
});

test('emoji clicks respect a bubble held open by hover after its timer expires', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  const emoji = page.getByRole('button', { name: 'Let a bug escape' });
  const thought = page.locator('.landing-doge .doge-thought');
  await emoji.click();
  await expect(thought).toBeVisible();
  const first = await thought.innerText();
  await page.locator('.landing-profile-image').hover();
  await page.clock.fastForward(3000);
  await emoji.evaluate(button => button.click());
  await expect(page.locator('.escaped-bug')).toHaveCount(2);
  await expect(thought).toHaveText(first);
  await page.mouse.move(0, 0);
  await expect(thought).toBeHidden();
  await expect(thought).not.toHaveText(first);
  await expect(thought.locator('.doge-cookie')).not.toHaveAttribute('hidden');
});

test('a fix always gets a fresh reply, even after another identical split', async ({ page }) => {
  await page.goto('/');
  const emoji = page.getByRole('button', { name: 'Let a bug escape' });
  const bugs = page.getByRole('button', { name: 'Catch escaped bug' });
  const thought = page.locator('.landing-doge .doge-thought');
  await emoji.click();
  await bugs.last().press('Enter');
  await fixBugWithRandom(page, 0.25, 0);
  await expect(thought).toHaveAttribute('data-reaction', 'bug-fixed');
  await expect(thought).toHaveAttribute('data-count', '2');
  const first = await thought.innerText();
  await emoji.click();
  await expect(bugs).toHaveCount(3);
  await expect(thought).toHaveText(first);
  await bugs.last().press('Enter');
  await fixBugWithRandom(page, 0.25, 0);
  await expect(thought).toHaveAttribute('data-reaction', 'bug-fixed');
  await expect(thought).toHaveAttribute('data-count', '2');
  await expect(thought).not.toHaveText(first);
});

test('fixing a bug preserves other bugs and Doge can eat one with reduced motion', async ({ page }) => {
  await page.goto('/');
  const bug = page.getByRole('button', { name: 'Catch escaped bug' });
  await page.getByRole('button', { name: 'Let a bug escape' }).click();
  await bug.click();
  const report = page.locator('.bug-report');
  await fixBugWithRandom(page, 0.3125);
  await expect(bug).toHaveCount(2);
  const survivor = await bug.last().elementHandle();
  await bug.first().press('Enter');
  await fixBugWithRandom(page, 0);
  await expect(bug).toHaveCount(1);
  expect(await survivor.evaluate(element => element.isConnected)).toBe(true);
  const thought = page.locator('.landing-doge .doge-thought');
  const fixReply = await thought.innerText();
  await bug.first().press('Enter');
  await report.getByText('Feed Doge').click();
  await expect(bug).toHaveCount(0);
  await expect(thought).not.toHaveText(fixReply);
  await expect(thought).toBeVisible();
  await expect(page.locator('.doge-thought:visible')).toHaveAttribute('data-reaction', 'bug-fed');
  await expect(page.locator('.doge-thought .doge-cookie')).toBeHidden();
  await expect(page.locator('.doge-bite')).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume bugs' }).click();
  await expect(page.getByRole('button', { name: 'Pause bugs' })).toBeVisible();
  await page.getByRole('button', { name: 'Pause bugs' }).click();
  await expect(bug).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Resume bugs' })).toBeVisible();
});

test('Doge has a different punchline after each of two consecutive snacks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const emoji = page.getByRole('button', { name: 'Let a bug escape' });
  const bugs = page.getByRole('button', { name: 'Catch escaped bug' });
  await emoji.click();
  await emoji.click();
  await expect(bugs).toHaveCount(2);
  // The same random roll should still produce two different replies.
  await page.evaluate(() => { Math.random = () => 0; });
  let previous;
  for (let snack = 0; snack < 2; snack++) {
    await bugs.first().press('Enter');
    await page.getByRole('button', { name: 'Feed Doge', exact: true }).click();
    await expect(page.locator('.doge-snack .bug-sprite')).toBeAttached();
    const thought = page.locator('.doge-thought:visible');
    await expect(thought).toHaveAttribute('data-reaction', 'bug-fed');
    if (previous) await expect(thought).not.toHaveText(previous);
    previous = await thought.innerText();
  }
  await expect(bugs).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`${width}px fixing and feeding replace Doge’s previous reply immediately`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/');
    // Keep the snack in midair so the reply cannot depend on animationend.
    await page.addStyleTag({ content: '.doge-snack { animation-play-state: paused !important; }' });
    const release = page.getByRole('button', { name: 'Let a bug escape' });
    const thought = page.locator('.doge-thought:visible');
    await release.click();
    await expect(thought).toHaveAttribute('data-reaction', 'bug-released');
    await page.locator('.escaped-bug').press('Enter');
    await fixBugWithRandom(page, 0);
    await expect(thought).toHaveAttribute('data-reaction', 'bug-fixed');
    await expect(thought).toContainText('1 bug fixed 0 new bugs');

    const fixReply = await thought.innerText();
    await release.click();
    await expect(thought).toHaveAttribute('data-reaction', 'bug-fixed');
    await expect(thought).toHaveText(fixReply);
    await page.locator('.escaped-bug').press('Enter');
    await page.getByRole('button', { name: 'Feed Doge' }).click();
    await expect(page.locator('.doge-snack')).toBeAttached();
    await expect(thought).toHaveAttribute('data-reaction', 'bug-fed');
    await expect(thought).not.toHaveText(fixReply);
  });
}

test('a superseded snack animation cannot overwrite Doge’s latest reply', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.addStyleTag({ content: '.doge-snack { animation-play-state: paused !important; }' });
  await page.getByRole('button', { name: 'Cookie settings' }).click();
  await page.getByRole('button', { name: 'Accept crumbs' }).click();
  const snack = await page.locator('.doge-snack').elementHandle();
  await page.getByRole('button', { name: 'Let a bug escape' }).click();
  await page.locator('.escaped-bug').press('Enter');
  await fixBugWithRandom(page, 0);
  await snack.evaluate(node => node.dispatchEvent(new AnimationEvent('animationend', {
    animationName: 'doge-drop', bubbles: true
  })));
  await expect(page.locator('.doge-thought:visible')).toHaveAttribute('data-reaction', 'bug-fixed');
  await expect(page.locator('.doge-thought:visible')).toContainText('1 bug fixed 0 new bugs');
});

test('dismissing a report frees the beetle and fixing it splits it in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Let a bug escape' }).click();
  const bug = page.getByRole('button', { name: 'Catch escaped bug' });
  const report = page.locator('.bug-report');
  await bug.press('Enter');
  await expect(report).toBeVisible();
  const verdict = await report.locator('h2').innerText();
  await page.mouse.click(10, 10);
  await expect(bug).toHaveCount(1);
  await bug.press('Enter');
  await expect(report).toHaveAccessibleName(verdict);
  await page.keyboard.press('Escape');
  await expect(bug).toHaveCount(1);
  await bug.press('Enter');
  await expect(report).toHaveAccessibleName(verdict);

  // Measure on close, before the next animation frame can move any beetle.
  const offsets = await report.evaluate(async dialog => {
    const originalRandom = Math.random;
    Math.random = () => 1 - Number.EPSILON;
    try {
      const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
      dialog.querySelector('[value="fix"]').click();
      await closed;
      const puff = document.querySelector('.bug-puff').getBoundingClientRect();
      return Array.from(document.querySelectorAll('.escaped-bug'), beetle => {
        const box = beetle.getBoundingClientRect();
        return Math.hypot(box.x + box.width / 2 - puff.x - puff.width / 2,
                          box.y + box.height / 2 - puff.y - puff.height / 2);
      });
    } finally {
      Math.random = originalRandom;
    }
  });
  expect(offsets).toHaveLength(7);
  expect(Math.max(...offsets)).toBeLessThan(2);
});

test('Doge varies his replies to repeated copies and leaves the article again', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    Math.random = () => 0;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
  });
  await page.goto('/blog/java-strings');
  const cameo = page.locator('.doge-cameo');
  await expect(cameo).toHaveCount(0);
  let previous;
  for (let copy = 0; copy < 2; copy++) {
    await page.locator('.copy-btn').first().click();
    const thought = cameo.locator('.doge-thought');
    await expect(thought).toHaveAttribute('data-reaction', 'code-copied');
    if (previous) await expect(thought).not.toHaveText(previous);
    previous = await thought.innerText();
  }
  await expect(cameo).toHaveCount(0);
});

test('Doge reacts to CVEs, repeated clicks and missing pages', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 1 - Number.EPSILON; });
  const thought = page.locator('.doge-cameo .doge-thought');
  await page.goto('/about');
  await page.locator('#cves > summary').click();
  await expect(thought).toHaveAttribute('data-reaction', 'cve-opened');
  await page.locator('h1').first().click({ clickCount: 5 });
  await expect(thought).toHaveAttribute('data-reaction', 'rapid-clicks');
  await page.goto('/definitely-missing');
  await expect(thought).toHaveAttribute('data-reaction', 'missing-page');
});

test('Doge’s thought floats above the portrait without moving the card or its links', async ({ page }) => {
  await page.goto('/');
  const portrait = page.locator('.landing-profile-link');
  const thought = page.locator('.landing-doge .doge-thought');
  const layout = () => page.locator('.landing-profile-panel, .landing-profile-link, .landing-affiliation-link')
    .evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
  await expect(thought).toBeHidden();
  const before = await layout();
  await portrait.hover();
  await expect(thought).toBeVisible();
  const greeting = await thought.innerText();
  await expect(thought).toHaveAttribute('data-reaction', 'welcome');
  expect(await layout()).toEqual(before);
  await thought.hover();
  await expect(thought).toBeVisible();
  await expect(thought).toHaveText(greeting);
  await page.mouse.move(0, 0);
  await expect(thought).toBeHidden();
  await portrait.focus();
  await page.keyboard.press('Tab');
  await expect(thought).toBeFocused();
  // The next visit gets a fresh greeting; the fading cloud keeps its old text.
  await expect(thought).not.toHaveText(greeting);
  await expect(thought.locator('.doge-cookie')).toBeVisible();
});

for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`Doge replaces his sleep bubble with one wake-up joke per nap (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.clock.install();
    await page.goto('/');
    const thought = page.locator('.landing-doge .doge-thought');
    const text = thought.locator('span');
    await expect(thought).toBeHidden();
    await page.clock.fastForward(60000);
    await expect(text).toHaveText(/^Zzz…/);
    const dream = await text.innerText();
    await expect(thought).toBeVisible();
    await expect(thought).toHaveCSS('opacity', '1');
    await expect(thought.locator('.doge-cookie')).toBeHidden();
    await page.clock.fastForward(10000);
    await expect(thought).toBeVisible();
    await expect(thought).toHaveText(dream);

    await page.mouse.move(10, 10);
    await expect(thought).toBeVisible();
    const reply = await thought.innerText();
    await expect(thought).toHaveAttribute('data-reaction', 'doge-woke');
    await expect(thought.locator('.doge-cookie')).toBeHidden();
    await page.clock.fastForward(1500);
    await page.mouse.move(20, 20);
    await expect(thought).toHaveText(reply);
    await page.clock.fastForward(1500);
    await expect(thought).toBeHidden();

    await page.clock.fastForward(60000);
    await expect(text).toHaveText(/^Zzz…/);
    await expect(thought).not.toHaveText(dream);
    await page.keyboard.press('Shift');
    await expect(thought).toBeVisible();
    await expect(text).not.toHaveText(/^Zzz…/);
    await expect(thought).not.toHaveText(reply);
    await page.clock.fastForward(3000);
    await expect(thought).toBeHidden();
    await page.locator('.landing-profile-image').hover();
    await expect(thought).toHaveAttribute('data-reaction', 'welcome');
    await expect(thought.locator('.doge-cookie')).toBeVisible();
  });
}

test('accepting crumbs feeds the homepage portrait without setting cookies', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const thought = page.locator('.doge-thought');
  await page.locator('.landing-profile-image').hover();
  await expect(thought).toHaveCSS('rotate', 'none');
  await expect(thought.locator('.doge-cloud')).toBeVisible();
  await expect(thought.locator('.doge-cookie')).toBeVisible();
  await thought.click();
  const dialog = await page.locator('.cookie-banner').boundingBox();
  const viewport = page.viewportSize();
  expect(Math.abs(dialog.x + dialog.width / 2 - viewport.width / 2)).toBeLessThan(1);
  expect(Math.abs(dialog.y + dialog.height / 2 - viewport.height / 2)).toBeLessThan(1);
  await page.evaluate(() => { Math.random = () => 1 - Number.EPSILON; });
  await page.getByText('Accept crumbs').click();
  await expect(page.locator('.landing-doge .doge-snack .doge-cookie')).toBeAttached();
  await expect(thought).toHaveAttribute('data-reaction', 'cookie-accepted');
  await expect(thought).toBeVisible();
  await expect(thought).toHaveCSS('opacity', '1');
  await expect(thought.locator('.doge-cookie')).toBeHidden();
  await expect(thought).toBeHidden();
  expect(await page.context().cookies()).toEqual([]);
  await expect(page.locator('.landing-profile-link')).toHaveAttribute('href', /^https:\/\/discord\.com\//);
});

test('rejecting the cookie shows a temporary reply away from the portrait', async ({ page }) => {
  await page.goto('/');
  const thought = page.locator('.landing-doge .doge-thought');
  await page.locator('.landing-profile-image').hover();
  await thought.click();
  await page.evaluate(() => { Math.random = () => 0; });
  await page.getByText('Reject dietary advice').click();
  await expect(thought).toHaveAttribute('data-reaction', 'cookie-declined');
  await expect(thought).toBeVisible();
  await expect(thought.locator('.doge-cookie')).toBeHidden();
  await expect(thought).toBeHidden();
  await page.locator('.landing-profile-image').hover();
  await expect(thought).toHaveAttribute('data-reaction', 'welcome');
  await expect(thought).toBeVisible();
  await expect(thought.locator('.doge-cookie')).toBeVisible();
});

test('bugs are paused by default and resume immediately', async ({ page }) => {
  await page.goto('/about');
  const resume = page.getByRole('button', { name: 'Resume bugs' });
  await expect(resume).toBeVisible();
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await resume.click();
  await expect(page.locator('.escaped-bug')).toHaveCount(1);
  await page.getByRole('button', { name: 'Pause bugs' }).click();
  await expect(page.locator('.escaped-bug')).toHaveCount(0);
  await page.reload();
  await expect(resume).toBeVisible();
});

for (const escape of [false, true]) {
  test(`the swarm leaves only the background after ${escape ? 'Escape' : 'finishing the animation'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.locator('#search-taskbar-button').click();
    await page.locator('#site-search-palette-query').fill('release the bugs');
    const swarm = page.locator('.bug-swarm');
    await expect(swarm.locator('.swarm-arena')).toBeVisible();
    await expect(swarm.locator('button')).toHaveCount(0);
    if (escape) await page.keyboard.press('Escape');
    await expect(swarm.locator('.doge-thought')).toContainText(/reload/i);
    await expect(swarm).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(swarm.locator('.doge-cameo')).toHaveCount(0);
    await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
    await expect(page.locator('.landing-hero-copy h1')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(swarm).toBeVisible();
    await expect(page.locator('.landing-profile-panel')).toBeHidden();
  });
}

for (const reload of [false, true]) {
  test(`the whole swarm gathers around the stationary mouse ${reload ? 'after reload' : 'on the search button'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const opener = page.locator('#search-taskbar-button');
    let point;
    if (reload) {
      point = { x: 160, y: 180 };
      await page.mouse.move(point.x, point.y);
      await page.reload();
      await page.keyboard.press('Control+k');
    } else {
      const box = await opener.boundingBox();
      point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await opener.click();
    }
    await page.locator('#site-search-palette-query').fill('bugs');
    await page.keyboard.press('Enter');
    await page.waitForFunction(({ x, y }) => {
      const bugs = [...document.querySelectorAll('.swarm-arena > span')];
      return bugs.length > 0 && bugs.every(bug => {
        const box = bug.getBoundingClientRect();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        return cy > 0 && Math.hypot(cx - x, cy - y) < 115;
      });
    }, point, { timeout: 5000 });
  });
}

test('search stays usable until the swarm is released and reloading repairs the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/blog');
  const opener = page.locator('#search-taskbar-button');
  await opener.click();
  const input = page.locator('#site-search-palette-query');
  await input.fill('bug');
  await expect(page.getByText('Release the swarm')).toBeVisible();
  await input.fill('bug bounty');
  await expect(page.getByText('Release the swarm')).toBeHidden();
  await expect(page.locator('.site-search-results a').first()).toBeVisible({ timeout: 15000 });
  await input.fill('bugs');
  await input.press('Enter');
  await expect(page.locator('.bug-swarm .doge-cameo')).toBeVisible();
  await expect(opener).toBeHidden();
  await page.reload();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await opener.click();
  await expect(input).toBeFocused();
});
