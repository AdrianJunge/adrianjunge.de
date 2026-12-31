import { test, expect } from '@playwright/test';

async function fixture(page, reducedMotion = 'no-preference') {
  await page.emulateMedia({ reducedMotion });
  const response = await page.request.get('/');
  const html = await response.text();
  const imports = JSON.parse(html.match(/<script type="importmap"[^>]*>([\s\S]*?)<\/script>/)[1]).imports;
  const styles = [...html.matchAll(/<link\b[^>]*>/g)].map(match => match[0])
    .filter(link => /rel="stylesheet"/.test(link)).join('');
  await page.route('**/__compact-catcher-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">${styles}</head><body><script type="module">import { createBugHunt } from ${JSON.stringify(imports.bug_hunt)}; window.hunt = createBugHunt();</script></body></html>`,
  }));
  await page.goto('/__compact-catcher-fixture');
  await page.waitForFunction(() => window.hunt);
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  await page.mouse.move(100, 100);
  await page.evaluate(() => hunt.presence(1));
}

async function samplePaint(effect, progress) {
  return effect.evaluate((node, progress) => {
    const animations = node.getAnimations({ subtree: true });
    for (const animation of animations) {
      animation.pause();
      const { delay, duration } = animation.effect.getTiming();
      animation.currentTime = delay + Number(duration) * progress;
    }
    const shapes = [...node.querySelectorAll('svg path, svg circle, svg ellipse, svg line, svg polygon, svg polyline, svg rect')]
      .filter(shape => !shape.closest('defs'));
    const boxes = shapes.map(shape => {
      const box = shape.getBoundingClientRect();
      const style = getComputedStyle(shape);
      const matrix = shape.getScreenCTM();
      const scale = matrix ? Math.max(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d)) : 1;
      const stroke = style.stroke === 'none' ? 0 : (parseFloat(style.strokeWidth) || 0) * scale / 2;
      return { left: box.left - stroke, top: box.top - stroke, right: box.right + stroke, bottom: box.bottom + stroke };
    });
    const left = Math.min(...boxes.map(box => box.left));
    const top = Math.min(...boxes.map(box => box.top));
    const right = Math.max(...boxes.map(box => box.right));
    const bottom = Math.max(...boxes.map(box => box.bottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top,
      shapes: shapes.length,
      duration: Math.max(...animations.map(animation => Number(animation.effect.getTiming().duration))),
      host: node.getBoundingClientRect().toJSON() };
  }, progress);
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`catching feedback stays small and beside its target at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await fixture(page);
    for (const point of [
      { x: 18, y: 120 },
      { x: viewport.width - 18, y: 120 },
      { x: viewport.width / 2, y: viewport.height - 18 },
    ]) {
      await page.mouse.click(point.x, point.y);
      const effect = page.locator('.bug-net-swing');
      await expect(effect).toHaveCount(1);
      for (const progress of [0, .2, .4, .6, .8, 1]) {
        const paint = await samplePaint(effect, progress);
        expect(paint.shapes).toBeGreaterThan(0);
        expect(paint.duration).toBeGreaterThan(0);
        expect(paint.duration).toBeLessThanOrEqual(300);
        expect(paint.width).toBeGreaterThan(10);
        expect(paint.height).toBeGreaterThan(10);
        expect(paint.width).toBeLessThanOrEqual(56);
        expect(paint.height).toBeLessThanOrEqual(56);
        expect(paint.left).toBeGreaterThanOrEqual(point.x - 32);
        expect(paint.top).toBeGreaterThanOrEqual(point.y - 32);
        expect(paint.right).toBeLessThanOrEqual(point.x + 40);
        expect(paint.bottom).toBeLessThanOrEqual(point.y + 40);
        expect(paint.host.x + 17).toBeCloseTo(point.x, 0);
        expect(paint.host.y + 17).toBeCloseTo(point.y, 0);
      }
      expect(await effect.evaluate(node => getComputedStyle(node).pointerEvents)).toBe('none');
      await page.clock.runFor(350);
      await expect(effect).toHaveCount(0);
    }
  });
}

test('reduced motion gives compact stationary feedback with no spatial keyframes', async ({ page }) => {
  await fixture(page, 'reduce');
  await page.mouse.click(650, 520);
  const effect = page.locator('.bug-net-swing');
  const animationFrames = await effect.evaluate(node => node.getAnimations({ subtree: true })
    .flatMap(animation => animation.effect.getKeyframes()));
  expect(animationFrames.length).toBeGreaterThan(0);
  expect(animationFrames.every(frame => !frame.transform && !frame.translate && !frame.scale && !frame.rotate)).toBe(true);
  const paint = await samplePaint(effect, .5);
  expect(paint.width).toBeLessThanOrEqual(56);
  expect(paint.height).toBeLessThanOrEqual(56);
  expect(paint.host.x + 17).toBeCloseTo(650, 0);
  expect(paint.host.y + 17).toBeCloseTo(520, 0);
  await page.clock.runFor(250);
  await expect(effect).toHaveCount(0);
});

test('flat tweezer jaws meet at the clicked point, hold briefly and reopen', async ({ page }) => {
  await fixture(page);
  await page.mouse.click(650, 520);
  const effect = page.locator('.bug-net-swing');
  const jaws = () => effect.evaluate(node => [...node.querySelectorAll('.bug-tweezer-jaw')].map(jaw => {
    const box = jaw.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }));
  const gap = points => Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  await samplePaint(effect, 0);
  const open = await jaws();
  expect(open).toHaveLength(2);
  expect(gap(open)).toBeGreaterThan(8);
  await samplePaint(effect, .5);
  const closed = await jaws();
  expect(gap(closed)).toBeLessThan(1);
  for (const point of closed) expect(Math.hypot(point.x - 650, point.y - 520)).toBeLessThan(1);
  await samplePaint(effect, .62);
  expect(gap(await jaws())).toBeLessThan(1);
  await samplePaint(effect, .95);
  expect(gap(await jaws())).toBeGreaterThan(6);
});

test('a pinch uses the animated tweezers while a moving pointer immediately regains its cursor', async ({ page }) => {
  await fixture(page);
  const root = page.locator('html');
  const cursor = () => root.evaluate(node => getComputedStyle(node).cursor);
  expect(await cursor()).toContain('data:image/svg+xml');
  expect(await root.evaluate(node => node.style.getPropertyValue('--bug-net-cursor'))).not.toContain('crosshair');

  await page.mouse.click(650, 520);
  const effect = page.locator('.bug-net-swing');
  await samplePaint(effect, .35);
  await expect(root).toHaveClass(/bug-catcher-pinching/);
  expect(await cursor()).toBe('none');
  await expect(effect.locator('.bug-catcher-pinch')).toBeVisible();
  expect(await effect.locator('.bug-catcher-pinch').evaluate(node => Number(getComputedStyle(node).opacity))).toBeGreaterThan(0);

  // The animation must never leave the user searching for an invisible pointer.
  await page.mouse.move(656, 520);
  expect(await cursor()).toContain('data:image/svg+xml');
  expect(await cursor()).not.toContain('crosshair');
  await expect(root).not.toHaveClass(/bug-catcher-pinching/);
  await expect(effect).toHaveCount(1);

  await page.mouse.move(650, 520);
  expect(await cursor()).toBe('none');
  await page.clock.runFor(300);
  await expect(effect).toHaveCount(0);
  expect(await cursor()).toContain('data:image/svg+xml');
  await expect(root).not.toHaveClass(/bug-catcher-pinching/);
});
