// A compact pair of tweezers, with the catching point between the tips at 17,17.
function tweezers() {
  const arm = (name, body, highlight, jaw, grip, color) => `<g class="${name}"><path class="bug-tweezer-body" d="${body}" fill="${color}" stroke="#061a2e" stroke-width="1.6"/><path d="${highlight}" fill="none" stroke="#f0fbff" stroke-width="1" opacity=".8"/><path class="bug-tweezer-jaw" d="${jaw}" fill="none" stroke="#d5f3ff" stroke-width="1.5"/><path d="${grip}" fill="none" stroke="#385e79" stroke-width="1"/></g>`;
  const upper = arm('bug-tweezer-upper',
    'M41 44C36 33 29 23 19.2 14.3L22.8 11.7C33 20 40 31 44 40Q46 44 41 44Z',
    'M40 40Q32 24 23 15',
    'M19.2 14.3L22.8 11.7',
    'M32.3 29.8l2.4-1.6M30.3 27l2.4-1.6M28.2 24.3l2.4-1.6', '#c5ddeb');
  const lower = arm('bug-tweezer-lower',
    'M44 41C33 36 23 29 14.3 19.2L11.7 22.8C20 33 31 40 40 44Q44 46 44 41Z',
    'M40 42Q25 33 15 23',
    'M14.3 19.2L11.7 22.8',
    'M29.8 32.3l-1.6 2.4M27 30.3l-1.6 2.4M24.3 28.2l-1.6 2.4', '#78a4c0');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><g stroke-linecap="round" stroke-linejoin="round">${lower}${upper}<path d="M39.5 43.5Q44.5 45.5 43.5 39.5" fill="none" stroke="#061a2e" stroke-width="4"/><path d="M39.5 43.5Q44.5 45.5 43.5 39.5" fill="none" stroke="#c5ddeb" stroke-width="2"/></g></svg>`;
}

// A native cursor also remains visible in a modal dialog's top layer.
const catcher = tweezers();
// The patrol uses a hand icon when catching with touch.
const touchTool = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><g stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="24" r="21" fill="#102b43" stroke="#b7e46f" stroke-width="2"/><path d="M10 24a14 14 0 0 1 14-14m14 14a14 14 0 0 1-14 14" fill="none" stroke="#7dd3fc" stroke-width="2"/><path d="M21 32l-5-7q-2-3 1-4l4 4V15q0-4 3-4t3 4v7q2-3 4 0 3-2 4 2l-1 8q-1 5-6 5h-2q-3 0-5-5Z" fill="#e4f8ff" stroke="#061a2e" stroke-width="1.7"/><path d="M10 10l-2-2m30 2 2-2M6 17l-2-1" fill="none" stroke="#b7e46f" stroke-width="2"/></g></svg>`;
const storageKey = 'bug-hunt-counts';

export function createBugHunt({ reducedMotion, pointer: sharedPointer } = {}) {
  const root = document.documentElement;
  const media = reducedMotion || matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const pointer = { x: sharedPointer?.x ?? innerWidth / 2, y: sharedPointer?.y ?? innerHeight / 2, type: sharedPointer?.type || 'unknown', touchAt: sharedPointer?.touchAt };
  const swings = new Set();
  const pinchPoints = new WeakMap();
  let count = 0, stats, hideTimer, carry, returning, challenge, challengeFeedback;
  let viewportWidth = innerWidth;
  let suppressNextClick = false;
  let totals = { fixed: 0, fed: 0 };
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    for (const key of ['fixed', 'fed']) {
      if (Number.isSafeInteger(saved?.[key]) && saved[key] >= 0) totals[key] = saved[key];
    }
  } catch { /* Storage can be disabled or cleared independently of this page. */ }

  root.style.setProperty('--bug-net-cursor', `url("data:image/svg+xml,${encodeURIComponent(catcher)}") 17 17, auto`);

  const blocked = () => root.classList.contains('swarm-active') || document.body.classList.contains('swarm-destroyed');
  const modal = () => [...document.querySelectorAll('dialog[open]')].findLast(dialog => dialog.matches(':modal'));
  const layer = () => modal() || document.body;
  const mouse = () => pointer.type === 'mouse' && finePointer.matches;
  const recentTouch = () => {
    const point = sharedPointer || pointer;
    const age = performance.now() - point.touchAt;
    return point.type === 'touch' && Number.isFinite(age) && age >= 0 && age <= 15000;
  };

  function syncCursor() {
    root.classList.toggle('bug-net-active', count > 0 && mouse() && !document.hidden && !blocked());
    const overPinch = [...swings].some(node => {
      const point = pinchPoints.get(node);
      return point && Math.hypot(pointer.x - point.x, pointer.y - point.y) <= 4;
    });
    root.classList.toggle('bug-catcher-pinching', count > 0 && overPinch && mouse() && !document.hidden && !blocked());
    root.classList.toggle('bug-net-captured', Boolean(carry || returning) && mouse() && !document.hidden && !blocked());
    const tool = mouse() ? 'mouse' : 'touch';
    if (stats && stats.dataset.tool !== tool) {
      stats.dataset.tool = tool;
      stats.querySelector('.bug-hunt-name svg').outerHTML = tool === 'mouse' ? catcher : touchTool;
    }
  }

  function placeStats() {
    const currentLayer = layer();
    const parent = currentLayer.matches('.bug-report') ? document.body : currentLayer;
    if (!stats || stats.hidden || stats.parentElement === parent) return;
    if (parent.matches('.sanctuary-dialog, .site-search-dialog')) parent.prepend(stats);
    else parent.append(stats);
  }

  function ensureStats() {
    if (stats) return;
    stats = document.createElement('div');
    stats.className = 'bug-hunt-stats';
    stats.hidden = true;
    stats.setAttribute('role', 'status');
    stats.setAttribute('aria-live', 'polite');
    stats.setAttribute('aria-atomic', 'true');
    stats.dataset.tool = mouse() ? 'mouse' : 'touch';
    stats.innerHTML = `<span class="bug-hunt-name" aria-hidden="true">${mouse() ? catcher : touchTool}<span>Bug patrol</span></span><span class="bug-hunt-tally"><strong data-bugs-fixed>${totals.fixed}</strong><span>fixed</span></span><span class="bug-hunt-tally"><strong data-bugs-fed>${totals.fed}</strong><span>fed</span></span>`;
    document.body.append(stats);
  }

  function presence(value) {
    count = Math.max(0, Number(value) || 0);
    clearTimeout(hideTimer);
    if (blocked()) return clear();
    syncCursor();
    if (count) {
      ensureStats();
      stats.hidden = document.hidden;
      stats.classList.remove('is-leaving');
      placeStats();
    } else {
      finishCarry(false);
      cancelChallenge();
      if (!stats || stats.hidden) return;
      stats.classList.add('is-leaving');
      hideTimer = setTimeout(() => {
        if (!count) stats.hidden = true;
      }, media.matches ? 0 : 240);
    }
  }

  function record(key) {
    totals[key] = Math.min(Number.MAX_SAFE_INTEGER, totals[key] + 1);
    try { sessionStorage.setItem(storageKey, JSON.stringify(totals)); } catch { /* The in-memory tally still works. */ }
    if (stats) stats.querySelector(`[data-bugs-${key}]`).textContent = totals[key];
  }

  function placeChallenge() {
    const state = challenge || challengeFeedback;
    if (!state) return;
    state.overlay.style.setProperty('--bug-hunt-message-top', `${(stats?.getBoundingClientRect().bottom || 120) + 8}px`);
  }

  function clearChallengeFeedback() {
    if (!challengeFeedback) return;
    clearTimeout(challengeFeedback.timer);
    challengeFeedback.overlay.remove();
    challengeFeedback = undefined;
  }

  function startChallenge({ total, onCancel } = {}) {
    if (challenge || carry || !count || !Number.isSafeInteger(total) || total < 1 ||
        !recentTouch() || media.matches || blocked() || document.hidden || !document.hasFocus() || modal()) return false;
    clearChallengeFeedback();
    stopReturn();
    const overlay = document.createElement('div');
    overlay.className = 'bug-challenge-overlay bug-coup-hud';
    overlay.dataset.state = 'active';
    overlay.innerHTML = '<div class="bug-challenge-status" role="status" aria-live="polite" aria-atomic="true"><strong class="bug-challenge-title">Bug coup</strong><span class="bug-challenge-instruction">Tap every green bug before they regroup</span></div><div class="bug-challenge-metrics"><span class="bug-challenge-tally" aria-live="polite" aria-atomic="true"><span class="bug-challenge-count"></span> tagged</span><span class="bug-challenge-time" role="timer" aria-live="off" aria-label="Time remaining"></span></div><progress class="bug-challenge-progress" aria-label="Time before the bugs regroup"></progress>';
    document.body.append(overlay);
    challenge = {
      overlay, onCancel, hits: -1, total, remaining: 8, duration: 8,
      count: overlay.querySelector('.bug-challenge-count'),
      time: overlay.querySelector('.bug-challenge-time'),
      progress: overlay.querySelector('.bug-challenge-progress'),
    };
    updateChallenge({ hits: 0 });
    placeChallenge();
    return true;
  }

  function updateChallenge({ hits = challenge?.hits, total = challenge?.total, remaining = challenge?.remaining, duration = challenge?.duration } = {}) {
    if (!challenge) return;
    const state = challenge;
    const nextTotal = Number.isSafeInteger(total) && total > 0 ? total : state.total;
    const nextHits = Math.max(0, Math.min(nextTotal, Number.isSafeInteger(hits) ? hits : state.hits));
    if (nextHits !== state.hits || nextTotal !== state.total) {
      state.count.textContent = `${nextHits}/${nextTotal}`;
      state.overlay.dataset.hits = nextHits;
      state.overlay.dataset.total = nextTotal;
    }
    state.hits = nextHits;
    state.total = nextTotal;
    state.duration = Number.isFinite(duration) && duration > 0 ? duration : state.duration;
    state.remaining = Math.max(0, Math.min(state.duration, Number.isFinite(remaining) ? remaining : state.remaining));
    // Keep the visual timer separate from the polite start/outcome announcements.
    const time = (Math.ceil(state.remaining * 10) / 10).toFixed(1);
    if (state.overlay.dataset.remaining !== time) {
      state.time.textContent = `${time}s`;
      state.overlay.dataset.remaining = time;
    }
    state.progress.max = state.duration;
    state.progress.value = state.remaining;
  }

  function finishChallenge(result = null, notifyCancel = false) {
    const state = challenge;
    if (state && result === 'lost') updateChallenge({ remaining: 0 });
    // Clear the active reference before the core's cancellation can call back.
    challenge = undefined;
    clearChallengeFeedback();
    if (!state) return;
    const onCancel = state.onCancel;
    state.onCancel = undefined;
    if (result === 'won' || result === 'lost') {
      state.overlay.dataset.state = result;
      state.overlay.querySelector('.bug-challenge-title').textContent = result === 'won' ? 'Coup squashed' : 'The bug union wins';
      state.overlay.querySelector('.bug-challenge-instruction').textContent = result === 'won' ? 'Every green bug tagged. Back to patrol.' : 'They regrouped. Better luck next patrol.';
      challengeFeedback = state;
      state.timer = setTimeout(clearChallengeFeedback, 1800);
    } else state.overlay.remove();
    if (notifyCancel) onCancel?.();
  }

  function cancelChallenge() { finishChallenge(null, true); }

  function stopReturn() {
    if (!returning) return;
    const previous = returning;
    returning = undefined;
    clearTimeout(previous.timer);
    previous.node.getAnimations().forEach(animation => animation.cancel());
    previous.node.remove();
  }

  function finishCarry(returnNet = true, consumeClick = false) {
    if (!carry) {
      if (!returnNet) {
        stopReturn();
      }
      syncCursor();
      return;
    }
    if (consumeClick) suppressNextClick = true;
    const released = carry;
    carry = undefined;
    clearTimeout(released.timer);
    released.overlay.remove();
    if (returnNet && count && !media.matches && mouse() && !blocked()) {
      const node = document.createElement('div');
      node.className = 'bug-net-return';
      node.setAttribute('aria-hidden', 'true');
      node.innerHTML = catcher;
      layer().append(node);
      const animation = node.animate([
        { translate: `${released.point.x - 17}px ${released.point.y - 17}px`, rotate: '20deg' },
        { translate: `${pointer.x - 17}px ${pointer.y - 17}px`, rotate: '0deg' },
      ], { duration: 180, easing: 'ease-out', fill: 'both' });
      const state = { node, animation };
      returning = state;
      state.timer = setTimeout(() => {
        if (returning !== state) return;
        stopReturn();
        syncCursor();
      }, 180);
    }
    syncCursor();
    released.onEscape?.();
  }

  function startCarry({ point = pointer, mode = 'mouse', onEscape } = {}) {
    if (mode !== 'mouse' || carry || challenge || !count || media.matches || !mouse() ||
        blocked() || document.hidden || !document.hasFocus() || modal()) return false;
    stopReturn();
    const overlay = document.createElement('div');
    overlay.className = 'bug-carry-overlay';
    overlay.dataset.carryMode = mode;
    overlay.setAttribute('popover', 'manual');
    overlay.innerHTML = `<div class="bug-net-carried" aria-hidden="true">${catcher}</div><div class="bug-carry-message" role="status"><strong>Toxic bugs grabbed your tweezers</strong><span>Wiggle quickly or click three times · Esc also frees you</span></div>`;
    overlay.style.setProperty('--bug-hunt-message-top', `${(stats?.getBoundingClientRect().bottom || 120) + 10}px`);
    document.body.append(overlay);
    overlay.showPopover?.();
    carry = { overlay, net: overlay.firstElementChild, mode, point: { ...point }, onEscape, clicks: 0, segments: [], last: { ...pointer, time: performance.now() } };
    carry.timer = setTimeout(() => finishCarry(), 2800);
    moveCarry(point);
    syncCursor();
    return true;
  }

  function moveCarry(point) {
    if (!carry || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
    const offset = 17;
    carry.point = { x: Math.max(offset, Math.min(innerWidth - (48 - offset), point.x)), y: Math.max(offset, Math.min(innerHeight - (48 - offset), point.y)) };
    carry.net.style.translate = `${carry.point.x - offset}px ${carry.point.y - offset}px`;
  }

  function pinch(point, target) {
    const node = document.createElement('div');
    node.className = 'bug-net-swing';
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML = `<span class="bug-catcher-pinch">${catcher}</span>`;
    node.style.translate = `${point.x - 17}px ${point.y - 17}px`;
    (target?.closest?.('dialog[open]') || layer()).append(node);
    swings.add(node);
    pinchPoints.set(node, { x: point.x, y: point.y });
    const effect = node.firstElementChild;
    const duration = media.matches ? 120 : 240;
    effect.animate([
      { opacity: 1, offset: 0 },
      { opacity: 1, offset: .62 },
      { opacity: 0, offset: 1 },
    ], { duration, fill: 'both' }).id = 'bug-catcher-pinch';
    if (!media.matches) {
      for (const [part, angle] of [['upper', -9.1], ['lower', 9.1]]) {
        effect.querySelector(`.bug-tweezer-${part}`).animate([
          { transform: 'rotate(0deg)', offset: 0 },
          { transform: `rotate(${-Math.sign(angle) * 1.4}deg)`, offset: .12 },
          { transform: `rotate(${angle}deg)`, offset: .44 },
          { transform: `rotate(${angle}deg)`, offset: .66 },
          { transform: 'rotate(0deg)', offset: 1 },
        ].map(frame => ({ ...frame, easing: 'ease-in-out' })), { duration, fill: 'both' }).id = `bug-tweezer-${part}`;
      }
    }
    syncCursor();
    setTimeout(() => {
      swings.delete(node);
      node.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
      node.remove();
      syncCursor();
    }, duration);
  }

  function track(event) {
    if (!event.pointerType) return;
    const oldType = pointer.type;
    Object.assign(pointer, { x: event.clientX, y: event.clientY, type: event.pointerType });
    if (event.pointerType === 'touch') pointer.touchAt = performance.now();
    if (swings.size) syncCursor();
    if (oldType !== pointer.type) {
      if (carry && !mouse()) finishCarry(false);
      syncCursor();
    }
    if (!carry || !mouse()) return;
    const now = performance.now();
    const dx = pointer.x - carry.last.x, dy = pointer.y - carry.last.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 4) return;
    const previous = carry.segments.at(-1);
    carry.segments.push({ dx, dy, distance, time: now, turn: Boolean(previous && now - previous.time < 900 && dx * previous.dx + dy * previous.dy < -.35 * distance * previous.distance) });
    carry.segments = carry.segments.filter(segment => now - segment.time < 900);
    carry.last = { ...pointer, time: now };
    if (carry.segments.reduce((sum, segment) => sum + segment.distance, 0) >= 160 && carry.segments.filter(segment => segment.turn).length >= 3) finishCarry();
  }

  document.addEventListener('pointermove', track, { passive: true, capture: true });
  document.addEventListener('pointerover', track, { passive: true, capture: true });
  document.addEventListener('pointerdown', event => {
    // A fresh press starts a new gesture if a cancelled press never clicked.
    if (!carry) suppressNextClick = false;
    track(event);
    if (event.button !== 0 || !event.isPrimary || event.pointerType !== 'mouse') return;
    if (carry) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (++carry.clicks >= 3) finishCarry(true, true);
      else carry.overlay.querySelector('.bug-carry-message span').textContent = `${3 - carry.clicks} more ${carry.clicks === 1 ? 'clicks' : 'click'} to escape`;
      return;
    }
    if (!count || blocked()) return;
    pinch(pointer, event.target);
  }, true);
  // The final escape press must not click the link beneath the stolen net.
  document.addEventListener('click', event => {
    if (event.button !== 0 || (!carry && (!suppressNextClick || event.detail === 0))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!carry) suppressNextClick = false;
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      finishCarry(false);
      cancelChallenge();
    }
  }, true);
  function losePointer() {
    pointer.type = 'unknown';
    finishCarry(false);
    cancelChallenge();
    syncCursor();
  }

  window.addEventListener('blur', losePointer);
  window.addEventListener('resize', () => {
    const widthChanged = viewportWidth !== innerWidth;
    viewportWidth = innerWidth;
    finishCarry(false);
    if (widthChanged) cancelChallenge();
    else placeChallenge();
  });
  window.addEventListener('orientationchange', cancelChallenge);
  window.addEventListener('pagehide', clear);
  document.documentElement.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch') losePointer();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      finishCarry(false);
      cancelChallenge();
      if (stats) stats.hidden = true;
      swings.forEach(node => node.remove());
      swings.clear();
      syncCursor();
    } else presence(count);
  });
  media.addEventListener('change', () => {
    finishCarry(false);
    cancelChallenge();
    if (media.matches) swings.forEach(node => {
      const effect = node.firstElementChild;
      effect.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
      effect.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'both' }).id = 'bug-catcher-pinch';
    });
  });
  finePointer.addEventListener('change', () => {
    if (carry && !mouse()) finishCarry(false);
    syncCursor();
  });
  const observer = new MutationObserver(() => {
    if (blocked()) clear();
    else {
      if (carry && modal()) finishCarry(false);
      if ((challenge || challengeFeedback) && modal()) cancelChallenge();
      placeStats();
      const currentLayer = layer();
      swings.forEach(node => {
        if (node.parentElement !== currentLayer) currentLayer.append(node);
      });
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'class'] });
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });

  function clear() {
    count = 0;
    suppressNextClick = false;
    clearTimeout(hideTimer);
    if (stats) stats.hidden = true;
    finishCarry(false);
    cancelChallenge();
    swings.forEach(node => node.remove());
    swings.clear();
    syncCursor();
  }

  return { presence, fixed: () => record('fixed'), fed: () => record('fed'), startCarry, moveCarry, endCarry: () => finishCarry(), startChallenge, updateChallenge, endChallenge: ({ result = null } = {}) => finishChallenge(result), clear, get carrying() { return Boolean(carry); }, get challenging() { return Boolean(challenge); } };
}
