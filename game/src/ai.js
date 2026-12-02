// ai.js — the rival drivers. Each one aims at a lookahead point on the racing line,
// brakes for the sharpest curvature ahead using the same corner-speed law the physics
// obeys, overtakes by swinging to the free side, and rubber-bands gently so the field
// stays close for the whole race without ever feeling scripted. Mistakes are seeded:
// now and then a rival brakes a touch late and runs wide, which is your invitation.

import { clamp } from "./random.js";
import { cornerSpeed, peakCurvatureAhead, racingLineOffset, sampleAt } from "./track.js";

export function createDriver(rival, rng) {
  return {
    name: rival.name,
    isPlayer: false,
    color: rival.color,
    accent: rival.accent,
    body: rival.body,
    skill: rival.skill,
    aggression: rival.aggression,
    laneBias: (rng() - 0.5) * 14, // a personal line, a few metres off the ideal
    mistakeTimer: 6 + rng() * 14,
    mistake: 0, // seconds of "braked too late" remaining
    rng,
  };
}

// Rubber-banding: a rival far behind the player finds a little pace, one far ahead
// eases off a touch. The band is small (±7%) — it keeps the pack honest, it does not
// decide the race.
export function rubberBand(car, playerCar) {
  if (!playerCar || car === playerCar) return 1;
  const gap = playerCar.progress - car.progress; // positive: rival is behind
  return clamp(1 + gap * 0.00035, 0.93, 1.07);
}

export function driveAi(car, track, allCars, playerCar, dt) {
  const driver = car.driver;
  const speed = Math.abs(car.speed);
  const lookahead = 34 + speed * 0.42;
  const targetS = car.s + lookahead;
  const target = sampleAt(track, targetS);

  // Aim point: racing line plus this driver's personal bias, swung aside to overtake.
  let aimLateral = racingLineOffset(track, targetS, track.halfWidth) + driver.laneBias;
  let throttleCap = 1;
  for (const other of allCars) {
    if (other === car) continue;
    const gapAhead = other.progress - car.progress;
    if (gapAhead > 0 && gapAhead < 62 && Math.abs(other.lateral - car.lateral) < 17) {
      // Car ahead in our lane: pick the side with more road and commit early, so the
      // pass is made beside the rival instead of through their rear wing.
      const freeSide = other.lateral > 0 ? -1 : 1;
      aimLateral = clamp(other.lateral + freeSide * 26, -track.halfWidth * 0.82, track.halfWidth * 0.82);
      if (gapAhead < 18 && driver.aggression < 0.6) throttleCap = 0.85; // cautious ones lift
    }
  }
  const aimX = target.x + target.nx * aimLateral;
  const aimY = target.y + target.ny * aimLateral;
  const desired = Math.atan2(aimY - car.y, aimX - car.x);
  let steer = (desired - car.angle) % (Math.PI * 2);
  if (steer > Math.PI) steer -= Math.PI * 2;
  if (steer < -Math.PI) steer += Math.PI * 2;
  steer = clamp(steer * 2.1, -1, 1);

  // Braking: the sharpest corner in the braking preview sets the target speed; the
  // closer it is, the harder the car must already be slowing. Skill raises the target,
  // a mistake lowers the braking point instead.
  driver.mistakeTimer -= dt;
  if (driver.mistakeTimer <= 0) {
    driver.mistake = 0.9 + driver.rng() * 0.7;
    driver.mistakeTimer = 9 + driver.rng() * 16;
  }
  driver.mistake = Math.max(0, driver.mistake - dt);
  const preview = peakCurvatureAhead(track, car.s + 8, 70 + speed * 0.55);
  const cornerCap = cornerSpeed(car.spec, preview.curvature);
  let targetSpeed = cornerCap * driver.skill * rubberBand(car, playerCar);
  if (driver.mistake > 0) targetSpeed *= 1.09; // braked late: carries too much speed in
  targetSpeed = Math.min(targetSpeed, car.spec.topSpeed);

  let throttle = 0;
  let brake = 0;
  if (speed < targetSpeed - 6) throttle = throttleCap;
  else if (speed > targetSpeed + 14) brake = clamp((speed - targetSpeed) / 90, 0.25, 1);
  else throttle = 0.35;

  // Rivals drift the hairpins too when it pays, and spend boost on the straights.
  const drift = Math.abs(preview.curvature) > 0.016 && speed > 150 && Math.abs(steer) > 0.45;
  const onStraight = Math.abs(preview.curvature) < 0.0022;
  const boost = onStraight && car.boost > 55 && speed > 200;

  return { throttle, brake, steer, drift, boost };
}

// The autopilot that drives the player's car during screenshot staging and the headless
// verification runs: the same brain as a rival, tuned to be clean and quick.
export function createAutopilot(rng) {
  return {
    name: "YOU",
    isPlayer: true,
    skill: 0.995,
    aggression: 0.8,
    laneBias: 0,
    mistakeTimer: 9999,
    mistake: 0,
    rng,
  };
}
