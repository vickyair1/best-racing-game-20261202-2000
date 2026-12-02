// render.js — draws the world: ground, asphalt with red-and-white kerbs, the chequered
// start/finish line, boost pads, scenery, skid marks, tyre smoke and the cars. The
// camera follows the player with a speed-sensitive zoom and a lookahead, so pace is
// something you see. Everything is canvas vector drawing — no image files anywhere.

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

export function cameraFor(race, focusCar, zoomOverride = null) {
  const speedT = clamp(Math.abs(focusCar.speed) / focusCar.spec.topSpeed, 0, 1);
  const zoom = zoomOverride ?? 1.12 - speedT * 0.3;
  const look = 90 * speedT;
  return {
    x: focusCar.x + Math.cos(focusCar.angle) * look,
    y: focusCar.y + Math.sin(focusCar.angle) * look,
    zoom,
  };
}

function worldToScreen(cam, x, y) {
  return {
    x: (x - cam.x) * cam.zoom + VIEW_W / 2,
    y: (y - cam.y) * cam.zoom + VIEW_H / 2,
  };
}

function drawGround(ctx, race, cam) {
  const theme = race.track.definition.theme;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Mowing stripes / desert bands / harbour slabs: broad alternating bands in world space.
  ctx.fillStyle = theme.groundAlt;
  const band = 150;
  const x0 = cam.x - VIEW_W / cam.zoom / 2;
  const x1 = cam.x + VIEW_W / cam.zoom / 2;
  for (let wx = Math.floor(x0 / band) * band; wx < x1; wx += band * 2) {
    const a = worldToScreen(cam, wx, 0);
    const w = band * cam.zoom;
    ctx.fillRect(a.x, 0, w, VIEW_H);
  }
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
  const bw = Math.hypot(pB.x - pA.x, pB.y - pA.y) * 0.52;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.atan2(pB.y - pA.y, pB.x - pA.x));
  ctx.fillRect(-bw / 2, -11 * cam.zoom, bw, 22 * cam.zoom);
  ctx.fillStyle = "#f4f6f8";
  ctx.font = `700 ${Math.max(9, 13 * cam.zoom)}px system-ui, sans-serif`;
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
    ctx.rotate(at.angle);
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
    const dx = Math.cos(m.angle) * 7 * cam.zoom;
    const dy = Math.sin(m.angle) * 7 * cam.zoom;
    ctx.globalAlpha = clamp(m.life / 14, 0, 1) * 0.85;
    ctx.beginPath();
    ctx.moveTo(p.x - dx, p.y - dy);
    ctx.lineTo(p.x + dx, p.y + dy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// One car, three silhouettes. Drawn nose-up in local space, rotated to the heading;
// the player's car carries a white ring so it is never lost in the pack.
export function drawCar(ctx, car, cam, isPlayer, showTag = true) {
  const p = worldToScreen(cam, car.x, car.y);
  if (p.x < -80 || p.x > VIEW_W + 80 || p.y < -80 || p.y > VIEW_H + 80) return;
  const L = CAR_LENGTH;
  const W = CAR_WIDTH;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(car.angle + Math.PI / 2);
  ctx.scale(cam.zoom, cam.zoom);
  // Shadow.
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.beginPath();
  ctx.ellipse(2.5, 3.5, W * 0.62, L * 0.54, 0, 0, Math.PI * 2);
  ctx.fill();
  const body = car.driver.body ?? car.spec.body;
  const color = car.driver.color ?? car.spec.color;
  const accent = car.driver.accent ?? car.spec.accent;
  // Wheels.
  ctx.fillStyle = "#14161c";
  const wheel = (x, y, w, h) => ctx.fillRect(x - w / 2, y - h / 2, w, h);
  const steerVis = car.steer * 0.3;
  ctx.save();
  ctx.translate(-W * 0.52, -L * 0.32);
  ctx.rotate(steerVis);
  wheel(0, 0, 4.6, 9);
  ctx.restore();
  ctx.save();
  ctx.translate(W * 0.52, -L * 0.32);
  ctx.rotate(steerVis);
  wheel(0, 0, 4.6, 9);
  ctx.restore();
  wheel(-W * 0.52, L * 0.33, 5.2, 10);
  wheel(W * 0.52, L * 0.33, 5.2, 10);
  ctx.fillStyle = color;
  if (body === "formula") {
    // Open-wheeler: narrow tub, wide wings, exposed wheels.
    ctx.beginPath();
    ctx.moveTo(0, -L * 0.52);
    ctx.lineTo(W * 0.3, -L * 0.18);
    ctx.lineTo(W * 0.34, L * 0.3);
    ctx.lineTo(W * 0.2, L * 0.46);
    ctx.lineTo(-W * 0.2, L * 0.46);
    ctx.lineTo(-W * 0.34, L * 0.3);
    ctx.lineTo(-W * 0.3, -L * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-W * 0.85, -L * 0.55, W * 1.7, 5); // front wing
    ctx.fillRect(-W * 0.8, L * 0.44, W * 1.6, 6); // rear wing
    ctx.fillStyle = accent;
    ctx.fillRect(-2.2, -L * 0.5, 4.4, L * 0.62); // spine stripe
    ctx.fillStyle = "#10131a";
    ctx.beginPath();
    ctx.ellipse(0, L * 0.08, W * 0.2, L * 0.16, 0, 0, Math.PI * 2); // cockpit
    ctx.fill();
  } else if (body === "hatch") {
    // Stubby hatch: short nose, tall cabin, big rear wing.
    ctx.beginPath();
    ctx.moveTo(-W * 0.42, -L * 0.42);
    ctx.lineTo(W * 0.42, -L * 0.42);
    ctx.lineTo(W * 0.5, -L * 0.1);
    ctx.lineTo(W * 0.5, L * 0.44);
    ctx.lineTo(-W * 0.5, L * 0.44);
    ctx.lineTo(-W * 0.5, -L * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#141a24";
    ctx.fillRect(-W * 0.36, -L * 0.22, W * 0.72, L * 0.42); // glasshouse
    ctx.fillStyle = accent;
    ctx.fillRect(-W * 0.62, L * 0.4, W * 1.24, 5.5); // rear wing
    ctx.fillRect(-W * 0.4, -L * 0.46, W * 0.8, 4); // nose band
  } else {
    // Coupe: long bonnet, teardrop cabin, ducktail.
    ctx.beginPath();
    ctx.moveTo(0, -L * 0.52);
    ctx.quadraticCurveTo(W * 0.5, -L * 0.44, W * 0.48, -L * 0.05);
    ctx.lineTo(W * 0.46, L * 0.46);
    ctx.lineTo(-W * 0.46, L * 0.46);
    ctx.lineTo(-W * 0.48, -L * 0.05);
    ctx.quadraticCurveTo(-W * 0.5, -L * 0.44, 0, -L * 0.52);
    ctx.fill();
    ctx.fillStyle = "#141a24";
    ctx.beginPath();
    ctx.ellipse(0, L * 0.05, W * 0.3, L * 0.24, 0, 0, Math.PI * 2); // cabin
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(-W * 0.16, -L * 0.5, W * 0.13, L * 0.55); // twin stripes
    ctx.fillRect(W * 0.03, -L * 0.5, W * 0.13, L * 0.55);
    ctx.fillRect(-W * 0.46, L * 0.42, W * 0.92, 4.5); // ducktail
  }
  // Headlights.
  ctx.fillStyle = "#fff6c9";
  ctx.fillRect(-W * 0.34, -L * 0.5, 3.4, 2.6);
  ctx.fillRect(W * 0.34 - 3.4, -L * 0.5, 3.4, 2.6);
  ctx.restore();
  if (isPlayer) {
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (CAR_LENGTH * 0.72) * cam.zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    const ty = p.y - CAR_LENGTH * 0.95 * cam.zoom;
    ctx.moveTo(p.x - 7, ty);
    ctx.lineTo(p.x + 7, ty);
    ctx.lineTo(p.x, ty + 10);
    ctx.closePath();
    ctx.fill();
  }
  // Name tag for rivals close to the action (hidden on the grid, where tags collide).
  if (!isPlayer && showTag && cam.zoom > 0.72) {
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(10,12,16,0.55)";
    const label = car.driver.name;
    const w = ctx.measureText(label).width + 10;
    ctx.fillRect(p.x - w / 2, p.y - CAR_LENGTH * 0.95 * cam.zoom - 9, w, 15);
    ctx.fillStyle = "#f4f6f8";
    ctx.fillText(label, p.x, p.y - CAR_LENGTH * 0.95 * cam.zoom + 2);
  }
}

function drawParticles(ctx, race, cam) {
  for (const p of race.particles) {
    const s = worldToScreen(cam, p.x, p.y);
    if (s.x < -40 || s.x > VIEW_W + 40 || s.y < -40 || s.y > VIEW_H + 40) continue;
    const t = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = t * (p.kind === "smoke" ? 0.75 : 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, p.size * cam.zoom * (p.kind === "smoke" ? 1.6 - t * 0.6 : 1), 0, Math.PI * 2);
    ctx.fill();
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

// Speed you can see: faint streaks at the frame edges when the car is near the top end.
function drawSpeedStreaks(ctx, race) {
  const speedT = clamp(Math.abs(race.player.speed) / race.player.spec.topSpeed, 0, 1);
  if (speedT < 0.62 || race.phase !== "racing") return;
  ctx.strokeStyle = `rgba(255,255,255,${(speedT - 0.62) * 0.5})`;
  ctx.lineWidth = 2;
  const rng = makeRng(Math.floor(race.time * 24) + 5);
  for (let i = 0; i < 14; i++) {
    const edge = rng();
    const x = edge < 0.5 ? rng() * 130 : VIEW_W - rng() * 130;
    const y = rng() * VIEW_H;
    const len = 26 + rng() * 50;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + len);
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
  drawSpeedStreaks(ctx, race);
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
