import { test, expect } from '@playwright/test';

async function observeSwarm(page, { pauseFirstPiece = false } = {}) {
  await page.evaluate(({ pauseFirstPiece }) => {
    const animations = [];
    const describe = node => `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${node.classList.length ? `.${[...node.classList].join('.')}` : ''}`;
    const transparent = color => color === 'transparent' || color === 'rgba(0, 0, 0, 0)';
    const hidden = node => {
      if (!node.isConnected || getComputedStyle(node).visibility !== 'visible') return true;
      for (let ancestor = node; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        if (style.display === 'none' || Number(style.opacity) === 0) return true;
      }
      return false;
    };
    // Include painted chrome as well as text: otherwise a forgotten taskbar,
    // card border or code-block background could still pop away at the end.
    const samples = [...document.body.querySelectorAll('*')].filter(node => {
      if (node.closest('dialog, script, style, link, template') || hidden(node)) return false;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) return false;
      const style = getComputedStyle(node);
      return [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim()) ||
        node.matches('img, svg, input, button, video, iframe, canvas') ||
        !transparent(style.backgroundColor) || style.backgroundImage !== 'none' || style.boxShadow !== 'none' ||
        ['Top', 'Right', 'Bottom', 'Left'].some(side => parseFloat(style[`border${side}Width`]) > 0);
    });
    window.swarmCompletion = { samples: samples.map(describe), animations, beforeDestruction: null, pausedAt: null };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (document.querySelector('.swarm-arena') && !this.closest('.bug-swarm')) {
        animations.push({ node: this, animation });
        if (pauseFirstPiece && animations.length === 1) {
          animation.pause();
          window.swarmCompletion.pausedAt = performance.now();
        }
      }
      return animation;
    };
    const add = DOMTokenList.prototype.add;
    DOMTokenList.prototype.add = function (...tokens) {
      if (this === document.body.classList && tokens.includes('swarm-destroyed')) {
        // Inspect before the final display:none guard can conceal leftovers.
        window.swarmCompletion.beforeDestruction = {
          visible: samples.filter(node => !hidden(node)).map(describe),
          unstolen: samples.filter(node => !animations.some(({ node: piece, animation }) =>
            piece.contains(node) && animation.playState === 'finished')).map(describe),
          animated: animations.map(({ node }) => describe(node))
        };
      }
      return add.apply(this, tokens);
    };
  }, { pauseFirstPiece });
}

async function releaseSwarm(page) {
  await page.keyboard.press('Control+k');
  await page.locator('#site-search-palette-query').fill('release the bugs');
  await expect(page.locator('.swarm-arena')).toBeVisible();
}

async function expectEveryPieceStolen(page) {
  await expect(page.locator('body')).toHaveClass(/swarm-destroyed/, { timeout: 15_000 });
  const result = await page.evaluate(() => window.swarmCompletion.beforeDestruction);
  expect(result).not.toBeNull();
  expect(result.visible, 'foreground still painted just before the final page hide').toEqual([]);
  expect(result.unstolen, 'visible content without its own completed theft or a completed ancestor theft').toEqual([]);
}

test('the mobile swarm steals the homepage chrome before clearing its arena', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await observeSwarm(page);
  await releaseSwarm(page);
  await expectEveryPieceStolen(page);
});

for (const path of ['/timeline', '/about']) {
  test(`the desktop swarm steals every frame on ${path} before clearing its arena`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(path);
    await observeSwarm(page);
    await releaseSwarm(page);
    await expectEveryPieceStolen(page);
  });
}

test('the swarm steals more than 24 visible pieces and an oversized code block', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/blog/java-strings');
  await page.evaluate(() => {
    const fixture = document.createElement('section');
    fixture.id = 'swarm-many-pieces';
    fixture.style.cssText = 'position:fixed;inset:90px 20px auto;display:grid;grid-template-columns:repeat(6,1fr);gap:4px;z-index:10';
    for (let i = 0; i < 36; i++) {
      const piece = document.createElement('p');
      piece.id = `swarm-piece-${i}`;
      piece.textContent = `Visible piece ${i + 1}`;
      piece.style.cssText = 'margin:0;padding:4px;background:#282c34;color:white;font-size:12px;line-height:20px';
      fixture.append(piece);
    }
    const code = document.createElement('pre');
    code.id = 'swarm-tall-code';
    code.textContent = 'A code block taller than the viewport\n'.repeat(90);
    code.style.cssText = `position:fixed;inset:380px 20px auto;margin:0;height:${innerHeight * 2}px;background:#20242a;color:white`;
    document.querySelector('main').append(fixture, code);
  });
  await observeSwarm(page);
  expect(await page.evaluate(() => window.swarmCompletion.samples.filter(value => value.startsWith('p#swarm-piece-')).length)).toBe(36);
  expect(await page.locator('#swarm-tall-code').evaluate(node => node.getBoundingClientRect().height > innerHeight)).toBe(true);
  await releaseSwarm(page);
  await expectEveryPieceStolen(page);
});

test('one swarm attacks content and frames together and waits for a delayed theft', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await observeSwarm(page, { pauseFirstPiece: true });
  await releaseSwarm(page);
  await expect.poll(() => page.evaluate(() => {
    const { animations, pausedAt } = window.swarmCompletion;
    const taskbar = document.querySelector('#top-taskbar');
    const main = document.querySelector('main');
    const content = [...document.body.children].find(node => node.contains(main));
    // Holding one piece must not hold back a second round for the page frames.
    const framesStarted = [taskbar, content].every(node => animations.some(record =>
      record.node === node && record.animation.currentTime > 0));
    return pausedAt !== null && framesStarted &&
      animations.slice(1).every(({ animation }) => animation.playState === 'finished');
  }), { timeout: 12_000, message: 'page frames should be stolen while a content theft is paused' }).toBe(true);
  await expect(page.locator('body')).not.toHaveClass(/swarm-destroyed/);
  expect(await page.evaluate(() => window.swarmCompletion.animations[0].animation.playState)).toBe('paused');
  await page.evaluate(() => window.swarmCompletion.animations[0].animation.finish());
  await expectEveryPieceStolen(page);
});
