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
  let carrying, cooldown = 0, elapsed = 0, listening = false;

  function cancelTimer(bug) {
    const timer = timers.get(bug);
    if (!timer) return;
    clearTimeout(timer.id);
    bug.toxicIn = Math.max(0, (timer.deadline - performance.now()) / 1000);
    timers.delete(bug);
  }

  function state(bug, value) {
    bug.button.dataset.toxicState = value;
  }

  function stopFleeing(bug) {
    bug.fleeing = false;
    delete bug.button.dataset.fleeing;
    bug.button.style.removeProperty('--bug-run-step');
  }

  function mark(bug) {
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
    pose(bug, bug.exhausted ? 'exhausted' : 'chill', Infinity);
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
      state(bug, 'waiting');
      pose(bug, 'chill', Infinity);
    }
    if (notify && canGrab() && !document.hidden && document.hasFocus() && !reducedMotion.matches) onCarryEnd();
  }

  function motionChanged() {
    if (reducedMotion.matches) {
      finishCarry({ notify: false });
      for (const bug of enrolled) {
        scheduleConversion(bug);
        if (bug.toxic) {
          bug.toxicVx = bug.toxicVy = 0;
          state(bug, 'waiting');
          pose(bug, bug.exhausted ? 'exhausted' : 'chill', Infinity);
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
    // Ordinary fatigue still belongs to the colony's original stamina logic.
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
    if (reducedMotion.matches || !point || document.hidden) {
      for (const bug of pack) {
        bug.toxicVx = bug.toxicVy = 0;
        state(bug, 'waiting');
        pose(bug, 'chill', Infinity);
      }
      return;
    }
    const carried = new Set(carrying?.members.map(member => member.bug));
    const hunters = pack.filter(bug => !bug.toxicCooldown && !carried.has(bug));
    for (const [index, bug] of hunters.entries()) {
      const angle = index * Math.PI * 2 / hunters.length + elapsed * .32;
      const offset = hunters.length > 1 ? 24 : 18;
      state(bug, 'hunting');
      pose(bug, 'panic', Infinity);
      move(bug, {
        x: clamp(point.x + Math.cos(angle) * offset, innerWidth),
        y: clamp(point.y + Math.sin(angle) * offset, innerHeight)
      }, dt, 118 + Math.min(hunters.length, 4) * 9);
    }
    const near = hunters.filter(bug => distance(bug, point) < 43);
    if (!carrying && !cooldown && canGrab() && near.length >= Math.min(2, hunters.length) && near.length) {
      beginCarry(point, near);
    }
  }

  function remove(bug) {
    cancelTimer(bug);
    enrolled.delete(bug);
    if (carrying?.members.some(member => member.bug === bug)) finishCarry({ notify: false });
    if (!enrolled.size) {
      reducedMotion.removeEventListener('change', motionChanged);
      listening = false;
    }
  }

  function clear() {
    finishCarry({ notify: false });
    for (const bug of enrolled) cancelTimer(bug);
    enrolled.clear();
    reducedMotion.removeEventListener('change', motionChanged);
    listening = false;
    cooldown = 0;
  }

  return { enroll, update, controls, remove, clear };
}
