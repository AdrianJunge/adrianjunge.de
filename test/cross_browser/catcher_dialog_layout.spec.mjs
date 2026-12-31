import { test, expect } from '@playwright/test';

for (const viewport of [
  { width: 844, height: 390, scale: 1 },
  { width: 320, height: 568, scale: 1 },
  { width: 320, height: 568, scale: 2 },
]) {
  for (const kind of ['bug-report', 'cookie-banner', 'site-search-dialog']) {
    const placement = kind === 'bug-report' ? 'keeps the patrol outside' : 'reserves space for the patrol';
    test(`${kind} ${placement} at ${viewport.width}px and ${viewport.scale * 100}% text`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/');
      await page.evaluate(scale => {
        document.documentElement.style.fontSize = `${scale * 100}%`;
      }, viewport.scale);
      await page.getByRole('button', { name: 'Let a bug escape' }).click();
      const patrolBefore = await page.locator('.bug-hunt-stats').boundingBox();
      if (kind === 'bug-report') {
        await page.getByRole('button', { name: 'Catch escaped bug' }).press('Enter');
      } else if (kind === 'cookie-banner') {
        await page.getByRole('button', { name: 'Cookie settings' }).click();
      } else await page.keyboard.press('Control+k');
      const dialog = page.locator(`.${kind}`);
      const stats = page.locator('.bug-hunt-stats');
      await expect(stats).toBeVisible();
      if (kind === 'bug-report') {
        await expect(dialog.locator('.bug-hunt-stats')).toHaveCount(0);
        await expect(page.locator('body > .bug-hunt-stats')).toHaveCount(1);
        expect(await stats.boundingBox()).toEqual(patrolBefore);
      } else await expect(dialog.locator('.bug-hunt-stats')).toHaveCount(1);
      // Enlarged-text dialogs may scroll. Cookie/search counters reserve their
      // own space; a caught bug's counters remain in the background page.
      await dialog.evaluate(node => { node.scrollTop = 0; });
      const layout = await dialog.evaluate(node => {
        const stats = document.querySelector('.bug-hunt-stats');
        const figure = node.querySelector('.bug-specimen, .doge-cookie, .site-search-dialog-heading');
        const box = node.getBoundingClientRect();
        return {
          dialog: box.toJSON(), counter: stats.getBoundingClientRect().toJSON(),
          figure: figure.getBoundingClientRect().toJSON(),
          dialogOverflow: node.scrollWidth - node.clientWidth,
          counterOverflow: stats.scrollWidth - stats.clientWidth,
        };
      });
      if (kind !== 'bug-report') {
        expect(layout.counter.bottom).toBeLessThanOrEqual(layout.figure.top);
        expect(layout.counter.left).toBeGreaterThanOrEqual(layout.dialog.left);
        expect(layout.counter.right).toBeLessThanOrEqual(layout.dialog.right);
      }
      expect(layout.dialogOverflow).toBeLessThanOrEqual(1);
      expect(layout.counterOverflow).toBeLessThanOrEqual(1);
      const action = kind === 'site-search-dialog' ? dialog.locator('input[type="search"]') : dialog.locator('form button').first();
      // Measuring the top scrolls the autofocus control away; a new focus
      // entry must still bring it into view through the dialog's own scroll.
      await action.blur();
      await action.focus();
      const bounds = await action.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    });
  }
}
