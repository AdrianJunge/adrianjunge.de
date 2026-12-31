import { test, expect } from '@playwright/test';

for (const viewport of [{ width: 320, height: 480 }, { width: 390, height: 844 }]) {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    test(`${viewport.width}px hovered and sleeping thoughts fit below navigation with ${reducedMotion}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion });
      await page.clock.install();
      await page.goto('/');
      const portrait = page.locator('.landing-doge');
      const thought = portrait.locator('.doge-thought');
      await expect(thought).toBeEnabled();
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
      await page.mouse.move(1, 1);
      await page.evaluate(() => {
        const face = document.querySelector('.landing-doge').getBoundingClientRect();
        const navigation = document.getElementById('top-taskbar').getBoundingClientRect();
        window.scrollTo({ top: scrollY + face.top - navigation.bottom - 4, behavior: 'instant' });
      });
      await page.clock.runFor(50);
      const layout = () => page.locator('.landing-profile-panel, .landing-affiliation-link')
        .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      const before = await layout();
      const expectClearance = async () => {
        await expect.poll(async () => {
          const bubble = await thought.boundingBox();
          const face = await portrait.boundingBox();
          const navigation = await page.locator('#top-taskbar').boundingBox();
          return bubble && bubble.y >= navigation.y + navigation.height + 4 &&
            bubble.y + bubble.height <= face.y + face.height &&
            bubble.x >= 0 && bubble.x + bubble.width <= viewport.width;
        }).toBe(true);
        expect(await layout()).toEqual(before);
      };

      const face = await portrait.boundingBox();
      await page.mouse.move(face.x + face.width / 2, face.y + face.height - 4);
      await page.clock.runFor(400);
      await expect(thought).toBeVisible();
      await expect(thought).toHaveAttribute('data-reaction', 'welcome');
      await expectClearance();
      await page.mouse.move(1, 1);
      await page.clock.fastForward(60_000);
      await expect(thought).toBeVisible();
      await expect(thought).toHaveAttribute('data-reaction', 'sleep');
      await expectClearance();
    });

    test(`${viewport.width}px Doge replies stay clear of navigation with ${reducedMotion}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion });
      await page.goto('/');
      const homeThought = page.locator('.landing-doge .doge-thought');
      await expect(homeThought).toBeEnabled();
      await page.mouse.move(1, 1);
      await page.evaluate(() => {
        const face = document.querySelector('.landing-doge').getBoundingClientRect();
        const navigation = document.getElementById('top-taskbar').getBoundingClientRect();
        window.scrollTo({ top: scrollY + face.top - navigation.bottom - 4, behavior: 'instant' });
      });
      const image = await page.locator('.landing-doge').boundingBox();
      const navigation = await page.locator('#top-taskbar').boundingBox();
      expect(image.y).toBeGreaterThanOrEqual(navigation.y + navigation.height);
      expect(image.y + image.height).toBeLessThan(viewport.height);
      const layout = () => page.locator('.landing-profile-panel, .landing-affiliation-link')
        .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      const before = await layout();

      await page.evaluate(() => document.dispatchEvent(new CustomEvent('code:copied')));
      const thought = page.locator('.doge-cameo .doge-thought');
      await expect(thought).toHaveAttribute('data-reaction', 'code-copied');
      await expect(thought).toBeVisible();
      await expect(homeThought).toBeHidden();
      await expect.poll(async () => {
        const bounds = await thought.boundingBox();
        return bounds && bounds.y >= navigation.y + navigation.height + 8 &&
          bounds.x >= 0 && bounds.x + bounds.width <= viewport.width;
      }).toBe(true);
      expect(await layout()).toEqual(before);
    });
  }
}
