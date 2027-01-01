const margin = 30;
const carryDuration = 2.4;
const challengeDuration = 8;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (value, extent) => Math.max(margin, Math.min(value, Math.max(margin, extent - margin)));

function interactionPoint(pointer) {
  const point = pointer();
  const type = point?.type || point?.pointerType || 'mouse';
  if (!point || !['mouse', 'touch'].includes(type) ||
      !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      point.x < 0 || point.y < 0 || point.x > innerWidth || type !== 'touch' && point.y > innerHeight) return;
  // Keep the last finger position after lift, but never chase an old visit.
  if (type === 'touch' && (!Number.isFinite(point.touchAt) ||
      performance.now() - point.touchAt > 15000 || performance.now() < point.touchAt)) return;
  return type === 'touch' && point.y > innerHeight ? { ...point, y: innerHeight } : point;
}

// Uses the colony's animation clock. The tool is virtual; the system pointer stays put.
export function createToxicBugs({ bugs, pointer, reducedMotion, canGrab, hunt, pose, render,
  stopInteraction, overControl = () => false, probability = .1, onCarryStart = () => {},
  onCarryEnd = () => {}, onChallengeEnd = () => {} }) {
  const enrolled = new Set();
  const timers = new Map();
  let carrying, raid, challenge, cooldown = 0, elapsed = 0, listening = false;

  function cancelTimer(bug) {
    const timer = timers.get(bug);
    if (!timer) return;
    clearTimeout(timer.id);
    bug.toxicIn = Math.max(0, (timer.deadline - performance.now()) / 1000);
    timers.delete(bug);
  }

  function state(bug, value) {
    if (bug.button.dataset.toxicState !== value) bug.button.dataset.toxicState = value;
  }

  function stopFleeing(bug) {
    bug.fleeing = false;
    delete bug.button.dataset.fleeing;
    bug.button.style.removeProperty('--bug-run-step');
  }

  function mark(bug) {
    // One finite extended visit allows another raid after the recovery break.
    // Resuming a caught beetle must not renew its lifetime.
    if (!bug.toxic && !reducedMotion.matches) bug.life = Math.max(bug.life, 35);
    bug.toxic = true;
    bug.toxicIn = 0;
    bug.shell = 'var(--bug-toxic)';
    bug.button.dataset.toxic = 'true';
    bug.button.style.setProperty('--bug-shell', bug.shell);
    stopInteraction(bug);
    stopFleeing(bug);
    bug.goal = null;
    bug.toxicVx = bug.toxicVy = 0;
    // Force the sprite to reflect conversion even if its pose has not changed.
    delete bug.button.dataset.activity;
    state(bug, 'waiting');
    pose(bug, bug.exhausted ? 'exhausted' : 'ready', Infinity);
  }

  function scheduleConversion(bug) {
    if (!reducedMotion.matches || bug.toxic || !bug.toxicEligible || timers.has(bug)) return;
    const delay = Math.max(0, bug.toxicIn);
    const timer = { deadline: performance.now() + delay * 1000 };
    timer.id = setTimeout(() => {
      timers.delete(bug);
      if (!enrolled.has(bug) || !bugs.has(bug) || bug.leaving || bug.life <= 0) return;
      bug.toxicIn = 0;
      mark(bug);
    }, delay * 1000);
    timers.set(bug, timer);
  }

  function roam(bug) {
    if (bug.button.dataset.toxicState === 'roaming') return;
    stopFleeing(bug);
    bug.toxicVx = bug.toxicVy = 0;
    bug.goal = null;
    state(bug, 'roaming');
    // Hand a finite action back to the colony, which chooses its next walk,
    // idle activity or escape using the ordinary stamina rules.
    pose(bug, bug.exhausted ? 'exhausted' : 'walk', 0);
  }

  function cancelRaid() {
    if (!raid) return;
    for (const bug of raid.members) {
      bug.button.style.removeProperty('--toxic-chat-delay');
      bug.toxicVx = bug.toxicVy = 0;
      if (!bugs.has(bug) || bug.leaving) continue;
      state(bug, 'waiting');
      pose(bug, bug.exhausted ? 'exhausted' : 'ready', Infinity);
    }
    raid = undefined;
  }

  function fitRaid() {
    raid.radius = Math.max(0, Math.min(34 + Math.min(raid.members.length, 6) * 2,
      innerWidth / 2 - margin, innerHeight / 2 - margin));
    const inset = margin + raid.radius;
    const fit = (value, extent) => Math.max(Math.min(inset, extent / 2), Math.min(value, extent - inset));
    raid.center = { x: fit(raid.center.x, innerWidth), y: fit(raid.center.y, innerHeight) };
    raid.width = innerWidth;
    raid.height = innerHeight;
  }

  function reconcileRaid(pack, point) {
    if (raid && !pack.some(bug => raid.members.includes(bug))) {
      for (const bug of raid.members) bug.button.style.removeProperty('--toxic-chat-delay');
      raid = undefined;
    }
    const previous = raid?.members || [];
    const added = pack.filter(bug => !previous.includes(bug));
    if (!raid) {
      raid = {
        members: pack,
        center: {
          x: pack.reduce((sum, bug) => sum + bug.x, 0) / pack.length,
          y: pack.reduce((sum, bug) => sum + bug.y, 0) / pack.length
        },
        slots: new Map(pack.map((bug, index) => [bug, index * Math.PI * 2 / pack.length])),
        elapsed: 0, phase: pack.length > 1 ? 'gathering' : 'hunting', reconvene: false
      };
      fitRaid();
    } else {
      for (const bug of previous) {
        if (pack.includes(bug)) continue;
        raid.slots.delete(bug);
        bug.button.style.removeProperty('--toxic-chat-delay');
      }
      raid.members = pack;
      // Fill gaps instead of moving everybody's seat when a friend joins.
      for (const bug of added) {
        const angles = [...raid.slots.values()].sort((a, b) => a - b);
        let angle = 0, gap = 0;
        for (const [index, start] of angles.entries()) {
          const end = angles[index + 1] ?? angles[0] + Math.PI * 2;
          if (end - start > gap) { gap = end - start; angle = (start + gap / 2) % (Math.PI * 2); }
        }
        raid.slots.set(bug, angle);
      }
      const resized = raid.width !== innerWidth ||
        ((point.type || point.pointerType) !== 'touch' && raid.height !== innerHeight);
      if (resized) {
        fitRaid();
        raid.phase = pack.length > 1 ? 'gathering' : 'hunting';
        raid.elapsed = 0;
        raid.reconvene = false;
      } else if (added.length && raid.phase === 'discussing') {
        raid.phase = 'gathering';
        raid.elapsed = 0;
      } else if (added.length && raid.phase === 'hunting') {
        // Meet the late arrival near the pursuit, without running back to an old huddle.
        raid.reconvene = pack.length > 1;
      }
      if (pack.length === 1) { raid.phase = 'hunting'; raid.reconvene = false; }
    }
    for (const bug of added) {
      stopInteraction(bug);
      stopFleeing(bug);
      bug.goal = null;
      bug.button.style.setProperty('--toxic-chat-delay', `${-raid.slots.get(bug)}s`);
    }
  }

  function discuss() {
    raid.phase = 'discussing';
    raid.elapsed = 0;
    raid.reconvene = false;
    for (const bug of raid.members) {
      bug.toxicVx = bug.toxicVy = 0;
      bug.facing = Math.sign(raid.center.x - bug.x) || bug.facing;
      state(bug, 'discussing');
      pose(bug, 'discuss', Infinity);
      render(bug);
    }
  }

  function finishCarry({ notify = true } = {}) {
    if (!carrying) return;
    const previous = carrying;
    carrying = undefined;
    // Clear our state before endCarry invokes its release callback.
    hunt.endCarry();
    cooldown = 8;
    for (const { bug } of previous.members) {
      if (!bugs.has(bug) || bug.leaving) continue;
      bug.toxicCooldown = Math.max(bug.toxicCooldown || 0, 1.5);
      bug.toxicVx = bug.toxicVy = 0;
      roam(bug);
    }
    if (notify && canGrab() && !document.hidden && document.hasFocus() && !reducedMotion.matches) onCarryEnd(previous.mode);
  }

  function finishChallenge(result = null) {
    if (!challenge) return;
    const previous = challenge;
    challenge = undefined;
    clearTimeout(previous.timer);
    // The HUD may call back while clearing itself; release ownership first.
    hunt.endChallenge({ result });
    cooldown = 8;
    for (const { bug } of previous.members) {
      bug.button.setAttribute('aria-label', 'Catch escaped bug');
      if (!bugs.has(bug) || bug.leaving) continue;
      bug.toxicCooldown = Math.max(bug.toxicCooldown || 0, 1.5);
      bug.toxicVx = bug.toxicVy = 0;
      roam(bug);
    }
    if (result && canGrab() && !document.hidden && document.hasFocus() && !reducedMotion.matches) onChallengeEnd(result);
  }

  function challengeBounds() {
    let top = margin;
    for (const node of document.querySelectorAll('.bug-hunt-stats, .bug-coup-hud')) {
      const bounds = node.getBoundingClientRect();
      if (!node.hidden && bounds.width && bounds.height) top = Math.max(top, bounds.bottom + margin + 8);
    }
    const bottom = Math.max(margin, innerHeight - 78);
    return { left: margin, right: Math.max(margin, innerWidth - margin), top: Math.min(top, bottom), bottom };
  }

  function fitChallenge(point, bounds) {
    return { x: Math.max(bounds.left, Math.min(point.x, bounds.right)),
      y: Math.max(bounds.top, Math.min(point.y, bounds.bottom)) };
  }

  function scatterGoals(members, bounds) {
    const candidates = [];
    // Find gaps between controls, then spread the 60px buttons apart whenever
    // the available space permits it. Every ready visitor joins the round.
    const columns = Math.max(1, Math.floor((bounds.right - bounds.left) / 30));
    const rows = Math.max(1, Math.floor((bounds.bottom - bounds.top) / 30));
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const spot = { x: bounds.left + (bounds.right - bounds.left) * column / columns,
          y: bounds.top + (bounds.bottom - bounds.top) * row / rows };
        if (!overControl(spot)) candidates.push(spot);
      }
    }
    const goals = [];
    for (const [index, member] of members.entries()) {
      const preferred = fitChallenge({ x: innerWidth * (.25 + index % 2 * .5),
        y: bounds.top + (bounds.bottom - bounds.top) * (.25 + index % 3 * .25) }, bounds);
      let best, score = -Infinity;
      for (const spot of candidates) {
        const separation = goals.length ? Math.min(...goals.map(goal => distance(goal, spot))) : 120;
        const value = separation - distance(preferred, spot) * .08;
        if (value > score) { best = spot; score = value; }
      }
      member.goal = { ...(best || fitChallenge(member.bug, bounds)) };
      member.anchor = { ...member.goal };
      goals.push(member.goal);
    }
  }

  function updateChallengeHud() {
    hunt.updateChallenge({ hits: challenge.hits.size, total: challenge.members.length,
      remaining: Math.max(0, challengeDuration - challenge.elapsed), duration: challengeDuration });
  }

  function beginChallenge(members) {
    if (hunt.startChallenge({ total: members.length, onCancel: () => finishChallenge() }) === false) return;
    cancelRaid();
    challenge = { members: members.map(bug => ({ bug, nextGoal: 0, scattering: true })), hits: new Set(), elapsed: 0,
      startedAt: performance.now(), width: innerWidth, height: innerHeight };
    scatterGoals(challenge.members, challengeBounds());
    for (const { bug } of challenge.members) {
      stopInteraction(bug);
      stopFleeing(bug);
      bug.goal = null;
      bug.toxicVx = bug.toxicVy = 0;
      bug.checkAt = 0;
      bug.button.setAttribute('aria-label', 'Tag bug for coup challenge');
      state(bug, 'challenge');
      pose(bug, 'panic', Infinity);
    }
    challenge.timer = setTimeout(() => finishChallenge(challengeAllowed() ? 'lost' : null), challengeDuration * 1000);
    updateChallengeHud();
  }

  function challengeAllowed() {
    const point = pointer();
    const type = point?.type || point?.pointerType;
    return canGrab() && !document.hidden && document.hasFocus() && !reducedMotion.matches &&
      type === 'touch' && challenge.width === innerWidth && hunt.challenging !== false &&
      challenge.members.every(({ bug }) => bugs.has(bug) && !bug.leaving);
  }

  function moveChallenge(dt) {
    if (!challengeAllowed()) { finishChallenge(); return; }
    const round = challenge;
    // Freshness gates the start only. Once invited, the player owns a full
    // eight seconds, including the time between taps and animation frames.
    round.elapsed = Math.max(round.elapsed + dt, (performance.now() - round.startedAt) / 1000);
    if (round.elapsed >= challengeDuration) { finishChallenge('lost'); return; }
    const bounds = challengeBounds();
    if (round.height !== innerHeight) {
      round.height = innerHeight;
      for (const member of round.members) {
        Object.assign(member.bug, fitChallenge(member.bug, bounds));
        member.goal = fitChallenge(member.goal, bounds);
        member.anchor = fitChallenge(member.anchor, bounds);
        member.bug.toxicVx = member.bug.toxicVy = 0;
        render(member.bug);
      }
    }
    for (const member of round.members) {
      const { bug } = member;
      if (bug.button.matches(':focus, :active')) continue;
      const hit = round.hits.has(bug);
      if (distance(bug, member.goal) < 8) member.scattering = false;
      if (!hit && round.elapsed >= member.nextGoal && distance(bug, member.goal) < 8) {
        const angle = Math.random() * Math.PI * 2;
        const goal = fitChallenge({ x: member.anchor.x + Math.cos(angle) * 24,
          y: member.anchor.y + Math.sin(angle) * 24 }, bounds);
        if (!overControl(goal) && round.members.every(other => other === member ||
            distance(other.goal, goal) >= 60 && distance(other.bug, goal) >= 60)) member.goal = goal;
        member.nextGoal = round.elapsed + .65 + Math.random() * .65;
      }
      if (distance(bug, member.goal) > 2) move(bug, member.goal, dt, hit ? 35 : member.scattering ? 300 : 38);
      else bug.toxicVx = bug.toxicVy = 0;
      // Check the whole touch target so a moving beetle never hides a control.
      bug.button.style.pointerEvents = overControl(bug) ? 'none' : '';
    }
    updateChallengeHud();
  }

  function tap(bug) {
    if (!challenge?.members.some(member => member.bug === bug)) return false;
    if (!challengeAllowed()) { finishChallenge(); return true; }
    const round = challenge;
    round.elapsed = Math.max(round.elapsed, (performance.now() - round.startedAt) / 1000);
    if (round.elapsed >= challengeDuration) { finishChallenge('lost'); return true; }
    if (round.hits.has(bug)) return true;
    round.hits.add(bug);
    bug.button.setAttribute('aria-label', 'Bug tagged for coup challenge');
    state(bug, 'challenge-hit');
    pose(bug, 'ready', Infinity);
    bug.toxicVx = bug.toxicVy = 0;
    updateChallengeHud();
    if (round.hits.size === round.members.length) finishChallenge('won');
    return true;
  }

  function motionChanged() {
    cancelRaid();
    finishChallenge();
    if (reducedMotion.matches) {
      finishCarry({ notify: false });
      for (const bug of enrolled) {
        scheduleConversion(bug);
        if (bug.toxic) {
          stopInteraction(bug);
          stopFleeing(bug);
          bug.toxicVx = bug.toxicVy = 0;
          state(bug, 'waiting');
          pose(bug, bug.exhausted ? 'exhausted' : 'ready', Infinity);
        }
      }
    } else for (const bug of enrolled) cancelTimer(bug);
  }

  function enroll(bug, { resume } = {}) {
    if (!listening) {
      reducedMotion.addEventListener('change', motionChanged);
      listening = true;
    }
    if (resume) {
      for (const field of ['toxicEligible', 'toxicIn', 'toxic', 'toxicCooldown']) {
        bug[field] = resume[field];
      }
    } else {
      bug.toxicEligible = Math.random() < probability;
      bug.toxicIn = bug.toxicEligible ? 6 + Math.random() * 6 : Infinity;
      bug.toxic = false;
      // Give a newly transformed bug a short, visible warning before an attack.
      bug.toxicCooldown = 1.5;
    }
    enrolled.add(bug);
    if (bug.toxic) mark(bug);
    else scheduleConversion(bug);
  }

  function controls(bug) {
    if (!bug.toxic || bug.leaving) return false;
    if (challenge?.members.some(member => member.bug === bug)) return true;
    if (carrying?.members.some(member => member.bug === bug)) return true;
    if (bug.life <= 0) {
      // Hand expired beetles back to the colony's ordinary departure animation.
      bug.exhausted = false;
      bug.recovery = 0;
      return false;
    }
    // Visitors outside the current attack, or on cooldown, use ordinary roaming.
    if (!reducedMotion.matches && (cooldown > 0 || carrying || challenge)) return false;
    return !bug.exhausted;
  }

  function move(bug, target, dt, speed) {
    const dx = target.x - bug.x, dy = target.y - bug.y;
    const length = Math.hypot(dx, dy);
    const approach = Math.min(speed, length * 5);
    const smooth = 1 - Math.exp(-9 * dt);
    bug.toxicVx += ((length ? dx / length * approach : 0) - bug.toxicVx) * smooth;
    bug.toxicVy += ((length ? dy / length * approach : 0) - bug.toxicVy) * smooth;
    bug.x = clamp(bug.x + bug.toxicVx * dt, innerWidth);
    bug.y = clamp(bug.y + bug.toxicVy * dt, innerHeight);
    if (Math.abs(bug.toxicVx) > 2) bug.facing = Math.sign(bug.toxicVx);
    render(bug);
  }

  function beginCarry(point, members) {
    if ((point.type || point.pointerType) === 'touch') { beginChallenge(members); return; }
    const mode = 'mouse';
    const started = hunt.startCarry({ point: { x: point.x, y: point.y }, mode, onEscape: finishCarry });
    if (started === false || !hunt.carrying) return;
    cancelRaid();
    carrying = {
      mode,
      elapsed: 0,
      start: { x: point.x, y: point.y },
      target: { x: clamp(Math.random() * innerWidth, innerWidth), y: clamp(Math.random() * innerHeight, innerHeight) },
      members: members.map(bug => ({ bug, dx: bug.x - point.x, dy: bug.y - point.y }))
    };
    for (const { bug } of carrying.members) {
      stopInteraction(bug);
      bug.toxicVx = bug.toxicVy = 0;
      state(bug, 'carrying');
      pose(bug, 'panic', Infinity);
    }
    if (canGrab()) onCarryStart(mode);
  }

  function moveCarry(dt) {
    const point = interactionPoint(pointer);
    if (!hunt.carrying || !canGrab() || document.hidden || reducedMotion.matches ||
        !point || ((point.type || point.pointerType) === 'touch' ? 'touch' : 'mouse') !== carrying.mode ||
        !carrying.members.some(({ bug }) => bugs.has(bug)) ||
        carrying.members.some(({ bug }) => bug.button.matches(':focus, :active'))) {
      finishCarry();
      return;
    }
    const trip = carrying;
    trip.elapsed += dt;
    const t = Math.min(1, trip.elapsed / carryDuration);
    const eased = t * t * (3 - 2 * t);
    const carriedPoint = {
      x: Math.max(0, Math.min(innerWidth, trip.start.x + (trip.target.x - trip.start.x) * eased)),
      y: Math.max(0, Math.min(innerHeight, trip.start.y + (trip.target.y - trip.start.y) * eased))
    };
    hunt.moveCarry(carriedPoint);
    const gather = Math.min(1, trip.elapsed / .4);
    for (const [index, member] of trip.members.entries()) {
      const { bug, dx, dy } = member;
      if (!bugs.has(bug)) continue;
      const angle = Math.atan2(dy, dx) + trip.elapsed * .9;
      const radius = 23 + index % 2 * 5;
      const previousX = bug.x;
      bug.x = clamp(carriedPoint.x + dx * (1 - gather) + Math.cos(angle) * radius * gather, innerWidth);
      bug.y = clamp(carriedPoint.y + dy * (1 - gather) + Math.sin(angle) * radius * gather, innerHeight);
      if (Math.abs(bug.x - previousX) > .1) bug.facing = Math.sign(bug.x - previousX);
      render(bug);
    }
    if (t === 1) finishCarry();
  }

  function update(dt) {
    if (!Number.isFinite(dt) || dt < 0) return;
    elapsed += dt;
    cooldown = Math.max(0, cooldown - dt);
    const point = interactionPoint(pointer);
    const pack = [];
    for (const bug of enrolled) {
      if (!bugs.has(bug)) continue;
      if (!bug.toxic && bug.toxicEligible && !reducedMotion.matches && !bug.leaving && bug.life > 0) {
        bug.toxicIn = Math.max(0, bug.toxicIn - dt);
        if (bug.toxicIn === 0) {
          mark(bug);
        }
      }
      if (!bug.toxic) continue;
      bug.toxicCooldown = Math.max(0, (bug.toxicCooldown || 0) - dt);
      if (bug.exhausted || bug.leaving || bug.arriving || bug.jump || bug.life <= 0 ||
          bug.button.matches(':focus, :active')) continue;
      pack.push(bug);
    }
    if (challenge) moveChallenge(dt);
    if (carrying) moveCarry(dt);
    if (!reducedMotion.matches && (challenge || carrying || cooldown)) {
      cancelRaid();
      for (const bug of pack) {
        if (!challenge?.members.some(member => member.bug === bug) &&
            !carrying?.members.some(member => member.bug === bug)) roam(bug);
      }
      return;
    }
    if (reducedMotion.matches || !point || document.hidden) {
      cancelRaid();
      for (const bug of pack) {
        bug.toxicVx = bug.toxicVy = 0;
        stopInteraction(bug);
        stopFleeing(bug);
        state(bug, 'waiting');
        pose(bug, 'ready', Infinity);
      }
      return;
    }
    if (!pack.length) {
      for (const bug of raid?.members || []) bug.button.style.removeProperty('--toxic-chat-delay');
      raid = undefined;
      return;
    }
    // Conversion warnings delay capture, not the whole pack's movement.
    reconcileRaid(pack, point);
    if (raid.phase === 'gathering') {
      let together = true;
      for (const bug of raid.members) {
        const angle = raid.slots.get(bug);
        const target = { x: clamp(raid.center.x + Math.cos(angle) * raid.radius, innerWidth),
          y: clamp(raid.center.y + Math.sin(angle) * raid.radius, innerHeight) };
        state(bug, 'gathering');
        if (distance(bug, target) > 5) {
          pose(bug, 'walk', Infinity);
          move(bug, target, dt, 150);
        }
        if (distance(bug, target) > 5) together = false;
        else {
          bug.toxicVx = bug.toxicVy = 0;
          bug.facing = Math.sign(raid.center.x - bug.x) || bug.facing;
          pose(bug, 'ready', Infinity);
          render(bug);
        }
      }
      if (!together) return;
      discuss();
    }
    if (raid.phase === 'discussing') {
      for (const bug of raid.members) {
        state(bug, 'discussing');
        pose(bug, 'discuss', Infinity);
      }
      raid.elapsed += dt;
      if (raid.elapsed < 1.2) return;
      raid.phase = 'hunting';
    }
    for (const bug of raid.members) {
      const angle = raid.slots.get(bug) + elapsed * .32;
      const offset = raid.members.length > 1 ? 24 : 18;
      state(bug, 'hunting');
      pose(bug, 'panic', Infinity);
      move(bug, {
        x: clamp(point.x + Math.cos(angle) * offset, innerWidth),
        y: clamp(point.y + Math.sin(angle) * offset, innerHeight)
      }, dt, 118 + Math.min(raid.members.length, 4) * 9);
    }
    // Everybody carries their share: even a large pack waits for the laggard.
    if (!raid.members.every(bug => distance(bug, point) < 43)) return;
    if (raid.reconvene) {
      raid.center = {
        x: raid.members.reduce((sum, bug) => sum + bug.x, 0) / raid.members.length,
        y: raid.members.reduce((sum, bug) => sum + bug.y, 0) / raid.members.length
      };
      fitRaid();
      discuss();
    } else if (canGrab() && raid.members.every(bug => !bug.toxicCooldown)) {
      beginCarry(point, raid.members);
    }
  }

  function remove(bug) {
    cancelTimer(bug);
    enrolled.delete(bug);
    if (raid?.members.includes(bug)) {
      raid.members = raid.members.filter(member => member !== bug);
      raid.slots.delete(bug);
      bug.button.style.removeProperty('--toxic-chat-delay');
      if (!raid.members.length) raid = undefined;
    }
    if (carrying?.members.some(member => member.bug === bug)) finishCarry({ notify: false });
    if (challenge?.members.some(member => member.bug === bug)) finishChallenge();
    if (!enrolled.size) {
      reducedMotion.removeEventListener('change', motionChanged);
      listening = false;
    }
  }

  function clear() {
    cancelRaid();
    finishCarry({ notify: false });
    finishChallenge();
    for (const bug of enrolled) cancelTimer(bug);
    enrolled.clear();
    reducedMotion.removeEventListener('change', motionChanged);
    listening = false;
    cooldown = 0;
  }

  return { enroll, update, controls, tap, remove, clear,
    get challenging() { return Boolean(challenge); }, get coolingDown() { return cooldown > 0; } };
}
