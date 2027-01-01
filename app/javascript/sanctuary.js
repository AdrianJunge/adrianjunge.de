import { bindDialogScrollLock } from 'site_search_launcher';

document.querySelectorAll('.sanctuary-dialog').forEach(bindDialogScrollLock);

// Keep the illustrations and games off the initial page load.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const portrait = document.querySelector('.landing-doge');
const homeCloud = portrait?.querySelector('.doge-thought');
const initialWelcome = homeCloud?.querySelector('span').textContent;
let welcome = initialWelcome;
const banner = document.querySelector('.cookie-banner');
const search = document.querySelector('[data-site-search-dialog]');
const emoji = document.querySelector('[data-release-bug]');
const pointer = {};
let cameo, reactionTimer, visitors, lastQuip;
let reaction = 0;
const swarmActive = () => document.documentElement.classList.contains('swarm-active');

const replyPools = {
  welcome: [
    initialWelcome || 'such bugs much hungry', 'will audit for snacks',
    'currently accepting cookie bounties', 'one cookie zero tracking', 'this audit needs snacks',
    'cookie consent enthusiast', 'crumbs count as a bounty',
    'Where’s my cookie?',
    'All cookies accepted!',
    'Bribes accepted in cookies',
    'Did someone say cookies?'
  ],
  'bug-released': [
    'much escape very unauthorized', 'there goes the warranty',
    'pls stop restocking the bugs', 'we talked about this', 'very open source of you',
    'Hey! That one was mine!',
    'Put it back. It pays my rent.',
    'I was saving that for lunch!',
    'Who let the bugs out?',
    'That one knows too much.',
    'Wow. Straight to production.',
    'At least give it a name.',
    'Please close the jar.',
    'There goes my emotional support bug.',
  ],
  'bug-fed': [
    'crunchy debugging delivered', 'zero regrets extra legs',
    'organic bug disposal', 'seconds are encouraged', 'no patch required',
    'Much protein. Bug free!',
    'Wait, this is my bug bounty?',
    'Tastes like spaghetti code.',
    'I hope that wasn’t a feature.',
    'Bug fixed. Evidence eaten.',
    'Next time, hold the legs.',
    'Five stars. Would debug again.',
    'Can I get fries with the next one?',
    'That one needed more ketchup.',
    'Is this why you keep writing bugs?'
  ],
  'code-copied': [
    'clipboard acquired', 'pls understand it first',
    'borrowed wisdom secured', 'stack overflow approved', 'run at own risk',
    'Much hacker. Very paste.',
    'Did you read it first?',
    'I hope you copied the imports.',
    'Looks like your code now.',
    'I’ll let you explain it in review.'
  ],
  'fix-zero': [
    'wow actual fix', 'such rare success', 'finally a quiet deployment',
    'pls screenshot this moment', 'no regressions in this economy', 'the bug count went down'
  ],
  'fix-one': [
    'same bug new management', 'one in one out', 'much fix very temporary',
    'ticket reopened already', 'just changed its username', 'pls try fixing it again'
  ],
  'fix-many': [
    'much regression', 'the bug brought friends', 'patch notes got longer',
    'such patch very productive', 'pls stop helping', 'we may need a bigger doge'
  ],
  'doge-woke': [
    'such nap very interrupted', 'five more minutes pls', 'was auditing with my eyes closed',
    'much awake very reluctant', 'that nap was in scope', 'pls file a wake up request',
    'Oh I was just debugging with my eyes shut.',
    'My nap timed out. Rude.',
    'Who deployed while I was asleep?!',
    'I dreamed the tests finally passed.',
    'Five more minutes. I’m still booting up.',
    'Was I barking in my sleep again?',
    'Such awake. Much regret.',
    'You woke me up for a typo?'
  ],
  'cookie-accepted': [
    'Much crunch. Zero cookies.',
    'Cookie deleted. No backups.',
    'Could you accept again?',
    'I ate the terms and conditions.',
    'I saved you half. Then I ate it.'
  ],
  'cookie-declined': [
    'Wow. Such willpower!',
    'I thought we were friends!',
    'Who put you in charge of my diet?',
    'Just one crumb? Final offer.',
    'Is there a manager I can bark at?'
  ],
  'cve-opened': [
    'Such CVE. Very vulnerable.',
    'Please tell me you’ve updated.',
    'I name my bugs. Adrian numbers his.',
    'One of these cost me a nap.'
  ],
  'missing-page': [
    'Wow. Much lost.',
    'Even I can’t fetch that.',
    'I swear it was here yesterday.',
    'If Adrian asks, you clicked it.'
  ],
  'rapid-clicks': [
    'Please, no brute force!',
    'Good news. Your mouse works.',
    'Do I look like a doorbell?',
    'So many clicks and still no treats.',
    'Easy there. The mouse has a family.'
  ],
  'retry': [
    'The bugs got away. Try again!',
    'I dropped the jar. Try again!',
    'The bugs called in sick. Try again!'
  ],
  'sleep': [
    'Zzz…',
    'Zzz… One more cookie…',
    'Zzz… The tests passed…',
    'Zzz… I caught it…',
    'Zzz… Deploy tomorrow…'
  ],
  'toxic-caught': [
    'wow now you are the bug', 'much hunter very hunted', 'the tweezers changed teams',
    'they found your hitbox', 'those tweezers pinch both ways', 'pls stop making this easy'
  ],
  'toxic-escaped': [
    'much escape very temporary', 'pls stop feeding them confidence', 'escaped with most of your dignity',
    'next time hold the blunt end', 'back to pretending you are in charge', 'try keeping the tweezers this time'
  ],
  'coup-won': [
    'Coup squashed. The bugs demand a recount.',
    'Every bug tagged. I supervised from here.',
    'The bug union has cancelled its victory parade.'
  ],
  'coup-lost': [
    'The bug union wins. I knew I should have joined.',
    'They regrouped. Their tiny meeting could have been an email.',
    'The bugs won this round. Please keep that out of the report.'
  ]
};
const fixReplies = [
  'Works on my machine. Want to borrow it?',
  'The tests passed. I skipped the hard ones.',
  'Git blame says it was me. I blame Git.',
  'I approved it. Reading it costs extra.',
  'Very patch. Much confidence.',
  'Ship it. My shift ends in five minutes.'
];
const splitReplies = [
  ['Wow, 0 new bugs? Nobody touch anything!', 'Wait. That actually worked?', 'No new bugs. There goes lunch.'],
  ['Only 1 new bug. We broke even.', 'Same bug. Fake moustache.', 'One new bug. Shift change!'],
  ['Oh look, 2 new bugs. Twins!', 'Buy one bug, get one for free!'],
  ['Aww, 3 new bugs. A whole litter!', 'Three new bugs. You’re outnumbered!'],
  ['Got 4 new bugs. One per paw.', 'Four new bugs. They formed a band.'],
  ['Great, 5 new bugs. There goes my weekend.', 'Five new bugs. Now hiring QA.'],
  ['Nice, 6 new bugs. A six-pack!', 'Six new bugs. We need a bigger jar.'],
  ['Lucky you, 7 new bugs!', 'Seven new bugs. One for each day.']
];

const replyBags = new Map();
if (initialWelcome) replyBags.set('welcome', { remaining: [], previous: initialWelcome });

function nextReply(event) {
  let state = replyBags.get(event);
  if (!state) {
    state = { remaining: [], previous: undefined };
    replyBags.set(event, state);
  }
  if (!state.remaining.length) {
    state.remaining = [...replyPools[event]];
    for (let index = state.remaining.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [state.remaining[index], state.remaining[other]] = [state.remaining[other], state.remaining[index]];
    }
    if (state.remaining.length > 1 && state.remaining[0] === state.previous) {
      [state.remaining[0], state.remaining[1]] = [state.remaining[1], state.remaining[0]];
    }
  }
  state.previous = state.remaining.shift();
  return state.previous;
}

function reactionMessage(event, count) {
  if (Array.isArray(event)) {
    const choices = event.filter(line => line !== lastQuip);
    return choices[Math.floor(Math.random() * choices.length)];
  }
  if (event === 'bug-fixed') {
    const outcome = count === 0 ? 'fix-zero' : count === 1 ? 'fix-one' : 'fix-many';
    const pool = `fix-${count}`;
    replyPools[pool] ??= [...replyPools[outcome], ...splitReplies[count], ...fixReplies];
    return `${nextReply(pool)} — 1 bug fixed ${count} new bug${count === 1 ? '' : 's'}`;
  }
  return Object.hasOwn(replyPools, event) ? nextReply(event) : event;
}

function positionHomeThought() {
  if (!portrait || document.hidden || swarmActive()) return;
  const face = portrait.getBoundingClientRect();
  const height = homeCloud.offsetHeight;
  const originalTop = face.bottom - parseFloat(getComputedStyle(homeCloud).bottom) - height;
  const top = Math.max(originalTop, document.getElementById('top-taskbar').getBoundingClientRect().bottom + 8);
  homeCloud.style.setProperty('--thought-offset-y', `${top - originalTop}px`);
  // A cloud may overlap the portrait at the viewport edge, but never the
  // affiliation links below it when the portrait is almost out of view.
  portrait.classList.toggle('thought-clipped', top + height > Math.min(face.bottom, innerHeight - 8));
}

function setThought(cloud, message, { event = 'message', count, animate = false } = {}) {
  const changed = cloud.querySelector('span').textContent !== message;
  cloud.querySelector('span').textContent = message;
  cloud.dataset.reaction = event;
  if (count === undefined) delete cloud.dataset.count;
  else cloud.dataset.count = String(count);
  if (cloud === homeCloud) {
    cloud.querySelector('.doge-cookie').toggleAttribute('hidden', event !== 'welcome');
    positionHomeThought();
  }
  if (!changed) return;
  cloud.getAnimations().filter(animation => animation.id === 'doge-thought-update').forEach(animation => animation.cancel());
  if (animate && !reducedMotion.matches) {
    const animation = cloud.animate([
      { transform: 'scale(.92)' },
      { transform: 'scale(1.045)', offset: .55 },
      { transform: 'scale(1)' }
    ], { duration: 340, easing: 'cubic-bezier(.2, .8, .25, 1)' });
    animation.id = 'doge-thought-update';
  }
}

// Keep the reply through the fade, even if hovering interrupts it.
function restoreWelcome() {
  if (portrait.classList.contains('napping')) return;
  if (getComputedStyle(homeCloud).visibility === 'hidden') {
    setThought(homeCloud, welcome, { event: 'welcome' });
  }
}

if (homeCloud) homeCloud.dataset.reaction = 'welcome';

if (portrait) {
  let positionFrame;
  const schedulePosition = () => {
    if (positionFrame !== undefined || document.hidden || swarmActive()) return;
    positionFrame = requestAnimationFrame(() => {
      positionFrame = undefined;
      positionHomeThought();
    });
  };
  const size = new ResizeObserver(schedulePosition);
  size.observe(homeCloud);
  size.observe(portrait);
  window.addEventListener('scroll', schedulePosition, { passive: true });
  window.addEventListener('resize', schedulePosition, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedulePosition(); });
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(positionFrame);
    positionFrame = undefined;
  });
  window.addEventListener('pageshow', event => { if (event.persisted) schedulePosition(); });
  positionHomeThought();

  let welcomeActive = portrait.matches(':hover, :has(:focus-visible)');
  const greet = () => {
    const active = portrait.matches(':hover, :has(:focus-visible), .keyboard-focused');
    const entered = active && !welcomeActive;
    welcomeActive = active;
    if (!entered || document.hidden || swarmActive() || document.querySelector('dialog[open]') ||
        portrait.matches('.reacting, .napping, .cameo-active')) return;
    welcome = nextReply('welcome');
    setThought(homeCloud, welcome, { event: 'welcome', animate: true });
  };
  for (const event of ['pointerenter', 'pointerleave']) {
    portrait.addEventListener(event, () => queueMicrotask(greet));
  }
  portrait.addEventListener('focusin', event => {
    // Keep the cloud eligible while Chromium moves keyboard focus between its controls.
    // Depending only on :focus-visible can hide the next Tab target during that move.
    if (event.target.matches(':focus-visible')) portrait.classList.add('keyboard-focused');
    queueMicrotask(greet);
  });
  portrait.addEventListener('focusout', event => {
    // Tabbing from the portrait link to its cloud is one continuous activation.
    if (portrait.contains(event.relatedTarget)) return;
    portrait.classList.remove('keyboard-focused');
    queueMicrotask(greet);
  });
  document.addEventListener('pointerdown', () => {
    portrait.classList.remove('keyboard-focused');
    queueMicrotask(greet);
  }, { capture: true, passive: true });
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
  reaction++;
  clearTimeout(reactionTimer);
  reactionTimer = undefined;
  cameo?.remove();
  cameo = undefined;
  if (portrait) {
    homeCloud.getAnimations().filter(animation => animation.id === 'doge-thought-update').forEach(animation => animation.cancel());
    portrait.classList.remove('reacting');
    restoreWelcome();
    portrait.classList.remove('cameo-active');
    portrait.querySelector('.doge-bite')?.remove();
  }
}

function finishReaction() {
  if (!cameo && homeCloud?.dataset.reaction === 'doge-woke' && portrait.matches(':hover, :has(:focus-visible)')) {
    resetDoge();
    setThought(homeCloud, welcome, { event: 'welcome', animate: true });
    return;
  }
  if (!cameo || reducedMotion.matches) return resetDoge();
  const leaving = cameo;
  leaving.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 450, easing: 'ease-in-out', fill: 'forwards'
  }).onfinish = () => {
    if (cameo === leaving) resetDoge();
  };
}

function portraitIsVisible() {
  const bounds = portrait?.getBoundingClientRect();
  return bounds && bounds.height > 0 && bounds.bottom <= innerHeight &&
    bounds.top >= document.getElementById('top-taskbar').getBoundingClientRect().bottom;
}

function portraitReplyFits(message, event) {
  if (!portraitIsVisible()) return false;
  // Measure this reply, including its wrapping, without changing the visible
  // welcome or the profile card. A visible face alone does not leave room for
  // a cloud above it when it sits just below the fixed navigation.
  const preview = homeCloud.cloneNode(true);
  preview.setAttribute('aria-hidden', 'true');
  preview.style.visibility = 'hidden';
  preview.style.pointerEvents = 'none';
  preview.style.setProperty('--thought-offset-y', '0px');
  preview.querySelector('span').textContent = message;
  preview.dataset.reaction = event;
  preview.querySelector('.doge-cookie').toggleAttribute('hidden', event !== 'welcome');
  portrait.append(preview);
  const bounds = preview.getBoundingClientRect();
  preview.remove();
  return bounds.top >= document.getElementById('top-taskbar').getBoundingClientRect().bottom + 8 &&
    bounds.left >= 8 && bounds.right <= innerWidth - 8;
}

function react(event, { snack, overlay, immediate = false, count, onlyIfIdle = false } = {}) {
  if (document.hidden || (!overlay && (swarmActive() || document.querySelector('dialog[open]')))) return;
  // Keep a fading or hovered reply intact when another bug escapes.
  if (onlyIfIdle && (reactionTimer !== undefined ||
      homeCloud && getComputedStyle(homeCloud).visibility !== 'hidden')) return;
  portrait?.classList.remove('napping');
  resetDoge();
  const currentReaction = reaction;
  const message = reactionMessage(event, count);
  const atHome = !overlay && portraitReplyFits(message, event);
  if (!atHome) {
    portrait?.classList.add('cameo-active');
    cameo = document.getElementById('doge-cameo').content.firstElementChild.cloneNode(true);
    if (overlay) cameo.removeAttribute('aria-hidden');
    (overlay ?? document.body).append(cameo);
  }
  const doge = atHome ? portrait : cameo;
  const cloud = doge.querySelector('.doge-thought');
  function showReply() {
    if (reaction !== currentReaction) return;
    lastQuip = message;
    setThought(cloud, message, { event: Object.hasOwn(replyPools, event) || event === 'bug-fixed' ? event : 'message', count, animate: true });
    if (atHome) portrait.classList.add('reacting');
    else cloud.hidden = false;
  }
  if (snack && !reducedMotion.matches) {
    const face = doge.querySelector('.doge-face');
    const bite = document.getElementById('doge-bite').content.firstElementChild.cloneNode(true);
    bite.querySelector('.doge-snack').append(snack);
    face.append(bite);
    bite.querySelector('.doge-mouth').addEventListener('animationend', event => {
      if (event.animationName === 'doge-chomp') bite.remove();
    }, { once: true });
    if (immediate) showReply();
    else {
      if (!atHome) cloud.hidden = true;
      bite.querySelector('.doge-snack').addEventListener('animationend', event => {
        if (event.animationName === 'doge-drop') showReply();
      });
    }
  } else showReply();
  reactionTimer = setTimeout(() => {
    if (reaction === currentReaction) finishReaction();
  }, snack ? 4800 : 2800);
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
  if (banner.returnValue === 'accept') react('cookie-accepted', { snack: banner.querySelector('svg').cloneNode(true) });
  if (banner.returnValue === 'decline') react('cookie-declined');
  banner.returnValue = '';
});

document.addEventListener('code:copied', () => react('code-copied'));
document.getElementById('cves')?.addEventListener('toggle', event => {
  if (event.target.open) react('cve-opened');
});
if (document.querySelector('.error-page')) react('missing-page');

let clicks = [];
document.addEventListener('click', event => {
  if (event.target.closest('button, a, input, summary, dialog, label')) return;
  clicks = clicks.filter(time => event.timeStamp - time < 1500);
  clicks.push(event.timeStamp);
  if (clicks.length >= 5) {
    clicks = [];
    react('rapid-clicks');
  }
});

if (portrait) {
  let napTimer;
  const nap = () => {
    if (document.hidden || swarmActive()) return;
    if (document.querySelector('dialog[open]:not(.bug-report)')) {
      napTimer = setTimeout(nap, 1000);
      return;
    }
    resetDoge();
    portrait.classList.add('napping');
    setThought(homeCloud, nextReply('sleep'), { event: 'sleep', animate: true });
  };
  const wake = event => {
    clearTimeout(napTimer);
    const sleeping = portrait.classList.contains('napping');
    portrait.classList.remove('napping');
    if (swarmActive()) return;
    if (sleeping) {
      const physicalInput = event?.isTrusted && ['pointermove', 'pointerdown', 'keydown', 'scroll'].includes(event.type);
      if (physicalInput && !document.hidden && portraitIsVisible()) {
        react('doge-woke');
      } else {
        resetDoge();
        if (portrait.matches(':hover, :has(:focus-visible)')) {
          setThought(homeCloud, welcome, { event: 'welcome' });
        }
      }
    }
    if (document.hidden || swarmActive()) return;
    napTimer = setTimeout(nap, 60000);
  };
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'visibilitychange']) {
    document.addEventListener(event, wake, { passive: true });
  }
  window.addEventListener('pagehide', () => clearTimeout(napTimer));
  window.addEventListener('pageshow', event => { if (event.persisted) wake(); });
  wake();
}

let colonyLoad;
let moduleRetry = 0;
let bugActivity = 0;

async function currentImports() {
  const response = await fetch('/importmap.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not refresh the import map');
  return (await response.json()).imports;
}

function loadModules(names) {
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
  return Promise.all(names.map(load));
}

function bugs() {
  // Share one load across rapid clicks, but let each click release its own bug.
  return colonyLoad ??= loadModules(['roaming_bugs', 'bug_sprite', 'bug_hunt', 'toxic_bugs']).then(([{ createColony }, { bugSprite }, { createBugHunt }, { createToxicBugs }]) => {
    visitors = createColony({ react, reducedMotion, pointer, bugSprite, createBugHunt, createToxicBugs });
    return visitors;
  }, () => {
    colonyLoad = undefined;
    return null;
  });
}

if (emoji) {
  emoji.hidden = false;
  emoji.addEventListener('click', async () => {
    const activity = bugActivity;
    const game = await bugs();
    if (activity !== bugActivity || document.hidden || swarmActive()) return;
    if (!game) return react('retry', { onlyIfIdle: true });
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
  if (paused || document.hidden || swarmActive()) return;
  visitTimer = setTimeout(async () => {
    const activity = bugActivity;
    const colony = await bugs();
    if (activity !== bugActivity || paused || document.hidden || swarmActive()) return;
    if (!document.querySelector('dialog[open]:not(.bug-report)')) colony?.visit();
    scheduleVisitor(12000 + Math.random() * 6000);
  }, delay);
}

function syncVisitors(readPreference = false) {
  if (swarmActive()) return;
  if (readPreference) {
    try { paused = sessionStorage.getItem('bugs-paused') !== 'no'; } catch { /* Use the in-page choice. */ }
  }
  pause.textContent = paused ? 'Resume bugs' : 'Pause bugs';
  if (paused) {
    bugActivity++;
    visitors?.clear();
  }
  scheduleVisitor(0);
}

pause.addEventListener('click', () => {
  paused = !paused;
  try { sessionStorage.setItem('bugs-paused', paused ? 'yes' : 'no'); } catch { /* Storage is optional. */ }
  syncVisitors();
});

function quiet() {
  bugActivity++;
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
const swarmCaption = invite.querySelector('span');
const idleSwarmCaption = swarmCaption.textContent;
const wantsSwarm = () => /^(bugs?!?|bug swarm|🐛|release the bugs)$/iu.test(input.value.trim());
let swarmModules, swarmRequest = 0, gatheringSwarm = false;

function cancelSwarmRequest() {
  swarmRequest++;
  gatheringSwarm = false;
  invite.disabled = false;
  invite.removeAttribute('aria-busy');
  swarmCaption.textContent = idleSwarmCaption;
}

search.addEventListener('close', cancelSwarmRequest);
window.addEventListener('pagehide', cancelSwarmRequest);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelSwarmRequest();
});
// A stationary mouse may send no events after a reload followed by Ctrl+K.
// Keep just the last mouse position in this tab, and follow it through both dialogs.
function rememberPointer(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.type = event.pointerType;
  if (event.pointerType === 'touch') pointer.touchAt = performance.now();
}
for (const type of ['pointerover', 'pointermove', 'pointerdown']) {
  window.addEventListener(type, rememberPointer, { capture: true, passive: true });
}
window.addEventListener('pagehide', () => {
  if (pointer.type === 'mouse') {
    try { sessionStorage.setItem('swarm-pointer', JSON.stringify([pointer.x, pointer.y])); } catch { /* Storage is optional. */ }
  }
  forgetPointer();
});

// Native scrolling cancels Pointer Events. Passive Touch Events keep the
// visual visitors informed without capturing a finger or changing gestures.
function rememberTouch(event) {
  const touch = event.touches[0];
  if (touch) rememberPointer({ clientX: touch.clientX, clientY: touch.clientY, pointerType: 'touch' });
}
for (const type of ['touchstart', 'touchmove']) {
  window.addEventListener(type, rememberTouch, { capture: true, passive: true });
}
function forgetPointer() {
  pointer.type = 'unknown';
  pointer.touchAt = 0;
}
window.addEventListener('blur', forgetPointer);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) forgetPointer();
});

async function swarm() {
  if (!search.open || gatheringSwarm || swarmActive()) return;
  const request = ++swarmRequest;
  gatheringSwarm = true;
  invite.hidden = false;
  invite.disabled = true;
  invite.setAttribute('aria-busy', 'true');
  swarmCaption.textContent = 'Gathering bugs…';
  let releaseSwarm, bugSprite;
  try {
    swarmModules ??= loadModules(['bug_swarm', 'bug_sprite']).catch(error => {
      swarmModules = undefined;
      throw error;
    });
    [{ releaseSwarm }, { bugSprite }] = await swarmModules;
  } catch {
    if (request !== swarmRequest || !search.open || document.hidden) return;
    cancelSwarmRequest();
    invite.hidden = false;
    swarmCaption.textContent = 'The bugs got away · try again';
    search.querySelector('[data-site-search-status]').textContent = 'The bugs got away. Please try again.';
    return;
  }
  if (request !== swarmRequest || !search.open || document.hidden) return;
  search.addEventListener('close', () => {
    if (search.open || document.hidden) return;
    quiet();
    if (pointer.x === undefined) {
      try {
        const [x, y] = JSON.parse(sessionStorage.getItem('swarm-pointer') || '[]');
        if (Number.isFinite(x) && Number.isFinite(y)) Object.assign(pointer, { x, y });
      } catch { /* Fall back to the middle of the viewport. */ }
    }
    pointer.x ??= innerWidth / 2;
    pointer.y ??= innerHeight / 2;
    releaseSwarm(pointer, react, bugSprite);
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
  cancelSwarmRequest();
  invite.hidden = !wantsSwarm();
  // An explicit incantation skips the invitation. Longer ordinary searches stay usable.
  if (!event.isComposing && /^(bugs?!|release the bugs)$/iu.test(input.value.trim())) swarm();
});
search.querySelector('[data-site-search-clear]').addEventListener('click', () => {
  cancelSwarmRequest();
  invite.hidden = true;
});
search.addEventListener('toggle', () => { invite.hidden = !wantsSwarm(); });
