import { test, expect } from '@playwright/test';

const pages = [
  { path: '/', feature: null },
  { path: '/about', feature: null },
  { path: '/timeline', feature: 'content_filters' },
  { path: '/ctf/umdctf', feature: 'content_filters' },
  { path: '/blog/java-strings', feature: 'blog' },
  { path: '/ctf/umdctf/a-minecraft-movie', feature: 'blog' },
];

for (const { path, feature } of pages) {
  test(`${path} downloads only the page scripts it uses`, async ({ page }) => {
    const requested = new Set();
    page.on('request', request => requested.add(new URL(request.url()).pathname));
    await page.goto(path);
    await expect(page.locator('.sanctuary-links')).toBeVisible();
    // Await the normal entry module, not either optional module: importing an
    // optional module here would hide a missing initialisation in the website.
    await page.evaluate(async () => { await import('application'); });
    const imports = JSON.parse(await page.locator('script[type="importmap"]').textContent()).imports;

    if (feature === 'content_filters') {
      const panel = page.locator('.content-filter-panel[data-filter-scope]');
      await expect(panel).toHaveAttribute('data-initialized', 'true');
      expect(await panel.evaluate(node => node.inert)).toBe(false);
    } else if (feature === 'blog') {
      await expect(page.locator('.article-page')).toHaveAttribute('data-initialized', 'true');
      await expect(page.locator('#toc')).toHaveAttribute('data-toc-enhanced', 'true');
    }

    for (const module of ['blog', 'content_filters']) {
      expect(imports[module], `${module} remains available for later interactions`).toBeTruthy();
      const resource = new URL(imports[module], page.url()).pathname;
      expect(requested.has(resource), `${path}: initial request for ${module}`).toBe(module === feature);
    }

    if (feature === 'content_filters') {
      await page.locator('[data-filter-search]').fill('page-script-loading-no-matches');
      await expect(page.locator('[data-filter-card]:visible')).toHaveCount(0);
    } else if (feature === 'blog') {
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async text => { window.pageScriptCopied = text; } },
        });
      });
      const button = page.locator('.copy-btn').first();
      const source = await button.evaluate(node => node.closest('.code-block').querySelector('code').textContent);
      await button.click();
      await expect(button).toHaveAttribute('data-copy-state', 'success');
      expect(await page.evaluate(() => window.pageScriptCopied)).toBe(source);
    }
  });
}
