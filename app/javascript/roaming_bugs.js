const activities = ['look', 'sleep', 'chill', 'drink', 'eat', 'shower'];
const shells = ['var(--bug-sky)', 'var(--bug-mint)', 'var(--bug-ice)', 'var(--bug-blue)'];
const escapeReplies = [
  'Hey! That one was mine!',
  'Put it back. It pays my rent.',
  'I was saving that for lunch!',
  'Who let the bugs out?',
  'That one knows too much.',
  'Wow. Straight to production.',
  'At least give it a name.',
  'Please close the jar.',
  'There goes my emotional support bug.',
];
const fixReplies = [
  'Works on my machine. Want to borrow it?',
  'The tests passed. I skipped the hard ones.',
  'Git blame says it was me. I blame Git.',
  'I approved it. Reading it costs extra.',
  'Very patch. Much confidence.',
  'Ship it. My shift ends in five minutes.'
];
const feedReplies = [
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
];
const splitReplies = [
  ['Wow, 0 new bugs? Nobody touch anything!', 'Wait. That actually worked?', 'No new bugs. There goes lunch.'],
  ['Just 1 new bug. We broke even.', 'Same bug. Fake moustache.', 'One new bug. Shift change!'],
  ['Oh look, 2 new bugs. Twins!', 'Buy one bug, get one for free!'],
  ['Aww, 3 new bugs. A whole litter!', 'Three new bugs. You’re outnumbered!'],
  ['Got 4 new bugs. One per paw.', 'Four new bugs. They formed a band.'],
  ['Great, 5 new bugs. There goes my weekend.', 'Five new bugs. Now hiring QA.'],
  ['Nice, 6 new bugs. A six-pack!', 'Six new bugs. We need a bigger jar.'],
  ['Lucky you, 7 new bugs!', 'Seven new bugs. One for each day.']
];

function repliesForFix(count) {
  const result = `${count} new bug${count === 1 ? '' : 's'}`;
  return [
    ...splitReplies[count],
    `You fixed one. I found ${result}.`,
    `So, ${result}. As planned, right?`,
    `Great, ${result}. Updating my résumé.`,
    ...fixReplies
  ];
}

const verdicts = [
  ['Closed as duplicate', 'Thanks for confirming we still haven’t fixed this.'],
  ['Third-party bug', 'The feature is ours. The bug is theirs.'],
  ['Out of scope', 'It was in scope when you reported it. We fixed that.'],
  ['Intended behavior', 'Try refreshing the docs. It’s in there now.'],
  ['Informational', 'We’ve learned a lot. You’ve earned nothing.'],
  ['Already tracked internally', 'The original ticket is old enough to vote.'],
  ['Unable to reproduce', 'We tried the first two steps and everything looked fine.'],
  ['Won’t fix', 'Glad at least one of us cares this much.'],
  ['Low severity', 'We checked the budget. It’s a low.'],
  ['Bounty approved', 'Nice find! Your bounty should arrive in roughly 90 business days.'],
  ['False positive', 'We ran your demo three times. It only worked three times.'],
  ['Unrealistic PoC', 'Your exact copy of mainnet isn’t quite close enough to mainnet.'],
  ['Eligible for mediation', 'Don’t like our verdict? Request mediation for just $250.'],
  ['Theoretical impact', 'Let’s wait until someone actually exploits it.'],
  ['Daily submission limit reached', 'Please ask the remaining bugs to come back tomorrow.'],
  ['Program paused', 'Interesting timing. We paused the program 42 seconds ago.'],
  ['Best practices only', 'We’ve marked it as a nice-to-have. Like security.'],
  ['Insufficient reputation', 'Please find more bugs before we let you report bugs.'],
  ['KYC required', 'Just your passport, a selfie and your bank PIN.'],
  ['Program policy violation', 'You were supposed to find the bug without triggering it.'],
  ['Unrealistic preconditions', 'This requires an attacker with internet access.'],
  ['Bounty split', 'We’ve split the bounty equally between you and the 42 people we notified internally.'],
  ['Economically infeasible', 'Nobody has that much money. Please stop mentioning flash loans.'],
  ['Requires user interaction', 'Our users would never click a suspicious link.'],
  ['Under legal review', 'Our lawyers are checking whether it’s cheaper to sue you.'],
  ['Automated rejection', 'Your report was rejected by our AI with 42% confidence and 0% understanding.'],
  ['Closed due to inactivity', 'We took four months to reply. You had the weekend.'],
  ['Single root cause', 'The same bug affects  endpoints. We’ll pay for one.'],
  ['Unsupported version', 'We stopped supporting that version. We still run it, though.'],
  ['Non-default configuration', 'Disabled by default. Enabled in step two of our installation guide.'],
  ['Publicly available information', 'Well, it’s public now.'],
  ['Test environment only', 'Those are dummy accounts. Please don’t log out the customers using them.'],
  ['Missing version information', '“Latest” was a different version when we finally opened your report.'],
  ['Submission fee required', 'Please pay $100 for the privilege of working for free.'],
  ['Bounty capped', 'Millions in customer funds at risk. Unfortunately, our generosity is capped at $1,337.'],
  ['No bounty awarded', 'We put it to a vote. Finance won.'],
  ['Paid in native tokens', 'We paid your $1,337 bounty in 3,141 native tokens. They’re worth $42 now. Combined.'],
  ['Payout method pending', 'Cash or tokens? We’ll pick whichever costs us less.'],
  ['Customer data leaked', 'We never told our customers. That’s what “Have I Been Pwned” is for.'],
  ['Escalated', 'Your report is now being ignored by someone more senior.'],
  ['Report acknowledged', 'Our average first response time is six minutes. We don’t track the second.'],
  ['Reputation points awarded', 'We hope your landlord accepts points.'],
  ['Video PoC required', 'Could you film yourself reading us the reproduction steps?']
];
const radius = 30;
const dodgeDistance = 95;
const clamp = (n, extent, margin = radius) => Math.max(margin, Math.min(n, extent - margin));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function escapeGoal(bug, pointer) {
  const away = Math.atan2(bug.y - pointer.y, bug.x - pointer.x);
  // At an edge, turn along it instead of running into the boundary.
  const destinations = [away, away + Math.PI / 2, away - Math.PI / 2].map(angle => ({
    x: clamp(bug.x + 260 * Math.cos(angle), innerWidth),
    y: clamp(bug.y + 260 * Math.sin(angle), innerHeight)
  }));
  return destinations.reduce((best, point) => distance(point, pointer) > distance(best, pointer) ? point : best);
}

function overControl({ x, y }) {
  return document.elementsFromPoint(x, y).some(node =>
    node.matches('a, button:not(.escaped-bug), input, textarea, select, summary, [role="button"]'));
}

function puff(x, y) {
  const burst = document.createElement('span');
  burst.className = 'bug-puff';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = x + 'px';
  burst.style.top = y + 'px';
  for (const [dx, dy] of [[-21, -32], [8, -49], [24, -23], [39, 15], [12, 31], [-19, 39], [-35, 13]]) {
    const wisp = document.createElement('span');
    wisp.style.setProperty('--dx', dx + 'px');
    wisp.style.setProperty('--dy', dy + 'px');
    burst.append(wisp);
  }
  document.body.append(burst);
  const animations = burst.getAnimations({ subtree: true });
  Promise.allSettled(animations.map(animation => animation.finished)).then(() => burst.remove());
}

function render({ button, x, y, facing }) {
  // Place the beetle in the viewport before applying its local split animation.
  button.style.translate = `${x - radius}px ${y - radius}px`;
  button.style.setProperty('--bug-facing', facing);
}

// Move the beetle itself along the arc so a midair catch uses its actual position.
function jump(bug, now) {
  const { x, y, start } = bug.jump;
  const t = clamp((now - start - 80) / 440, 1, 0);
  const height = Math.min(68, Math.max(0, y - 100));
  bug.x = x + bug.facing * 90 * t;
  bug.y = y - 4 * height * t * (1 - t);
  bug.button.style.scale = t < 1 ? Math.min(1, t * 3) : '';
  render(bug);
  if (t === 1) bug.jump = null;
}

export function createColony({ react, reducedMotion, bugSprite }) {
  const report = document.querySelector('.bug-report');
  const bugs = new Set();
  let pointer, frame, lastTime, caught;
  let nextShell = 0;

  function pose(bug, activity, duration) {
    bug.remaining = duration;
    if (bug.button.dataset.activity === activity) return;
    bug.button.dataset.activity = activity;
    bug.button.replaceChildren(bugSprite(activity));
  }

  function onCatch(bug) {
    const [title, reason] = bug.verdict;
    caught = bug;
    const specimen = report.querySelector('.bug-specimen');
    specimen.style.setProperty('--bug-shell', bug.shell);
    specimen.replaceChildren(bugSprite(bug.button.dataset.activity));
    report.querySelector('h2').textContent = title;
    report.querySelector('p').textContent = reason;
    report.showModal();
  }

  report.addEventListener('close', () => {
    const { x, y, shell, verdict } = caught;
    caught = undefined;
    if (report.returnValue === 'fix') {
      const count = Math.floor(Math.random() * 8);
      if (!reducedMotion.matches) puff(x, y);
      release(x, y, { split: true, count });
      react(repliesForFix(count));
    } else if (report.returnValue === 'feed') {
      const snack = bugSprite('panic');
      snack.style.setProperty('--bug-shell', shell);
      react(feedReplies, { snack });
    } else release(x, y, { shell, verdict });
    report.returnValue = '';
  });

  function remove(bug) {
    clearTimeout(bug.timer);
    bug.button.remove();
    bugs.delete(bug);
    if (bugs.size) return;
    document.removeEventListener('pointermove', observe);
    cancelAnimationFrame(frame);
    frame = pointer = lastTime = undefined;
  }

  function observe(event) {
    if (event.pointerType !== 'mouse') return;
    const previous = pointer;
    pointer = { x: event.clientX, y: event.clientY };
    for (const bug of bugs) {
      // One short dash on approach. Closing the last few pixels always wins.
      const gap = distance(pointer, bug);
      if (!previous || bug.jump || bug.leaving || bug.button.dataset.activity !== 'walk' ||
          distance(previous, bug) < dodgeDistance || gap >= dodgeDistance || gap < 35 || bug.button.matches(':focus')) continue;
      pose(bug, 'panic', 0.6);
      bug.goal = escapeGoal(bug, pointer);
      bug.fleeing = true;
    }
  }

  function advance(bug, dt) {
    const { button } = bug;
    if (button.matches(':focus, :active') || report.open) return;
    bug.life -= dt;
    if (bug.life > 0 && pointer && !button.style.pointerEvents && distance(pointer, bug) < radius) return;
    bug.remaining -= dt;
    if (!bug.leaving && bug.life <= 0) {
      bug.leaving = true;
      bug.goal = { x: bug.x < innerWidth / 2 ? -radius : innerWidth + radius, y: bug.y };
      pose(bug, 'panic', 2);
    } else if (bug.remaining <= 0) {
      if (bug.leaving) return remove(bug);
      if (bug.fleeing && (button.dataset.activity === 'panic' || distance(pointer, bug) < dodgeDistance)) {
        if (distance(pointer, bug) < dodgeDistance || distance(bug, bug.goal) < 1) bug.goal = escapeGoal(bug, pointer);
        pose(bug, 'walk', 3);
      } else if (bug.goal) {
        bug.fleeing = false;
        bug.goal = null;
        pose(bug, activities[Math.floor(Math.random() * activities.length)], 3 + Math.random());
      } else {
        bug.goal = pointer && Math.random() < 0.6 ? pointer : { x: Math.random() * innerWidth, y: Math.random() * innerHeight };
        pose(bug, 'walk', 3 + Math.random() * 2);
      }
    }

    if (bug.goal) {
      const speed = bug.leaving ? Math.max(180, innerWidth / 3) : (button.dataset.activity === 'panic' ? 160 : 62);
      const progress = Math.min(1, speed * dt / (distance(bug, bug.goal) || 1));
      bug.facing = Math.sign(bug.goal.x - bug.x) || bug.facing;
      bug.x += (bug.goal.x - bug.x) * progress;
      bug.y += (bug.goal.y - bug.y) * progress;
      if (progress === 1) bug.remaining = 0;
    } else if (pointer && button.dataset.activity === 'look') {
      const angle = Math.atan2(pointer.y - bug.y, Math.abs(pointer.x - bug.x)) * 180 / Math.PI;
      bug.facing = Math.sign(pointer.x - bug.x) || bug.facing;
      button.style.setProperty('--look-angle', `${Math.max(-20, Math.min(20, angle))}deg`);
    }
    if (!bug.leaving) {
      bug.x = clamp(bug.x, innerWidth);
      bug.y = clamp(bug.y, innerHeight);
    }
    render(bug);
  }

  function tick(now) {
    const dt = Math.min((now - (lastTime ?? now)) / 1000, 0.05);
    lastTime = now;
    for (const bug of bugs) {
      if (now >= bug.checkAt) {
        // Keep moving across cards and code, but let clicks through to controls.
        bug.button.style.pointerEvents = overControl(bug) ? 'none' : '';
        bug.checkAt = now + 120;
      }
      if (bug.jump) jump(bug, now);
      else advance(bug, dt);
    }
    if (bugs.size) frame = requestAnimationFrame(tick);
  }

  // Prefer a spot clear of controls and other bugs. Visitors need room for the telescope.
  function openSpot(peek) {
    let spot;
    for (let attempt = 0; attempt < 12; attempt++) {
      const side = peek ? (Math.random() < .5 ? .2 : .8) : .1 + Math.random() * .8;
      spot = { x: innerWidth * side, y: innerHeight * (.28 + Math.random() * .46) };
      if (!overControl(spot) && [...bugs].every(other => distance(other, spot) > (peek ? 100 : radius * 2))) break;
    }
    return spot;
  }

  function visit() {
    if (bugs.size >= 2) return;
    const spot = openSpot(true);
    release(spot.x, spot.y, { peek: true });
  }

  function release(x, y, { split = false, count = 1, peek = false, shell, verdict, source } = {}) {
    if (source) react(escapeReplies, { onlyIfIdle: true });
    // Stationary beetles would otherwise stack up directly below the emoji.
    if (source && reducedMotion.matches && bugs.size) ({ x, y } = openSpot(false));
    const spread = split && count > 1 ? Math.min(40 + (count - 2) * 8, innerWidth / 2 - radius, innerHeight / 2 - radius) : 0;
    const center = split ? clamp(x, innerWidth, radius + spread) : x;
    let centerY = split ? clamp(y, innerHeight, radius + spread) : y;
    if (reducedMotion.matches && overControl({ x: center, y: centerY })) centerY += centerY < innerHeight / 2 ? 70 : -70;
    for (let index = 0; index < count; index++) {
      const angle = Math.PI + index * 2 * Math.PI / count;
      const offsetX = Math.cos(angle) * spread;
      const offsetY = Math.sin(angle) * spread;
      const facing = split && count > 1 ? (offsetX < 0 ? -1 : 1) : (x < innerWidth / 2 ? 1 : -1);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'escaped-bug';
      button.setAttribute('aria-label', 'Catch escaped bug');
      const bug = {
        x: clamp(center + offsetX, innerWidth), y: clamp(centerY + offsetY, innerHeight),
        shell: shell || shells[nextShell++ % shells.length],
        verdict: verdict ?? verdicts[Math.floor(Math.random() * verdicts.length)],
        facing, button, life: 19 + Math.random() * 6, checkAt: 0,
        goal: { x: clamp(center + facing * 230, innerWidth), y: clamp(centerY + Math.random() * 220 - 110, innerHeight) }
      };
      button.style.setProperty('--bug-shell', bug.shell);
      button.addEventListener('click', () => {
        remove(bug);
        onCatch(bug);
      });
      if (reducedMotion.matches) {
        pose(bug, peek ? 'look' : 'chill');
        bug.timer = setTimeout(() => {
          if (button.matches(':focus')) button.addEventListener('blur', () => remove(bug), { once: true });
          else remove(bug);
        }, bug.life * 1000);
      } else {
        if (source) {
          bug.jump = { x: bug.x, y: bug.y, start: performance.now() };
          button.style.scale = 0;
          source.animate([
            { scale: '1' },
            { scale: '1.2 .68', offset: .18 },
            { scale: '.87 1.18', offset: .38 },
            { scale: '1.06 .95', offset: .68 },
            { scale: '1' }
          ], { duration: 460, easing: 'ease-in-out' });
        }
        if (peek) {
          bug.goal = null;
          pose(bug, 'look', 2.2);
        } else pose(bug, 'walk', 3.5);
        document.addEventListener('pointermove', observe);
        frame ??= requestAnimationFrame(tick);
      }
      render(bug);
      bugs.add(bug);
      document.body.append(button);
      if (split && !reducedMotion.matches) {
        button.animate([
          { transform: `translate(${x - bug.x}px, ${y - bug.y}px) scale(.2)` },
          { transform: 'translateY(-28px) scale(1.08)', offset: .55 },
          { transform: 'translateY(0) scale(1)' }
        ], { duration: 460, easing: 'ease-out' });
      }
    }
  }

  return { release, visit, clear: () => bugs.forEach(remove) };
}
