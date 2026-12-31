import { test, expect } from '@playwright/test';

// Exercise the reusable UI without a roaming bug's random lifetime or stamina.
async function fixture(page) {
  const response = await page.request.get('/');
  const html = await response.text();
  const map = JSON.parse(html.match(/<script type="importmap"[^>]*>([\s\S]*?)<\/script>/)[1]);
  const styles = [...html.matchAll(/<link\b[^>]*>/g)].map(match => match[0]).filter(link => /rel="stylesheet"/.test(link)).join('');
  expect(map.imports.bug_hunt).toBeTruthy();
  await page.route('**/__bug-hunt-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">${styles}</head><body><button id="control" style="position:fixed;left:300px;top:350px;width:160px;height:50px">Page control</button><dialog id="modal"><button id="modal-control">Dialog control</button></dialog><script type="module">import { createBugHunt } from ${JSON.stringify(map.imports.bug_hunt)}; window.huntURL = ${JSON.stringify(map.imports.bug_hunt)}; window.escapes = 0; window.clicks = 0; window.hunt = createBugHunt(); document.querySelectorAll('button').forEach(button => button.addEventListener('click', () => clicks++));</script></body></html>`,
  }));
  await page.goto('/__bug-hunt-fixture');
  await page.waitForFunction(() => window.hunt);
  await page.mouse.move(100, 100);
}

test('the patrol tally follows bug presence and survives reload without cookies', async ({ page }) => {
  await fixture(page);
  const cookies = await page.context().cookies();
  await page.evaluate(() => { hunt.presence(2); hunt.fixed(); hunt.fixed(); hunt.fed(); });
  await expect(page.locator('.bug-hunt-stats')).toBeVisible();
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('2');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('1');
  await page.getByRole('button', { name: 'Page control' }).click();
  expect(await page.evaluate(() => clicks)).toBe(1);
  await page.reload();
  await page.waitForFunction(() => window.hunt);
  await page.mouse.move(100, 100);
  await page.evaluate(() => hunt.presence(1));
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('2');
  await expect(page.locator('[data-bugs-fed]')).toHaveText('1');
  await page.evaluate(() => hunt.presence(0));
  await expect(page.locator('.bug-hunt-stats')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active/);
  expect(await page.context().cookies()).toEqual(cookies);
});

test('a new bug interrupts the departing tally without resetting its totals', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  await page.clock.install();
  await page.evaluate(() => { hunt.presence(1); hunt.fixed(); hunt.presence(0); });
  await expect(page.locator('.bug-hunt-stats')).toHaveClass(/is-leaving/);
  await page.clock.runFor(100);
  await page.evaluate(() => hunt.presence(2));
  await page.clock.runFor(300);
  await expect(page.locator('.bug-hunt-stats')).toBeVisible();
  await expect(page.locator('.bug-hunt-stats')).not.toHaveClass(/is-leaving/);
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('1');
  await page.evaluate(() => hunt.presence(0));
  await page.clock.runFor(250);
  await expect(page.locator('.bug-hunt-stats')).toBeHidden();
});

test('the catcher and its pinch effect work inside a native dialog without intercepting its controls', async ({ page }) => {
  await fixture(page);
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2025-01-01T01:00:00Z'));
  await page.evaluate(() => { hunt.presence(1); document.querySelector('#modal').showModal(); });
  const button = page.getByRole('button', { name: 'Dialog control' });
  expect(await button.evaluate(node => getComputedStyle(node).cursor)).toContain('data:image/svg+xml');
  await button.evaluate(node => node.addEventListener('pointerdown', event => {
    window.__modalPinchPoint = { x: event.clientX, y: event.clientY };
  }, { once: true }));
  // Browsers round fractional click positions differently. Match the actual
  // event, including clicks away from the button's geometric centre.
  await button.click({ position: { x: 8.25, y: 8.75 } });
  expect(await button.evaluate(node => getComputedStyle(node).cursor)).toBe('none');
  await expect(page.locator('#modal .bug-hunt-stats')).toBeVisible();
  await expect(page.locator('#modal .bug-net-swing')).toHaveCount(1);
  const swing = await page.locator('.bug-net-swing').boundingBox();
  const point = await page.evaluate(() => window.__modalPinchPoint);
  expect(swing.x + 17).toBeCloseTo(point.x, 1);
  expect(swing.y + 17).toBeCloseTo(point.y, 1);
  expect(await page.evaluate(() => clicks)).toBe(1);
  await page.clock.runFor(430);
  await expect(page.locator('.bug-net-swing')).toHaveCount(0);
  expect(await button.evaluate(node => getComputedStyle(node).cursor)).toContain('data:image/svg+xml');
  await page.evaluate(() => document.querySelector('#modal').close());
  await expect(page.locator('body > .bug-hunt-stats')).toBeVisible();
});

test('a catching pinch follows a newly opened report and returns to the page when it closes', async ({ page }) => {
  await fixture(page);
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  await page.evaluate(() => {
    hunt.presence(1);
    document.querySelector('#control').addEventListener('click', () => document.querySelector('#modal').showModal());
  });
  await page.getByRole('button', { name: 'Page control' }).click();
  const swing = page.locator('.bug-net-swing');
  await expect(page.locator('#modal .bug-net-swing')).toHaveCount(1);
  await expect(swing).toBeVisible();
  const originalPoint = await swing.evaluate(node => node.style.translate);
  await page.clock.runFor(100);
  await page.evaluate(() => document.querySelector('#modal').close());
  await expect(page.locator('body > .bug-net-swing')).toHaveCount(1);
  await expect(swing).toBeVisible();
  expect(await swing.evaluate(node => node.style.translate)).toBe(originalPoint);
  expect(await swing.evaluate(node => getComputedStyle(node).pointerEvents)).toBe('none');
  await page.clock.runFor(321);
  await expect(swing).toHaveCount(0);
});

test('touch input does not acquire a catcher or perform a pinch', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => {
    hunt.presence(1);
    document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'touch', clientX: 100, clientY: 100 }));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', button: 0, isPrimary: true }));
  });
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active/);
  await expect(page.locator('.bug-net-swing')).toHaveCount(0);
  await page.mouse.move(400, 400);
  await expect(page.locator('html')).toHaveClass(/bug-net-active/);
});

test('touch and unknown pointer seeds cannot start a capture before a mouse is observed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  const outcomes = await page.evaluate(async () => {
    const { createBugHunt } = await import(huntURL);
    return ['touch', undefined].map(type => {
      const local = createBugHunt({ pointer: type ? { x: 100, y: 100, type } : undefined });
      local.presence(1);
      const result = local.startCarry();
      local.clear();
      return result;
    });
  });
  expect(outcomes).toEqual([false, false]);
});

test('a hidden tab releases capture and restores the existing patrol when shown again', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  await page.evaluate(() => {
    hunt.presence(1);
    hunt.fixed();
    hunt.startCarry({ onEscape: () => escapes++ });
    window.testHidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => testHidden });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(() => hunt.carrying)).toBe(false);
  expect(await page.evaluate(() => escapes)).toBe(1);
  await expect(page.locator('.bug-hunt-stats')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active|bug-net-captured/);
  await page.evaluate(() => { testHidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.locator('.bug-hunt-stats')).toBeVisible();
  await expect(page.locator('[data-bugs-fixed]')).toHaveText('1');
  await expect(page.locator('html')).toHaveClass(/bug-net-active/);
});

test('leaving the viewport or blurring cannot recapture a stale mouse position', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  for (const boundary of ['pointerleave', 'blur']) {
    await page.mouse.move(150, 150);
    expect(await page.evaluate(() => {
      hunt.presence(1);
      return hunt.startCarry();
    })).toBe(true);
    await page.evaluate(boundary => {
      if (boundary === 'blur') window.dispatchEvent(new Event('blur'));
      else document.documentElement.dispatchEvent(new PointerEvent('pointerleave'));
    }, boundary);
    expect(await page.evaluate(() => hunt.carrying)).toBe(false);
    expect(await page.evaluate(() => hunt.startCarry())).toBe(false);
    await expect(page.locator('html')).not.toHaveClass(/bug-net-active|bug-net-captured/);
    await page.mouse.move(200, 200);
    await expect(page.locator('html')).toHaveClass(/bug-net-active/);
    expect(await page.evaluate(() => hunt.startCarry())).toBe(true);
    await page.evaluate(() => hunt.clear());
  }
});

test('an unfocused browser page refuses capture until focus returns', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  const outcomes = await page.evaluate(() => {
    hunt.presence(1);
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    const unfocused = hunt.startCarry();
    delete document.hasFocus;
    const focused = hunt.startCarry();
    hunt.clear();
    return { unfocused, focused };
  });
  expect(outcomes).toEqual({ unfocused: false, focused: true });
});

test('three clicks free the stolen catcher and never activate the page underneath', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  await page.clock.install();
  await page.mouse.move(380, 375);
  expect(await page.evaluate(() => { hunt.presence(1); return hunt.startCarry({ point: { x: 380, y: 375 }, onEscape: () => { escapes++; hunt.endCarry(); } }); })).toBe(true);
  await page.evaluate(() => hunt.moveCarry({ x: 600, y: 500 }));
  await expect(page.locator('.bug-net-carried')).toHaveCSS('translate', '583px 483px');
  await expect(page.locator('html')).toHaveClass(/bug-net-captured/);
  for (let click = 0; click < 3; click++) await page.mouse.click(380, 375);
  expect(await page.evaluate(() => hunt.carrying)).toBe(false);
  expect(await page.evaluate(() => escapes)).toBe(1);
  expect(await page.evaluate(() => clicks)).toBe(0);
  await page.clock.runFor(200);
  await expect(page.locator('html')).not.toHaveClass(/bug-net-captured/);
  await expect(page.locator('.bug-carry-overlay')).toHaveCount(0);
  await page.getByRole('button', { name: 'Page control' }).click();
  expect(await page.evaluate(() => clicks)).toBe(1);
});

test('a quick mouse zigzag releases the pack and a stalled controller still times out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  await page.clock.install();
  await page.mouse.move(500, 500);
  await page.evaluate(() => { hunt.presence(1); hunt.startCarry({ onEscape: () => escapes++ }); });
  for (const x of [560, 480, 560, 480]) await page.mouse.move(x, 500);
  expect(await page.evaluate(() => hunt.carrying)).toBe(false);
  expect(await page.evaluate(() => escapes)).toBe(1);
  await page.clock.runFor(200);
  await page.evaluate(() => hunt.startCarry({ onEscape: () => escapes++ }));
  await page.clock.runFor(2801);
  expect(await page.evaluate(() => hunt.carrying)).toBe(false);
  expect(await page.evaluate(() => escapes)).toBe(2);
  await page.clock.runFor(200);
  await expect(page.locator('html')).not.toHaveClass(/bug-net-captured/);
});

test('holding the final escape press cannot activate the control beneath it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  await page.clock.install();
  await page.mouse.move(380, 375);
  expect(await page.evaluate(() => {
    hunt.presence(1);
    return hunt.startCarry();
  })).toBe(true);
  await page.mouse.click(380, 375);
  await page.mouse.click(380, 375);
  await page.mouse.down();
  expect(await page.evaluate(() => hunt.carrying)).toBe(false);
  await page.clock.runFor(1000);
  await page.mouse.up();
  expect(await page.evaluate(() => clicks)).toBe(0);
  await page.getByRole('button', { name: 'Page control' }).click();
  expect(await page.evaluate(() => clicks)).toBe(1);
});

test('capture cleanup releases cursor and input on Escape, blur, pointer leave, page hide and clear', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  const releases = [
    () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    () => window.dispatchEvent(new Event('blur')),
    () => window.dispatchEvent(new Event('resize')),
    () => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')),
    () => window.dispatchEvent(new Event('pagehide')),
    () => hunt.clear(),
  ];
  for (const release of releases) {
    await page.evaluate(() => { hunt.presence(1); hunt.startCarry({ onEscape: () => escapes++ }); });
    await page.evaluate(release);
    expect(await page.evaluate(() => hunt.carrying)).toBe(false);
    await expect(page.locator('html')).not.toHaveClass(/bug-net-captured/);
    await expect(page.locator('.bug-carry-overlay')).toHaveCount(0);
    await page.getByRole('button', { name: 'Page control' }).click();
  }
  expect(await page.evaluate(() => escapes)).toBe(releases.length);
  expect(await page.evaluate(() => clicks)).toBe(releases.length);
});

test('motion changes and the swarm immediately clean up capture and the patrol display', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  await page.evaluate(() => { hunt.presence(2); hunt.fixed(); hunt.startCarry({ onEscape: () => escapes++ }); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.bug-carry-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => hunt.startCarry())).toBe(false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => hunt.startCarry({ onEscape: () => escapes++ }))).toBe(true);
  await page.evaluate(() => document.documentElement.classList.add('swarm-active'));
  await expect(page.locator('.bug-carry-overlay')).toHaveCount(0);
  await expect(page.locator('.bug-hunt-stats')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/bug-net-active|bug-net-captured/);
  expect(await page.evaluate(() => escapes)).toBe(2);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('bug-hunt-counts')).fixed)).toBe(1);
});

test('capture leaves browser shortcuts and the context menu alone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page);
  const result = await page.evaluate(() => {
    hunt.presence(1);
    hunt.startCarry();
    return ['F5', 'r', '+', 'l'].map(key => {
      const event = new KeyboardEvent('keydown', { key, ctrlKey: key !== 'F5', bubbles: true, cancelable: true });
      document.dispatchEvent(event);
      return event.defaultPrevented;
    });
  });
  expect(result).toEqual([false, false, false, false]);
  await page.evaluate(() => {
    window.menuPrevented = undefined;
    document.addEventListener('contextmenu', event => { menuPrevented = event.defaultPrevented; });
  });
  await page.mouse.click(600, 500, { button: 'right' });
  expect(await page.evaluate(() => menuPrevented)).toBe(false);
  expect(await page.evaluate(() => hunt.carrying)).toBe(true);
  await page.evaluate(() => hunt.clear());
});
