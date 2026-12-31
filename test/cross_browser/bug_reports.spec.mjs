import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => .5; });
});

const activities = ['walk', 'panic', 'look', 'sleep', 'chill', 'drink', 'eat', 'shower', 'exhausted'];

async function catchAs(page, activity, sample) {
  // Freeze the displayed pose and make the heading choice reproducible.
  await page.getByRole('button', { name: 'Catch escaped bug' }).evaluate(async (button, { activity, sample }) => {
    const { bugSprite } = await import('bug_sprite');
    button.dataset.activity = activity;
    button.replaceChildren(bugSprite(activity));
    const originalRandom = Math.random;
    try {
      Math.random = () => sample;
      button.click();
    } finally {
      Math.random = originalRandom;
    }
  }, { activity, sample });
}

async function dismissReport(page) {
  await page.keyboard.press('Escape');
  await expect(page.locator('.bug-report')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Catch escaped bug' })).toHaveCount(1);
}

test('report context follows the captured pose and stays with the same bug', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Let a bug escape' }).click();
  const report = page.locator('.bug-report');
  const context = report.locator('[data-bug-report-context]');
  const headings = new Map();
  let verdict, reason;

  for (const activity of activities) {
    await catchAs(page, activity, 0);
    await expect(report).toBeVisible();
    await expect(report.locator('.bug-specimen .bug-sprite')).toHaveAttribute('data-pose', activity);
    await expect(context).toHaveText(/\S/);
    await expect(context).not.toHaveText('Bug report');
    const heading = await context.textContent();
    headings.set(activity, heading);
    verdict ??= await report.locator('h2').textContent();
    reason ??= await report.locator('p').textContent();
    await expect(report).toHaveAccessibleName(verdict);
    await expect(report.locator('p')).toHaveText(reason);
    expect(await report.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);

    await dismissReport(page);
    await catchAs(page, activity, .5);
    await expect(context).toHaveText(heading);
    await expect(report).toHaveAccessibleName(verdict);
    await dismissReport(page);
  }
  expect(new Set(headings.values()).size).toBe(activities.length);

  // Returning to an earlier activity must retain that bug's original heading.
  await catchAs(page, 'walk', 1 - Number.EPSILON);
  await expect(context).toHaveText(headings.get('walk'));
  await expect(report).toHaveAccessibleName(verdict);
});

test('fresh bugs offer different headings for every activity', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/');
  const report = page.locator('.bug-report');
  const allHeadings = new Set();

  for (const activity of activities) {
    const headings = new Set();
    for (const sample of [0, .5, 1 - Number.EPSILON]) {
      await page.getByRole('button', { name: 'Let a bug escape' }).click();
      await catchAs(page, activity, sample);
      await expect(report.locator('.bug-specimen .bug-sprite')).toHaveAttribute('data-pose', activity);
      const context = report.locator('[data-bug-report-context]');
      await expect(context).toHaveText(/\S/);
      const heading = await context.textContent();
      headings.add(heading);
      allHeadings.add(heading);
      expect(await report.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);

      await report.getByRole('button', { name: 'Feed Doge' }).click();
      await expect(page.getByRole('button', { name: 'Catch escaped bug' })).toHaveCount(0);
    }
    expect(headings.size).toBe(3);
  }
  expect(allHeadings.size).toBe(activities.length * 3);
});
