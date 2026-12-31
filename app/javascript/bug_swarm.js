const reloadReplies = [
  'Please reload before Adrian notices!',
  'Quick, reload! I’ll hide the crumbs.',
  'Hit reload. I’ll mark it as fixed.',
  'Reload the page. We were never here.',
  'I’ll blame the bugs. You hit reload.'
];

function visibleTarget(node) {
  if (!node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return;
  const box = node.getBoundingClientRect();
  const left = Math.max(box.left, 0);
  const right = Math.min(box.right, innerWidth);
  const top = Math.max(box.top, 0);
  const bottom = Math.min(box.bottom, innerHeight);
  if (right <= left || bottom <= top) return;
  return { node, x: left + (right - left) * (.3 + Math.random() * .4), y: (top + bottom) / 2 };
}

// A card and its children should fall as one piece. Tall and partly visible
// content still needs a thief; aim at the part that is actually on screen.
function visiblePieces() {
  const pieces = [];
  for (const node of document.querySelectorAll(`
      .taskbar-item, .landing-hero-copy > *, .landing-profile-panel, .aboutme-stat,
      .content-hero, .content-filter-panel, [data-filter-card], .profile-card, .footer-link,
      main :is(h1, h2, h3, p, .code-block, pre, figure, summary, ul, ol, table, .post-meta)`)) {
    if (pieces.some(piece => piece.node.contains(node))) continue;
    const target = visibleTarget(node);
    if (target) pieces.push(target);
  }
  return pieces;
}

// Include page frames as well as their contents. Body's background is
// deliberately outside these foreground roots.
function foregroundPieces(dialog) {
  const pieces = [];
  for (const node of document.body.children) {
    if (node === dialog) continue;
    const target = visibleTarget(node);
    if (target) {
      pieces.push(target);
      continue;
    }
    // A zero-height wrapper can still contain a visible fixed back button.
    for (const child of node.querySelectorAll('*')) {
      if (pieces.some(piece => piece.node.contains(child))) continue;
      const target = visibleTarget(child);
      if (target) pieces.push(target);
    }
  }
  return pieces;
}

function bite({ bug, target, trick, duration }, bugSprite) {
  // Keep the bite point fixed as the origin of the next move. Each beetle
  // first tugs at its piece, then surfs it down, somersaults or steals a bite.
  const { x, y, node } = target;
  const inward = x < innerWidth / 2 ? 1 : -1;
  const tug = [
    { transform: 'none', offset: 0 },
    { transform: 'translateX(6px) rotate(3deg)', offset: .06 },
    { transform: 'translateX(-6px) rotate(-3deg)', offset: .12 }
  ];
  const lift = { transform: 'translateY(-10px)', offset: .2 };
  const fall = [
    ...tug, { ...lift, opacity: 1, easing: 'ease-in' },
    { transform: `translate(${inward * 8}vw, 110vh) rotate(${inward * 62}deg)`, opacity: 0 }
  ];
  const options = { duration, fill: 'forwards' };
  if (node) {
    const box = node.getBoundingClientRect();
    node.style.transformOrigin = `${x - box.left}px ${y - box.top}px`;
  }
  // Moving an ancestor would change the coordinate system of its falling
  // children. Eat its frame in place while those independent pieces depart.
  const frames = target.frame ? [
    { opacity: 1, offset: 0 },
    { opacity: 1, offset: .2 },
    { opacity: 0 }
  ] : fall;
  const falling = node?.animate(frames, options);
  const sprite = bugSprite(trick);
  bug.style.setProperty('--bug-facing', trick === 'eat' ? -inward : inward);
  bug.replaceChildren(sprite);
  bug.classList.add('swarm-bite');
  bug.style.translate = `calc(${x}px - 50%) calc(${y}px - 50%)`;
  bug.style.transform = 'none';

  let departing;
  if (trick === 'chill') {
    // The rider and the piece use the very same keyframes.
    departing = bug.animate(fall, options);
  } else if (trick === 'panic') {
    const jump = Math.min(115, Math.max(0, y - 25));
    departing = bug.animate([
      ...tug, { ...lift, easing: 'ease-out' },
      { transform: `translate(${inward * 9}vw, ${-jump}px) rotate(${inward * 170}deg)`, offset: .44, easing: 'ease-in' },
      { transform: `translate(${inward * 18}vw, ${innerHeight - y - 25}px) rotate(${inward * 360}deg) scale(1.14, .8)`, offset: .76 },
      { transform: `translate(${inward * 22}vw, ${innerHeight - y - 85}px) rotate(${inward * 395}deg)`, offset: .86 },
      { transform: `translate(${inward * 28}vw, ${innerHeight - y + 55}px) rotate(${inward * 465}deg)` }
    ], options);
  } else {
    const exit = inward > 0 ? -x - 60 : innerWidth - x + 60;
    departing = bug.animate([
      ...tug, { ...lift, easing: 'ease-out' },
      { transform: `translate(${exit * .1}px, -25px) rotate(${inward * 18}deg)`, offset: .36, easing: 'ease-in' },
      { transform: `translate(${exit * .3}px, 10px) scale(1.1, .9)`, offset: .53 },
      { transform: `translate(${exit * .55}px, -22px) rotate(${-inward * 12}deg)`, offset: .7 },
      { transform: `translate(${exit}px, 30px)` }
    ], options);
  }
  return [falling, departing].filter(Boolean);
}

// Fold the orbit back into view at the edges, especially over the search button.
function orbitCoordinate(point, offset, extent) {
  const margin = 30;
  const center = Math.max(margin, Math.min(point, extent - margin));
  const value = center + offset;
  if (value < margin) return 2 * margin - value;
  if (value > extent - margin) return 2 * (extent - margin) - value;
  return value;
}

function attack(arena, pointer, pieces, dialog, finish, bugSprite) {
  const roots = foregroundPieces(dialog).map(target => ({
    ...target, frame: pieces.some(piece => target.node.contains(piece.node))
  }));
  const targets = [...pieces, ...roots];
  const count = Math.max(innerWidth < 600 ? 15 : 24, targets.length);
  const bugs = Array.from({ length: count }, (_, i) => {
    const target = targets[i];
    const bug = document.createElement('span');
    bug.append(bugSprite());
    arena.append(bug);
    const angle = i * 2.4; // Distribute the pack around the pointer in a spiral.
    const radius = Math.sqrt(i / count) * Math.min(95, innerWidth / 5);
    // One pack gathers at the pointer, then scatters across the whole page.
    const wait = (i / count) * 750 + Math.random() * 220;
    return {
      bug, x: i % 2 ? -40 : innerWidth + 40, y: (i + 0.5) * innerHeight / count,
      angle, radius,
      target: target || { x: innerWidth * Math.random(), y: innerHeight * Math.random() },
      trick: target?.frame ? 'eat' : target ? ['chill', 'panic', 'eat'][i % 3] : (i % 2 ? 'panic' : 'eat'),
      arrive: 620 + wait * .35,
      scatter: 1700 + wait * .6,
      bite: 2350 + wait + Math.random() * 180,
      duration: 1200 + Math.random() * 250
    };
  });

  const animations = new Set();
  const start = performance.now();
  let last = start;
  let frame;
  let stopped = false;
  let remaining = count;

  function steal(bug) {
    bug.done = true;
    const theft = bite(bug, bugSprite);
    theft.forEach(animation => animations.add(animation));
    Promise.allSettled(theft.map(animation => animation.finished)).then(() => {
      theft.forEach(animation => animations.delete(animation));
      if (stopped) return;
      bug.target.node?.classList.add('swarm-eaten');
      if (!--remaining) finish();
    });
  }

  function move(now) {
    const elapsed = now - start;
    for (const b of bugs) {
      if (b.done) continue;
      const chase = elapsed < b.scatter;
      const timeLeft = (chase ? b.arrive : b.bite) - elapsed;
      const step = Math.min(1, (now - last) / Math.max(chase ? 65 : 1, timeLeft));
      const angle = b.angle + elapsed * .0016;
      const dx = (chase ? orbitCoordinate(pointer.x, b.radius * Math.cos(angle), innerWidth) : b.target.x) - b.x;
      const dy = (chase ? orbitCoordinate(pointer.y, b.radius * Math.sin(angle), innerHeight) : b.target.y) - b.y;
      b.x += dx * step;
      b.y += dy * step;
      const direction = dx < 0 ? -1 : 1;
      const tilt = Math.atan2(dy, Math.abs(dx)) * 0.6;
      b.bug.style.setProperty('--bug-facing', direction);
      b.bug.style.transform = `translate(${b.x}px, ${b.y}px) translate(-50%, -50%) rotate(${direction * tilt}rad)`;
      if (elapsed >= b.bite) steal(b);
    }
    last = now;
    frame = requestAnimationFrame(move);
  }
  move(start);
  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    for (const animation of animations) animation.cancel();
  };
}

function freezePage(dialog, finish) {
  const root = document.documentElement;
  const body = document.body;
  const bounds = body.getBoundingClientRect();
  for (const [name, value] of Object.entries({
    left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height
  })) body.style.setProperty(`--swarm-page-${name}`, `${value}px`);

  // Fixed content keeps its original viewport position without leaving a
  // scrollable document behind the modal, even for script-driven scrolling.
  root.classList.add('swarm-active');
  for (const child of body.children) {
    if (child !== dialog) child.inert = true;
  }
  const pause = event => {
    if (event.target instanceof HTMLMediaElement) event.target.pause();
  };
  document.addEventListener('play', pause, true);
  document.querySelectorAll('audio, video').forEach(media => {
    media.autoplay = false;
    media.pause();
  });

  const preventPan = event => {
    // Browser zoom remains available while page panning is disabled.
    if (event.ctrlKey || event.touches?.length > 1) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener('wheel', preventPan, { capture: true, passive: false });
  window.addEventListener('touchmove', preventPan, { capture: true, passive: false });
  const scrollKeys = new Set([' ', 'Spacebar', 'PageUp', 'PageDown', 'Home', 'End',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
  window.addEventListener('keydown', event => {
    event.stopImmediatePropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
    } else if (scrollKeys.has(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      dialog.focus({ preventScroll: true });
    }
  }, true);
  dialog.addEventListener('click', event => event.stopPropagation());
}

export function releaseSwarm(pointer, react, bugSprite) {
  if (document.querySelector('.bug-swarm')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'bug-swarm';
  dialog.setAttribute('aria-label', 'Bug swarm');
  dialog.setAttribute('closedby', 'none');
  // Keep the site's search shortcut from opening a second modal over this one.
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  const pieces = visiblePieces();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const chase = new AbortController();
  const { signal } = chase;
  let adviceShown = false;

  function showAdvice() {
    if (adviceShown || document.hidden || !signal.aborted || !dialog.open) return;
    adviceShown = true;
    react(reloadReplies, { overlay: dialog });
  }

  function finish() {
    if (signal.aborted) return;
    // Hide the entire original page before cancelling falling pieces so none
    // can flash back. This includes content that was never in the viewport.
    document.body.classList.add('swarm-destroyed');
    for (const { node } of pieces) node.classList.add('swarm-eaten');
    chase.abort();
    for (const animation of document.getAnimations()) {
      const target = animation.effect?.target;
      if (target instanceof Element && !dialog.contains(target)) animation.cancel();
    }
    document.querySelectorAll('iframe').forEach(frame => frame.remove());
    dialog.replaceChildren();
    dialog.setAttribute('aria-label', 'Bug swarm. Reload the page to restore it.');
    showAdvice();
    dialog.focus({ preventScroll: true });
  }

  document.body.append(dialog);
  freezePage(dialog, finish);
  dialog.showModal();
  dialog.addEventListener('close', () => {
    if (document.visibilityState !== 'visible') return;
    finish();
    dialog.showModal();
    showAdvice();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    adviceShown = false;
    finish();
    if (!dialog.open) dialog.showModal();
    showAdvice();
    dialog.focus({ preventScroll: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) showAdvice();
  });
  if (motion.matches) return finish();

  const arena = document.createElement('div');
  arena.className = 'swarm-arena';
  arena.setAttribute('aria-hidden', 'true');
  dialog.append(arena);
  const stop = attack(arena, pointer, pieces, dialog, finish, bugSprite);
  signal.addEventListener('abort', stop, { once: true });
  window.addEventListener('pagehide', finish, { signal });
  motion.addEventListener('change', finish, { signal });
}
