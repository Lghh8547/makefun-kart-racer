// track.js — Sunset Bend's circuit: a closed Catmull-Rom loop, lap progress,
// the dirt shortcut through the infield, and the surface under any point.
// The track is one loop in a single 1280x800 view; the racing line is its
// centreline, and progress is measured along it so laps, positions and the
// shortcut all read from the same numbers.

export const VIEW_W = 1280;
export const VIEW_H = 800;
export const HALF_WIDTH = 46; // asphalt half-width in px

// Control points around the loop, clockwise from the top straight.
const CONTROL = [
  [640, 108], [975, 128], [1128, 282], [1098, 518], [948, 658],
  [698, 690], [420, 678], [202, 618], [122, 418], [152, 218], [382, 106],
];

function catmullRomClosed(pts, perSeg) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

const PTS = catmullRomClosed(CONTROL, 48);
export const TRACK_N = PTS.length;

// Cumulative distance along the loop, and the total length.
const CUM = new Float64Array(TRACK_N + 1);
for (let i = 0; i < TRACK_N; i++) {
  const a = PTS[i];
  const b = PTS[(i + 1) % TRACK_N];
  CUM[i + 1] = CUM[i] + Math.hypot(b.x - a.x, b.y - a.y);
}
export const TRACK_LENGTH = CUM[TRACK_N];

function wrap(i) {
  return ((i % TRACK_N) + TRACK_N) % TRACK_N;
}

/** Distance along the loop at centreline index i. */
export function cumAt(i) {
  return CUM[wrap(i)];
}

/** Point and tangent at a distance d along the loop (d wraps). */
export function pointAt(d) {
  let dd = ((d % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Binary search the segment.
  let lo = 0;
  let hi = TRACK_N;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (CUM[mid] <= dd) lo = mid; else hi = mid;
  }
  const a = PTS[lo];
  const b = PTS[(lo + 1) % TRACK_N];
  const seg = CUM[lo + 1] - CUM[lo] || 1;
  const t = (dd - CUM[lo]) / seg;
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  return { x, y, angle, index: lo, dist: dd };
}

/** The loop's points, for drawing the asphalt and the minimap. */
export function loopPoints() {
  return PTS;
}

/** Nearest centreline point to (x, y), searching a window around lastIdx. */
export function nearest(x, y, lastIdx) {
  const W = 48;
  let best = lastIdx;
  let bestD2 = Infinity;
  for (let k = -W; k <= W; k++) {
    const i = wrap(lastIdx + k);
    const p = PTS[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const p = PTS[best];
  const q = PTS[(best + 1) % TRACK_N];
  return { index: best, dist: Math.sqrt(bestD2), angle: Math.atan2(q.y - p.y, q.x - p.x) };
}

// ---- The dirt shortcut: a chord through the infield, left side of the loop. ----
// Entry at ~58% of a lap, exit at ~86%: the chord skips about 28% of the lap
// but the dirt is slow and two barrier posts guard the middle, so it only pays
// when taken cleanly.
const SHORT_ENTRY_P = 0.58;
const SHORT_EXIT_P = 0.86;
const SHORT_HALF = 30; // corridor half-width: wide enough to thread the posts

const entryPt = pointAt(SHORT_ENTRY_P * TRACK_LENGTH);
const exitPt = pointAt(SHORT_EXIT_P * TRACK_LENGTH);
export const SHORTCUT = {
  ax: entryPt.x,
  ay: entryPt.y,
  bx: exitPt.x,
  by: exitPt.y,
  entryDist: SHORT_ENTRY_P * TRACK_LENGTH,
  exitDist: SHORT_EXIT_P * TRACK_LENGTH,
  entryIndex: entryPt.index,
  exitIndex: exitPt.index,
};
// A point on the chord at parameter t, offset sideways by `off` px.
export function chordPoint(t, off) {
  const dx = SHORTCUT.bx - SHORTCUT.ax;
  const dy = SHORTCUT.by - SHORTCUT.ay;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  return { x: SHORTCUT.ax + dx * t + nx * off, y: SHORTCUT.ay + dy * t + ny * off };
}
// Two barrier posts near the corridor edges: the middle is the line through.
// Thread them (gates below) or spin.
export const SHORT_BARRIERS = [
  { ...chordPoint(0.45, -20), r: 9 },
  { ...chordPoint(0.60, 20), r: 9 },
];
// The racing line through the shortcut: pass the first post on its far side,
// the second on the other, then out the exit.
export const SHORT_GATES = [
  { t: 0.45, ...chordPoint(0.45, 10) },
  { t: 0.60, ...chordPoint(0.60, -10) },
  { t: 1.0, x: SHORTCUT.bx, y: SHORTCUT.by },
];

/** If (x, y) is inside the shortcut corridor, the chord parameter t and the
 *  lap progress it maps to; otherwise null. */
export function shortcutAt(x, y) {
  const dx = SHORTCUT.bx - SHORTCUT.ax;
  const dy = SHORTCUT.by - SHORTCUT.ay;
  const len2 = dx * dx + dy * dy;
  let t = ((x - SHORTCUT.ax) * dx + (y - SHORTCUT.ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = SHORTCUT.ax + dx * t;
  const cy = SHORTCUT.ay + dy * t;
  const dist = Math.hypot(x - cx, y - cy);
  if (dist > SHORT_HALF) return null;
  const prog = SHORTCUT.entryDist + (SHORTCUT.exitDist - SHORTCUT.entryDist) * t;
  return { t, prog, dist };
}

/** Surface under (x, y): 'road' on the asphalt, 'dirt' in the shortcut,
 *  'grass' anywhere else on the infield. */
export function surfaceAt(x, y, lastIdx) {
  const sc = shortcutAt(x, y);
  if (sc) return { type: 'dirt', dist: sc.dist, index: lastIdx, shortcut: sc };
  const n = nearest(x, y, lastIdx);
  if (n.dist <= HALF_WIDTH) return { type: 'road', dist: n.dist, index: n.index, shortcut: null };
  return { type: 'grass', dist: n.dist, index: n.index, shortcut: null };
}

/** Starting grid: four slots behind the start line, staggered across the road. */
export function gridSlot(i) {
  const back = [42, 88, 134, 180][i] || 42;
  const side = [-20, 20, -20, 20][i] || 0;
  const p = pointAt(-back);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * side, y: p.y + ny * side, angle: p.angle };
}
