// race.js — the race itself: grid, countdown, positions, lap bookkeeping and the
// finish. A race is a pure state machine advanced one fixed tick at a time, which is
// what lets the same code run in the browser, in the headless verification harness and
// in the deterministic screenshot staging.

import { CARS, PLAYER_NAME, RIVALS, STEP } from "./config.js";
import { makeRng, rngPick } from "./random.js";
import { buildTrack } from "./track.js";
import { createCar, placeOnGrid, stepCar } from "./car.js";
import { createAutopilot, createDriver, driveAi } from "./ai.js";

export const COUNTDOWN_SECONDS = 3.4; // three lights, then green

export function createRace({ trackDef, playerCarId, totalLaps, seed, autopilot = false }) {
  const rng = makeRng(seed);
  const track = buildTrack(trackDef);
  const playerSpec = CARS.find((c) => c.id === playerCarId) ?? CARS[0];
  const playerDriver = autopilot
    ? createAutopilot(rng)
    : { name: PLAYER_NAME, isPlayer: true, color: playerSpec.color, accent: playerSpec.accent, body: playerSpec.body };
  const player = createCar(playerSpec, playerDriver);
  const cars = [player];
  for (const rival of RIVALS) {
    const spec = rngPick(rng, CARS);
    const driver = createDriver(rival, rng);
    const car = createCar({ ...spec, color: rival.color, accent: rival.accent, body: rival.body }, driver);
    car.spec = { ...spec, topSpeed: spec.topSpeed * (0.985 + rng() * 0.03) };
    cars.push(car);
  }
  // Grid: the player starts third — two rivals to hunt, three mirrors full of trouble.
  const gridOrder = [cars[1], cars[2], player, cars[3], cars[4], cars[5]];
  gridOrder.forEach((car, i) => {
    placeOnGrid(car, track, i);
    car.raceNumber = i + 1; // painted on the nose roundel so cars read at a glance
  });
  return {
    track,
    cars,
    player,
    totalLaps,
    seed,
    rng,
    autopilot,
    phase: "countdown", // countdown -> racing -> finished
    countdown: COUNTDOWN_SECONDS,
    time: 0,
    events: [],
    banner: null, // { text, sub, until }
    finishOrder: [],
    playerFinishRank: null,
    results: null,
    cameraMode: "chase", // chase (close, rotating) | north (classic fixed-north view)
    camRot: null, // smoothed chase-camera rotation, visual state only
    skidMarks: [], // { x, y, angle, life } painted by drifting tyres
    particles: [], // { x, y, vx, vy, life, maxLife, size, color, kind }
    confetti: [],
  };
}

export function startRace(race) {
  race.phase = "racing";
  race.time = 0;
  for (const car of race.cars) car.lapStartTime = 0;
}

export function rankedCars(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export function playerRank(race) {
  return rankedCars(race).indexOf(race.player) + 1;
}

// Gap in seconds to the car ahead, estimated from distance and current speed — the
// number that makes a chase feel real on the HUD.
export function gapToAhead(race, car) {
  const ranked = rankedCars(race);
  const i = ranked.indexOf(car);
  if (i <= 0) return null;
  const ahead = ranked[i - 1];
  const dist = ahead.progress - car.progress;
  const speed = Math.max(60, Math.abs(car.speed));
  return dist / speed;
}

function spawnParticles(race, event) {
  const { rng } = race;
  if (event.type === "scrape") {
    for (let i = 0; i < 7; i++) {
      race.particles.push({
        x: event.x, y: event.y,
        vx: (rng() - 0.5) * 190, vy: (rng() - 0.5) * 190,
        life: 0.28 + rng() * 0.2, maxLife: 0.48, size: 2 + rng() * 2.5,
        color: "#ffd23f", kind: "spark",
      });
    }
  } else if (event.type === "pad") {
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      race.particles.push({
        x: event.x, y: event.y,
        vx: Math.cos(a) * (40 + rng() * 90), vy: Math.sin(a) * (40 + rng() * 90),
        life: 0.4 + rng() * 0.3, maxLife: 0.7, size: 3 + rng() * 3,
        color: "#39d5ff", kind: "glow",
      });
    }
  }
}

export function stepRace(race, playerInput) {
  race.events = [];
  if (race.phase === "countdown") {
    race.countdown -= STEP;
    if (race.countdown <= 0) {
      startRace(race);
      race.banner = { text: "GO!", sub: "", until: race.time + 0.9 };
      race.events.push({ type: "go" });
    }
    return race.events;
  }
  if (race.phase !== "racing") return race.events;

  race.time += STEP;
  for (const car of race.cars) {
    let input;
    if (car === race.player && !race.autopilot) input = playerInput;
    else input = driveAi(car, race.track, race.cars, race.player, STEP);
    if (car.finished) input = { throttle: 0.25, brake: 0, steer: input.steer, drift: false, boost: false };
    stepCar(car, race.track, input, STEP, race.time, race.totalLaps, race.events);
    if (car.skidTimer > 0 && Math.abs(car.speed) > 90) {
      race.skidMarks.push({ x: car.x, y: car.y, angle: car.angle, life: 14 });
      if (race.skidMarks.length > 2600) race.skidMarks.splice(0, race.skidMarks.length - 2600);
    }
    if (car.drifting) {
      race.particles.push({
        x: car.x - Math.cos(car.angle) * 14, y: car.y - Math.sin(car.angle) * 14,
        vx: (race.rng() - 0.5) * 30, vy: (race.rng() - 0.5) * 30,
        life: 0.55 + race.rng() * 0.4, maxLife: 0.95, size: 7 + race.rng() * 8,
        color: "rgba(235,238,242,0.55)", kind: "smoke",
      });
    }
    if (car.boosting) {
      race.particles.push({
        x: car.x - Math.cos(car.angle) * 20, y: car.y - Math.sin(car.angle) * 20,
        vx: -Math.cos(car.angle) * 160, vy: -Math.sin(car.angle) * 160,
        life: 0.22, maxLife: 0.22, size: 5 + race.rng() * 4,
        color: "#39d5ff", kind: "flame",
      });
    }
  }
  resolveCarCollisions(race);
  for (const event of race.events) {
    spawnParticles(race, event);
    if (event.type === "lap" && event.car === race.player) {
      if (event.lap === race.totalLaps - 1) {
        race.banner = { text: "FINAL LAP", sub: event.clean ? "Clean lap — boost banked" : "", until: race.time + 2.2 };
      } else if (event.lap < race.totalLaps) {
        race.banner = { text: `LAP ${event.lap + 1}`, sub: event.clean ? "Clean lap — boost banked" : "", until: race.time + 1.6 };
      }
    }
    if (event.type === "finish") {
      race.finishOrder.push(event.car);
      if (event.car === race.player) {
        race.playerFinishRank = race.finishOrder.length;
        race.phase = "finished";
        race.results = buildResults(race);
        race.banner = { text: "FINISH", sub: `P${race.playerFinishRank} of ${race.cars.length}`, until: race.time + 9999 };
        burstConfetti(race);
      }
    }
  }
  // Particles and skid marks age out; confetti falls once the player finishes.
  for (const p of race.particles) {
    p.x += p.vx * STEP;
    p.y += p.vy * STEP;
    p.life -= STEP;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
  for (const m of race.skidMarks) m.life -= STEP;
  race.skidMarks = race.skidMarks.filter((m) => m.life > 0);
  for (const c of race.confetti) {
    c.x += c.vx * STEP;
    c.y += c.vy * STEP;
    c.vy += 130 * STEP;
    c.rot += c.vr * STEP;
    c.life -= STEP;
  }
  race.confetti = race.confetti.filter((c) => c.life > 0);
  if (race.banner && race.time > race.banner.until && race.phase === "racing") race.banner = null;
  return race.events;
}

// Cars are solid: overlapping pairs are pushed apart and trade a little speed, so a
// dive-bomb costs both drivers momentum and the pack races like a pack, not ghosts.
// A firm contact also spoils the clean-lap bonus, like a barrier scrape does.
export function resolveCarCollisions(race) {
  const cars = race.cars;
  const minDist = 24;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const push = (minDist - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.34;
        a.vx -= nx * impulse;
        a.vy -= ny * impulse;
        b.vx += nx * impulse;
        b.vy += ny * impulse;
        a.vx *= 0.975;
        a.vy *= 0.975;
        b.vx *= 0.975;
        b.vy *= 0.975;
        if (rel < -70) {
          a.wallHitsThisLap++;
          b.wallHitsThisLap++;
          race.events.push({ type: "scrape", car: a, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      }
    }
  }
}

export function burstConfetti(race) {
  const p = race.player;
  const colors = ["#ffd23f", "#ff2e88", "#39d5ff", "#8ac926", "#f4f6f8"];
  for (let i = 0; i < 130; i++) {
    const a = race.rng() * Math.PI * 2;
    const v = 90 + race.rng() * 320;
    race.confetti.push({
      x: p.x, y: p.y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
      rot: race.rng() * Math.PI, vr: (race.rng() - 0.5) * 9,
      life: 2.2 + race.rng() * 1.6,
      color: colors[i % colors.length],
      size: 4 + race.rng() * 5,
    });
  }
}

// Final classification: finishers by time, the rest by distance covered, with gaps.
export function buildResults(race) {
  const ranked = rankedCars(race);
  const winner = ranked[0];
  return ranked.map((car, i) => {
    let gap = null;
    if (i > 0) {
      if (car.finished && winner.finished) gap = car.finishTime - winner.finishTime;
      else gap = (winner.progress - car.progress) / Math.max(80, Math.abs(car.speed));
    }
    return {
      rank: i + 1,
      name: car.driver.name,
      isPlayer: car === race.player,
      color: car.driver.color,
      bestLap: car.bestLapTime,
      gap,
      finished: car.finished,
    };
  });
}

// A compact fingerprint of the whole race state, used by the verification harness to
// prove that two runs from the same seed stay identical tick for tick.
export function raceStateHash(race) {
  let h = 2166136261;
  const mix = (n) => {
    h ^= Math.round(n * 1000) & 0xffffffff;
    h = Math.imul(h, 16777619);
  };
  mix(race.time);
  for (const car of race.cars) {
    mix(car.x); mix(car.y); mix(car.angle); mix(car.progress); mix(car.boost);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
