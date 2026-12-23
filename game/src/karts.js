// karts.js — kart physics, drifting, spinning, and the AI drivers.
// One Kart holds its own state; the player feeds it keys, the rivals feed it
// the racing line. Drift is a real slide (low grip while the meter fills) and
// a hit spins the kart exactly once, then it recovers.

import {
  HALF_WIDTH, TRACK_LENGTH, TRACK_N, pointAt, nearest, surfaceAt,
  shortcutAt, SHORT_BARRIERS, SHORTCUT, SHORT_GATES, cumAt,
} from './track.js';

export const MAX_SPEED = 300;      // px/s on asphalt
export const BOOST_SPEED = 430;    // px/s while a boost lasts
export const GRASS_SPEED = 185;    // px/s off the road
export const DIRT_SPEED = 175;     // px/s on the shortcut dirt
const ACCEL = 265;
const BRAKE = 520;
const REVERSE_MAX = 105;
const SPIN_TIME = 0.85;            // one full turn, then control returns

export function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Kart {
  constructor(opts) {
    this.name = opts.name;
    this.color = opts.color;
    this.accent = opts.accent;
    this.isPlayer = !!opts.isPlayer;
    this.x = opts.x;
    this.y = opts.y;
    this.angle = opts.angle;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;          // forward speed along the kart's heading
    this.steer = 0;          // -1..1, smoothed
    this.drifting = false;
    this.driftMeter = 0;     // 0..1; full means a boost is ready
    this.boostReady = false;
    this.boostTimer = 0;
    this.spinTimer = 0;
    this.spinAngle = 0;
    this.item = null;        // 'boost' | 'shell' | 'oil' | null
    this.itemJustGot = 0;    // seconds since the item box pickup (HUD pop)
    this.lap = 1;
    this.totalProgress = 0;  // unwrapped distance along the track
    this.lastIndex = 0;
    this.lastProg = 0;       // wrapped progress distance, for deltas
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.finished = false;
    this.finishTime = null;
    this.position = 4;
    this.offRoad = false;
    this.onDirt = false;
    this.ai = null;          // AI state, set for rivals
    this.wallHit = 0;        // seconds since a wall scrape (sparks)
    this.smoke = 0;          // accumulator for drift smoke particles
    this.stuckTimer = 0;     // seconds spent barely moving while throttling
  }

  placeAtProgress(prog, lateral) {
    const p = pointAt(prog);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    this.x = p.x + nx * (lateral || 0);
    this.y = p.y + ny * (lateral || 0);
    this.angle = p.angle;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.lastIndex = p.index;
    this.lastProg = prog;
    this.totalProgress = prog;
  }

  reset(x, y, angle, startProgress) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.steer = 0;
    this.drifting = false;
    this.driftMeter = 0;
    this.boostReady = false;
    this.boostTimer = 0;
    this.spinTimer = 0;
    this.item = null;
    this.itemJustGot = 0;
    this.lap = 1;
    this.totalProgress = startProgress || 0;
    this.lastProg = startProgress || 0;
    this.lastIndex = 0;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.finished = false;
    this.finishTime = null;
    this.position = 4;
    this.offRoad = false;
    this.onDirt = false;
    this.wallHit = 0;
  }

  /** A hit that spins the kart exactly once; ignored while already spinning. */
  spin() {
    if (this.spinTimer > 0 || this.finished) return false;
    this.spinTimer = SPIN_TIME;
    this.spinAngle = 0;
    this.drifting = false;
    this.driftMeter = 0;
    this.boostReady = false;
    return true;
  }

  /** Put a wedged kart back on the centreline at its own progress, facing
   *  the right way. Lap, progress and times are untouched; the time lost is
   *  the penalty, so a stuck kart never ends the race for everyone. */
  respawn() {
    const wrapped = ((this.totalProgress % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
    const p = pointAt(wrapped);
    this.x = p.x;
    this.y = p.y;
    this.angle = p.angle;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.lastIndex = p.index;
    this.stuckTimer = 0;
    this.spinTimer = 0;
    this.drifting = false;
    this.driftMeter = 0;
    this.boostReady = false;
  }

  /** One physics step. input: {throttle: -1..1, steer: -1..1, drift: bool}. */
  step(dt, input, raceTime) {
    if (this.finished) {
      // Coast to a stop after the finish.
      this.speed *= Math.max(0, 1 - 2 * dt);
      this.x += Math.cos(this.angle) * this.speed * dt;
      this.y += Math.sin(this.angle) * this.speed * dt;
      return;
    }
    if (this.spinTimer > 0) {
      this.spinTimer -= dt;
      const turn = (Math.PI * 2 / SPIN_TIME) * dt;
      this.angle += turn;
      this.spinAngle += turn;
      this.speed *= Math.max(0, 1 - 2.2 * dt);
      this.x += Math.cos(this.angle) * this.speed * dt;
      this.y += Math.sin(this.angle) * this.speed * dt;
      if (this.spinTimer <= 0) this.spinTimer = 0;
      this.updateProgress();
      return;
    }

    const surf = surfaceAt(this.x, this.y, this.lastIndex);
    this.offRoad = surf.type !== 'road';
    this.onDirt = surf.type === 'dirt';
    const topSpeed = this.boostTimer > 0 ? BOOST_SPEED
      : surf.type === 'road' ? MAX_SPEED
      : surf.type === 'dirt' ? DIRT_SPEED : GRASS_SPEED;

    // Throttle / brake / reverse.
    if (input.throttle > 0) this.speed += ACCEL * input.throttle * dt;
    else if (input.throttle < 0) {
      if (this.speed > 8) this.speed -= BRAKE * dt;
      else this.speed = Math.max(-REVERSE_MAX, this.speed - ACCEL * 0.7 * dt);
    }
    if (this.boostTimer > 0) {
      this.boostTimer -= dt;
      this.speed += 340 * dt; // the burst itself
    }
    // Drag and the speed cap.
    this.speed -= this.speed * 0.35 * dt;
    if (this.speed > topSpeed) this.speed = Math.max(topSpeed, this.speed - 420 * dt);
    if (this.speed < -REVERSE_MAX) this.speed = -REVERSE_MAX;

    // Steering: sharper and looser while drifting.
    const steerTarget = clamp(input.steer, -1, 1);
    this.steer += (steerTarget - this.steer) * Math.min(1, 10 * dt);
    const speedFactor = clamp(Math.abs(this.speed) / 150, 0.3, 1) * (1 - Math.abs(this.speed) / 1100);
    const turnRate = this.steer * 2.7 * speedFactor * (this.drifting ? 1.65 : 1);
    this.angle += turnRate * dt * (this.speed < 0 ? -1 : 1);

    // Drift: hold the button while turning at speed; the meter fills, and
    // releasing it with a full meter fires the boost.
    const wantDrift = input.drift && Math.abs(this.steer) > 0.25 && this.speed > 120;
    if (wantDrift) {
      if (!this.drifting) this.drifting = true;
      this.driftMeter = Math.min(1, this.driftMeter + dt * 0.85);
      if (this.driftMeter >= 1) this.boostReady = true;
      this.smoke += dt;
    } else if (this.drifting) {
      this.drifting = false;
      if (this.boostReady) {
        this.boostTimer = 2.0;
        this.boostReady = false;
      }
      this.driftMeter = 0;
    } else {
      this.driftMeter = Math.max(0, this.driftMeter - dt * 1.4);
    }

    // Velocity follows the heading with grip; drifting slides.
    const grip = this.drifting ? 2.4 : 8.5;
    const fx = Math.cos(this.angle) * this.speed;
    const fy = Math.sin(this.angle) * this.speed;
    const k = Math.min(1, grip * dt);
    this.vx += (fx - this.vx) * k;
    this.vy += (fy - this.vy) * k;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Walls: the track edge pushes the kart back and scrubs speed.
    const after = surfaceAt(this.x, this.y, this.lastIndex);
    if (!after.shortcut && after.dist > HALF_WIDTH + 8) {
      const n = nearest(this.x, this.y, this.lastIndex);
      const p = pointAt(cumAt(n.index));
      const dx = this.x - p.x;
      const dy = this.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const push = (HALF_WIDTH + 8) / d;
      this.x = p.x + dx * push;
      this.y = p.y + dy * push;
      this.speed *= 0.55;
      this.vx *= 0.55;
      this.vy *= 0.55;
      this.wallHit = 0.25;
    } else if (this.wallHit > 0) {
      this.wallHit -= dt;
    }

    // Barrier posts on the shortcut spin whoever clips one.
    if (after.shortcut) {
      for (const b of SHORT_BARRIERS) {
        if (Math.hypot(this.x - b.x, this.y - b.y) < b.r + 16) {
          if (this.spin()) {
            // Nudge out of the post so it does not spin twice.
            const dx = this.x - b.x;
            const dy = this.y - b.y;
            const d = Math.hypot(dx, dy) || 1;
            this.x = b.x + (dx / d) * (b.r + 20);
            this.y = b.y + (dy / d) * (b.r + 20);
          }
        }
      }
    }

    if (this.itemJustGot > 0) this.itemJustGot -= dt;

    // Wedged against a wall, a post or another kart: after 3 s of throttle
    // with no movement, put the kart back on the line.
    if (!this.finished && input.throttle > 0 && Math.abs(this.speed) < 25) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 3) this.respawn();
    } else {
      this.stuckTimer = 0;
    }

    this.updateProgress(raceTime);
  }

  /** Advance lap progress from the kart's position. */
  updateProgress(raceTime) {
    const sc = shortcutAt(this.x, this.y);
    let prog;
    if (sc) {
      prog = sc.prog;
      this.lastIndex = SHORTCUT.exitIndex;
    } else {
      const n = nearest(this.x, this.y, this.lastIndex);
      this.lastIndex = n.index;
      prog = cumAt(n.index);
    }
    let delta = prog - this.lastProg;
    if (delta < -TRACK_LENGTH / 2) delta += TRACK_LENGTH;
    if (delta > TRACK_LENGTH / 2) delta -= TRACK_LENGTH;
    // A shortcut jump is a real gain, but cap one step so a teleport can
    // never skip a whole lap.
    delta = clamp(delta, -40, 400);
    this.totalProgress += delta;
    this.lastProg = prog;
    if (raceTime !== undefined) {
      const lapDone = Math.floor(this.totalProgress / TRACK_LENGTH);
      while (this.lap <= 3 && lapDone >= this.lap) {
        const t = raceTime - this.lapStartTime;
        this.lapTimes.push(t);
        if (this.bestLap === null || t < this.bestLap) this.bestLap = t;
        this.lapStartTime = raceTime;
        this.lap++;
      }
    }
  }
}

// ---- AI drivers ----

/** Make an AI state for a rival: skill sets its pace, noise its wobble. */
export function makeAI(skill) {
  return { skill, noise: Math.random() * 1000, useCooldown: 0, stuck: 0 };
}

/** One AI step: follow the racing line, brake for corners, use items. */
export function aiInput(kart, raceTime, karts, itemBoxes) {
  const ai = kart.ai;
  // Inside the dirt shortcut, thread the gates past the barrier posts
  // instead of aiming at the far end of the chord.
  const sc = shortcutAt(kart.x, kart.y);
  if (sc) {
    const gate = SHORT_GATES.find((g) => g.t > sc.t + 0.04) || SHORT_GATES[SHORT_GATES.length - 1];
    const targetAngle = Math.atan2(gate.y - kart.y, gate.x - kart.x);
    const steer = clamp(angleDiff(targetAngle, kart.angle) * 2.6, -1, 1);
    return { throttle: 1, steer, drift: false, useItem: false };
  }
  const look = pointAt(kart.totalProgress + 260);
  const targetAngle = Math.atan2(look.y - kart.y, look.x - kart.x);
  let steer = clamp(angleDiff(targetAngle, kart.angle) * 2.4, -1, 1);
  steer += Math.sin(raceTime * 1.7 + ai.noise) * 0.05;

  // Brake where the road ahead bends hard.
  const ahead1 = pointAt(kart.totalProgress + 160);
  const ahead2 = pointAt(kart.totalProgress + 420);
  const bend = Math.abs(angleDiff(ahead2.angle, ahead1.angle));
  let throttle = 1;
  if (bend > 0.55) throttle = 0.35;
  else if (bend > 0.3) throttle = 0.7;

  // Rubber-band: a rival far ahead of the player eases off, one behind
  // pushes on, so the race stays close without deciding itself.
  const player = karts.find((k) => k.isPlayer);
  if (player && player !== kart) {
    const gap = kart.totalProgress - player.totalProgress;
    if (gap > 400) throttle = Math.min(throttle, 0.85);
    else if (gap < -400) throttle = 1;
  }
  // Pace by skill.
  throttle *= ai.skill;

  // Use a held item when it helps.
  if (ai.useCooldown > 0) ai.useCooldown -= 1 / 60;
  if (kart.item && ai.useCooldown <= 0) {
    if (kart.item === 'shell') {
      const ahead = karts.find((k) => k !== kart && k.totalProgress > kart.totalProgress
        && k.totalProgress - kart.totalProgress < 320 && !k.finished);
      if (ahead) {
        ai.useCooldown = 1.5;
        return { throttle, steer, drift: false, useItem: true };
      }
    } else if (kart.item === 'boost') {
      if (bend < 0.25 && kart.speed > 150) {
        ai.useCooldown = 1.5;
        return { throttle, steer, drift: false, useItem: true };
      }
    } else if (kart.item === 'oil') {
      const behind = karts.find((k) => k !== kart && kart.totalProgress - k.totalProgress > 0
        && kart.totalProgress - k.totalProgress < 180 && !k.finished);
      if (behind) {
        ai.useCooldown = 1.5;
        return { throttle, steer, drift: false, useItem: true };
      }
    }
  }
  return { throttle, steer, drift: false, useItem: false };
}
