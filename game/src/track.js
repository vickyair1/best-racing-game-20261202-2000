// track.js — turns a loop of control points into a racing circuit: a closed Catmull-Rom
// centreline sampled every few metres, with a tangent, a normal and a curvature at every
// sample. Cars ask this file where the road is (nearest sample, lateral offset, corner
// sharpness ahead); the renderer draws from the same samples, so what you see is exactly
// what the physics feels.

import { ROAD_HALF_WIDTH, RUNOFF } from "./config.js";
import { clamp } from "./random.js";

const SAMPLE_STEP = 6; // metres between centreline samples

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export function buildTrack(definition) {
  const pts = definition.points.map(([x, y]) => ({ x, y }));
  const n = pts.length;
  // Dense spline first, then resample evenly by arc length so "metres ahead" is exact.
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < 40; j++) dense.push(catmullRom(p0, p1, p2, p3, j / 40));
  }
  const samples = [];
  let acc = 0;
  let prev = dense[dense.length - 1];
  for (const p of dense) {
    acc += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
    if (acc >= SAMPLE_STEP) {
      samples.push({ x: p.x, y: p.y });
      acc = 0;
    }
  }
  const m = samples.length;
  let length = 0;
  for (let i = 0; i < m; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % m];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    a.segLen = segLen;
    a.s = length;
    length += segLen;
  }
  for (let i = 0; i < m; i++) {
    const a = samples[(i - 1 + m) % m];
    const b = samples[i];
    const c = samples[(i + 1) % m];
    let tx = c.x - a.x;
    let ty = c.y - a.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    b.tx = tx;
    b.ty = ty;
    b.nx = -ty;
    b.ny = tx;
    b.angle = Math.atan2(ty, tx);
    // Signed curvature: how fast the heading turns per metre. The AI brakes from this,
    // and the racing line leans into it.
    const headingIn = Math.atan2(b.y - a.y, b.x - a.x);
    const headingOut = Math.atan2(c.y - b.y, c.x - b.x);
    let turn = headingOut - headingIn;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    b.curvature = turn / Math.max(1, (a.segLen + b.segLen) / 2);
  }
  // Smooth curvature over a short window so braking zones are stable, not jittery.
  const raw = samples.map((s) => s.curvature);
  for (let i = 0; i < m; i++) {
    let sum = 0;
    for (let k = -3; k <= 3; k++) sum += raw[(i + k + m) % m];
    samples[i].curvature = sum / 7;
  }
  // The start/finish line sits at the control point the definition names.
  let startS = 0;
  let bestD = Infinity;
  const startPt = pts[definition.startIndex ?? 0];
  for (const s of samples) {
    const d = Math.hypot(s.x - startPt.x, s.y - startPt.y);
    if (d < bestD) {
      bestD = d;
      startS = s.s;
    }
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x); minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x); maxY = Math.max(maxY, s.y);
  }
  return {
    definition,
    samples,
    length,
    startS,
    halfWidth: ROAD_HALF_WIDTH,
    runoff: RUNOFF,
    bounds: { minX, minY, maxX, maxY },
    pads: (definition.boostPads ?? []).map((f) => ({ s: (startS + f * length) % length, cooldown: 0 })),
  };
}

export function sampleAt(track, s) {
  const m = track.samples.length;
  let wrapped = s % track.length;
  if (wrapped < 0) wrapped += track.length;
  // Samples are near-evenly spaced; start from the proportional index and walk.
  let i = Math.floor((wrapped / track.length) * m) % m;
  while (track.samples[i].s > wrapped) i = (i - 1 + m) % m;
  while (track.samples[(i + 1) % m].s <= wrapped && track.samples[(i + 1) % m].s > track.samples[i].s) i = (i + 1) % m;
  const a = track.samples[i];
  const b = track.samples[(i + 1) % m];
  const t = a.segLen > 0 ? clamp((wrapped - a.s) / a.segLen, 0, 1) : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
    angle: a.angle, curvature: a.curvature, index: i, s: wrapped,
  };
}

// Nearest centreline sample to a point, searching a window around the car's last index
// (cars move a few metres per tick, so the window never loses them) with a full-scan
// fallback for teleports like the reset-to-track key.
export function nearestOnTrack(track, x, y, hintIndex) {
  const m = track.samples.length;
  const WINDOW = 26;
  let bestI = hintIndex ?? 0;
  let bestD2 = Infinity;
  const scan = (from, to) => {
    for (let k = from; k <= to; k++) {
      const i = ((k % m) + m) % m;
      const s = track.samples[i];
      const dx = x - s.x;
      const dy = y - s.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestI = i;
      }
    }
  };
  if (hintIndex == null) scan(0, m - 1);
  else scan(hintIndex - WINDOW, hintIndex + WINDOW);
  if (bestD2 > 400 * 400) scan(0, m - 1);
  const s = track.samples[bestI];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  const along = (x - s.x) * s.tx + (y - s.y) * s.ty;
  return { index: bestI, s: s.s + along, lateral, sample: s };
}

// The fastest speed a car with this grip can carry through curvature k, from the classic
// v = sqrt(mu * g / k) relation, scaled to the game's units. Corners reward braking
// early because this number drops hard as the road tightens.
export function cornerSpeed(carSpec, curvature) {
  const k = Math.abs(curvature);
  if (k < 0.0004) return carSpec.topSpeed;
  // Grip matters most in slow corners; at speed, downforce and nerve share the work,
  // so the budget mixes a grip term with a flat term and no car is hopeless anywhere.
  const lateralBudget = carSpec.grip * 36 + 205;
  return clamp(Math.sqrt(lateralBudget / k), 62, carSpec.topSpeed);
}

// Sharpest curvature in the next `lookahead` metres — the braking-zone preview.
export function peakCurvatureAhead(track, s, lookahead) {
  const m = track.samples.length;
  const wrapped = ((s % track.length) + track.length) % track.length;
  const start = Math.floor((wrapped / track.length) * m) % m;
  const count = Math.max(2, Math.floor(lookahead / SAMPLE_STEP));
  let peak = 0;
  let peakS = s;
  for (let k = 0; k < count; k++) {
    const smp = track.samples[(start + k) % m];
    if (Math.abs(smp.curvature) > Math.abs(peak)) {
      peak = smp.curvature;
      peakS = smp.s;
    }
  }
  return { curvature: peak, s: peakS };
}

// Racing-line lateral offset at s: lean toward the inside of the coming corner, swing
// wide on entry and exit. Sign follows curvature so the line flows corner to corner.
export function racingLineOffset(track, s, halfWidth) {
  const here = sampleAt(track, s).curvature;
  const ahead = peakCurvatureAhead(track, s + 26, 60).curvature;
  const blend = here * 0.45 + ahead * 0.55;
  return clamp(blend * 9000, -halfWidth * 0.62, halfWidth * 0.62);
}
