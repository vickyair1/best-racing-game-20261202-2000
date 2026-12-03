// render.js — draws the world: ground, asphalt with red-and-white kerbs, the chequered
// start/finish line, boost pads, scenery, skid marks, tyre smoke and the cars. The
// default chase camera rides close behind the player and rotates with the car, so the
// car is large in frame and pace is something you see; a classic north-up camera is
// one key away. Everything is canvas vector drawing — no image files anywhere.

import { CAR_LENGTH, CAR_WIDTH, VIEW_H, VIEW_W } from "./config.js";
import { clamp, makeRng } from "./random.js";
import { sampleAt } from "./track.js";

// Scenery is scattered once per track from a fixed seed: trees and rocks that never sit
// on the road, so the circuit reads as a place, not a diagram.
export function buildScenery(track) {
  const rng = makeRng(9871 + track.definition.id.length * 131);
  const items = [];
  const b = track.bounds;
  for (let i = 0; i < 260; i++) {
    const x = b.minX - 260 + rng() * (b.maxX - b.minX + 520);
    const y = b.minY - 260 + rng() * (b.maxY - b.minY + 520);
    let minD = Infinity;
    for (let k = 0; k < track.samples.length; k += 4) {
      const s = track.samples[k];
      const d = Math.hypot(x - s.x, y - s.y);
      if (d < minD) minD = d;
    }
    if (minD < track.halfWidth + track.runoff + 26) continue;
    items.push({ x, y, r: 12 + rng() * 22, kind: rng() < 0.72 ? "tree" : "rock", shade: rng() });
  }
  return items;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// The chase camera: close behind the car, rotating so the car always points up the
// frame, zooming out a little as speed builds and looking further down the road.
// Rotation is smoothed on the race object (visual state only — the simulation never
// reads it), so the view swings with the car instead of snapping.
export function cameraFor(race, focusCar, zoomOverride = null) {
  const speedT = clamp(Math.abs(focusCar.speed) / focusCar.spec.topSpeed, 0, 1);
  if (race.cameraMode === "north") {
    const zoom = zoomOverride ?? 1.12 - speedT * 0.3;
    const look = 90 * speedT;
    return {
      x: focusCar.x + Math.cos(focusCar.angle) * look,
      y: focusCar.y + Math.sin(focusCar.angle) * look,
      zoom,
      rotation: 0,
    };
  }
  const targetRot = normalizeAngle(-Math.PI / 2 - focusCar.angle);
  if (race.camRot == null) race.camRot = targetRot;
  else race.camRot = normalizeAngle(race.camRot + normalizeAngle(targetRot - race.camRot) * 0.14);
  const zoom = zoomOverride ?? 2.35 - speedT * 0.55;
  const look = 55 + 105 * speedT;
  return {
    x: focusCar.x + Math.cos(focusCar.angle) * look,
    y: focusCar.y + Math.sin(focusCar.angle) * look,
    zoom,
    rotation: race.camRot,
  };
}

function worldToScreen(cam, x, y) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const rot = cam.rotation ?? 0;
  if (rot === 0) {
    return { x: dx * cam.zoom + VIEW_W / 2, y: dy * cam.zoom + VIEW_H / 2 };
  }
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return {
    x: (dx * c - dy * s) * cam.zoom + VIEW_W / 2,
    y: (dx * s + dy * c) * cam.zoom + VIEW_H / 2,
  };
}

function drawGround(ctx, race, cam) {
  const theme = race.track.definition.theme;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Mowing stripes / desert bands / harbour slabs: broad alternating bands in world
  // space, drawn through the camera transform so they rotate with the chase view.
  ctx.fillStyle = theme.groundAlt;
  const band = 150;
  const diag = Math.hypot(VIEW_W, VIEW_H) / cam.zoom + band;
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.rotate(cam.rotation ?? 0);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  for (let wx = Math.floor((cam.x - diag) / band) * band; wx < cam.x + diag; wx += band * 2) {
    ctx.fillRect(wx, cam.y - diag, band, diag * 2);
  }
  ctx.restore();
  // Scenery.
  for (const item of race.scenery ?? []) {
    const p = worldToScreen(cam, item.x, item.y);
    if (p.x < -60 || p.x > VIEW_W + 60 || p.y < -60 || p.y > VIEW_H + 60) continue;
    const r = item.r * cam.zoom;
    if (item.kind === "tree") {
      ctx.fillStyle = theme.decor;
      ctx.beginPath();
      ctx.arc(p.x + r * 0.16, p.y + r * 0.2, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = item.shade > 0.5 ? theme.decorAlt : theme.decor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.beginPath();
      ctx.arc(p.x - r * 0.25, p.y - r * 0.28, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = theme.decor;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * 0.9, r * 0.62, item.shade * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.ellipse(p.x - r * 0.2, p.y - r * 0.16, r * 0.42, r * 0.26, item.shade * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function strokeCentreline(ctx, track, cam, width, style, dash = null) {
  const samples = track.samples;
  ctx.strokeStyle = style;
  ctx.lineWidth = width * cam.zoom;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (dash) ctx.setLineDash(dash.map((d) => d * cam.zoom));
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    const p = worldToScreen(cam, s.x, s.y);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

// Kerbs: short red/white blocks hugging both edges, drawn as thick dashed strokes offset
// to each side of the centreline — the classic circuit edge language.
function drawKerbs(ctx, track, cam) {
  const theme = track.definition.theme;
  const samples = track.samples;
  const offset = track.halfWidth + 4;
  for (const side of [-1, 1]) {
    ctx.lineWidth = 9 * cam.zoom;
    ctx.lineCap = "butt";
    for (let i = 0; i < samples.length; i += 2) {
      const a = samples[i];
      const b = samples[(i + 2) % samples.length];
      const pa = worldToScreen(cam, a.x + a.nx * offset * side, a.y + a.ny * offset * side);
      const pb = worldToScreen(cam, b.x + b.nx * offset * side, b.y + b.ny * offset * side);
      if (pa.x < -80 && pb.x < -80) continue;
      if (pa.x > VIEW_W + 80 && pb.x > VIEW_W + 80) continue;
      if (pa.y < -80 && pb.y < -80) continue;
      if (pa.y > VIEW_H + 80 && pb.y > VIEW_H + 80) continue;
      ctx.strokeStyle = Math.floor(i / 4) % 2 === 0 ? theme.kerbA : theme.kerbB;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
  }
}

function drawStartLine(ctx, track, cam) {
  const at = sampleAt(track, track.startS);
  const half = track.halfWidth;
  const cells = 10;
  const depth = 15;
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < cells; i++) {
      const lat0 = -half + (i / cells) * half * 2;
      const lat1 = -half + ((i + 1) / cells) * half * 2;
      const along0 = row * depth;
      const along1 = (row + 1) * depth;
      const corners = [
        [lat0, along0], [lat1, along0], [lat1, along1], [lat0, along1],
      ].map(([lat, along]) => worldToScreen(cam, at.x + at.nx * lat + at.tx * along, at.y + at.ny * lat + at.ty * along));
      ctx.fillStyle = (i + row) % 2 === 0 ? "#11141a" : "#f4f6f8";
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let k = 1; k < 4; k++) ctx.lineTo(corners[k].x, corners[k].y);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Gantry posts and a banner over the line: the finish is a place, not a stripe.
  const post = (side) => worldToScreen(cam, at.x + at.nx * (half + 16) * side, at.y + at.ny * (half + 16) * side);
  const pA = post(-1);
  const pB = post(1);
  ctx.strokeStyle = "#20242e";
  ctx.lineWidth = 7 * cam.zoom;
  ctx.beginPath();
  ctx.moveTo(pA.x, pA.y);
  ctx.lineTo(pB.x, pB.y);
  ctx.stroke();
  ctx.fillStyle = track.definition.theme.banner;
  const mx = (pA.x + pB.x) / 2;
  const my = (pA.y + pB.y) / 2;
  const bw = Math.hypot(pB.x - pA.x, pB.y - pA.y) * 0.62;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.atan2(pB.y - pA.y, pB.x - pA.x));
  ctx.fillRect(-bw / 2, -14 * cam.zoom, bw, 28 * cam.zoom);
  ctx.fillStyle = "#f4f6f8";
  ctx.font = `800 ${Math.max(11, 17 * cam.zoom)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(track.definition.name, 0, 0);
  ctx.restore();
}

function drawBoostPads(ctx, track, cam, time) {
  for (const pad of track.pads) {
    const at = sampleAt(track, pad.s);
    const p = worldToScreen(cam, at.x, at.y);
    if (p.x < -90 || p.x > VIEW_W + 90 || p.y < -90 || p.y > VIEW_H + 90) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(at.angle + (cam.rotation ?? 0));
    ctx.scale(cam.zoom, cam.zoom);
    const pulse = 0.75 + 0.25 * Math.sin(time * 5 + pad.s);
    ctx.fillStyle = `rgba(20,60,90,${0.85 * pulse})`;
    ctx.fillRect(-17, -track.halfWidth * 0.62, 34, track.halfWidth * 1.24);
    ctx.fillStyle = "#39d5ff";
    for (let i = 0; i < 3; i++) {
      const x = -11 + i * 10;
      ctx.beginPath();
      ctx.moveTo(x, -track.halfWidth * 0.4);
      ctx.lineTo(x + 8, 0);
      ctx.lineTo(x, track.halfWidth * 0.4);
      ctx.lineTo(x + 4, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawSkidMarks(ctx, race, cam) {
  ctx.strokeStyle = "rgba(18,20,24,0.5)";
  ctx.lineWidth = 4.4 * cam.zoom;
  ctx.lineCap = "round";
  for (const m of race.skidMarks) {
    const p = worldToScreen(cam, m.x, m.y);
    if (p.x < -30 || p.x > VIEW_W + 30 || p.y < -30 || p.y > VIEW_H + 30) continue;
    const a = m.angle + (cam.rotation ?? 0);
    const dx = Math.cos(a) * 7 * cam.zoom;
    const dy = Math.sin(a) * 7 * cam.zoom;
    ctx.globalAlpha = clamp(m.life / 14, 0, 1) * 0.85;
    ctx.beginPath();
    ctx.moveTo(p.x - dx, p.y - dy);
    ctx.lineTo(p.x + dx, p.y + dy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// One car, three silhouettes that read by shape alone: the open-wheeler is all wing
// and exposed tyre, the hatch is a wide box with a tall glasshouse, the coupe is a
// long teardrop. Drawn nose-up in local space at a slight visual oversize so the cars
// stay large in frame (collision still uses the physics size), rotated to the heading
// plus the camera rotation; the player's car carries a white ring so it is never lost
// in the pack, and every nose wears its race number on a white roundel.
const CAR_VISUAL_SCALE = 1.25;

export function drawCar(ctx, car, cam, isPlayer, showTag = true) {
  const p = worldToScreen(cam, car.x, car.y);
  if (p.x < -110 || p.x > VIEW_W + 110 || p.y < -110 || p.y > VIEW_H + 110) return;
  const L = CAR_LENGTH;
  const W = CAR_WIDTH;
  const body = car.driver.body ?? car.spec.body;
  const color = car.driver.color ?? car.spec.color;
  const accent = car.driver.accent ?? car.spec.accent;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(car.angle + Math.PI / 2 + (cam.rotation ?? 0));
  ctx.scale(cam.zoom * CAR_VISUAL_SCALE, cam.zoom * CAR_VISUAL_SCALE);
  // Shadow.
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.beginPath();
  ctx.ellipse(2.5, 3.5, W * 0.66, L * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();
  // Boost flames: twin teardrops off the exhausts while the tank is being spent.
  // The flicker is hashed from the car's position, so a staged frame is stable.
  if (car.boosting) {
    const flick = 0.75 + 0.25 * Math.sin(car.x * 1.7 + car.y * 2.3);
    for (const ex of [-W * 0.2, W * 0.2]) {
      const len = 25 * flick + 8;
      ctx.fillStyle = "rgba(57,213,255,0.85)";
      ctx.beginPath();
      ctx.moveTo(ex - 4.2, L * 0.48);
      ctx.quadraticCurveTo(ex, L * 0.48 + len, ex + 4.2, L * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(220,250,255,0.95)";
      ctx.beginPath();
      ctx.moveTo(ex - 1.7, L * 0.48);
      ctx.quadraticCurveTo(ex, L * 0.48 + len * 0.55, ex + 1.7, L * 0.48);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Wheels, sized per silhouette: the open-wheeler's tyres are its widest part.
  ctx.fillStyle = "#14161c";
  const wheel = (x, y, w, h) => ctx.fillRect(x - w / 2, y - h / 2, w, h);
  const steerVis = car.steer * 0.3;
  const fw = body === "formula" ? [6.4, 11.5, 0.66] : [4.8, 9.5, 0.54];
  const rw = body === "formula" ? [7.4, 13.5, 0.68] : body === "hatch" ? [5.6, 10.5, 0.56] : [5.2, 10, 0.54];
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * W * fw[2], -L * 0.32);
    ctx.rotate(steerVis);
    wheel(0, 0, fw[0], fw[1]);
    ctx.restore();
    wheel(side * W * rw[2], L * 0.33, rw[0], rw[1]);
  }
  ctx.fillStyle = color;
  if (body === "formula") {
    // Open-wheeler: needle nose, narrow tub, wings wider than the car, shark fin.
    ctx.beginPath();
    ctx.moveTo(0, -L * 0.6);
    ctx.lineTo(W * 0.16, -L * 0.3);
    ctx.lineTo(W * 0.28, -L * 0.05);
    ctx.lineTo(W * 0.3, L * 0.32);
    ctx.lineTo(W * 0.18, L * 0.47);
    ctx.lineTo(-W * 0.18, L * 0.47);
    ctx.lineTo(-W * 0.3, L * 0.32);
    ctx.lineTo(-W * 0.28, -L * 0.05);
    ctx.lineTo(-W * 0.16, -L * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-W * 1.18, -L * 0.6, W * 2.36, 6); // front wing
    ctx.fillRect(-W * 1.08, L * 0.42, W * 2.16, 7.5); // rear wing
    ctx.fillStyle = accent;
    ctx.fillRect(-2.4, -L * 0.58, 4.8, L * 0.66); // spine stripe
    ctx.beginPath(); // shark fin behind the cockpit
    ctx.moveTo(0, L * 0.1);
    ctx.lineTo(3.2, L * 0.44);
    ctx.lineTo(-3.2, L * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#10131a";
    ctx.beginPath();
    ctx.ellipse(0, L * 0.06, W * 0.19, L * 0.15, 0, 0, Math.PI * 2); // cockpit
    ctx.fill();
  } else if (body === "hatch") {
    // Stubby hatch: wide square body, short nose, tall glasshouse, wing on stilts.
    ctx.beginPath();
    ctx.moveTo(-W * 0.48, -L * 0.4);
    ctx.lineTo(W * 0.48, -L * 0.4);
    ctx.lineTo(W * 0.56, -L * 0.08);
    ctx.lineTo(W * 0.56, L * 0.46);
    ctx.lineTo(-W * 0.56, L * 0.46);
    ctx.lineTo(-W * 0.56, -L * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#141a24";
    ctx.fillRect(-W * 0.4, -L * 0.24, W * 0.8, L * 0.48); // glasshouse
    ctx.fillStyle = accent;
    ctx.fillRect(-W * 0.4, -L * 0.05, W * 0.8, 4.5); // roof band
    ctx.fillRect(-W * 0.72, L * 0.42, W * 1.44, 6.5); // rear wing
    ctx.fillRect(-W * 0.5, -L * 0.44, W, 4.5); // nose band
    ctx.fillRect(-W * 0.56, L * 0.18, 3, L * 0.2); // side skirts
    ctx.fillRect(W * 0.56 - 3, L * 0.18, 3, L * 0.2);
  } else {
    // Coupe: long bonnet, teardrop cabin, twin stripes, ducktail lip.
    ctx.beginPath();
    ctx.moveTo(0, -L * 0.58);
    ctx.quadraticCurveTo(W * 0.52, -L * 0.5, W * 0.5, -L * 0.08);
    ctx.lineTo(W * 0.47, L * 0.46);
    ctx.lineTo(-W * 0.47, L * 0.46);
    ctx.lineTo(-W * 0.5, -L * 0.08);
    ctx.quadraticCurveTo(-W * 0.52, -L * 0.5, 0, -L * 0.58);
    ctx.fill();
    ctx.fillStyle = "#141a24";
    ctx.beginPath();
    ctx.ellipse(0, L * 0.07, W * 0.29, L * 0.23, 0, 0, Math.PI * 2); // cabin
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(-W * 0.17, -L * 0.56, W * 0.14, L * 0.6); // twin stripes
    ctx.fillRect(W * 0.03, -L * 0.56, W * 0.14, L * 0.6);
    ctx.fillRect(-W * 0.47, L * 0.41, W * 0.94, 5); // ducktail
  }
  // Race-number roundel on the nose: white disc, dark number, readable at a glance.
  ctx.fillStyle = "#f4f6f8";
  ctx.beginPath();
  ctx.arc(0, -L * 0.3, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#14161c";
  ctx.font = "800 8.5px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(car.raceNumber ?? 7), 0, -L * 0.3 + 0.4);
  // Headlights.
  ctx.fillStyle = "#fff6c9";
  const lightY = body === "hatch" ? -L * 0.44 : -L * 0.52;
  ctx.fillRect(-W * 0.36, lightY, 3.6, 2.8);
  ctx.fillRect(W * 0.36 - 3.6, lightY, 3.6, 2.8);
  ctx.restore();
  if (isPlayer) {
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, CAR_LENGTH * 0.78 * CAR_VISUAL_SCALE * cam.zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    const ty = p.y - CAR_LENGTH * 1.05 * CAR_VISUAL_SCALE * cam.zoom;
    ctx.moveTo(p.x - 8, ty);
    ctx.lineTo(p.x + 8, ty);
    ctx.lineTo(p.x, ty + 11);
    ctx.closePath();
    ctx.fill();
  }
  // Name tag for rivals close to the action (hidden on the grid, where tags collide).
  if (!isPlayer && showTag && cam.zoom > 0.72) {
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(10,12,16,0.6)";
    const label = car.driver.name;
    const w = ctx.measureText(label).width + 12;
    const tagY = p.y - CAR_LENGTH * 1.05 * CAR_VISUAL_SCALE * cam.zoom;
    ctx.fillRect(p.x - w / 2, tagY - 10, w, 17);
    ctx.fillStyle = "#f4f6f8";
    ctx.fillText(label, p.x, tagY + 3);
  }
}

function drawParticles(ctx, race, cam) {
  for (const p of race.particles) {
    const s = worldToScreen(cam, p.x, p.y);
    if (s.x < -50 || s.x > VIEW_W + 50 || s.y < -50 || s.y > VIEW_H + 50) continue;
    const t = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = t * (p.kind === "smoke" ? 0.8 : 1);
    ctx.fillStyle = p.color;
    if (p.kind === "flame") {
      // A stretched teardrop pointing back along its velocity: boost you can see.
      const a = Math.atan2(p.vy, p.vx) + (cam.rotation ?? 0);
      const len = p.size * 3.4 * cam.zoom;
      const wid = p.size * 0.85 * cam.zoom;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-len * 0.4, -wid);
      ctx.quadraticCurveTo(len * 0.7, 0, -len * 0.4, wid);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.size * cam.zoom * (p.kind === "smoke" ? 1.7 - t * 0.6 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawConfetti(ctx, race, cam) {
  for (const c of race.confetti) {
    const s = worldToScreen(cam, c.x, c.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
}

// Speed you can see: streaks streaming past along the car's screen heading when it
// nears the top end (or while boosting), denser at the frame edges. In the chase
// view they pour downward past the car; the seeded layout keeps a staged frame stable.
function drawSpeedStreaks(ctx, race, cam) {
  const p = race.player;
  const speedT = clamp(Math.abs(p.speed) / p.spec.topSpeed, 0, 1);
  if ((speedT < 0.55 && !p.boosting) || race.phase !== "racing") return;
  const strength = clamp((speedT - 0.45) * 1.1, 0.15, 0.6) + (p.boosting ? 0.12 : 0);
  const heading = p.angle + (cam.rotation ?? 0);
  const bx = -Math.cos(heading); // streaks run opposite the heading: the world rushes by
  const by = -Math.sin(heading);
  ctx.strokeStyle = `rgba(255,255,255,${strength})`;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  const rng = makeRng(Math.floor(race.time * 24) + 5);
  for (let i = 0; i < 26; i++) {
    const edgeBias = rng();
    const x = edgeBias < 0.62 ? (rng() < 0.5 ? rng() * 210 : VIEW_W - rng() * 210) : rng() * VIEW_W;
    const y = rng() * VIEW_H;
    const len = 44 + rng() * 86;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + bx * len, y + by * len);
    ctx.stroke();
  }
}

export function renderWorld(ctx, race, cam) {
  drawGround(ctx, race, cam);
  const track = race.track;
  const theme = track.definition.theme;
  // Runoff apron, then asphalt, then the painted edges and centre dashes.
  strokeCentreline(ctx, track, cam, (track.halfWidth + track.runoff) * 2, theme.groundAlt);
  drawKerbs(ctx, track, cam);
  strokeCentreline(ctx, track, cam, track.halfWidth * 2, theme.road);
  // Solid white edge lines just inside the asphalt boundary, then centre dashes.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = theme.roadEdge;
    ctx.lineWidth = 3 * cam.zoom;
    ctx.lineJoin = "round";
    ctx.beginPath();
    track.samples.forEach((smp, i) => {
      const p = worldToScreen(cam, smp.x + smp.nx * (track.halfWidth - 3) * side, smp.y + smp.ny * (track.halfWidth - 3) * side);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();
  }
  strokeCentreline(ctx, track, cam, 3.2, "rgba(244,246,248,0.5)", [16, 22]);
  drawStartLine(ctx, track, cam);
  drawBoostPads(ctx, track, cam, race.time);
  drawSkidMarks(ctx, race, cam);
  drawParticles(ctx, race, cam);
  for (const car of race.cars) {
    if (car !== race.player) drawCar(ctx, car, cam, false, race.phase !== "countdown");
  }
  drawCar(ctx, race.player, cam, true);
  drawConfetti(ctx, race, cam);
  drawSpeedStreaks(ctx, race, cam);
}

// The circuit outline used by the minimap and the track-select cards.
export function traceTrackPath(ctx, track, x, y, w, h) {
  const b = track.bounds;
  const scale = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY));
  const ox = x + (w - (b.maxX - b.minX) * scale) / 2;
  const oy = y + (h - (b.maxY - b.minY) * scale) / 2;
  const project = (wx, wy) => ({ x: ox + (wx - b.minX) * scale, y: oy + (wy - b.minY) * scale });
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    const p = project(s.x, s.y);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  return project;
}
