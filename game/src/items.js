// items.js — item boxes on the track, and what a held item does.
// A kart in last place gets better odds of a boost, so items create comebacks.
// A shell spins the kart ahead exactly once; an oil slick spins whoever
// drives over it; a boost is a short burst of speed.

import { TRACK_LENGTH, pointAt } from './track.js';
import { clamp } from './karts.js';

// Item-box spots, spread around the lap (progress fractions).
const BOX_SPOTS = [0.08, 0.25, 0.42, 0.58, 0.74, 0.9];
const BOX_RESPAWN = 4; // seconds before a taken box comes back

export class ItemBox {
  constructor(progress) {
    const p = pointAt(progress * TRACK_LENGTH);
    this.x = p.x;
    this.y = p.y;
    this.progress = progress * TRACK_LENGTH;
    this.active = true;
    this.timer = 0;
    this.spin = Math.random() * Math.PI * 2;
  }
  update(dt) {
    this.spin += dt * 3;
    if (!this.active) {
      this.timer -= dt;
      if (this.timer <= 0) this.active = true;
    }
  }
}

export function makeItemBoxes() {
  return BOX_SPOTS.map((p) => new ItemBox(p));
}

/** Roll an item for a kart, weighted by its race position (1st..4th). */
export function rollItem(position) {
  const r = Math.random();
  // Boost odds fall as the position improves; shells and oil fill the rest.
  const boostOdds = [0.15, 0.25, 0.35, 0.45][clamp(position - 1, 0, 3)];
  const shellOdds = [0.40, 0.45, 0.40, 0.30][clamp(position - 1, 0, 3)];
  if (r < boostOdds) return 'boost';
  if (r < boostOdds + shellOdds) return 'shell';
  return 'oil';
}

/** A kart driving over a live box takes an item (if its slot is empty). */
export function checkItemBoxes(kart, boxes) {
  if (kart.item || kart.finished) return;
  for (const box of boxes) {
    if (!box.active) continue;
    if (Math.hypot(kart.x - box.x, kart.y - box.y) < 34) {
      kart.item = rollItem(kart.position);
      kart.itemJustGot = 1.2;
      box.active = false;
      box.timer = BOX_RESPAWN;
      return;
    }
  }
}

// ---- Shells ----

export class Shell {
  constructor(owner, karts) {
    this.owner = owner;
    this.progress = owner.totalProgress + 30;
    this.life = 2.6;
    this.lateral = 0;
    this.dead = false;
    this.x = owner.x;
    this.y = owner.y;
  }
  update(dt, karts) {
    this.life -= dt;
    if (this.life <= 0) {
      this.dead = true;
      return;
    }
    this.progress += 470 * dt;
    const p = pointAt(this.progress);
    this.lateral = Math.sin(this.progress * 0.02) * 8;
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    this.x = p.x + nx * this.lateral;
    this.y = p.y + ny * this.lateral;
    for (const k of karts) {
      if (k === this.owner || k.finished || k.spinTimer > 0) continue;
      if (Math.hypot(k.x - this.x, k.y - this.y) < 30) {
        if (k.spin()) this.dead = true;
        return;
      }
    }
  }
}

// ---- Oil slicks ----

export class OilSlick {
  constructor(x, y, owner) {
    this.x = x;
    this.y = y;
    this.owner = owner;
    this.life = 12;
    this.grace = 1.0; // the dropper cannot slip on its own fresh oil
  }
  update(dt, karts) {
    this.life -= dt;
    if (this.grace > 0) this.grace -= dt;
    if (this.life <= 0) return;
    for (const k of karts) {
      if (k.finished || k.spinTimer > 0) continue;
      if (k === this.owner && this.grace > 0) continue;
      if (Math.hypot(k.x - this.x, k.y - this.y) < 26) {
        if (k.spin()) this.life = 0; // one kart per slick
        return;
      }
    }
  }
}

/** Fire the kart's held item. Returns what was used, or null. */
export function useItem(kart, shells, slicks) {
  if (!kart.item || kart.spinTimer > 0) return null;
  const kind = kart.item;
  kart.item = null;
  if (kind === 'boost') {
    kart.boostTimer = 2.0;
  } else if (kind === 'shell') {
    shells.push(new Shell(kart));
  } else if (kind === 'oil') {
    const bx = kart.x - Math.cos(kart.angle) * 26;
    const by = kart.y - Math.sin(kart.angle) * 26;
    slicks.push(new OilSlick(bx, by, kart));
  }
  return kind;
}
