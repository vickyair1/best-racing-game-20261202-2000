// shots.js — deterministic screenshot staging. Each scene builds a real race from a
// seed, runs the actual simulation, then frames the decisive moment with the chase
// camera: the cover catches the player mid-drift, boost lit, fighting MIRA wheel to
// wheel out of the final S-bend toward the gantry; the start shot holds the grid
// under the lights with the chequered line across the frame; the finish shot crosses
// the line to P1 with the results board up. Same seed, same pixels, every run.

import { makeRng } from "./random.js";
import { sampleAt } from "./track.js";
import { createRace, stepRace, burstConfetti, buildResults } from "./race.js";
import { buildScenery } from "./render.js";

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

function runSteps(race, steps) {
  const idle = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
  for (let i = 0; i < steps; i++) stepRace(race, idle);
}

// The cover: lap 2, the player sliding out of the last S-bend onto the start straight
// with the boost lit, MIRA alongside on the outside, the pack strung through the bend
// behind, and the gantry with its chequered line waiting up the road. The camera is
// the chase view tipped 34 degrees off the car's heading, so one frame holds the
// drift, the duel, the bend the cars came from and the finish they are fighting for.
export function stageCoverShot(seed, trackDef, carId) {
  const race = createRace({ trackDef, playerCarId: carId, totalLaps: 3, seed, autopilot: true });
  race.scenery = buildScenery(race.track);
  runSteps(race, 1500); // a real lap and a half of racing behind the staged moment
  const track = race.track;
  const rng = makeRng(seed * 7 + 3);
  const playerRel = 3340; // metres past the line: exiting the final S-bend
  const playerS = track.startS + playerRel;
  const at = placeCarAt(race.player, track, playerS, -14, 368);
  // Mid-drift on the boost: nose wound into the slide, velocity carrying the car wide.
  race.player.angle = at.angle - 0.48;
  const slideDir = at.angle + 0.08;
  race.player.vx = Math.cos(slideDir) * 368;
  race.player.vy = Math.sin(slideDir) * 368;
  race.player.drifting = true;
  race.player.boosting = true;
  race.player.driftCharge = 2.1;
  race.player.boost = 64;
  race.player.steer = -0.85;
  race.player.skidTimer = 0.12;
  race.player.lap = 2;
  race.player.passedMidpoint = true;
  race.player.progress = track.length + playerRel;
  race.player.bestLapTime = track.length / 268;
  race.player.lastLapTime = track.length / 261;
  race.time = track.length / 261 + 11.8;
  race.player.lapStartTime = race.time - 11.8;
  race.phase = "racing";
  race.banner = null;
  // The duel and the pack: MIRA alongside just ahead, the rest close through the bend.
  const field = [
    { rel: playerRel + 24, lat: 22, speed: 362 }, // MIRA, wheel to wheel for the lead
    { rel: playerRel - 84, lat: 24, speed: 350 }, // KODA, clear of the player's tail
    { rel: playerRel - 140, lat: -12, speed: 344 }, // JUNO
    { rel: playerRel - 186, lat: 10, speed: 338 }, // PIKE
    { rel: playerRel - 248, lat: -2, speed: 332 }, // SOLA
  ];
  race.cars.slice(1).forEach((car, i) => {
    const f = field[i];
    const s = track.startS + f.rel;
    placeCarAt(car, track, s, f.lat, f.speed);
    car.lap = 2;
    car.progress = track.length + f.rel;
    car.bestLapTime = track.length / (266 - i * 3);
    car.lapStartTime = race.time - 11.8 + i * 0.4;
  });
  race.cars[2].drifting = true; // KODA is sliding too, a beat behind the fight
  race.cars[2].steer = -0.6;
  // Twin skid arcs from the rear tyres, sweeping out of the bend with the slide.
  race.skidMarks = [];
  for (let d = 196; d > 0; d -= 4) {
    const smp = sampleAt(track, playerS - d);
    const centreLat = -14 + (d / 196) * 26; // the car drifted from outside to inside
    for (const tyre of [-6.5, 6.5]) {
      const lat = centreLat + tyre;
      race.skidMarks.push({
        x: smp.x + smp.nx * lat, y: smp.y + smp.ny * lat,
        angle: smp.angle - 0.3, life: 13,
      });
    }
  }
  // Dense smoke off the sliding rear tyres, plus flame trail from the boost.
  race.particles = [];
  for (let i = 0; i < 64; i++) {
    const back = 6 + rng() * 120;
    const smp = sampleAt(track, playerS - back);
    const lat = -14 + (back / 196) * 26 + (rng() - 0.5) * 18;
    race.particles.push({
      x: smp.x + smp.nx * lat + (rng() - 0.5) * 10,
      y: smp.y + smp.ny * lat + (rng() - 0.5) * 10,
      vx: (rng() - 0.5) * 26, vy: (rng() - 0.5) * 26,
      life: 0.45 + rng() * 0.5, maxLife: 0.95, size: 9 + rng() * 11,
      color: "rgba(235,238,242,0.55)", kind: "smoke",
    });
  }
  for (let i = 0; i < 22; i++) {
    const back = 20 + rng() * 54;
    race.particles.push({
      x: race.player.x - Math.cos(slideDir) * back + (rng() - 0.5) * 8,
      y: race.player.y - Math.sin(slideDir) * back + (rng() - 0.5) * 8,
      vx: -Math.cos(slideDir) * 170, vy: -Math.sin(slideDir) * 170,
      life: 0.16 + rng() * 0.14, maxLife: 0.3, size: 6 + rng() * 5,
      color: "#39d5ff", kind: "flame",
    });
  }
  // KODA's own smoke, so the second slide reads too.
  const koda = race.cars[2];
  for (let i = 0; i < 16; i++) {
    const back = 8 + rng() * 44;
    race.particles.push({
      x: koda.x - Math.cos(koda.angle) * back + (rng() - 0.5) * 12,
      y: koda.y - Math.sin(koda.angle) * back + (rng() - 0.5) * 12,
      vx: (rng() - 0.5) * 22, vy: (rng() - 0.5) * 22,
      life: 0.4 + rng() * 0.45, maxLife: 0.9, size: 8 + rng() * 8,
      color: "rgba(235,238,242,0.5)", kind: "smoke",
    });
  }
  const cam = {
    x: race.player.x + at.tx * 165 + at.nx * 5,
    y: race.player.y + at.ty * 165 + at.ny * 5,
    zoom: 1.35,
    rotation: -Math.PI / 2 - at.angle + 0.5934, // chase view tipped 34 degrees
  };
  return { race, cam };
}

export function stageStartShot(seed, trackDef, carId) {
  const race = createRace({ trackDef, playerCarId: carId, totalLaps: 3, seed, autopilot: true });
  race.scenery = buildScenery(race.track);
  race.phase = "countdown";
  race.countdown = 1.55; // two reds lit, the grid holding its breath
  // Chase framing from behind the grid: cars point up the frame, the chequered line
  // and gantry sit across the top third, the lights hang above them.
  const at = sampleAt(race.track, race.track.startS);
  const cam = {
    x: at.x - at.tx * 150,
    y: at.y - at.ty * 150,
    zoom: 1.5,
    rotation: -Math.PI / 2 - at.angle,
  };
  return { race, cam };
}

export function stageFinishShot(seed, trackDef, carId) {
  const race = createRace({ trackDef, playerCarId: carId, totalLaps: 3, seed, autopilot: true });
  race.scenery = buildScenery(race.track);
  runSteps(race, 2900); // nearly three real laps of racing
  const track = race.track;
  const rng = makeRng(seed * 13 + 5);
  const playerS = track.startS + 10;
  const at = placeCarAt(race.player, track, playerS, -10, 338);
  race.player.lap = 4;
  race.player.finished = true;
  race.player.boost = 44;
  race.player.bestLapTime = track.length / 274;
  race.player.lastLapTime = track.length / 279;
  race.player.lapTimes = [track.length / 266, track.length / 274, track.length / 279];
  race.time = race.player.lapTimes.reduce((a, b) => a + b, 0);
  race.player.finishTime = race.time;
  race.player.lapStartTime = race.time - race.player.lastLapTime;
  race.player.progress = track.length * 3 + 10;
  const gaps = [55, 105, 160, 220, 285];
  const lats = [16, -18, 8, -12, 20];
  race.cars.slice(1).forEach((car, i) => {
    const s = track.startS - gaps[i];
    placeCarAt(car, track, s, lats[i], 330 - i * 8);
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
  const cam = {
    x: race.player.x + at.tx * 40 + at.nx * 185,
    y: race.player.y + at.ty * 40 + at.ny * 185,
    zoom: 1.5,
    rotation: -Math.PI / 2 - at.angle,
  };
  return { race, cam };
}

export function stageShot(name, seed, trackDef, carId) {
  if (name === "start") return stageStartShot(seed, trackDef, carId);
  if (name === "finish") return stageFinishShot(seed, trackDef, carId);
  return stageCoverShot(seed, trackDef, carId);
}
