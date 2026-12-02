// car.js — arcade car physics: a velocity vector split into forward and sideways parts.
// Grip kills the sideways part; drifting (handbrake) slashes grip so the tail steps out,
// and holding the slide charges the boost tank. Off the asphalt the ground drags hard,
// and the barrier at the edge of the runoff scrapes speed away with sparks.

import {
  BOOST_CLEAN_LAP, BOOST_DRAIN, BOOST_DRIFT_RATE, BOOST_FORCE, BOOST_MAX, BOOST_PAD_GAIN,
} from "./config.js";
import { angleDelta, clamp } from "./random.js";
import { nearestOnTrack } from "./track.js";

export function createCar(spec, driver) {
  return {
    spec,
    driver, // { name, isPlayer, color, accent, body }
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    steer: 0, // smoothed steering, -1..1
    speed: 0, // forward speed, units/second
    lateralSpeed: 0,
    drifting: false,
    driftCharge: 0, // seconds of held slide, converted to boost on release
    boost: 30, // tank starts a third full so lap one already has a decision in it
    boosting: false,
    offroad: false,
    scraping: false,
    trackIndex: null,
    s: 0, // arc-length position on the centreline
    lateral: 0, // signed offset from the centreline
    progress: 0, // total race distance including laps
    lap: 1,
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    lapTimes: [],
    passedMidpoint: false,
    wallHitsThisLap: 0,
    finished: false,
    finishTime: null,
    wrongWay: false,
    padCooldown: 0,
    skidTimer: 0,
    wheelSpin: 0,
  };
}

export function placeOnGrid(car, track, gridSlot) {
  // Two columns behind the start line, staggered like a real grid.
  const row = Math.floor(gridSlot / 2);
  const col = gridSlot % 2;
  const s = track.startS - 26 - row * 44;
  const wrapped = ((s % track.length) + track.length) % track.length;
  const base = track.samples[Math.floor((wrapped / track.length) * track.samples.length) % track.samples.length];
  const lateral = col === 0 ? -track.halfWidth * 0.42 : track.halfWidth * 0.42;
  car.x = base.x + base.nx * lateral;
  car.y = base.y + base.ny * lateral;
  car.angle = base.angle;
  car.vx = 0;
  car.vy = 0;
  car.trackIndex = base.index ?? null;
  const near = nearestOnTrack(track, car.x, car.y, null);
  car.trackIndex = near.index;
  car.s = near.s;
  car.lateral = near.lateral;
  car.progress = -26 - row * 44 - col * 2; // the right-hand slot is a nose behind, so grid order is exact
  car.lap = 1;
  car.lapStartTime = 0;
  car.lastLapTime = null;
  car.bestLapTime = null;
  car.lapTimes = [];
  car.passedMidpoint = false;
  car.wallHitsThisLap = 0;
  car.finished = false;
  car.finishTime = null;
  car.boost = 30;
  car.driftCharge = 0;
  car.drifting = false;
  car.boosting = false;
  car.padCooldown = 0;
}

// One physics tick. `input` is { throttle, brake, steer, drift, boost } with throttle and
// brake in 0..1 and steer in -1..1; the player and the AI both drive through this door,
// so a rival's car obeys the same road as yours. `events` collects what happened this
// tick (scrape, pad, lap) for sound and particles.
export function stepCar(car, track, input, dt, raceTime, totalLaps, events) {
  const spec = car.spec;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let forward = car.vx * fx + car.vy * fy;
  let lateral = car.vx * rx + car.vy * ry;

  // Steering: smoothed toward the input, stronger at low speed, calmer at the top end.
  const steerTarget = clamp(input.steer, -1, 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 14);
  const speedFactor = clamp(Math.abs(forward) / 90, 0, 1) * (1 - clamp(Math.abs(forward) / spec.topSpeed, 0, 1) * 0.32);
  const reverseSign = forward < -2 ? -1 : 1;
  car.angle += car.steer * spec.turnRate * speedFactor * reverseSign * dt * (car.drifting ? 1.28 : 1);

  // Grip: the sideways velocity decays at the car's grip rate; handbrake cuts it so the
  // car rotates around its nose and slides. Sliding at speed is a drift, and drifts pay.
  const wantDrift = input.drift && Math.abs(forward) > 130 && Math.abs(car.steer) > 0.25;
  car.drifting = wantDrift;
  const gripRate = car.drifting ? spec.driftGrip : spec.grip;
  lateral *= Math.exp(-gripRate * dt);
  if (car.drifting) {
    car.driftCharge += dt;
    car.boost = clamp(car.boost + BOOST_DRIFT_RATE * dt, 0, BOOST_MAX);
    car.skidTimer = 0.12;
  } else if (car.driftCharge > 0.35) {
    // Releasing a held slide fires the charge as a short boost burst.
    car.boost = clamp(car.boost + car.driftCharge * 14, 0, BOOST_MAX);
    events.push({ type: "drift-release", car });
    car.driftCharge = 0;
  } else {
    car.driftCharge = 0;
  }

  // Engine, brake/reverse, drag. Boost is a strong shove that drains the tank.
  car.boosting = input.boost && car.boost > 1 && forward > 0;
  if (car.boosting) {
    forward += BOOST_FORCE * dt;
    car.boost = clamp(car.boost - BOOST_DRAIN * dt, 0, BOOST_MAX);
  }
  if (input.throttle > 0) {
    const headroom = clamp(1 - forward / (spec.topSpeed * (car.boosting ? 1.16 : 1)), 0, 1);
    forward += spec.accel * input.throttle * headroom * dt;
  }
  if (input.brake > 0) {
    if (forward > 4) forward -= spec.brake * input.brake * dt;
    else forward = Math.max(forward - 130 * input.brake * dt, -95); // reverse gear
  }
  forward -= forward * 0.22 * dt; // rolling + aero drag
  if (car.offroad) forward -= forward * 1.5 * dt; // grass and gravel bite

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * forward + (-nfy) * lateral;
  car.vy = nfy * forward + nfx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = forward;
  car.lateralSpeed = lateral;
  car.wheelSpin += forward * dt * 0.09;

  // Where are we on the circuit now?
  const prevS = car.s;
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.s = near.s;
  car.lateral = near.lateral;
  const absLat = Math.abs(near.lateral);
  car.offroad = absLat > track.halfWidth + 3;

  // The barrier: past the runoff the car is pushed back and scraped. A scrape costs
  // speed, spoils the clean-lap bonus, and throws sparks the renderer can show.
  car.scraping = false;
  const wall = track.halfWidth + track.runoff;
  if (absLat > wall) {
    const sign = Math.sign(near.lateral) || 1;
    const smp = near.sample;
    car.x = smp.x + smp.nx * sign * wall + smp.tx * (near.s - smp.s);
    car.y = smp.y + smp.ny * sign * wall + smp.ty * (near.s - smp.s);
    const vn = car.vx * smp.nx + car.vy * smp.ny;
    if (vn * sign > 0) {
      car.vx -= smp.nx * vn * 1.25;
      car.vy -= smp.ny * vn * 1.25;
    }
    car.vx *= 0.86;
    car.vy *= 0.86;
    car.scraping = true;
    car.wallHitsThisLap++;
    events.push({ type: "scrape", car, x: car.x, y: car.y });
    const fixed = nearestOnTrack(track, car.x, car.y, car.trackIndex);
    car.trackIndex = fixed.index;
    car.s = fixed.s;
    car.lateral = fixed.lateral;
  }

  // Progress and laps. A lap counts only after the car has passed the circuit's midpoint,
  // so rocking back and forth over the line can never farm laps.
  let ds = car.s - prevS;
  if (ds > track.length / 2) ds -= track.length;
  if (ds < -track.length / 2) ds += track.length;
  car.progress += ds;
  const relS = ((car.s - track.startS) % track.length + track.length) % track.length;
  if (relS > track.length * 0.42 && relS < track.length * 0.62) car.passedMidpoint = true;
  const prevRel = ((prevS - track.startS) % track.length + track.length) % track.length;
  const crossedLine = prevRel > track.length * 0.9 && relS < track.length * 0.1 && ds > 0;
  car.wrongWay = ds < -0.4 && Math.abs(forward) > 40;
  if (crossedLine && car.passedMidpoint && !car.finished) {
    const lapTime = raceTime - car.lapStartTime;
    car.lapTimes.push(lapTime);
    car.lastLapTime = lapTime;
    if (car.bestLapTime == null || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
    const clean = car.wallHitsThisLap === 0;
    if (clean) car.boost = clamp(car.boost + BOOST_CLEAN_LAP, 0, BOOST_MAX);
    events.push({ type: "lap", car, lapTime, clean, lap: car.lap });
    car.lap++;
    car.lapStartTime = raceTime;
    car.passedMidpoint = false;
    car.wallHitsThisLap = 0;
    if (car.lap > totalLaps) {
      car.finished = true;
      car.finishTime = raceTime;
      events.push({ type: "finish", car });
    }
  }

  // Boost pads: crossing one on the asphalt fills the tank a chunk, with a cooldown so
  // sitting on a pad cannot farm it.
  car.padCooldown = Math.max(0, car.padCooldown - dt);
  if (!car.offroad && car.padCooldown <= 0) {
    for (const pad of track.pads) {
      let dPad = Math.abs(relS - ((pad.s - track.startS) % track.length + track.length) % track.length);
      if (dPad > track.length / 2) dPad = track.length - dPad;
      if (dPad < 13) {
        car.boost = clamp(car.boost + BOOST_PAD_GAIN, 0, BOOST_MAX);
        car.padCooldown = 6;
        events.push({ type: "pad", car, x: car.x, y: car.y });
        break;
      }
    }
  }

  car.skidTimer = Math.max(0, car.skidTimer - dt);
  if (Math.abs(lateral) > 60 && Math.abs(forward) > 120) car.skidTimer = Math.max(car.skidTimer, 0.08);
}

// Reset-to-track (the R key): puts the car back on the centreline, pointing along it,
// at a crawl. Costs time, never position bookkeeping — progress is recomputed from s.
export function resetToTrack(car, track) {
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  const smp = near.sample;
  car.x = smp.x;
  car.y = smp.y;
  car.angle = smp.angle;
  car.vx = smp.tx * 40;
  car.vy = smp.ty * 40;
  car.trackIndex = near.index;
  car.s = near.s;
  car.lateral = 0;
  car.drifting = false;
  car.driftCharge = 0;
}

// How far the car's nose points away from the road direction, for wrong-way warnings.
export function headingError(car, track) {
  const smp = track.samples[car.trackIndex ?? 0];
  return angleDelta(car.angle, smp.angle);
}
