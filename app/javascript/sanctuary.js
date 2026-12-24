// Keep the illustrations and games off the initial page load.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const portrait = document.querySelector('.landing-doge');
const homeCloud = portrait?.querySelector('.doge-thought');
const welcome = homeCloud?.querySelector('span').textContent;
const banner = document.querySelector('.cookie-banner');
const search = document.querySelector('[data-site-search-dialog]');
const emoji = document.querySelector('[data-release-bug]');
let cameo, reactionTimer, visitors, lastQuip;

function setThought(cloud, message) {
  cloud.querySelector('span').textContent = message;
  if (cloud === homeCloud) cloud.querySelector('.doge-cookie').toggleAttribute('hidden', message !== welcome);
}

// Keep the reply through the fade, even if hovering interrupts it.
function restoreWelcome() {
  if (portrait.classList.contains('napping') || getComputedStyle(homeCloud).visibility === 'hidden') {
    setThought(homeCloud, welcome);
  }
}

homeCloud?.addEventListener('transitionend', event => {
  if (event.target === homeCloud && event.propertyName === 'visibility') restoreWelcome();
});
// Reduced motion has no transitionend when the pointer or focus leaves.
for (const event of ['pointerleave', 'focusout']) {
  portrait?.addEventListener(event, () => {
    if (reducedMotion.matches) requestAnimationFrame(restoreWelcome);
  });
}

function resetDoge() {
  clearTimeout(reactionTimer);
  reactionTimer = undefined;
  cameo?.remove();
  cameo = undefined;
  if (portrait) {
    portrait.classList.remove('reacting');
    restoreWelcome();
    portrait.querySelector('.doge-bite')?.remove();
  }
}

function finishReaction() {
  if (!cameo || reducedMotion.matches) return resetDoge();
  const leaving = cameo;
  leaving.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 450, easing: 'ease-in-out', fill: 'forwards'
  }).onfinish = () => {
    if (cameo === leaving) resetDoge();
  };
}

function react(message, { snack, overlay, onlyIfIdle } = {}) {
  if (document.hidden || (!overlay && document.querySelector('dialog[open]'))) return;
  // The portrait can still be fading or held open by hover after its timer expires.
  if (onlyIfIdle && (reactionTimer !== undefined || (homeCloud && getComputedStyle(homeCloud).visibility !== 'hidden'))) return;
  if (Array.isArray(message)) {
    const choices = message.filter(line => line !== lastQuip);
    lastQuip = choices[Math.floor(Math.random() * choices.length)];
    message = lastQuip;
  }
  resetDoge();
  const bounds = portrait?.getBoundingClientRect();
  const atHome = !overlay && bounds && bounds.bottom <= innerHeight &&
    bounds.top >= document.getElementById('top-taskbar').getBoundingClientRect().bottom;
  if (!atHome) {
    cameo = document.getElementById('doge-cameo').content.firstElementChild.cloneNode(true);
    if (overlay) cameo.removeAttribute('aria-hidden');
    (overlay ?? document.body).append(cameo);
  }
  const doge = atHome ? portrait : cameo;
  const cloud = doge.querySelector('.doge-thought');
  function showReply() {
    setThought(cloud, message);
    if (atHome) portrait.classList.add('reacting');
    else cloud.hidden = false;
  }
  if (snack && !reducedMotion.matches) {
    const face = doge.querySelector('.doge-face');
    const bite = document.getElementById('doge-bite').content.firstElementChild.cloneNode(true);
    bite.querySelector('.doge-snack').append(snack);
    face.append(bite);
    if (!atHome) cloud.hidden = true;
    bite.querySelector('.doge-snack').addEventListener('animationend', event => {
      if (event.animationName === 'doge-drop') showReply();
    });
  } else showReply();
  reactionTimer = setTimeout(finishReaction, snack ? 4200 : 2800);
}

document.querySelectorAll('[data-cookie]').forEach(button => {
  button.disabled = false;
  button.addEventListener('click', event => {
    resetDoge();
    // WebKit can restore :focus-visible to the cloud after a mouse click.
    // Keep focus restoration for keyboard users who tabbed to it.
    if (event.detail > 0 && portrait?.contains(button)) button.blur();
    banner.showModal();
  });
});
banner.addEventListener('close', () => {
  if (banner.returnValue === 'accept') react('Much crunch. Zero cookies.', { snack: banner.querySelector('svg').cloneNode(true) });
  if (banner.returnValue === 'decline') react('Wow. Such willpower!');
  banner.returnValue = '';
});

document.addEventListener('code:copied', () => react('Much hacker. Very paste.'));
document.getElementById('cves')?.addEventListener('toggle', event => {
  if (event.target.open) react('Such CVE. Very vulnerable.');
});
if (document.querySelector('.error-page')) react('Wow. Much lost.');

let clicks = [];
document.addEventListener('click', event => {
  if (event.target.closest('button, a, input, summary, dialog, label')) return;
  clicks = clicks.filter(time => event.timeStamp - time < 1500);
  clicks.push(event.timeStamp);
  if (clicks.length >= 5) {
    clicks = [];
    react('Please, no brute force!');
  }
});

if (portrait) {
  const wakeReplies = [
    'Oh I was just debugging with my eyes shut.',
    'My nap timed out. Rude.',
    'Who deployed while I was asleep?!',
    'I dreamed the tests finally passed.',
    'Five more minutes. I’m still booting up.',
    'Was I barking in my sleep again?',
    'Such awake. Much regret.',
    'You woke me up for a typo?'
  ];
  let napTimer;
  const wake = () => {
    clearTimeout(napTimer);
    if (portrait.classList.contains('napping')) {
      if (document.hidden) resetDoge();
      else react(wakeReplies);
      portrait.classList.remove('napping');
    }
    if (document.hidden) return;
    napTimer = setTimeout(() => {
      if (document.querySelector('dialog[open]')) return;
      portrait.classList.add('napping');
      setThought(homeCloud, 'Zzz…');
    }, 60000);
  };
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'visibilitychange']) {
    document.addEventListener(event, wake, { passive: true });
  }
  wake();
}

let colonyLoad;
let moduleRetry = 0;

async function currentImports() {
  const response = await fetch('/importmap.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not refresh the import map');
  return (await response.json()).imports;
}

function loadBugModules() {
  let refresh;
  async function load(name) {
    try {
      return await import(name);
    } catch {
      // The tab may have outlived its asset URLs. Even if the URL is unchanged,
      // use a fresh one because browsers can remember a failed module fetch.
      refresh ??= currentImports();
      const imports = await refresh;
      return import(`${imports[name]}?retry=${++moduleRetry}`);
    }
  }
  return Promise.all([load('roaming_bugs'), load('bug_sprite')]);
}

function bugs() {
  // Share one load across rapid clicks, but let each click release its own bug.
  return colonyLoad ??= loadBugModules().then(([{ createColony }, { bugSprite }]) => {
    visitors = createColony({ react, reducedMotion, bugSprite });
    return visitors;
  }, () => {
    colonyLoad = undefined;
    return null;
  });
}

if (emoji) {
  emoji.hidden = false;
  emoji.addEventListener('click', async () => {
    const game = await bugs();
    if (!game) return react('The bugs got away. Try again!', { onlyIfIdle: true });
    const { left, top, width, height } = emoji.getBoundingClientRect();
    game.release(left + width / 2, top + height / 2, { source: emoji.parentElement });
  });
}

const pause = document.querySelector('[data-pause-bugs]');
document.querySelector('.sanctuary-links').hidden = false;
let paused = true;
let visitTimer;

function scheduleVisitor(delay) {
  clearTimeout(visitTimer);
  if (paused || document.hidden) return;
  visitTimer = setTimeout(async () => {
    const colony = await bugs();
    if (paused || document.hidden) return;
    if (!document.querySelector('dialog[open]')) colony?.visit();
    scheduleVisitor(12000 + Math.random() * 6000);
  }, delay);
}

function syncVisitors(readPreference = false) {
  if (readPreference) {
    try { paused = sessionStorage.getItem('bugs-paused') !== 'no'; } catch { /* Use the in-page choice. */ }
  }
  pause.textContent = paused ? 'Resume bugs' : 'Pause bugs';
  if (paused) visitors?.clear();
  scheduleVisitor(0);
}

pause.addEventListener('click', () => {
  paused = !paused;
  try { sessionStorage.setItem('bugs-paused', paused ? 'yes' : 'no'); } catch { /* Storage is optional. */ }
  syncVisitors();
});

function quiet() {
  clearTimeout(visitTimer);
  resetDoge();
  visitors?.clear();
}
syncVisitors(true);
window.addEventListener('pagehide', quiet);
window.addEventListener('pageshow', event => { if (event.persisted) syncVisitors(true); });
reducedMotion.addEventListener('change', () => {
  quiet();
  scheduleVisitor(0);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) quiet();
  else scheduleVisitor(0);
});

// Let the search launcher restore focus and unlock scrolling before opening a game.
const input = search.querySelector('[data-site-search-query]');
const invite = search.querySelector('.swarm-invite');
const wantsSwarm = () => /^(bugs?|bug swarm|🐛)$/iu.test(input.value.trim());
// A stationary mouse may send no events after a reload followed by Ctrl+K.
// Keep just the last mouse position in this tab, and follow it through both dialogs.
const pointer = {};
function rememberPointer(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.type = event.pointerType;
}
for (const type of ['pointerover', 'pointermove', 'pointerdown']) {
  window.addEventListener(type, rememberPointer, { capture: true, passive: true });
}
window.addEventListener('pagehide', () => {
  if (pointer.type !== 'mouse') return;
  try { sessionStorage.setItem('swarm-pointer', JSON.stringify([pointer.x, pointer.y])); } catch { /* Storage is optional. */ }
});

function swarm() {
  if (!search.open) return;
  search.addEventListener('close', async () => {
    quiet();
    const { releaseSwarm } = await import('bug_swarm');
    if (pointer.x === undefined) {
      try {
        const [x, y] = JSON.parse(sessionStorage.getItem('swarm-pointer') || '[]');
        if (Number.isFinite(x) && Number.isFinite(y)) Object.assign(pointer, { x, y });
      } catch { /* Fall back to the middle of the viewport. */ }
    }
    pointer.x ??= innerWidth / 2;
    pointer.y ??= innerHeight / 2;
    releaseSwarm(pointer, react);
  }, { once: true });
  search.close();
}
invite.addEventListener('click', swarm);
input.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing || !wantsSwarm()) return;
  event.preventDefault();
  swarm();
});
input.addEventListener('input', event => {
  invite.hidden = !wantsSwarm();
  // An explicit incantation skips the invitation. Longer ordinary searches stay usable.
  if (!event.isComposing && /^(bugs?!|release the bugs)$/iu.test(input.value.trim())) swarm();
});
search.querySelector('[data-site-search-clear]').addEventListener('click', () => { invite.hidden = true; });
search.addEventListener('toggle', () => { invite.hidden = !wantsSwarm(); });
