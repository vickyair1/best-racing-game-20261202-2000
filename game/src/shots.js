// shots.js — deterministic screenshot staging. Each scene builds a real race from a
// seed, runs the actual simulation, then frames the decisive moment: the cover shows
// the whole serpent circuit with the player drifting the hairpin on lap 2, the start
// shot holds the grid under the lights, the finish shot crosses the line to P1 with
// the results board up. Same seed, same pixels, every run.

import { makeRng } from "./random.js";
import { sampleAt } from "./track.js";
import { createRace, stepRace, burstConfetti, buildResults } from "./race.js";
import { buildScenery } from "./render.js";

function relS(track, s) {
  return ((s - track.startS) % track.length + track.length) % track.length;
}

function placeCarAt(car, track, s, lateral, speed) {
  const at = sampleAt(track, s);
  car.x = at.x + at.nx * lateral;
  car.y = at.y + at.ny * lateral;
  car.angle = at.angle;
  car.vx = at.tx * speed;
  car.vy = at.ty * speed;
  car.speed = speed;
  car.s = at.s;
  car.trackIndex = at.index;
  car.lateral = lateral;
  return at;
}

function hairpinS(track) {
  let best = 0;
  let bestK = 0;
  for (const s of track.samples) {
    if (Math.abs(s.curvature) > bestK) {
      bestK = Math.abs(s.curvature);
      best = s.s;
    }
  }
  return best;
}

function runSteps(race, steps) {
  const idle = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
  for (let i = 0; i < steps; i++) stepRace(race, idle);
}

export function stageCoverShot(seed, trackDef, carId) {
  const race = createRace({ trackDef, playerCarId: carId, totalLaps: 3, seed, autopilot: true });
  race.scenery = buildScenery(race.track);
  runSteps(race, 1500); // a real lap and a half of racing behind the staged moment
  const track = race.track;
  const rng = makeRng(seed * 7 + 3);
  const apex = hairpinS(track);
  const playerS = apex - 16;
  const at = placeCarAt(race.player, track, playerS, -track.halfWidth * 0.34, 296);
  // Mid-drift: nose pointed into the corner, velocity still carrying the car wide.
  race.player.angle = at.angle + Math.sign(at.curvature || 1) * 0.42;
  const slide = at.angle - Math.sign(at.curvature || 1) * 0.16;
  race.player.vx = Math.cos(slide) * 296;
  race.player.vy = Math.sin(slide) * 296;
  race.player.drifting = true;
  race.player.driftCharge = 1.4;
  race.player.boost = 68;
  race.player.steer = Math.sign(at.curvature || 1) * 0.8;
  race.player.skidTimer = 0.12;
  race.player.lap = 2;
  race.player.passedMidpoint = true;
  race.player.progress = track.length + relS(track, playerS);
  race.player.bestLapTime = track.length / 268;
  race.player.lastLapTime = track.length / 261;
  race.time = track.length / 261 + 11.8;
  race.player.lapStartTime = race.time - 11.8;
  race.phase = "racing";
  race.banner = null;
  // The field around the player: one rival just ahead, the rest strung behind.
  const offsets = [58, -34, -96, -170, -265];
  race.cars.slice(1).forEach((car, i) => {
    const s = playerS + offsets[i];
    const lat = (i % 2 === 0 ? 1 : -1) * track.halfWidth * (0.18 + i * 0.07);
    placeCarAt(car, track, s, lat, 288 - i * 7);
    car.lap = 2;
    car.progress = track.length + relS(track, s) + (s > playerS ? 0 : 0);
    if (offsets[i] < 0 && relS(track, s) > relS(track, playerS)) car.progress -= track.length;
    car.bestLapTime = track.length / (264 - i * 3);
    car.lapStartTime = race.time - 11.8 + i * 0.4;
  });
  // Skid marks and smoke from the slide so far.
  race.skidMarks = [];
  for (let d = 96; d > 0; d -= 5) {
    const smp = sampleAt(track, playerS - d);
    const lat = -track.halfWidth * 0.34 + (96 - d) * 0.06;
    race.skidMarks.push({ x: smp.x + smp.nx * lat, y: smp.y + smp.ny * lat, angle: smp.angle, life: 12 });
  }
  race.particles = [];
  for (let i = 0; i < 30; i++) {
    const back = 8 + rng() * 46;
    race.particles.push({
      x: race.player.x - Math.cos(race.player.angle) * back + (rng() - 0.5) * 14,
      y: race.player.y - Math.sin(race.player.angle) * back + (rng() - 0.5) * 14,
      vx: (rng() - 0.5) * 24, vy: (rng() - 0.5) * 24,
      life: 0.4 + rng() * 0.5, maxLife: 0.9, size: 8 + rng() * 9,
      color: "rgba(235,238,242,0.55)", kind: "smoke",
    });
  }
  const b = track.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const cam = {
    x: race.player.x * 0.38 + cx * 0.62,
    y: race.player.y * 0.38 + cy * 0.62,
    zoom: 0.6,
  };
  return { race, cam };
}

export function stageStartShot(seed, trackDef, carId) {
  const race = createRace({ trackDef, playerCarId: carId, totalLaps: 3, seed, autopilot: true });
  race.scenery = buildScenery(race.track);
  race.phase = "countdown";
  race.countdown = 1.55; // two reds lit, the grid holding its breath
  const at = sampleAt(race.track, race.track.startS - 30);
  const cam = { x: at.x + at.tx * 46, y: at.y + at.ty * 46 - 30, zoom: 0.94 };
  return { race, cam };
}

export function stageFinishShot(seed, trackDef, carId) {
  const race = createRace({ trackDef, playerCarId: carId, totalLaps: 3, seed, autopilot: true });
  race.scenery = buildScenery(race.track);
  runSteps(race, 2900); // nearly three real laps of racing
  const track = race.track;
  const rng = makeRng(seed * 13 + 5);
  const playerS = track.startS + 14;
  placeCarAt(race.player, track, playerS, -6, 338);
  race.player.lap = 4;
  race.player.finished = true;
  race.player.boost = 44;
  race.player.bestLapTime = track.length / 274;
  race.player.lastLapTime = track.length / 279;
  race.player.lapTimes = [track.length / 266, track.length / 274, track.length / 279];
  race.time = race.player.lapTimes.reduce((a, b) => a + b, 0);
  race.player.finishTime = race.time;
  race.player.lapStartTime = race.time - race.player.lastLapTime;
  race.player.progress = track.length * 3 + 14;
  const gaps = [86, 150, 228, 315, 420];
  race.cars.slice(1).forEach((car, i) => {
    const s = track.startS - gaps[i];
    placeCarAt(car, track, s, (i % 2 === 0 ? 1 : -1) * track.halfWidth * 0.3, 322 - i * 9);
    car.lap = 3;
    car.finished = false;
    car.finishTime = null;
    car.progress = track.length * 3 - gaps[i];
    car.bestLapTime = track.length / (270 - i * 4);
    car.lapStartTime = race.time - 12 - i * 0.3;
  });
  race.phase = "finished";
  race.finishOrder = [race.player];
  race.playerFinishRank = 1;
  race.results = buildResults(race);
  race.banner = { text: "FINISH", sub: "P1 of 6", until: race.time + 9999 };
  burstConfetti(race);
  // Let the confetti burst open for half a second so it fills the frame, and frame
  // the car left of the results board with the chequered line under its nose.
  for (const c of race.confetti) {
    c.x += c.vx * 0.5 + (rng() - 0.5) * 24;
    c.y += c.vy * 0.5 + 32 + (rng() - 0.5) * 24;
    c.rot += c.vr * 0.5;
  }
  const cam = { x: race.player.x + 330, y: race.player.y + 95, zoom: 0.72 };
  return { race, cam };
}

export function stageShot(name, seed, trackDef, carId) {
  if (name === "start") return stageStartShot(seed, trackDef, carId);
  if (name === "finish") return stageFinishShot(seed, trackDef, carId);
  return stageCoverShot(seed, trackDef, carId);
}
