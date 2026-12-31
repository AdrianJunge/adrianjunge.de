import { test, expect } from '@playwright/test';

async function openSearch(page) {
  await page.keyboard.press('Control+k');
  await expect(page.locator('[data-site-search-dialog]')).toBeVisible();
}

for (const module of ['bug_swarm', 'bug_sprite']) {
  test(`the swarm recovers an outdated ${module} URL without a second release`, async ({ page }) => {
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
    await openSearch(page);
    await page.locator('[data-site-search-query]').fill('bugs');
    await page.locator('[data-site-search-query]').evaluate(input => {
      for (let i = 0; i < 3; i++) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await expect(page.locator('.bug-swarm')).toHaveCount(1);
    await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
    await expect(page.locator('[data-site-search-dialog]')).toBeHidden();
    expect(refreshes).toBe(1);
    expect(errors).toEqual([]);
  });

  test(`a failed ${module} load keeps search usable and the swarm can be retried`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(`**/${module}-*.js*`, route => route.abort());
    await page.goto('/');
    await openSearch(page);
    const query = page.locator('[data-site-search-query]');
    const invite = page.locator('.swarm-invite');
    await query.fill('release the bugs');
    await expect(invite).toContainText('The bugs got away');
    await expect(invite).toBeEnabled();
    await expect(page.locator('[data-site-search-dialog]')).toBeVisible();
    await expect(page.locator('.bug-swarm')).toHaveCount(0);
    expect(errors).toEqual([]);

    await page.unroute(`**/${module}-*.js*`);
    await query.press('Enter');
    await expect(page.locator('body')).toHaveClass(/swarm-destroyed/);
    expect(errors).toEqual([]);
  });
}

for (const cancel of ['close', 'query', 'clear', 'hide']) {
  test(`${cancel} cancels a gathering swarm before its script finishes loading`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let unblock;
    let requested = false;
    const held = new Promise(resolve => { unblock = resolve; });
    await page.route('**/bug_swarm-*.js*', async route => {
      requested = true;
      await held;
      await route.continue();
    });
    try {
      await page.goto('/');
      await openSearch(page);
      const query = page.locator('[data-site-search-query]');
      const invite = page.locator('.swarm-invite');
      await query.fill('release the bugs');
      await expect.poll(() => requested).toBe(true);
      await expect(invite).toBeDisabled();
      await expect(invite).toContainText('Gathering bugs');
      if (cancel === 'close') await page.keyboard.press('Escape');
      if (cancel === 'query') await query.fill('bug bounty');
      if (cancel === 'clear') await page.locator('[data-site-search-clear]').click();
      if (cancel === 'hide') await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      unblock();
      // Wait for the actual module, then let its awaiting launch callback settle.
      await page.evaluate(async () => {
        await import('bug_swarm');
        await new Promise(resolve => requestAnimationFrame(resolve));
      });
      if (cancel === 'hide') await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(page.locator('.bug-swarm')).toHaveCount(0);
      await expect(page.locator('body')).not.toHaveClass(/swarm-destroyed/);
      await expect(invite).toBeEnabled();
      if (cancel === 'close') await openSearch(page);
      await query.fill('bug bounty');
      await expect(query).toBeEditable();
      expect(errors).toEqual([]);
    } finally {
      unblock();
    }
  });
}

for (const cancel of ['hide', 'pagehide', 'pause']) {
  test(`${cancel} cancels bugs requested before their scripts finish loading`, async ({ page }) => {
    let unblock;
    let requested = false;
    const held = new Promise(resolve => { unblock = resolve; });
    await page.route('**/roaming_bugs-*.js*', async route => {
      requested = true;
      await held;
      await route.continue();
    });
    try {
      await page.goto('/');
      await page.getByRole('button', { name: 'Let a bug escape' }).click();
      await expect.poll(() => requested).toBe(true);
      if (cancel === 'hide') await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      if (cancel === 'pagehide') await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      if (cancel === 'pause') {
        await page.getByRole('button', { name: 'Resume bugs' }).click();
        await page.getByRole('button', { name: 'Pause bugs' }).click();
      }
      unblock();
      await page.evaluate(async () => {
        await import('roaming_bugs');
        await new Promise(resolve => requestAnimationFrame(resolve));
      });
      await expect(page.locator('.escaped-bug')).toHaveCount(0);
      await expect(page.locator('.bug-hunt-stats')).toBeHidden();
      if (cancel === 'hide') await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      if (cancel === 'pagehide') await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await expect(page.locator('.escaped-bug')).toHaveCount(0);
      // The cancellation does not disable a new, explicit release.
      await page.getByRole('button', { name: 'Let a bug escape' }).click();
      await expect(page.locator('.escaped-bug')).toHaveCount(1);
    } finally {
      unblock();
    }
  });
}
