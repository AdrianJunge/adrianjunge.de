import { test, expect } from '@playwright/test';

async function expectWithinViewport(locator, page) {
  const rectangle = await locator.boundingBox();
  expect(rectangle).not.toBeNull();
  const viewport = page.viewportSize();
  expect(rectangle.x).toBeGreaterThanOrEqual(-1);
  expect(rectangle.y).toBeGreaterThanOrEqual(-1);
  expect(rectangle.x + rectangle.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(rectangle.y + rectangle.height).toBeLessThanOrEqual(viewport.height + 1);
}

async function expectNoHorizontalOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

test('Doge’s reply leaves space above the portrait and below the primary links', async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Let a bug escape' }).tap();
    const thought = page.locator('.landing-doge .doge-thought');
    await expect(thought).toBeVisible();
    const bubble = await thought.boundingBox();
    const panel = await page.locator('.landing-profile-panel').boundingBox();
    const portrait = await page.locator('.landing-profile-image').boundingBox();
    const links = await page.locator('.landing-actions').boundingBox();
    expect(bubble.y + bubble.height / 2).toBeLessThan(panel.y);
    expect(portrait.y - (bubble.y + bubble.height)).toBeGreaterThanOrEqual(16);
    expect(bubble.y).toBeGreaterThan(links.y + links.height);
  }
});

test('navigation and feed controls remain reachable at narrow and landscape sizes', async ({ page }) => {
  for (const viewport of [
    { width: 320, height: 568 }, { width: 360, height: 640 },
    { width: 390, height: 844 }, { width: 430, height: 932 },
    { width: 480, height: 800 }, { width: 600, height: 800 },
    { width: 667, height: 320 }, { width: 720, height: 360 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const toggle = page.locator('.taskbar-page-toggle');
    const pages = page.locator('#taskbar-pages');
    await expect(toggle).toHaveText('Home');
    await expect(pages).toBeHidden();
    expect((await page.locator('.top-taskbar-inner').boundingBox()).width).toBeLessThan(viewport.width);
    const controls = page.locator('#top-taskbar .taskbar-page-toggle, #top-taskbar .taskbar-button-container');
    await expect(controls).toHaveCount(3);
    for (const control of await controls.all()) {
      await expectWithinViewport(control, page);
      const rectangle = await control.boundingBox();
      expect(rectangle.width).toBeGreaterThanOrEqual(44);
      expect(rectangle.height).toBeGreaterThanOrEqual(44);
    }
    await toggle.tap();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expectWithinViewport(pages, page);
    await expect(pages.getByRole('link')).toHaveCount(5);
    await expect(pages.locator('[aria-current="page"]')).toHaveText('Home');
    for (const link of await pages.getByRole('link').all()) {
      expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await page.locator('.taskbar-feed-toggle').tap();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(pages).toBeHidden();
    await expect(page.locator('.taskbar-feed-menu')).toHaveAttribute('open', '');
    await expectWithinViewport(page.locator('.taskbar-feed-dropdown'), page);
    await expect(page.locator('.taskbar-feed-option')).toHaveCount(3);
    await page.touchscreen.tap(2, viewport.height - 2);
    await expect(page.locator('.taskbar-feed-menu')).not.toHaveAttribute('open');
    await expectNoHorizontalOverflow(page);
  }
});

test('the mobile navigation follows the active section and restores focus on Escape', async ({ page }) => {
  await page.goto('/blog/java-strings');
  const toggle = page.locator('.taskbar-page-toggle');
  const pages = page.locator('#taskbar-pages');
  await expect(toggle).toHaveText('Blog');
  await toggle.press('Enter');
  await pages.getByRole('link', { name: 'Timeline' }).press('Escape');
  await expect(pages).toBeHidden();
  await expect(toggle).toBeFocused();

  await toggle.tap();
  await pages.getByRole('link', { name: 'Timeline' }).tap();
  await expect(page).toHaveURL(/\/timeline$/);
  await expect(toggle).toHaveText('Timeline');
  await toggle.tap();
  await page.touchscreen.tap(2, 2);
  await expect(pages).toBeHidden();

  await toggle.tap();
  await page.setViewportSize({ width: 721, height: 600 });
  await expect(toggle).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(pages.getByRole('link')).toHaveCount(5);
});

test('compact contents open upward, follow the viewport and stop before the footer', async ({ page }) => {
  for (const [width, height, path] of [
    [390, 844, '/blog/java-strings'],
    [667, 320, '/ctf/ehax/fantastic-doom'],
    [1400, 900, '/blog/java-strings'],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    const bar = page.locator('#toc');
    const summary = bar.locator('summary');
    const links = bar.locator('#toc-body');
    await expect(bar).toHaveAttribute('data-toc-enhanced', 'true');
    const start = await bar.boundingBox();
    expect(height - start.y - start.height).toBeLessThanOrEqual(24);
    const track = await bar.locator('.article-progress-track').boundingBox();
    expect(track.x).toBeGreaterThan(start.x);
    expect(track.x + track.width).toBeLessThan(start.x + start.width);
    await page.evaluate(() => scrollTo(0, 1000));
    await expectWithinViewport(bar, page);
    expect((await bar.boundingBox()).y).toBeCloseTo(start.y, 0);

    await summary.tap();
    await expect(links).toBeVisible();
    await expectWithinViewport(links, page);
    const panel = await bar.locator('.toc-links-panel').boundingBox();
    const list = await links.boundingBox();
    expect(panel.y + panel.height).toBeLessThanOrEqual(start.y + 1);
    // The native scrollbar must fit inside the rounded top right corner.
    expect(list.y).toBeGreaterThan(panel.y);
    expect(list.x + list.width).toBeLessThan(panel.x + panel.width);
    expect((await bar.boundingBox()).y).toBeCloseTo(start.y, 0);
    expect(await page.evaluate(() => scrollY)).toBe(1000);

    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const article = await page.locator('.writeup-container').boundingBox();
    const end = await bar.boundingBox();
    const footer = await page.locator('.site-footer').boundingBox();
    expect(end.y).toBeGreaterThanOrEqual(article.y + article.height);
    expect(end.y - article.y - article.height).toBeLessThanOrEqual(24);
    expect(end.y + end.height).toBeLessThanOrEqual(footer.y);
    await summary.tap();
    await expect(links).toBeHidden();
    expect((await bar.boundingBox()).y).toBeCloseTo(end.y, 0);
    await summary.tap();
    await expect.poll(async () => (await links.boundingBox()).y).toBeGreaterThanOrEqual(
      await page.locator('#top-taskbar').evaluate(el => el.getBoundingClientRect().bottom)
    );
  }
});

test('the last contents link can be tapped without the progress meter covering it', async ({ page }) => {
  for (const viewport of [{ width: 320, height: 568 }, { width: 667, height: 320 }, { width: 390, height: 300 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/blog/java-strings');
    await expect(page.locator('#toc')).toHaveAttribute('data-toc-enhanced', 'true');
    const disclosure = page.locator('.article-toc-compact');
    await disclosure.locator(':scope > summary').tap();
    const destination = page.locator('.toc-anchor').last();
    const href = await destination.getAttribute('href');
    await destination.tap();
    await expect(disclosure).toHaveAttribute('open', '');
    await expect(destination).toHaveAttribute('aria-current', 'location');
    expect(new URL(page.url()).hash).toBe(href);
    const heading = page.locator(`[id=${JSON.stringify(decodeURIComponent(href.slice(1)))}]`).locator('..');
    await expect(heading).toBeFocused();
    await expect.poll(async () => heading.evaluate(element => {
      const rectangle = element.getBoundingClientRect();
      const header = document.querySelector('#top-taskbar').getBoundingClientRect();
      const links = document.querySelector('#toc-body').getBoundingClientRect();
      return rectangle.top >= header.bottom && rectangle.top < links.top;
    })).toBe(true);
    await expectNoHorizontalOverflow(page);
  }
});

test('search keeps its frame, scrolls results, and dismisses with a real backdrop tap', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/timeline');
  await page.evaluate(() => {
    document.documentElement.style.setProperty('overflow-x', 'clip', 'important');
    document.documentElement.style.setProperty('overflow-y', 'auto');
  });
  const opener = page.locator('#search-taskbar-button');
  await page.evaluate(() => scrollTo(0, 600));
  const pagePosition = await page.evaluate(() => scrollY);
  const openerRectangle = await opener.boundingBox();
  await page.touchscreen.tap(openerRectangle.x + openerRectangle.width / 2, openerRectangle.y + openerRectangle.height / 2);
  const dialog = page.locator('dialog[open]');
  const input = page.locator('#site-search-palette-query');
  await expect(input).toBeFocused();
  const before = await dialog.boundingBox();
  for (const query of ['a', 'java', 'no-matching-mobile-review-word', 'a']) {
    await input.fill(query);
    await expect(dialog).toHaveAttribute('aria-busy', 'false');
    const after = await dialog.boundingBox();
    for (const dimension of ['x', 'y', 'width', 'height']) expect(Math.abs(after[dimension] - before[dimension])).toBeLessThanOrEqual(1);
  }
  const results = page.locator('[data-site-search-results]');
  await expect(results.locator('a').last()).toBeVisible();
  await results.locator('a').last().scrollIntoViewIfNeeded();
  expect(await results.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expectWithinViewport(page.locator('[data-site-search-close]'), page);

  // Resizing models the reduced layout viewport available with a keyboard;
  // browser chrome and keyboard behavior still need physical-device review.
  await page.setViewportSize({ width: 390, height: 300 });
  await expectWithinViewport(dialog, page);
  await expectWithinViewport(input, page);
  await expectWithinViewport(page.locator('[data-site-search-close]'), page);
  expect(await results.evaluate(element => element.clientHeight)).toBeGreaterThan(24);
  await page.touchscreen.tap(2, 150);
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(pagePosition);
  expect(await page.evaluate(() => {
    const style = document.documentElement.style;
    return ['overflow-x', 'overflow-y'].map(property => [style.getPropertyValue(property), style.getPropertyPriority(property)]);
  })).toEqual([['clip', 'important'], ['auto', '']]);
  await expectNoHorizontalOverflow(page);
});

test('search backdrop gestures cannot scroll the article underneath', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Native touch gesture injection uses Chromium CDP; WebKit has no public swipe API.');
  await page.goto('/timeline');
  await page.evaluate(() => scrollTo(0, 600));
  await page.locator('#search-taskbar-button').tap();
  await page.locator('#site-search-palette-query').fill('a');
  await expect(page.locator('[data-site-search-status]')).toHaveText(/^\d+ results$/);
  const position = await page.evaluate(() => scrollY);
  const cdp = await context.newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 2, y: 700 }] });
    for (const y of [680, 620, 550, 450, 350, 250]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 2, y }] });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(position);
    await expect(page.locator('dialog[open]')).toBeVisible();
    const results = page.locator('[data-site-search-results]');
    await results.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await results.hover();
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(position);
    await page.locator('[data-site-search-close]').tap();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBe(position);
  } finally {
    await cdp.detach();
  }
});

test('a search result on the current page closes search and opens its destination', async ({ page }) => {
  await page.goto('/about');
  // Selecting the same URL again must reveal its destination even though the
  // hash no longer changes and therefore emits no hashchange event.
  let aboutDestination;
  for (let visit = 0; visit < 2; visit += 1) {
    await expect(page.locator('#cves')).not.toHaveAttribute('open');
    await page.locator('#search-taskbar-button').tap();
    await page.locator('#site-search-palette-query').fill('CVEs');
    const result = page.locator('[data-site-search-results] a[href^="/about#cves:~:text="]');
    const destination = await result.getAttribute('href');
    if (visit) expect(destination).toBe(aboutDestination);
    aboutDestination = destination;
    await result.tap();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.locator('#cves')).toHaveAttribute('open', '');
    await expect(page.locator('#cves > summary')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
    const match = page.locator('#cves :target');
    await expect(match).toHaveText('CVEs');
    await expect.poll(async () => match.evaluate(element => {
      const rectangle = element.getBoundingClientRect();
      return rectangle.top >= document.querySelector('#top-taskbar').getBoundingClientRect().bottom && rectangle.bottom <= innerHeight;
    })).toBe(true);
    if (!visit) await page.locator('#cves > summary').tap();
  }

  await page.goto('/blog/java-strings');
  for (let visit = 0; visit < 2; visit += 1) {
    await page.locator('#search-taskbar-button').tap();
    await page.locator('#site-search-palette-query').fill('GuardedString');
    const result = page.locator('[data-site-search-results] a[href^="/blog/java-strings#"]');
    await expect(result).toHaveAttribute('href', /:~:text=/);
    const hash = new URL(await result.getAttribute('href'), page.url()).hash;
    const anchor = decodeURIComponent(hash.slice(1).split(':~:')[0]);
    await result.tap();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    const heading = page.locator(`[id=${JSON.stringify(anchor)}]`).locator('..');
    await expect(heading).toBeFocused();
    // Native text fragments scroll to the matching passage, which can be far
    // below the section heading retained as the keyboard focus destination.
    const match = page.locator('.markdown-content :target');
    await expect(match).toHaveText('GuardedString');
    await expect.poll(async () => match.evaluate(element => {
      const rectangle = element.getBoundingClientRect();
      return rectangle.top >= document.querySelector('#top-taskbar').getBoundingClientRect().bottom &&
        rectangle.bottom <= document.querySelector('#toc').getBoundingClientRect().top;
    })).toBe(true);
  }
});

test('bug bounties are centered and fit a narrow screen with enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/about');
  await page.locator('.aboutme-stat[href="#bug-bounties"]').click();
  const section = page.locator('#bug-bounties .aboutme-section-body');
  const card = page.getByRole('article', { name: 'Bug bounties by category' });
  const sectionBounds = await section.boundingBox();
  const cardBounds = await card.boundingBox();
  expect(Math.abs(cardBounds.x + cardBounds.width / 2 - sectionBounds.x - sectionBounds.width / 2)).toBeLessThanOrEqual(1);
  const mediaBounds = await card.locator('.blog-post-card-logo').boundingBox();
  const bodyBounds = await card.locator('.blog-post-card-details').boundingBox();
  expect(mediaBounds.x + mediaBounds.width).toBeLessThanOrEqual(bodyBounds.x + 1);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await expect(card.getByText('Third-party code? Sounds like a third-party problem...')).toBeVisible();
  await expect(card.locator('.bounty-pending')).toHaveCount(0);
  const rowAlignment = await card.locator('.bounty-counts > div').evaluateAll(rows => rows.map(row => {
    const label = row.querySelector('dt').getBoundingClientRect();
    const count = row.querySelector('dd.aboutme-stat-value').getBoundingClientRect();
    const reference = row.querySelector('.aboutme-card-summary') ? row.getBoundingClientRect() : label;
    return Math.abs(reference.top + reference.height / 2 - count.top - count.height / 2);
  }));
  expect(Math.max(...rowAlignment)).toBeLessThanOrEqual(1);
  const dotColors = await card.locator('.bounty-category dt').evaluateAll(labels =>
    labels.map(label => getComputedStyle(label, '::before').backgroundColor));
  expect(dotColors).toHaveLength(5);
  expect(new Set(dotColors).size).toBe(5);
  expect(dotColors).not.toContain('rgba(0, 0, 0, 0)');
  const noteAlignment = await card.locator('.bounty-informational').evaluate(row => {
    const textStart = element => {
      const range = document.createRange();
      range.selectNodeContents(element.firstChild);
      return range.getBoundingClientRect().left;
    };
    return Math.abs(textStart(row.querySelector('dt')) - textStart(row.querySelector('.aboutme-card-summary')));
  });
  expect(noteAlignment).toBeLessThanOrEqual(1);
  const informationalBounds = await card.locator('.bounty-informational').boundingBox();
  const totalBounds = await card.locator('.bounty-total').boundingBox();
  expect(totalBounds.y - informationalBounds.y - informationalBounds.height).toBeLessThanOrEqual(1);
  const overflow = await card.locator('.bounty-counts').evaluate(element => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expectNoHorizontalOverflow(page);
});

test('About disclosures and timeline filters remain usable with touch', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/about');
  await page.locator('.aboutme-stat[href="#cves"]').tap();
  await expect(page.locator('#cves')).toHaveAttribute('open', '');
  const detail = page.locator('#cves .profile-card-details').first();
  await detail.locator(':scope > summary').tap();
  await expect(detail).toHaveAttribute('open', '');
  await expect(detail.locator('.aboutme-card-body')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.goto('/timeline');
  await expect(page.locator('.content-filter-panel')).toHaveAttribute('data-initialized', 'true');
  const year = page.locator('[data-filter-year]');
  const firstYear = await year.locator('option').nth(1).getAttribute('value');
  await year.selectOption(firstYear);
  const input = page.locator('[data-filter-search]');
  await input.fill('no-matching-mobile-review-word');
  await expect(page.locator('[data-filter-card="timeline"]:visible')).toHaveCount(0);
  await expect(page.locator('.search-clear-btn:visible')).toHaveCount(1);
  await page.locator('.search-clear-btn:visible').tap();
  await expect(input).toHaveValue('');
  await expect(year).toHaveValue(firstYear);
  await expect(page.locator('[data-filter-card="timeline"]:visible').first()).toBeVisible();
  await page.locator('[data-filter-reset]').tap();
  await expect(year).toHaveValue('');
  await expect(input).toBeFocused();
  await expectNoHorizontalOverflow(page);
});

test('sticky contents stay above overlapping code copy buttons', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.mobileCopiedText = text; } } });
  });

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ['/blog/java-strings', '/ctf/ehax/fantastic-doom']) {
      await page.goto(path);
      await expect(page.locator('#toc')).toHaveAttribute('data-toc-enhanced', 'true');
      const block = page.locator('.code-block').first();
      const copy = block.locator('.copy-btn');
      const source = await block.locator('code').textContent();
      await copy.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));

      for (const selector of ['.article-toc-compact > summary', '#toc-body']) {
        const point = await copy.evaluate((button, selector) => {
          const target = document.querySelector(selector).getBoundingClientRect();
          const before = button.getBoundingClientRect();
          scrollBy(0, before.top + before.height / 2 - target.top - target.height / 2);
          const after = button.getBoundingClientRect();
          return { x: after.left + after.width / 2, y: after.top + after.height / 2 };
        }, selector);
        await expect.poll(() => page.evaluate(({ point, selector }) => {
          const hit = document.elementFromPoint(point.x, point.y);
          return Boolean(hit?.closest(selector));
        }, { point, selector })).toBe(true);

        if (selector.includes('summary')) {
          await page.touchscreen.tap(point.x, point.y);
          await expect(page.locator('.article-toc-compact')).toHaveAttribute('open', '');
          expect(await page.evaluate(() => window.mobileCopiedText)).toBeUndefined();
        }
      }

      await copy.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await copy.tap();
      await expect(block.locator('.copy-check-icon')).toBeVisible();
      expect(await page.evaluate(() => window.mobileCopiedText)).toBe(source);
    }
  }
});

test('long code wraps while copy and hint controls preserve the original interactions', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.mobileCopiedText = text; } } });
  });
  await page.goto('/blog/java-strings');
  const blocks = page.locator('.code-block');
  expect(await blocks.count()).toBeGreaterThan(0);
  const splitTokens = await blocks.first().locator('.code-line-content').evaluateAll(lines =>
    lines.slice(0, 2).flatMap(line => [...line.querySelectorAll('.nc, .n, .s')].filter(token => {
      const range = document.createRange();
      range.selectNodeContents(token);
      return range.getClientRects().length > 1;
    }).map(token => token.textContent))
  );
  expect(splitTokens).toEqual([]);
  const splitStringWords = await page.locator('.code-string').evaluateAll(strings => strings.flatMap(wrapper => {
    const text = wrapper.querySelector('.s')?.firstChild;
    if (!text) return [];
    const range = document.createRange();
    return [...text.data.matchAll(/[A-Za-z0-9_]+/g)].filter(match => {
      range.setStart(text, match.index);
      range.setEnd(text, match.index + match[0].length);
      return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size > 1;
    }).map(match => match[0]);
  }));
  expect(splitStringWords).toEqual([]);
  for (const block of await blocks.all()) {
    expect(await block.locator('pre').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    const firstLine = block.locator('.code-line-content').first();
    const button = await block.locator('.copy-btn').boundingBox();
    const textRects = await firstLine.evaluate(line => {
      // In pre-wrap, trailing spaces can hang past the last visible character.
      const words = [];
      const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
        for (const word of node.data.matchAll(/\S+/g)) {
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          words.push(...range.getClientRects());
        }
      }
      return words.map(rect => rect.toJSON());
    });
    const besideButton = textRects.filter(rect => rect.top < button.y + button.height && rect.bottom > button.y);
    if ((await firstLine.textContent()).trim()) expect(besideButton.length).toBeGreaterThan(0);
    for (const rect of besideButton) expect(rect.right).toBeLessThanOrEqual(button.x);
  }
  const source = await blocks.first().locator('code').textContent();
  await blocks.first().locator('.copy-btn').tap();
  await expect(blocks.first().locator('.copy-check-icon')).toBeVisible();
  expect(await page.evaluate(() => window.mobileCopiedText)).toBe(source);
  await expectNoHorizontalOverflow(page);
  await page.goto('/ctf/sekaictf/fancy-web');
  const hint = page.locator('[data-hint-spoiler]').first();
  await expect(hint.locator('.writeup-hint-spoiler-content')).toHaveAttribute('inert', '');
  await hint.locator('[data-hint-spoiler-reveal]').tap();
  await expect(hint.locator('[data-hint-spoiler-reveal]')).toBeHidden();
  await expect(hint.locator('.writeup-hint-spoiler-content')).not.toHaveAttribute('inert');
  await expectNoHorizontalOverflow(page);
});
