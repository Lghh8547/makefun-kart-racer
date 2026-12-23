// main.js — Sunset Bend's game loop and state machine: title, countdown,
// racing, paused, finished. It owns the race (karts, items, particles, the
// clock), the ?shot= screenshot states and the ?selftest=1 auto-drive check.

import { VIEW_W, VIEW_H, TRACK_LENGTH, gridSlot, pointAt } from './track.js';
import { Kart, makeAI, aiInput, clamp } from './karts.js';
import { makeItemBoxes, checkItemBoxes, useItem } from './items.js';
import { drawFrame } from './render.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const sound = new SoundBank();

const RIVALS = [
  { name: '阿杰', color: '#e2483d', accent: '#ffd166', skill: 0.97 },
  { name: '小葵', color: '#2fae4e', accent: '#eafcff', skill: 0.94 },
  { name: '大炮', color: '#3d7de2', accent: '#ffb3c1', skill: 0.91 },
];

const state = {
  phase: 'title', // title | countdown | racing | paused | finished
  time: 0,
  raceTime: 0,
  countdown: 0,
  countStep: 4,
  karts: [],
  boxes: [],
  shells: [],
  slicks: [],
  particles: [],
  message: '',
  messageTimer: 0,
  messageColor: '#ffd166',
  itemSlotRect: { x: 16, y: VIEW_H - 76, w: 58, h: 58 },
  selftest: null,
  shot: null,
};

function makeKarts() {
  const karts = [];
  const playerSlot = gridSlot(3);
  const player = new Kart({
    name: '你', color: '#ffd166', accent: '#e2483d', isPlayer: true,
    x: playerSlot.x, y: playerSlot.y, angle: playerSlot.angle,
  });
  // The player gets an AI state too: the self-test auto-drives with it.
  player.ai = makeAI(0.95);
  karts.push(player);
  RIVALS.forEach((r, i) => {
    const slot = gridSlot(i);
    const k = new Kart({
      name: r.name, color: r.color, accent: r.accent,
      x: slot.x, y: slot.y, angle: slot.angle,
    });
    k.ai = makeAI(r.skill);
    karts.push(k);
  });
  return karts;
}

function resetRace() {
  state.karts = makeKarts();
  state.boxes = makeItemBoxes();
  state.shells = [];
  state.slicks = [];
  state.particles = [];
  state.raceTime = 0;
  state.message = '';
  state.messageTimer = 0;
  // Grid slots sit behind the line: progress starts negative.
  const backs = [42, 88, 134, 180];
  state.karts.forEach((k, i) => {
    const slotIndex = k.isPlayer ? 3 : RIVALS.findIndex((r) => r.name === k.name);
    const back = backs[slotIndex];
    k.reset(k.x, k.y, k.angle, -back);
    k.lastProg = -back;
    k.totalProgress = -back;
  });
  updatePositions();
}

function updatePositions() {
  const ranked = [...state.karts].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    return b.totalProgress - a.totalProgress;
  });
  ranked.forEach((k, i) => { k.position = i + 1; });
}

function showMessage(text, color, dur) {
  state.message = text;
  state.messageColor = color || '#ffd166';
  state.messageTimer = dur || 1.4;
}

function spawnParticles(x, y, n, color, speed, life, size) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.8);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.6 + Math.random() * 0.7), maxLife: life,
      color, size: size * (0.6 + Math.random() * 0.8),
    });
  }
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= (1 - 2 * dt);
    p.vy *= (1 - 2 * dt);
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

function playerInput() {
  const throttle = input.down('ArrowUp', 'KeyW') ? 1 : input.down('ArrowDown', 'KeyS') ? -1 : 0;
  const steer = (input.down('ArrowLeft', 'KeyA') ? -1 : 0) + (input.down('ArrowRight', 'KeyD') ? 1 : 0);
  const drift = input.down('Space', 'ShiftLeft', 'ShiftRight');
  return { throttle, steer, drift };
}

function startCountdown() {
  state.phase = 'countdown';
  state.countdown = 3.6;
  state.countStep = 4;
  sound.ensure();
}

function startRace() {
  resetRace();
  startCountdown();
}

function finishRace(kart) {
  kart.finished = true;
  kart.finishTime = state.raceTime;
  if (kart.isPlayer) {
    updatePositions();
    state.phase = 'finished';
    showMessage('', '#fff', 0);
    sound.fanfare();
    spawnParticles(kart.x, kart.y, 80, '#ffd166', 260, 1.6, 4);
    spawnParticles(kart.x, kart.y, 40, '#7ee787', 200, 1.4, 3);
    spawnParticles(kart.x, kart.y, 40, '#ff8fb3', 220, 1.5, 3);
  }
}

function stepRace(dt) {
  state.raceTime += dt;
  const player = state.karts[0];

  // Player input, or the auto-driver in self-test mode.
  let pIn;
  if (state.selftest) {
    pIn = aiInput(player, state.raceTime, state.karts, state.boxes);
    pIn.drift = false;
    if (pIn.useItem) useItem(player, state.shells, state.slicks);
  } else {
    pIn = playerInput();
    if (input.wasPressed('KeyE', 'Enter')) {
      const used = useItem(player, state.shells, state.slicks);
      if (used === 'boost') { sound.boost(); showMessage('BOOST!', '#ffd166', 1); }
      else if (used === 'shell') showMessage('SHELL AWAY!', '#7ee787', 1);
      else if (used === 'oil') showMessage('OIL DROPPED!', '#b78cff', 1);
    }
  }

  for (const kart of state.karts) {
    const beforeSpin = kart.spinTimer;
    const beforeBoost = kart.boostTimer;
    const beforeDrift = kart.drifting;
    if (kart.isPlayer) {
      kart.step(dt, pIn, state.raceTime);
    } else {
      const ai = aiInput(kart, state.raceTime, state.karts, state.boxes);
      if (ai.useItem) useItem(kart, state.shells, state.slicks);
      kart.step(dt, ai, state.raceTime);
    }
    if (kart.isPlayer) {
      if (beforeSpin === 0 && kart.spinTimer > 0) {
        sound.spin();
        showMessage('SPUN OUT!', '#ff8fb3', 1.2);
        spawnParticles(kart.x, kart.y, 16, '#ffd166', 160, 0.7, 3);
      }
      if (beforeBoost <= 0 && kart.boostTimer > 0) {
        sound.boost();
        showMessage('BOOST!', '#ffd166', 1);
      }
      if (kart.drifting && !beforeDrift) sound.driftScreech();
      if (kart.drifting && kart.smoke > 0.05) {
        kart.smoke = 0;
        spawnParticles(
          kart.x - Math.cos(kart.angle) * 14, kart.y - Math.sin(kart.angle) * 14,
          1, 'rgba(220,220,220,0.7)', 30, 0.6, 5,
        );
      }
      if (kart.boostTimer > 0) {
        spawnParticles(
          kart.x - Math.cos(kart.angle) * 20, kart.y - Math.sin(kart.angle) * 20,
          2, Math.random() < 0.5 ? '#ff9a2e' : '#ffe14d', 60, 0.35, 4,
        );
      }
      if (kart.wallHit > 0.2) {
        spawnParticles(kart.x, kart.y, 2, '#ffd166', 120, 0.4, 2);
        sound.bump();
        kart.wallHit = 0;
      }
    }
    // Lap completion and the finish.
    if (!kart.finished && kart.lap > 3) finishRace(kart);
    checkItemBoxes(kart, state.boxes);
    if (kart.itemJustGot === 1.2 && kart.isPlayer) sound.pickup();
  }

  // Items in flight.
  for (const box of state.boxes) box.update(dt);
  for (const sh of state.shells) sh.update(dt, state.karts);
  state.shells = state.shells.filter((s) => !s.dead);
  for (const sl of state.slicks) sl.update(dt, state.karts);
  state.slicks = state.slicks.filter((s) => s.life > 0);

  // Karts bumping each other: a gentle push apart, no spin.
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i];
      const b = state.karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.1 && d < 34) {
        const push = (34 - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  updatePositions();
  updateParticles(dt);
  if (state.messageTimer > 0) state.messageTimer -= dt;
  const speed01 = clamp(Math.abs(player.speed) / 430, 0, 1);
  sound.engine(speed01, state.phase === 'racing');

  // Self-test: stop the clock when the player finishes and report.
  if (state.selftest && player.finished) {
    const el = document.getElementById('selftest-result');
    const ok = player.lapTimes.length === 3 && player.finishTime > 0;
    if (el) {
      el.textContent = ok
        ? `SELFTEST PASS laps=${player.lapTimes.length} best=${player.bestLap.toFixed(2)} total=${player.finishTime.toFixed(2)} pos=${player.position}`
        : `SELFTEST FAIL laps=${player.lapTimes.length} total=${(player.finishTime || 0).toFixed(2)}`;
    }
    console.log(el ? el.textContent : 'SELFTEST DONE');
    state.selftest = false;
  }
}

// ---- Screenshot states: deterministic setups of the game's own render. ----

function setupShot(shot) {
  state.shot = shot;
  resetRace();
  const player = state.karts[0];
  if (shot === 'start') {
    state.phase = 'title';
    return;
  }
  if (shot === 'race') {
    // Mid-race: player mid-pack on the back straight, holding a boost.
    state.phase = 'racing';
    state.raceTime = 34.5;
    player.placeAtProgress(TRACK_LENGTH * 0.42, -8);
    player.item = 'boost';
    player.itemJustGot = 1.0;
    player.speed = 265;
    state.karts[1].placeAtProgress(TRACK_LENGTH * 0.44, 14);
    state.karts[1].speed = 250;
    state.karts[2].placeAtProgress(TRACK_LENGTH * 0.40, -16);
    state.karts[2].speed = 240;
    state.karts[3].placeAtProgress(TRACK_LENGTH * 0.38, 10);
    state.karts[3].speed = 235;
    state.karts.forEach((k) => { k.lap = 2; k.lapStartTime = 24; k.totalProgress = k.lastProg; });
    player.lapTimes = [11.8];
    updatePositions();
    return;
  }
  if (shot === 'drift') {
    // Mid-corner drift with a full meter: boost ready, smoke trailing.
    state.phase = 'racing';
    state.raceTime = 21.2;
    const p = pointAt(TRACK_LENGTH * 0.31);
    player.placeAtProgress(TRACK_LENGTH * 0.31, 12);
    player.angle = p.angle + 0.35;
    player.speed = 250;
    player.drifting = true;
    player.driftMeter = 1;
    player.boostReady = true;
    state.karts[1].placeAtProgress(TRACK_LENGTH * 0.33, -14);
    state.karts[2].placeAtProgress(TRACK_LENGTH * 0.29, 16);
    state.karts[3].placeAtProgress(TRACK_LENGTH * 0.27, -10);
    state.karts.forEach((k) => { k.lap = 2; k.lapStartTime = 11; });
    player.lapTimes = [10.9];
    for (let i = 0; i < 14; i++) {
      spawnParticles(
        player.x - Math.cos(player.angle) * (16 + i * 4),
        player.y - Math.sin(player.angle) * (16 + i * 4) + (Math.random() - 0.5) * 10,
        1, 'rgba(220,220,220,0.7)', 20, 0.9, 6,
      );
    }
    updatePositions();
    return;
  }
  if (shot === 'finish') {
    // Results screen: the player won, best lap and total on the board.
    state.phase = 'finished';
    state.raceTime = 33.1;
    player.placeAtProgress(TRACK_LENGTH * 0.995, 0);
    player.lap = 4;
    player.lapTimes = [11.2, 10.8, 11.1];
    player.bestLap = 10.8;
    player.finishTime = 33.1;
    player.finished = true;
    state.karts[1].placeAtProgress(TRACK_LENGTH * 0.985, -14);
    state.karts[1].finishTime = 34.6;
    state.karts[1].finished = true;
    state.karts[2].placeAtProgress(TRACK_LENGTH * 0.972, 12);
    state.karts[2].finishTime = 35.9;
    state.karts[2].finished = true;
    state.karts[3].placeAtProgress(TRACK_LENGTH * 0.958, -10);
    state.karts[3].finishTime = 37.2;
    state.karts[3].finished = true;
    updatePositions();
    for (let i = 0; i < 60; i++) {
      spawnParticles(
        640 + (Math.random() - 0.5) * 500, 300 + (Math.random() - 0.5) * 260,
        1, ['#ffd166', '#7ee787', '#ff8fb3'][i % 3], 40, 1.6, 4,
      );
    }
    return;
  }
}

// ---- Buttons and the main loop ----

function bindButtons() {
  const $ = (id) => document.getElementById(id);
  const startBtn = $('btn-start');
  const restartBtn = $('btn-restart');
  const pauseBtn = $('btn-pause');
  const muteBtn = $('btn-mute');
  const refreshButtons = () => {
    startBtn.style.display = state.phase === 'title' ? '' : 'none';
    restartBtn.style.display = state.phase === 'title' ? 'none' : '';
    pauseBtn.style.display = state.phase === 'racing' || state.phase === 'paused' ? '' : 'none';
    pauseBtn.textContent = state.phase === 'paused' ? '▶ 繼續' : '⏸ 暫停';
  };
  state.refreshButtons = refreshButtons;
  startBtn.addEventListener('click', () => { sound.ensure(); startRace(); refreshButtons(); });
  restartBtn.addEventListener('click', () => { sound.ensure(); startRace(); refreshButtons(); });
  pauseBtn.addEventListener('click', () => {
    if (state.phase === 'racing') { state.phase = 'paused'; sound.engine(0, false); }
    else if (state.phase === 'paused') state.phase = 'racing';
    refreshButtons();
  });
  muteBtn.addEventListener('click', () => {
    sound.ensure();
    sound.setMuted(!sound.muted);
    muteBtn.textContent = sound.muted ? '🔇 已靜音' : '🔊 音效';
  });
  refreshButtons();
}

let last = performance.now();
function frame(now) {
  try {
    frameBody(now);
  } catch (err) {
    console.error('frame error', err);
  }
  requestAnimationFrame(frame);
}

function frameBody(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += rawDt;

  // Keyboard shortcuts.
  if (input.wasPressed('KeyR')) { startRace(); state.refreshButtons(); }
  if (input.wasPressed('KeyP')) {
    if (state.phase === 'racing') { state.phase = 'paused'; sound.engine(0, false); }
    else if (state.phase === 'paused') state.phase = 'racing';
    state.refreshButtons();
  }
  if (input.wasPressed('KeyM')) {
    sound.ensure();
    sound.setMuted(!sound.muted);
    document.getElementById('btn-mute').textContent = sound.muted ? '🔇 已靜音' : '🔊 音效';
  }
  if (input.wasPressed('Enter', 'Space') && state.phase === 'title') {
    sound.ensure();
    startRace();
    state.refreshButtons();
  }

  // Canvas clicks: the item slot uses the held item.
  for (const c of input.takeClicks()) {
    const r = state.itemSlotRect;
    if (state.phase === 'racing' && c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h) {
      const used = useItem(state.karts[0], state.shells, state.slicks);
      if (used === 'boost') { sound.boost(); showMessage('BOOST!', '#ffd166', 1); }
    }
  }

  if (state.phase === 'countdown') {
    state.countdown -= rawDt;
    const step = Math.ceil(state.countdown);
    if (step !== state.countStep && step >= 0) {
      state.countStep = step;
      sound.countBeep(step === 0);
    }
    if (state.countdown <= 0) {
      state.phase = 'racing';
      state.raceTime = 0;
      showMessage('GO!', '#7ee787', 0.9);
    }
  } else if (state.phase === 'racing') {
    // Self-test runs the physics much faster so a full race finishes in
    // seconds of real time; substeps stay near 1/60 s so the physics stays
    // stable at any speed.
    const scale = state.selftest ? 60 : 1;
    const gameDt = rawDt * scale;
    const sub = Math.max(4, Math.min(240, Math.ceil(gameDt * 60)));
    for (let i = 0; i < sub; i++) stepRace(gameDt / sub);
  }

  drawFrame(ctx, state);
  input.endFrame();
}

function boot() {
  const params = new URLSearchParams(location.search);
  resetRace();
  bindButtons();
  const shot = params.get('shot');
  if (shot) {
    setupShot(shot);
    state.refreshButtons();
  }
  if (params.get('selftest') === '1') {
    state.selftest = true;
    startRace();
    // Skip the countdown in self-test so every frame drives the race.
    state.phase = 'racing';
    state.countdown = 0;
    state.refreshButtons();
  }
  requestAnimationFrame(frame);
}

boot();
