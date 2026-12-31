const margin = 30;
const carryDuration = 2.4;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (value, extent) => Math.max(margin, Math.min(value, Math.max(margin, extent - margin)));

function mousePoint(pointer) {
  const point = pointer();
  if (!point || (point.type && point.type !== 'mouse') ||
      (point.pointerType && point.pointerType !== 'mouse') ||
      !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      point.x < 0 || point.y < 0 || point.x > innerWidth || point.y > innerHeight) return;
  return point;
}

// Uses the colony's animation clock. The tool is virtual; the system pointer stays put.
export function createToxicBugs({ bugs, pointer, reducedMotion, canGrab, hunt, pose, render,
  stopInteraction, probability = .1, onCarryStart = () => {}, onCarryEnd = () => {} }) {
  const enrolled = new Set();
  const timers = new Map();
  let carrying, raid, cooldown = 0, elapsed = 0, listening = false;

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
    if (notify && canGrab() && !document.hidden && document.hasFocus() && !reducedMotion.matches) onCarryEnd();
  }

  function motionChanged() {
    cancelRaid();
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
    if (carrying?.members.some(member => member.bug === bug)) return true;
    if (bug.life <= 0) {
      // Hand expired beetles back to the colony's ordinary departure animation.
      bug.exhausted = false;
      bug.recovery = 0;
      return false;
    }
    // Cooldown visitors use the colony's ordinary walks, actions and fatigue.
    if (!reducedMotion.matches && (cooldown > 0 || carrying)) return false;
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
    const started = hunt.startCarry({ point: { x: point.x, y: point.y }, onEscape: finishCarry });
    if (started === false || !hunt.carrying) return;
    cancelRaid();
    carrying = {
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
    if (canGrab()) onCarryStart();
  }

  function moveCarry(dt) {
    if (!hunt.carrying || !canGrab() || document.hidden || reducedMotion.matches ||
        !mousePoint(pointer) || !carrying.members.some(({ bug }) => bugs.has(bug)) ||
        carrying.members.some(({ bug }) => bug.button.matches(':focus, :active'))) {
      finishCarry();
      return;
    }
    const trip = carrying;
    trip.elapsed += dt;
    const t = Math.min(1, trip.elapsed / carryDuration);
    const eased = t * t * (3 - 2 * t);
    const point = {
      x: Math.max(0, Math.min(innerWidth, trip.start.x + (trip.target.x - trip.start.x) * eased)),
      y: Math.max(0, Math.min(innerHeight, trip.start.y + (trip.target.y - trip.start.y) * eased))
    };
    hunt.moveCarry(point);
    const gather = Math.min(1, trip.elapsed / .4);
    for (const [index, member] of trip.members.entries()) {
      const { bug, dx, dy } = member;
      if (!bugs.has(bug)) continue;
      const angle = Math.atan2(dy, dx) + trip.elapsed * .9;
      const radius = 23 + index % 2 * 5;
      const previousX = bug.x;
      bug.x = clamp(point.x + dx * (1 - gather) + Math.cos(angle) * radius * gather, innerWidth);
      bug.y = clamp(point.y + dy * (1 - gather) + Math.sin(angle) * radius * gather, innerHeight);
      if (Math.abs(bug.x - previousX) > .1) bug.facing = Math.sign(bug.x - previousX);
      render(bug);
    }
    if (t === 1) finishCarry();
  }

  function update(dt) {
    if (!Number.isFinite(dt) || dt < 0) return;
    elapsed += dt;
    cooldown = Math.max(0, cooldown - dt);
    const point = mousePoint(pointer);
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
    if (carrying) moveCarry(dt);
    if (!reducedMotion.matches && (carrying || cooldown)) {
      cancelRaid();
      for (const bug of pack) {
        if (!carrying?.members.some(member => member.bug === bug)) roam(bug);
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
    // Wait for every visible participant's conversion warning, rather than
    // letting the first ready beetle run off while its friends are still green.
    if (!pack.length || pack.some(bug => bug.toxicCooldown)) {
      cancelRaid();
      for (const bug of pack) {
        stopInteraction(bug);
        stopFleeing(bug);
        state(bug, 'waiting');
        pose(bug, 'ready', Infinity);
      }
      return;
    }
    if (!raid || raid.width !== innerWidth || raid.height !== innerHeight ||
        raid.members.length !== pack.length || raid.members.some(bug => !pack.includes(bug))) {
      cancelRaid();
      const center = {
        x: pack.reduce((sum, bug) => sum + bug.x, 0) / pack.length,
        y: pack.reduce((sum, bug) => sum + bug.y, 0) / pack.length
      };
      const radius = Math.max(0, Math.min(34 + Math.min(pack.length, 6) * 2,
        innerWidth / 2 - margin, innerHeight / 2 - margin));
      const inset = margin + radius;
      const fit = (value, extent) => Math.max(Math.min(inset, extent / 2), Math.min(value, extent - inset));
      raid = { members: pack, center: { x: fit(center.x, innerWidth), y: fit(center.y, innerHeight) },
        radius, elapsed: 0, phase: pack.length > 1 ? 'gathering' : 'hunting',
        width: innerWidth, height: innerHeight };
      for (const [index, bug] of pack.entries()) {
        stopInteraction(bug);
        stopFleeing(bug);
        bug.goal = null;
        bug.toxicVx = bug.toxicVy = 0;
        bug.button.style.setProperty('--toxic-chat-delay', `${-index * .28}s`);
      }
    }
    if (raid.phase === 'gathering') {
      let together = true;
      for (const [index, bug] of raid.members.entries()) {
        const angle = index * Math.PI * 2 / raid.members.length;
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
      raid.phase = 'discussing';
      raid.elapsed = 0;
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
    for (const [index, bug] of raid.members.entries()) {
      const angle = index * Math.PI * 2 / raid.members.length + elapsed * .32;
      const offset = raid.members.length > 1 ? 24 : 18;
      state(bug, 'hunting');
      pose(bug, 'panic', Infinity);
      move(bug, {
        x: clamp(point.x + Math.cos(angle) * offset, innerWidth),
        y: clamp(point.y + Math.sin(angle) * offset, innerHeight)
      }, dt, 118 + Math.min(raid.members.length, 4) * 9);
    }
    // Everybody carries their share: even a large pack waits for the laggard.
    if (canGrab() && raid.members.every(bug => distance(bug, point) < 43)) {
      beginCarry(point, raid.members);
    }
  }

  function remove(bug) {
    cancelTimer(bug);
    enrolled.delete(bug);
    if (raid?.members.includes(bug)) cancelRaid();
    if (carrying?.members.some(member => member.bug === bug)) finishCarry({ notify: false });
    if (!enrolled.size) {
      reducedMotion.removeEventListener('change', motionChanged);
      listening = false;
    }
  }

  function clear() {
    cancelRaid();
    finishCarry({ notify: false });
    for (const bug of enrolled) cancelTimer(bug);
    enrolled.clear();
    reducedMotion.removeEventListener('change', motionChanged);
    listening = false;
    cooldown = 0;
  }

  return { enroll, update, controls, remove, clear, get coolingDown() { return cooldown > 0; } };
}
