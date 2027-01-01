const activities = ['look', 'sleep', 'chill', 'drink', 'eat', 'shower'];
const shells = ['var(--bug-sky)', 'var(--bug-mint)', 'var(--bug-ice)', 'var(--bug-blue)'];
const reportHeadings = {
  walk: ['Unscheduled visitor', 'Found in the wild', 'Routine patrol interrupted'],
  panic: ['Escape plan failed', 'Caught in the act', 'Running from responsibility'],
  look: ['Counter-surveillance', 'Spying on the hunter', 'Reconnaissance interrupted'],
  sleep: ['Do not disturb', 'Dormant threat', 'Sleeping on the job'],
  chill: ['Risk acceptance in progress', 'Unbothered and unpatched', 'On a permanent break'],
  drink: ['Unpatched and hydrated', 'Refreshment interrupted', 'Liquid courage'],
  eat: ['Caught eating the evidence', 'Snack time interrupted', 'Unauthorized cookie access'],
  shower: ['Trying to come clean', 'Evidence rinse in progress', 'Clean bug, dirty record'],
  exhausted: ['Out of sprint', 'Stamina limit exceeded', 'Performance issue reproduced']
};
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
  ['Single root cause', 'The same bug affects multiple endpoints. We’ll pay for one.'],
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

function shuffled(values, previous) {
  const bag = [...values];
  for (let index = bag.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [bag[index], bag[other]] = [bag[other], bag[index]];
  }
  if (bag.length > 1 && bag.at(-1) === previous) [bag[0], bag[bag.length - 1]] = [bag.at(-1), bag[0]];
  return bag;
}

function escapeGoal(bug, pointer) {
  const away = Math.atan2(bug.y - pointer.y, bug.x - pointer.x);
  // At an edge, turn along it instead of running into the boundary.
  const destinations = [away, away + Math.PI / 2, away - Math.PI / 2].map(angle => ({
    x: clamp(bug.x + 260 * Math.cos(angle), innerWidth),
    y: clamp(bug.y + 260 * Math.sin(angle), innerHeight)
  }));
  return destinations.reduce((best, point) => distance(point, pointer) > distance(best, pointer) ? point : best);
}

function overControl({ x, y }, clearance = 0) {
  const offsets = clearance ? [[0, 0], [-clearance, -clearance], [0, -clearance], [clearance, -clearance],
    [-clearance, 0], [clearance, 0], [-clearance, clearance], [0, clearance], [clearance, clearance]] : [[0, 0]];
  return offsets.some(([dx, dy]) => document.elementsFromPoint(x + dx, y + dy).some(node =>
    node.matches('a, button:not(.escaped-bug), input, textarea, select, summary, [role="button"]')));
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
  const { x, y, start, duration, height, travelX, travelY, style } = bug.jump;
  const t = clamp((now - start - 70) / duration, 1, 0);
  const phase = style === 'double-hop' ? (t < .6 ? t / .6 : (t - .6) / .4) : t;
  const lift = style === 'double-hop' && t >= .6 ? height * .42 : height;
  bug.x = clamp(x + travelX * t, innerWidth);
  bug.y = clamp(y + travelY * t - 4 * lift * phase * (1 - phase), innerHeight);
  bug.button.style.rotate = style === 'tumble' ? `${bug.facing * 360 * t}deg` : '';
  bug.button.style.scale = t < 1 ? Math.min(1, t * 3) : '';
  render(bug);
  if (t === 1) {
    bug.jump = null;
    bug.button.style.rotate = '';
  }
}

export function createColony({ react, reducedMotion, pointer: sharedPointer, toxicProbability = .1,
  bugSprite, createBugHunt, createToxicBugs }) {
  const report = document.querySelector('.bug-report');
  const bugs = new Set();
  const interactions = new Set();
  const motionBags = new Map();
  const lastMotions = new Map();
  const coarsePointer = matchMedia('(pointer: coarse)');
  let pointer, frame, lastTime, caught, presencePending = false, clearingReport = false;
  let nextShell = 0;
  const hunt = createBugHunt({ reducedMotion, pointer: sharedPointer });
  const toxic = createToxicBugs({
    bugs, pointer: () => sharedPointer || pointer, reducedMotion, hunt, pose, render, stopInteraction,
    overControl: point => overControl(point, radius),
    probability: toxicProbability,
    onCarryStart: () => react('toxic-caught'),
    onCarryEnd: () => react('toxic-escaped'),
    onChallengeEnd: result => react(result === 'won' ? 'coup-won' : 'coup-lost'),
    canGrab: () => !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]') &&
      !document.documentElement.classList.contains('swarm-active')
  });

  function pose(bug, activity, duration) {
    bug.remaining = duration;
    if (bug.button.dataset.activity === activity &&
        bug.button.firstElementChild?.dataset.toxic === (bug.toxic ? 'true' : undefined)) return;
    bug.button.dataset.activity = activity;
    bug.button.replaceChildren(bugSprite(activity, { toxic: Boolean(bug.toxic) }));
  }

  function syncPresence() {
    if (presencePending) return;
    presencePending = true;
    queueMicrotask(() => {
      presencePending = false;
      const count = bugs.size + (caught ? 1 : 0);
      hunt.presence(count);
      const listen = count ? 'addEventListener' : 'removeEventListener';
      window[listen]('resize', fitViewport);
      window[listen]('blur', losePointer);
      document.documentElement[listen]('pointerleave', losePointer);
      for (const type of ['pointermove', 'pointerover', 'pointerdown']) document[listen](type, observe);
    });
  }

  function fitViewport() {
    for (const bug of [...bugs, ...(caught ? [caught] : [])]) {
      if (bug.leaving && bug !== caught) {
        const bounds = bug.button.getBoundingClientRect();
        if (bounds.right <= 0 || bounds.left >= innerWidth || bounds.bottom <= 0 || bounds.top >= innerHeight) {
          remove(bug);
          continue;
        }
        if (bug.exit !== 'drop') {
          bug.goal.x = bug.goal.x < 0 ? -radius - 1 : innerWidth + radius + 1;
        }
        continue;
      }
      if (innerWidth === bug.viewport.width && innerHeight === bug.viewport.height) continue;
      if (coarsePointer.matches && innerWidth === bug.viewport.width) {
        // Mobile browser bars change the height while scrolling. Keep the
        // beetle and its motion in place, moving only a clipped target inward.
        const y = clamp(bug.y, innerHeight);
        if (bug.jump) bug.jump.y += y - bug.y;
        bug.y = y;
        if (bug.goal) bug.goal.y = clamp(bug.goal.y, innerHeight);
        bug.viewport.height = innerHeight;
        bug.checkAt = 0;
        render(bug);
        continue;
      }
      // Preserve the spread of a group instead of piling it onto the new edge.
      const scaleX = innerWidth / bug.viewport.width;
      const scaleY = innerHeight / bug.viewport.height;
      stopInteraction(bug);
      bug.x = clamp(bug.x * scaleX, innerWidth);
      bug.y = clamp(bug.y * scaleY, innerHeight);
      bug.viewport = { width: innerWidth, height: innerHeight };
      if (bug.goal) {
        bug.goal.x = clamp(bug.goal.x * scaleX, innerWidth);
        bug.goal.y = clamp(bug.goal.y * scaleY, innerHeight);
      }
      // Old launch/split transforms contain pixels from the previous viewport.
      // Settle them now so a later frame cannot send the beetle off screen again.
      bug.jump = null;
      bug.arriving = false;
      bug.button.getAnimations().forEach(animation => animation.cancel());
      bug.button.style.scale = '';
      bug.button.style.rotate = '';
      bug.checkAt = 0;
      render(bug);
    }
  }

  function motion(kind, choices) {
    if (!motionBags.get(kind)?.length) motionBags.set(kind, shuffled(choices, lastMotions.get(kind)));
    const selected = motionBags.get(kind).pop();
    lastMotions.set(kind, selected);
    return selected;
  }

  function stopInteraction(bug) {
    const meeting = bug.interaction;
    if (!meeting) return;
    meeting.gift?.remove();
    interactions.delete(meeting);
    for (const partner of [meeting.from, meeting.to]) {
      partner.interaction = null;
      delete partner.button.dataset.interaction;
      partner.socialWait = 8 + Math.random() * 8;
      partner.goal = null;
      pose(partner, 'walk', .8);
    }
  }

  function meet(bug) {
    if (bug.socialWait > 0 || Math.random() >= .3) return false;
    const other = [...bugs].find(candidate => candidate !== bug && !candidate.interaction &&
      !candidate.jump && !candidate.arriving && !candidate.leaving && !candidate.exhausted && !candidate.fleeing && !candidate.toxic &&
      !candidate.button.matches(':focus, :active') && candidate.socialWait <= 0 &&
      distance(bug, candidate) >= 60 && distance(bug, candidate) <= 140 &&
      (!pointer || distance(pointer, candidate) >= dodgeDistance));
    if (!other) return false;
    const kind = motion('meeting', ['inspect', 'snack']);
    const meeting = { from: bug, to: other, kind, elapsed: 0 };
    for (const [partner, facing] of [[bug, Math.sign(other.x - bug.x) || 1], [other, Math.sign(bug.x - other.x) || -1]]) {
      partner.interaction = meeting;
      partner.goal = null;
      partner.facing = facing;
      const peer = partner === bug ? other : bug;
      const angle = Math.atan2(peer.y - partner.y, Math.abs(peer.x - partner.x)) * 180 / Math.PI;
      partner.button.style.setProperty('--look-angle', `${Math.max(-30, Math.min(30, angle))}deg`);
      partner.button.dataset.interaction = kind;
      pose(partner, kind === 'inspect' ? 'look' : 'chill', Infinity);
      render(partner);
    }
    if (kind === 'snack') {
      pose(bug, 'eat', Infinity);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '77 49 40 40');
      const snack = bugSprite('eat').querySelector('.bug-snack');
      snack.removeAttribute('class');
      svg.append(snack);
      const gift = document.createElement('span');
      gift.className = 'bug-gift';
      gift.setAttribute('aria-hidden', 'true');
      gift.append(svg);
      gift.style.translate = `${bug.x - 10}px ${bug.y - 10}px`;
      document.body.append(gift);
      meeting.gift = gift;
    }
    interactions.add(meeting);
    return true;
  }

  function updateInteractions(dt) {
    for (const meeting of interactions) {
      if ([meeting.from, meeting.to].some(bug => bug.button.matches(':focus, :active') ||
          pointer && distance(pointer, bug) < dodgeDistance)) {
        stopInteraction(meeting.from);
        continue;
      }
      meeting.elapsed += dt;
      if (meeting.gift) {
        const t = Math.min(1, meeting.elapsed / .9);
        meeting.gift.style.translate = `${meeting.from.x + (meeting.to.x - meeting.from.x) * t - 10}px ${meeting.from.y + (meeting.to.y - meeting.from.y) * t - Math.sin(Math.PI * t) * 28 - 10}px`;
        meeting.gift.style.rotate = `${t * 180}deg`;
        if (t === 1) {
          meeting.gift.remove();
          meeting.gift = null;
          pose(meeting.from, 'chill', Infinity);
          pose(meeting.to, 'eat', Infinity);
        }
      }
      if (meeting.elapsed >= 2.8) stopInteraction(meeting.from);
    }
  }

  function onCatch(bug, activity = bug.button.dataset.activity || 'walk') {
    const [title, reason] = bug.verdict;
    const headings = reportHeadings[activity] || reportHeadings.walk;
    if (!bug.reportContexts.has(activity)) {
      bug.reportContexts.set(activity, headings[Math.floor(Math.random() * headings.length)]);
    }
    caught = bug;
    const specimen = report.querySelector('.bug-specimen');
    specimen.style.setProperty('--bug-shell', bug.shell);
    specimen.toggleAttribute('data-toxic', Boolean(bug.toxic));
    specimen.replaceChildren(bugSprite(activity, { toxic: Boolean(bug.toxic) }));
    report.querySelector('[data-bug-report-context]').textContent = bug.reportContexts.get(activity);
    report.querySelector('h2').textContent = title;
    report.querySelector('p').textContent = reason;
    report.showModal();
    syncPresence();
  }

  report.addEventListener('close', () => {
    if (clearingReport || !caught) {
      clearingReport = false;
      report.returnValue = '';
      return;
    }
    const previousBug = caught;
    const { x, y, shell, verdict, reportContexts } = previousBug;
    caught = undefined;
    if (report.returnValue === 'fix') {
      hunt.fixed();
      const count = Math.floor(Math.random() * 8);
      if (!reducedMotion.matches) puff(x, y);
      release(x, y, { split: true, count });
      react('bug-fixed', { count });
    } else if (report.returnValue === 'feed') {
      hunt.fed();
      const snack = bugSprite('panic', { toxic: Boolean(previousBug.toxic) });
      snack.style.setProperty('--bug-shell', shell);
      react('bug-fed', { snack, immediate: true });
    } else release(x, y, { shell, verdict, reportContexts, resume: previousBug });
    report.returnValue = '';
    syncPresence();
  });

  function remove(bug) {
    // Removing a focused button can synchronously blur it in Chromium. Its
    // deferred expiry handler may call us again before DOM removal finishes.
    if (!bugs.delete(bug)) return;
    toxic.remove(bug);
    stopInteraction(bug);
    if (bug.expiresAt !== undefined) {
      bug.life = Math.max(0, (bug.expiresAt - performance.now()) / 1000);
      delete bug.expiresAt;
    }
    clearTimeout(bug.timer);
    bug.button.remove();
    syncPresence();
    if (bugs.size) return;
    cancelAnimationFrame(frame);
    frame = pointer = lastTime = undefined;
  }

  function observe(event) {
    if (sharedPointer) {
      Object.assign(sharedPointer, { x: event.clientX, y: event.clientY, type: event.pointerType });
      if (event.pointerType === 'touch') sharedPointer.touchAt = performance.now();
    }
    if (event.pointerType !== 'mouse') {
      pointer = undefined;
      return;
    }
    pointer = { x: event.clientX, y: event.clientY };
  }

  function losePointer(event) {
    // Scrolling can end a touch pointer stream without losing its last target.
    if (event.type === 'pointerleave' && event.pointerType !== 'mouse') return;
    pointer = undefined;
    // Keep the coordinates for a stationary-mouse reload, but do not pursue a
    // cursor that has left the page until another pointer event brings it back.
    if (sharedPointer) Object.assign(sharedPointer, { type: 'unknown', touchAt: 0 });
  }

  function stopFleeing(bug) {
    bug.fleeing = false;
    delete bug.button.dataset.fleeing;
    bug.button.style.removeProperty('--bug-run-step');
  }

  function moveToward(bug, dt, speed) {
    const progress = Math.min(1, speed * dt / (distance(bug, bug.goal) || 1));
    const facing = Math.sign(bug.goal.x - bug.x) || bug.facing;
    bug.facing = bug.exit === 'moonwalk' ? -facing : facing;
    bug.x += (bug.goal.x - bug.x) * progress;
    bug.y += (bug.goal.y - bug.y) * progress;
    if (progress === 1) bug.remaining = 0;
    if (!bug.leaving) {
      bug.x = clamp(bug.x, innerWidth);
      bug.y = clamp(bug.y, innerHeight);
    }
    render(bug);
  }

  function depart(bug) {
    stopInteraction(bug);
    stopFleeing(bug);
    bug.leaving = true;
    bug.exit = motion('exit', ['scurry', 'moonwalk', 'drop']);
    bug.button.dataset.departure = bug.exit;
    bug.exitVelocity = -55;
    bug.goal = { x: bug.x < innerWidth / 2 ? -radius - 1 : innerWidth + radius + 1, y: bug.y };
    pose(bug, bug.exit === 'moonwalk' ? 'walk' : 'panic', 5);
  }

  function advance(bug, dt) {
    const { button } = bug;
    if (button.matches(':focus, :active')) return;
    bug.life -= dt;
    if (toxic.controls(bug)) return;
    if (bug.toxic && bug.life <= 0 && !bug.leaving) depart(bug);
    bug.socialWait -= dt;
    const nearby = pointer && distance(pointer, bug) < dodgeDistance;
    if (bug.exhausted) {
      bug.recovery -= dt;
      // Once the break is over, a rested toxic bug can rejoin the pack even
      // when the mouse stays close. Ordinary bugs still wait for some space.
      const waitForSpace = !bug.toxic || toxic.coolingDown;
      if (bug.recovery > 0 || waitForSpace && pointer && distance(pointer, bug) < dodgeDistance * 1.6) return;
      bug.exhausted = false;
      bug.capacity = 4 + Math.random() * 5;
      bug.stamina = bug.capacity;
      // Recovery can return ownership to the raid during this very frame.
      if (toxic.controls(bug)) {
        pose(bug, 'ready', Infinity);
        return;
      }
      pose(bug, 'walk', .8);
    }
    if (!bug.leaving && nearby) {
      stopInteraction(bug);
      bug.fleeing = true;
      button.dataset.fleeing = 'true';
      bug.stamina = Math.max(0, bug.stamina - dt);
      const energy = bug.stamina / bug.capacity;
      button.style.setProperty('--bug-run-step', `${.18 + (1 - energy) * .55}s`);
      if (bug.stamina === 0) {
        stopFleeing(bug);
        bug.exhausted = true;
        bug.recovery = 4 + Math.random() * 3;
        bug.goal = null;
        button.style.pointerEvents = '';
        pose(bug, 'exhausted', Infinity);
      } else {
        pose(bug, 'panic', Infinity);
        bug.goal = escapeGoal(bug, pointer);
        moveToward(bug, dt, 25 + energy * 155);
      }
      return;
    }
    if (bug.fleeing) {
      stopFleeing(bug);
      pose(bug, 'walk', 2);
    }
    if (bug.interaction) return;
    if (bug.life <= 0 && !bug.leaving) depart(bug);
    if (bug.leaving) {
      if (bug.exit === 'drop') {
        bug.exitVelocity += 620 * dt;
        bug.y += bug.exitVelocity * dt;
        bug.x += bug.facing * 35 * dt;
        button.style.rotate = `${bug.exitVelocity * .18}deg`;
        render(bug);
        if (bug.y > innerHeight + radius * 2) remove(bug);
      } else {
        moveToward(bug, dt, Math.max(180, innerWidth / 3));
        if (distance(bug, bug.goal) < 1) remove(bug);
      }
      return;
    }
    bug.remaining -= dt;
    if (bug.remaining <= 0) {
      if (meet(bug)) return;
      if (bug.goal) {
        bug.goal = null;
        if (!bug.idleBag.length) bug.idleBag = shuffled(activities, bug.lastIdle);
        bug.lastIdle = bug.idleBag.pop();
        pose(bug, bug.lastIdle, 3 + Math.random());
      } else {
        bug.goal = pointer && Math.random() < 0.6 ? { x: pointer.x, y: pointer.y } : { x: Math.random() * innerWidth, y: Math.random() * innerHeight };
        pose(bug, 'walk', 3 + Math.random() * 2);
      }
    }

    if (bug.goal) {
      moveToward(bug, dt, 62);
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
    if (sharedPointer) pointer = sharedPointer.type === 'mouse' && Number.isFinite(sharedPointer.x) &&
      Number.isFinite(sharedPointer.y) ? sharedPointer : undefined;
    toxic.update(dt);
    updateInteractions(dt);
    for (const bug of bugs) {
      if (toxic.challenging || now >= bug.checkAt) {
        // Moving bugs let page controls through. Resting bugs remain catchable.
        bug.button.style.pointerEvents = !bug.exhausted && overControl(bug, toxic.challenging ? radius : 0) ? 'none' : '';
        bug.checkAt = now + 120;
      }
      if (bug.jump) {
        if (!bug.button.matches(':focus, :active')) jump(bug, now);
        else bug.jump.start += dt * 1000;
      } else if (!bug.arriving) advance(bug, dt);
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

  function release(x, y, { split = false, count = 1, peek = false, shell, verdict, reportContexts, source, resume } = {}) {
    if (source) react('bug-released', { onlyIfIdle: true });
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
      const capacity = resume?.capacity ?? 4 + Math.random() * 5;
      const bug = {
        x: clamp(center + offsetX, innerWidth), y: clamp(centerY + offsetY, innerHeight),
        shell: shell || shells[nextShell++ % shells.length],
        verdict: verdict ?? verdicts[Math.floor(Math.random() * verdicts.length)],
        reportContexts: reportContexts ?? new Map(),
        capacity, stamina: resume?.stamina ?? capacity, idleBag: resume?.idleBag ?? [],
        lastIdle: resume?.lastIdle, socialWait: resume?.socialWait ?? 4 + Math.random() * 5,
        exhausted: resume?.exhausted, recovery: resume?.recovery,
        facing, button, life: resume?.life ?? 19 + Math.random() * 6, checkAt: 0,
        viewport: { width: innerWidth, height: innerHeight },
        goal: { x: clamp(center + facing * 230, innerWidth), y: clamp(centerY + Math.random() * 220 - 110, innerHeight) }
      };
      button.style.setProperty('--bug-shell', bug.shell);
      button.addEventListener('click', () => {
        if (toxic.tap(bug)) return;
        const activity = button.dataset.activity;
        const bounds = button.getBoundingClientRect();
        bug.x = bounds.x + bounds.width / 2;
        bug.y = bounds.y + bounds.height / 2;
        remove(bug);
        onCatch(bug, activity);
      });
      if (reducedMotion.matches) {
        pose(bug, bug.exhausted ? 'exhausted' : peek ? 'look' : 'chill');
        bug.expiresAt = performance.now() + bug.life * 1000;
        bug.timer = setTimeout(() => {
          if (button.matches(':focus')) button.addEventListener('blur', () => remove(bug), { once: true });
          else remove(bug);
        }, bug.life * 1000);
      } else {
        if (source) {
          const style = motion('arrival', ['hop', 'double-hop', 'tumble']);
          const launchAngle = Math.random() * Math.PI * 2;
          const travel = 65 + Math.random() * 35;
          let travelX = Math.cos(launchAngle) * travel;
          let travelY = Math.sin(launchAngle) * travel;
          // Bounce an outward launch inward when the emoji is near an edge.
          if (bug.x + travelX < radius || bug.x + travelX > innerWidth - radius) travelX *= -1;
          if (bug.y + travelY < radius || bug.y + travelY > innerHeight - radius) travelY *= -1;
          const landingX = clamp(bug.x + travelX, innerWidth);
          const landingY = clamp(bug.y + travelY, innerHeight);
          travelX = landingX - bug.x;
          travelY = landingY - bug.y;
          bug.facing = Math.sign(travelX) || bug.facing;
          bug.goal = {
            x: clamp(landingX + travelX / travel * 230, innerWidth),
            y: clamp(landingY + travelY / travel * 230, innerHeight)
          };
          button.dataset.arrival = style;
          bug.jump = { x: bug.x, y: bug.y, start: performance.now(), style,
            duration: 440 + Math.random() * 180,
            height: Math.min(48 + Math.random() * 30, Math.max(0, Math.min(bug.y, landingY) - radius)),
            travelX, travelY };
          button.style.scale = 0;
          source.animate([
            { scale: '1' },
            { scale: '1.2 .68', offset: .18 },
            { scale: '.87 1.18', offset: .38 },
            { scale: '1.06 .95', offset: .68 },
            { scale: '1' }
          ], { duration: 460, easing: 'ease-in-out' });
        }
        if (bug.exhausted) {
          bug.goal = null;
          pose(bug, 'exhausted', Infinity);
        } else if (peek) {
          bug.goal = null;
          pose(bug, 'look', 2.2);
        } else pose(bug, 'walk', 3.5);
        frame ??= requestAnimationFrame(tick);
      }
      render(bug);
      bugs.add(bug);
      document.body.append(button);
      toxic.enroll(bug, { resume });
      if (split && !reducedMotion.matches) {
        bug.arriving = true;
        const arrival = button.animate([
          { transform: `translate(${x - bug.x}px, ${y - bug.y}px) scale(.2)` },
          { transform: 'translateY(-28px) scale(1.08)', offset: .55 },
          { transform: 'translateY(0) scale(1)' }
        ], { duration: 460, easing: 'ease-out' });
        const arrived = () => { bug.arriving = false; };
        arrival.finished.then(arrived, arrived);
      }
    }
    syncPresence();
  }

  function clear() {
    toxic.clear();
    if (caught) {
      caught = undefined;
      if (report.open) {
        clearingReport = true;
        report.close();
      }
    }
    bugs.forEach(bug => remove(bug));
    hunt.clear();
    syncPresence();
  }

  return { release, visit, clear };
}
