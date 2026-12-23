// render.js — everything the eye sees: the sunset, the track with its
// red-white curbs, the dirt shortcut, the karts, particles, the HUD with
// lap, position, speed, item slot, drift meter and minimap, and the title
// and results screens. All drawing is plain canvas 2D, no images.

import { VIEW_W, VIEW_H, HALF_WIDTH, TRACK_LENGTH, loopPoints, pointAt, SHORTCUT, SHORT_BARRIERS, SHORT_GATES } from './track.js';

const MINIMAP = { x: VIEW_W - 210, y: VIEW_H - 140, w: 190, h: 120 };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function ord(n) {
  return ['1st', '2nd', '3rd', '4th'][n - 1] || `${n}th`;
}

function drawBackground(ctx) {
  // Sunset sky, a low sun, purple mountains, green infield ground.
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#2b1a4e');
  sky.addColorStop(0.35, '#7a2d63');
  sky.addColorStop(0.6, '#e2603f');
  sky.addColorStop(0.8, '#f7a54a');
  sky.addColorStop(1, '#f9c86b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Sun low over the mountains.
  const sun = ctx.createRadialGradient(640, 300, 10, 640, 300, 150);
  sun.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
  sun.addColorStop(0.5, 'rgba(255, 180, 90, 0.55)');
  sun.addColorStop(1, 'rgba(255, 180, 90, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(440, 100, 400, 400);
  ctx.fillStyle = '#ffdf8e';
  ctx.beginPath();
  ctx.arc(640, 300, 42, 0, Math.PI * 2);
  ctx.fill();

  // Purple mountain ridge across the middle band.
  ctx.fillStyle = '#4a2a6b';
  ctx.beginPath();
  ctx.moveTo(0, 340);
  const peaks = [[0, 340], [140, 250], [260, 330], [420, 240], [560, 320], [700, 250], [860, 330], [1020, 250], [1160, 320], [1280, 270], [1280, 340]];
  for (const [x, y] of peaks) ctx.lineTo(x, y);
  ctx.lineTo(1280, 420);
  ctx.lineTo(0, 420);
  ctx.closePath();
  ctx.fill();

  // Green ground below the ridge.
  ctx.fillStyle = '#3f7a3a';
  ctx.fillRect(0, 420, VIEW_W, VIEW_H - 420);
  ctx.fillStyle = '#4c8a42';
  for (let i = 0; i < 26; i++) {
    const x = (i * 173) % VIEW_W;
    const y = 440 + ((i * 97) % 330);
    ctx.beginPath();
    ctx.arc(x, y, 14 + (i % 3) * 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrack(ctx, time) {
  const pts = loopPoints();
  const trace = (width, style, dash) => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.setLineDash(dash || []);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.setLineDash([]);
  };
  // Red-white curbs: a white band, red dashes, then the asphalt.
  trace(HALF_WIDTH * 2 + 12, '#f2ede2');
  trace(HALF_WIDTH * 2 + 12, '#d23b2e', [16, 16]);
  trace(HALF_WIDTH * 2, '#3a3f4a');
  // Asphalt speckle.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 60; i++) {
    const x = (i * 211) % VIEW_W;
    const y = (i * 137) % VIEW_H;
    ctx.fillRect(x, y, 3, 3);
  }
  ctx.restore();
  // Dashed centre line.
  trace(3, 'rgba(255,255,255,0.45)', [16, 20]);

  // The dirt shortcut through the infield.
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay);
  ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.lineWidth = 60;
  ctx.strokeStyle = '#8a6b45';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay);
  ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.lineWidth = 52;
  ctx.strokeStyle = '#a07d52';
  ctx.stroke();
  ctx.setLineDash([6, 10]);
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay);
  ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(60,40,20,0.6)';
  ctx.stroke();
  ctx.setLineDash([]);
  // Gate chevrons: the line through the shortcut, past the posts.
  const chordAngle = Math.atan2(SHORTCUT.by - SHORTCUT.ay, SHORTCUT.bx - SHORTCUT.ax);
  for (const g of SHORT_GATES.slice(0, 2)) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(chordAngle);
    ctx.fillStyle = 'rgba(255, 225, 120, 0.9)';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-6, -8);
    ctx.lineTo(-6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Barrier posts guarding the middle of the shortcut.
  for (const b of SHORT_BARRIERS) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 3, 0, Math.PI * 2);
    ctx.fillStyle = '#f2ede2';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = '#e2583a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }

  // Start / finish line: checkers across the road at index 0.
  const s = pointAt(0);
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  const cols = 6;
  const rows = 2;
  const cell = (HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const along = (r - 0.5) * 7;
      const across = -HALF_WIDTH + c * cell;
      const x = s.x + Math.cos(s.angle) * along + nx * across;
      const y = s.y + Math.sin(s.angle) * along + ny * across;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f5f5f5';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s.angle);
      ctx.fillRect(-3.5, -cell / 2, 7, cell);
      ctx.restore();
    }
  }
}

function drawItemBox(ctx, box, time) {
  if (!box.active) return;
  const pulse = 1 + Math.sin(time * 5 + box.spin) * 0.12;
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.rotate(box.spin * 0.4);
  ctx.scale(pulse, pulse);
  ctx.shadowColor = '#39d5e8';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#1fb6cc';
  roundRect(ctx, -13, -13, 26, 26, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1);
  ctx.restore();
}

function drawOil(ctx, slick) {
  const fade = Math.min(1, slick.life / 2);
  ctx.save();
  ctx.globalAlpha = 0.85 * fade;
  ctx.fillStyle = '#1c1426';
  ctx.beginPath();
  ctx.ellipse(slick.x, slick.y, 22, 15, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.5 * fade;
  ctx.fillStyle = '#7a4fd0';
  ctx.beginPath();
  ctx.ellipse(slick.x - 4, slick.y - 3, 9, 5, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShell(ctx, shell) {
  ctx.save();
  ctx.translate(shell.x, shell.y);
  ctx.shadowColor = '#7ee787';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#f5f5f5';
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#2fae4e';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-2, -3, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.rotate(kart.angle + (kart.spinTimer > 0 ? kart.spinAngle : 0));
  if (kart.isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Boost flames behind the kart.
  if (kart.boostTimer > 0) {
    const fl = 16 + Math.random() * 14;
    ctx.fillStyle = '#ff9a2e';
    ctx.beginPath();
    ctx.moveTo(-16, -8);
    ctx.lineTo(-16 - fl, 0);
    ctx.lineTo(-16, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe14d';
    ctx.beginPath();
    ctx.moveTo(-16, -5);
    ctx.lineTo(-16 - fl * 0.6, 0);
    ctx.lineTo(-16, 5);
    ctx.closePath();
    ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#141414';
  const wheels = [[-11, -12], [9, -12], [-11, 12], [9, 12]];
  for (const [wx, wy] of wheels) {
    roundRect(ctx, wx - 5, wy - 4, 10, 8, 2);
    ctx.fill();
  }
  // Body.
  ctx.fillStyle = kart.color;
  roundRect(ctx, -17, -11, 34, 22, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Nose stripe.
  ctx.fillStyle = kart.accent;
  roundRect(ctx, 8, -11, 9, 22, 4);
  ctx.fill();
  // Driver helmet.
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.arc(-2, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(0, -2, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Name tag.
  ctx.save();
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(kart.name, kart.x + 1, kart.y - 27);
  ctx.fillStyle = '#fff';
  ctx.fillText(kart.name, kart.x, kart.y - 28);
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawMinimap(ctx, karts) {
  const m = MINIMAP;
  ctx.save();
  ctx.fillStyle = 'rgba(10,10,24,0.72)';
  roundRect(ctx, m.x, m.y, m.w, m.h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const pts = loopPoints();
  const sx = m.w / VIEW_W;
  const sy = m.h / VIEW_H;
  ctx.beginPath();
  ctx.moveTo(m.x + pts[0].x * sx, m.y + pts[0].y * sy);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(m.x + pts[i].x * sx, m.y + pts[i].y * sy);
  ctx.closePath();
  ctx.strokeStyle = '#9aa0b0';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Shortcut chord on the minimap.
  ctx.beginPath();
  ctx.moveTo(m.x + SHORTCUT.ax * sx, m.y + SHORTCUT.ay * sy);
  ctx.lineTo(m.x + SHORTCUT.bx * sx, m.y + SHORTCUT.by * sy);
  ctx.strokeStyle = '#c98f4e';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const k of karts) {
    ctx.beginPath();
    ctx.arc(m.x + k.x * sx, m.y + k.y * sy, k.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = k.color;
    ctx.fill();
    if (k.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHUD(ctx, s) {
  const player = s.karts.find((k) => k.isPlayer);
  // Top-left: lap and position.
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(10,10,24,0.72)';
  roundRect(ctx, 16, 14, 210, 74, 12);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(ord(player.position), 30, 50);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, 3)} / 3`, 30, 74);
  ctx.fillStyle = '#cfe8ff';
  ctx.font = '14px sans-serif';
  ctx.fillText(`TIME ${fmtTime(s.raceTime)}`, 118, 74);
  ctx.restore();

  // Top-right: speed and best lap.
  ctx.save();
  ctx.fillStyle = 'rgba(10,10,24,0.72)';
  roundRect(ctx, VIEW_W - 226, 14, 210, 74, 12);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(Math.abs(player.speed) * 0.62)}`, VIEW_W - 62, 50);
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('km/h', VIEW_W - 30, 50);
  ctx.fillStyle = '#cfe8ff';
  ctx.font = '14px sans-serif';
  ctx.fillText(`BEST ${fmtTime(player.bestLap)}`, VIEW_W - 30, 74);
  ctx.restore();

  // Bottom-left: item slot and drift meter.
  const slot = { x: 16, y: VIEW_H - 76, w: 58, h: 58 };
  s.itemSlotRect = slot;
  ctx.save();
  ctx.fillStyle = 'rgba(10,10,24,0.72)';
  roundRect(ctx, slot.x, slot.y, slot.w, slot.h, 10);
  ctx.fill();
  ctx.strokeStyle = player.item ? '#39d5e8' : 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (player.item) {
    const icon = player.item === 'boost' ? '⚡' : player.item === 'shell' ? '●' : '◉';
    const col = player.item === 'boost' ? '#ffd166' : player.item === 'shell' ? '#7ee787' : '#b78cff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(icon, slot.x + slot.w / 2, slot.y + slot.h / 2 + 1);
    if (player.itemJustGot > 0) {
      ctx.font = 'bold 13px sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText('GOT IT!', slot.x + slot.w / 2, slot.y - 10);
    }
  } else {
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText('—', slot.x + slot.w / 2, slot.y + slot.h / 2);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('ITEM  [E]', slot.x + slot.w + 10, slot.y + 22);
  // Drift meter.
  const meter = { x: slot.x + slot.w + 10, y: slot.y + 32, w: 150, h: 12 };
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, meter.x, meter.y, meter.w, meter.h, 6);
  ctx.fill();
  const ready = player.driftMeter >= 1 || player.boostReady;
  ctx.fillStyle = ready ? (Math.floor(s.time * 8) % 2 === 0 ? '#ffd166' : '#ff8c2e') : '#39d5e8';
  if (player.driftMeter > 0.02) {
    roundRect(ctx, meter.x, meter.y, meter.w * player.driftMeter, meter.h, 6);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(ready ? 'BOOST READY — release drift!' : 'DRIFT  [SPACE]', meter.x, meter.y + 26);
  ctx.restore();

  drawMinimap(ctx, s.karts);

  // Centre message (spin, boost, countdown).
  if (s.message && s.messageTimer > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, s.messageTimer * 2);
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(s.message, VIEW_W / 2 + 2, 190);
    ctx.fillStyle = s.messageColor || '#ffd166';
    ctx.fillText(s.message, VIEW_W / 2, 188);
    ctx.restore();
  }
  if (s.countdown > 0) {
    ctx.save();
    ctx.font = 'bold 110px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = s.countdown > 3 ? 'GO!' : String(Math.ceil(s.countdown));
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(label, VIEW_W / 2 + 3, 303);
    ctx.fillStyle = s.countdown > 3 ? '#7ee787' : '#ffd166';
    ctx.fillText(label, VIEW_W / 2, 300);
    ctx.restore();
  }
  if (s.phase === 'paused') {
    ctx.save();
    ctx.fillStyle = 'rgba(8,8,20,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.font = 'bold 56px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#cfe8ff';
    ctx.fillText('P to resume · R to restart', VIEW_W / 2, VIEW_H / 2 + 28);
    ctx.restore();
  }
}

function drawTitle(ctx, s) {
  ctx.save();
  ctx.fillStyle = 'rgba(12,8,28,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText('落日彎道', VIEW_W / 2, 250);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('SUNSET BEND', VIEW_W / 2, 300);
  ctx.fillStyle = '#cfe8ff';
  ctx.font = '19px sans-serif';
  ctx.fillText('3 laps · 4 karts · items, drift boosts and a dirt shortcut through the infield', VIEW_W / 2, 350);
  ctx.fillStyle = '#fff';
  ctx.font = '17px sans-serif';
  ctx.fillText('Drive  ↑ / W    Brake  ↓ / S    Steer  ← → / A D    Drift  Space', VIEW_W / 2, 420);
  ctx.fillText('Use item  E / Enter    Restart  R    Pause  P    Mute  M', VIEW_W / 2, 448);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Beat 阿杰, 小葵 and 大炮 to the finish — last place gets the best items.', VIEW_W / 2, 500);
  ctx.restore();
}

function drawResults(ctx, s) {
  const player = s.karts.find((k) => k.isPlayer);
  ctx.save();
  ctx.fillStyle = 'rgba(12,8,28,0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const panel = { x: VIEW_W / 2 - 300, y: 170, w: 600, h: 400 };
  ctx.fillStyle = '#14142a';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 18);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(player.position === 1 ? 'YOU WIN!' : 'FINISH!', VIEW_W / 2, panel.y + 52);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(ord(player.position), VIEW_W / 2, panel.y + 128);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#cfe8ff';
  ctx.fillText(`Total time   ${fmtTime(player.finishTime)}`, VIEW_W / 2, panel.y + 190);
  ctx.fillText(`Best lap   ${fmtTime(player.bestLap)}`, VIEW_W / 2, panel.y + 226);
  ctx.fillStyle = '#fff';
  ctx.font = '18px sans-serif';
  const rows = [...s.karts].sort((a, b) => (a.finishTime || 9999) - (b.finishTime || 9999));
  rows.forEach((k, i) => {
    ctx.fillStyle = k.isPlayer ? '#ffd166' : '#cfe8ff';
    ctx.fillText(`${ord(i + 1)}   ${k.name}   ${fmtTime(k.finishTime)}`, VIEW_W / 2, panel.y + 272 + i * 28);
  });
  ctx.restore();
}

/** Draw one frame from the game's state object. */
export function drawFrame(ctx, s) {
  drawBackground(ctx);
  drawTrack(ctx, s.time);
  for (const box of s.boxes) drawItemBox(ctx, box, s.time);
  for (const slick of s.slicks) drawOil(ctx, slick);
  for (const shell of s.shells) drawShell(ctx, shell);
  // Karts furthest back first, so the leader draws on top.
  const ordered = [...s.karts].sort((a, b) => a.totalProgress - b.totalProgress);
  for (const k of ordered) drawKart(ctx, k, s.time);
  drawParticles(ctx, s.particles);
  if (s.phase === 'title') drawTitle(ctx, s);
  else drawHUD(ctx, s);
  if (s.phase === 'finished') drawResults(ctx, s);
  // Speed lines while boosting.
  const player = s.karts.find((k) => k.isPlayer);
  if (player && player.boostTimer > 0 && s.phase === 'racing') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 120 + Math.random() * 160;
      const x = player.x + Math.cos(a) * r;
      const y = player.y + Math.sin(a) * r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(player.angle) * 34, y + Math.sin(player.angle) * 34);
      ctx.stroke();
    }
    ctx.restore();
  }
}
