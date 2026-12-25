import { bugSprite } from 'bug_sprite';

const reloadReplies = [
  'Please reload before Adrian notices!',
  'Quick, reload! I’ll hide the crumbs.',
  'Hit reload. I’ll mark it as fixed.',
  'Reload the page. We were never here.',
  'I’ll blame the bugs. You hit reload.'
];

// Measure once, before the attack. A card and its children should fall as one piece.
function visiblePieces(limit) {
  const pieces = [];
  for (const node of document.querySelectorAll(`
      .taskbar-item, .landing-hero-copy > *, .landing-profile-panel, .aboutme-stat,
      .content-hero, .content-filter-panel, [data-filter-card], .profile-card, .footer-link,
      main :is(h1, h2, h3, p, pre, figure, summary, .post-meta)`)) {
    if (pieces.some(piece => piece.node.contains(node))) continue;
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom < 0 || box.top > innerHeight || box.height > innerHeight) continue;
    const top = Math.max(box.top, 0);
    const x = box.left + box.width * (0.3 + Math.random() * 0.4);
    pieces.push({ node, x, y: (top + Math.min(box.bottom, innerHeight)) / 2 });
    if (pieces.length === limit) break;
  }
  return pieces;
}

function bite({ bug, target, trick, duration }) {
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
  const falling = node?.animate(fall, options);
  // Hide each stolen piece as its own fall ends. A finished animation can
  // release its fill before the whole swarm has finished attacking.
  if (falling) falling.onfinish = () => node.classList.add('swarm-eaten');
  const sprite = bugSprite(trick);
  bug.style.setProperty('--bug-facing', trick === 'eat' ? -inward : inward);
  bug.replaceChildren(sprite);
  bug.classList.add('swarm-bite');
  bug.style.translate = `calc(${x}px - 50%) calc(${y}px - 50%)`;
  bug.style.transform = 'none';

  if (trick === 'chill') {
    // The rider and the piece use the very same keyframes.
    bug.animate(fall, options);
  } else if (trick === 'panic') {
    const jump = Math.min(115, Math.max(0, y - 25));
    bug.animate([
      ...tug, { ...lift, easing: 'ease-out' },
      { transform: `translate(${inward * 9}vw, ${-jump}px) rotate(${inward * 170}deg)`, offset: .44, easing: 'ease-in' },
      { transform: `translate(${inward * 18}vw, ${innerHeight - y - 25}px) rotate(${inward * 360}deg) scale(1.14, .8)`, offset: .76 },
      { transform: `translate(${inward * 22}vw, ${innerHeight - y - 85}px) rotate(${inward * 395}deg)`, offset: .86 },
      { transform: `translate(${inward * 28}vw, ${innerHeight - y + 55}px) rotate(${inward * 465}deg)` }
    ], options);
  } else {
    const exit = inward > 0 ? -x - 60 : innerWidth - x + 60;
    bug.animate([
      ...tug, { ...lift, easing: 'ease-out' },
      { transform: `translate(${exit * .1}px, -25px) rotate(${inward * 18}deg)`, offset: .36, easing: 'ease-in' },
      { transform: `translate(${exit * .3}px, 10px) scale(1.1, .9)`, offset: .53 },
      { transform: `translate(${exit * .55}px, -22px) rotate(${-inward * 12}deg)`, offset: .7 },
      { transform: `translate(${exit}px, 30px)` }
    ], options);
  }
  return falling;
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

function attack(arena, pointer, count, pieces, finish) {
  const bugs = Array.from({ length: count }, (_, i) => {
    const bug = document.createElement('span');
    bug.append(bugSprite());
    arena.append(bug);
    const angle = i * 2.4; // Distribute the pack around the pointer in a spiral.
    const radius = Math.sqrt(i / count) * Math.min(95, innerWidth / 5);
    // Send successive waves from the toolbar down through the page.
    const wait = (i / count) * 750 + Math.random() * 220;
    return {
      bug, x: i % 2 ? -40 : innerWidth + 40, y: (i + 0.5) * innerHeight / count,
      angle, radius,
      target: pieces[i] || { x: innerWidth * Math.random(), y: innerHeight * Math.random() },
      trick: pieces[i] ? ['chill', 'panic', 'eat'][i % 3] : (i % 2 ? 'panic' : 'eat'),
      arrive: 620 + wait * .35, scatter: 1700 + wait * .6, bite: 2350 + wait + Math.random() * 180,
      duration: 1200 + Math.random() * 250
    };
  });

  const falling = [];
  const end = Math.max(...bugs.map(b => b.bite + b.duration));
  const start = performance.now();
  let last = start;
  let frame;
  function move(now) {
    const elapsed = now - start;
    if (elapsed > end) return finish();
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
      if (elapsed >= b.bite) {
        b.done = true;
        const piece = bite(b);
        if (piece) falling.push(piece);
      }
    }
    last = now;
    frame = requestAnimationFrame(move);
  }
  move(start);
  return () => {
    cancelAnimationFrame(frame);
    for (const animation of falling) animation.cancel();
  };
}

export function releaseSwarm(pointer, react) {
  if (document.querySelector('.bug-swarm')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'bug-swarm';
  dialog.setAttribute('aria-label', 'Bug swarm');
  // Keep the site's search shortcut from opening a second modal over this one.
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  const count = innerWidth < 600 ? 15 : 24;
  const pieces = visiblePieces(count);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const chase = new AbortController();
  const { signal } = chase;

  function finish() {
    if (signal.aborted) return;
    // Keep the holes in the original layout when the falling animations stop.
    for (const { node } of pieces) node.classList.add('swarm-eaten');
    chase.abort();
    dialog.replaceChildren();
    dialog.setAttribute('aria-label', 'Bug swarm. Reload the page to restore it.');
    react(reloadReplies, { overlay: dialog });
    dialog.focus({ preventScroll: true });
  }

  document.body.append(dialog);
  dialog.showModal();
  if (motion.matches) return finish();

  const arena = document.createElement('div');
  arena.className = 'swarm-arena';
  arena.setAttribute('aria-hidden', 'true');
  dialog.append(arena);
  const stop = attack(arena, pointer, count, pieces, finish);
  signal.addEventListener('abort', stop, { once: true });
  window.addEventListener('pagehide', finish, { signal });
  motion.addEventListener('change', finish, { signal });
}
