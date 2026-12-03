// hud.js — everything that is not the road: lap counter and timing tower, position and
// gap, the speedometer, boost tank, minimap, countdown lights, banners, the results
// board and the menu screens. Panels hug the frame edges so the interface stays off
// the racing line, and every number the bounty asks for — lap, speed, position — is
// readable at thumbnail size.

import { BOOST_MAX, CARS, GAME_SUBTITLE, GAME_TITLE, KMH_SCALE, LAP_CHOICES, VIEW_H, VIEW_W } from "./config.js";
import { clamp, formatGap, formatTime } from "./random.js";
import { gapToAhead, playerRank, rankedCars } from "./race.js";
import { drawCar, traceTrackPath } from "./render.js";
import { sampleAt } from "./track.js";

const INK = "#f4f6f8";
const PANEL = "rgba(10,14,22,0.72)";
const ACCENT = "#ffd23f";
const CYAN = "#39d5ff";

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawTimingTower(ctx, race) {
  const p = race.player;
  panel(ctx, 16, 16, 264, 122);
  text(ctx, `LAP ${Math.min(p.lap, race.totalLaps)}/${race.totalLaps}`, 30, 42, 31, ACCENT);
  text(ctx, formatTime(race.time), 264, 42, 20, INK, "right", 600);
  text(ctx, "LAP TIME", 30, 72, 11, "rgba(244,246,248,0.6)", "left", 600);
  text(ctx, formatTime(p.lapStartTime != null ? race.time - p.lapStartTime : 0), 252, 72, 16, INK, "right", 600);
  text(ctx, "LAST", 30, 94, 11, "rgba(244,246,248,0.6)", "left", 600);
  text(ctx, formatTime(p.lastLapTime), 252, 94, 16, INK, "right", 600);
  text(ctx, "BEST", 30, 116, 11, "rgba(244,246,248,0.6)", "left", 600);
  text(ctx, formatTime(p.bestLapTime), 252, 116, 16, CYAN, "right", 600);
}

export function drawPosition(ctx, race) {
  if (race.phase === "countdown") return; // the lights own the centre until green
  const rank = playerRank(race);
  const gap = gapToAhead(race, race.player);
  // A slim pill at the top edge: position and gap in one glance, road left clear.
  panel(ctx, VIEW_W / 2 - 130, 16, 260, 58);
  text(ctx, `P${rank}`, VIEW_W / 2 - 66, 46, 36, rank === 1 ? ACCENT : INK, "center", 800);
  text(ctx, rank === 1 ? "LEADING" : `GAP ${formatGap(gap)}`, VIEW_W / 2 + 62, 46, 17, "rgba(244,246,248,0.85)", "center", 700);
  // Mini standings under the timing tower on the left edge: the whole field, your row lit.
  const ranked = rankedCars(race);
  panel(ctx, 16, 146, 264, ranked.length * 22 + 16);
  ranked.forEach((car, i) => {
    const y = 146 + 19 + i * 22;
    const mine = car === race.player;
    if (mine) {
      ctx.fillStyle = "rgba(255,210,63,0.22)";
      ctx.fillRect(22, y - 9, 252, 19);
    }
    ctx.fillStyle = car.driver.color;
    ctx.fillRect(28, y - 5, 11, 11);
    text(ctx, `${i + 1}`, 48, y, 13, INK, "left", 700);
    text(ctx, car.driver.name, 68, y, 13, mine ? ACCENT : INK, "left", 700);
    text(ctx, car.finished ? "FIN" : `L${Math.min(car.lap, race.totalLaps)}`, 264, y, 12, "rgba(244,246,248,0.65)", "right", 600);
  });
}

export function drawMinimap(ctx, race) {
  const x = VIEW_W - 254;
  const y = 16;
  const w = 238;
  const h = 196;
  panel(ctx, x, y, w, h);
  text(ctx, race.track.definition.name, x + w / 2, y + 20, 14, "rgba(244,246,248,0.85)", "center", 800);
  ctx.strokeStyle = "rgba(244,246,248,0.9)";
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  const project = traceTrackPath(ctx, race.track, x + 16, y + 34, w - 32, h - 50);
  ctx.stroke();
  // Chequered tick where the start/finish line sits on the outline.
  const lineAt = sampleAt(race.track, race.track.startS);
  const lp = project(lineAt.x, lineAt.y);
  ctx.fillStyle = "#f4f6f8";
  ctx.fillRect(lp.x - 5, lp.y - 5, 10, 10);
  ctx.fillStyle = "#14161c";
  ctx.fillRect(lp.x - 5, lp.y - 5, 5, 5);
  ctx.fillRect(lp.x, lp.y, 5, 5);
  for (const car of race.cars) {
    const p = project(car.x, car.y);
    ctx.fillStyle = car === race.player ? "#ffffff" : car.driver.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, car === race.player ? 5.6 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    if (car === race.player) {
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }
}

export function drawSpeedometer(ctx, race) {
  const p = race.player;
  const kmh = Math.round(Math.abs(p.speed) * KMH_SCALE);
  const cx = VIEW_W - 124;
  const cy = VIEW_H - 110;
  panel(ctx, cx - 108, cy - 94, 216, 188);
  const frac = clamp(Math.abs(p.speed) / p.spec.topSpeed, 0, 1.15);
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy + 8, 70, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();
  ctx.strokeStyle = p.boosting ? CYAN : frac > 0.85 ? "#ff5a3c" : ACCENT;
  ctx.beginPath();
  ctx.arc(cx, cy + 8, 70, Math.PI * 0.75, Math.PI * 0.75 + frac * Math.PI * 1.5);
  ctx.stroke();
  text(ctx, String(kmh), cx, cy + 2, 54, INK, "center", 800);
  text(ctx, "km/h", cx, cy + 40, 15, "rgba(244,246,248,0.65)", "center", 600);
  if (p.speed < -2) text(ctx, "R", cx + 44, cy - 26, 17, "#ff5a3c", "center", 800);
  if (p.offroad) text(ctx, "OFF TRACK", cx, cy - 58, 13, "#ff5a3c", "center", 800);
}

export function drawBoostMeter(ctx, race) {
  const p = race.player;
  const x = 16;
  const y = VIEW_H - 96;
  panel(ctx, x, y, 302, 80);
  text(ctx, "BOOST", x + 16, y + 22, 13, CYAN, "left", 800);
  text(ctx, p.boosting ? "BOOSTING!" : p.drifting ? "DRIFTING — CHARGING" : "SHIFT to spend", x + 286, y + 22, 11, "rgba(244,246,248,0.65)", "right", 600);
  ctx.fillStyle = "rgba(255,255,255,0.13)";
  ctx.fillRect(x + 16, y + 38, 270, 15);
  ctx.fillStyle = p.boosting ? "#a5ecff" : CYAN;
  ctx.fillRect(x + 16, y + 38, 270 * clamp(p.boost / BOOST_MAX, 0, 1), 15);
  if (p.driftCharge > 0.1) {
    text(ctx, `DRIFT x${p.driftCharge.toFixed(1)}s`, x + 16, y + 66, 12, ACCENT, "left", 700);
  }
  text(ctx, "SPACE drift · C camera · R reset", x + 286, y + 66, 11, "rgba(244,246,248,0.55)", "right", 600);
}

export function drawCountdown(ctx, race) {
  if (race.phase !== "countdown") return;
  const lit = clamp(Math.floor(3.4 - race.countdown) + 1, 1, 3);
  // The lights sit in the left column under the timing tower (the standings are
  // hidden until green), leaving the gantry and the grid clear in the middle.
  panel(ctx, 16, 146, 264, 118);
  text(ctx, "GET READY", 148, 176, 22, INK, "center", 800);
  for (let i = 0; i < 3; i++) {
    const cx = 148 - 58 + i * 58;
    if (i < lit) {
      ctx.fillStyle = "rgba(255,120,110,0.45)";
      ctx.beginPath();
      ctx.arc(cx, 222, 29, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = i < lit ? "#ff3b30" : "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.arc(cx, 222, 23, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawBanner(ctx, race) {
  if (race.player.wrongWay && race.phase === "racing") {
    panel(ctx, VIEW_W / 2 - 150, 250, 300, 54);
    text(ctx, "WRONG WAY!", VIEW_W / 2, 278, 26, "#ff5a3c", "center", 800);
    return;
  }
  if (!race.banner) return;
  const big = race.banner.text === "FINISH" || race.banner.text === "GO!";
  const bannerY = race.banner.text === "FINISH" ? 104 : 262;
  ctx.save();
  ctx.globalAlpha = 0.92;
  panel(ctx, VIEW_W / 2 - 230, bannerY, 460, big ? 104 : 84);
  text(ctx, race.banner.text, VIEW_W / 2, bannerY + (big ? 38 : 34), big ? 52 : 38, race.banner.text === "FINISH" ? ACCENT : INK, "center", 800);
  if (race.banner.sub) text(ctx, race.banner.sub, VIEW_W / 2, bannerY + (big ? 78 : 66), 17, CYAN, "center", 700);
  ctx.restore();
}

export function drawResults(ctx, race) {
  if (race.phase !== "finished" || !race.results) return;
  // The board parks on the right so the car crossing the line stays in view on the left.
  const w = 560;
  const h = 96 + race.results.length * 33;
  const x = VIEW_W - w - 24;
  const y = 214;
  panel(ctx, x, y, w, h, 16);
  text(ctx, "RESULTS", x + w / 2, y + 34, 28, ACCENT, "center", 800);
  text(ctx, `${race.track.definition.name} · ${race.totalLaps} laps · ${formatTime(race.player.finishTime)}`, x + w / 2, y + 62, 14, "rgba(244,246,248,0.7)", "center", 600);
  race.results.forEach((row, i) => {
    const ry = y + 92 + i * 33;
    if (row.isPlayer) {
      ctx.fillStyle = "rgba(255,210,63,0.2)";
      ctx.fillRect(x + 14, ry - 15, w - 28, 30);
    }
    text(ctx, `P${row.rank}`, x + 34, ry, 18, row.rank === 1 ? ACCENT : INK, "left", 800);
    ctx.fillStyle = row.color;
    ctx.fillRect(x + 78, ry - 6, 13, 13);
    text(ctx, row.name, x + 102, ry, 17, row.isPlayer ? ACCENT : INK, "left", 700);
    text(ctx, row.bestLap ? `best ${formatTime(row.bestLap)}` : "", x + 336, ry, 14, "rgba(244,246,248,0.65)", "left", 600);
    text(ctx, row.rank === 1 ? "WINNER" : formatGap(row.gap), x + w - 34, ry, 16, row.rank === 1 ? ACCENT : INK, "right", 700);
  });
  text(ctx, "ENTER race again · ESC menu", x + w / 2, y + h - 17, 12, "rgba(244,246,248,0.6)", "center", 600);
}

export function drawHud(ctx, race) {
  drawTimingTower(ctx, race);
  drawPosition(ctx, race);
  drawMinimap(ctx, race);
  drawSpeedometer(ctx, race);
  drawBoostMeter(ctx, race);
  drawCountdown(ctx, race);
  drawBanner(ctx, race);
  drawResults(ctx, race);
}

// ---- Menu screens -----------------------------------------------------------

export function drawTitleScreen(ctx, menu, tracks, input) {
  ctx.fillStyle = "#0b0e14";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Chequered flag strip across the top.
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#f4f6f8" : "#14161c";
    ctx.fillRect(i * 32, 0, 32, 16);
    ctx.fillStyle = i % 2 === 0 ? "#14161c" : "#f4f6f8";
    ctx.fillRect(i * 32, 16, 32, 16);
  }
  text(ctx, GAME_TITLE, VIEW_W / 2, 92, 66, INK, "center", 800);
  text(ctx, GAME_SUBTITLE, VIEW_W / 2, 140, 26, ACCENT, "center", 800);
  text(ctx, "Six cars. Three circuits. Drift to charge boost — brake early or eat the barrier.", VIEW_W / 2, 172, 16, "rgba(244,246,248,0.8)", "center", 600);

  // Track cards.
  text(ctx, "CHOOSE YOUR CIRCUIT", 70, 212, 15, CYAN, "left", 800);
  tracks.forEach((track, i) => {
    const x = 70 + i * 390;
    const y = 228;
    const w = 360;
    const h = 208;
    const selected = menu.trackIndex === i;
    ctx.fillStyle = selected ? "rgba(57,213,255,0.14)" : "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? CYAN : "rgba(255,255,255,0.18)";
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();
    ctx.strokeStyle = track.definition.theme.roadEdge;
    ctx.lineWidth = 8.5;
    ctx.lineJoin = "round";
    traceTrackPath(ctx, track, x + 26, y + 16, w - 52, 116);
    ctx.stroke();
    text(ctx, track.definition.name, x + w / 2, y + 156, 23, selected ? CYAN : INK, "center", 800);
    text(ctx, track.definition.mood, x + w / 2, y + 182, 14, "rgba(244,246,248,0.7)", "center", 600);
    text(ctx, `${(track.length / 1000).toFixed(2)} km · ${track.pads.length} boost pads`, x + w / 2, y + 201, 13, "rgba(244,246,248,0.55)", "center", 600);
  });

  // Car cards with silhouettes and stat bars.
  text(ctx, "CHOOSE YOUR CAR", 70, 472, 15, CYAN, "left", 800);
  CARS.forEach((car, i) => {
    const x = 70 + i * 390;
    const y = 488;
    const w = 360;
    const h = 150;
    const selected = menu.carIndex === i;
    ctx.fillStyle = selected ? "rgba(255,210,63,0.13)" : "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? ACCENT : "rgba(255,255,255,0.18)";
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();
    const ghost = {
      x: 0, y: 0, angle: -Math.PI / 2, steer: 0, speed: 0, raceNumber: i + 1,
      spec: car, driver: { name: "", color: car.color, accent: car.accent, body: car.body },
    };
    const cam = { x: 0, y: 0, zoom: 2.3 };
    ctx.save();
    ctx.translate(x + 66 - VIEW_W / 2, y + 74 - VIEW_H / 2);
    drawCar(ctx, ghost, cam, false, false);
    ctx.restore();
    text(ctx, car.name, x + 120, y + 30, 21, selected ? ACCENT : INK, "left", 800);
    text(ctx, car.tagline, x + 120, y + 54, 12, "rgba(244,246,248,0.7)", "left", 600);
    const bars = [["SPEED", car.stats.speed], ["ACCEL", car.stats.accel], ["GRIP", car.stats.grip]];
    bars.forEach(([label, v], bi) => {
      const by = y + 84 + bi * 22;
      text(ctx, label, x + 124, by, 11.5, "rgba(244,246,248,0.65)", "left", 700);
      ctx.fillStyle = "rgba(255,255,255,0.13)";
      ctx.fillRect(x + 182, by - 6, 152, 12);
      ctx.fillStyle = selected ? ACCENT : "#9fb3c8";
      ctx.fillRect(x + 182, by - 6, 152 * v, 12);
    });
  });

  // Laps + start.
  text(ctx, `LAPS: ${LAP_CHOICES[menu.lapIndex]}  (L to change)`, 70, 678, 14, INK, "left", 700);
  const bx = VIEW_W / 2 - 150;
  const by = 652;
  ctx.fillStyle = "#d93b30";
  ctx.beginPath();
  ctx.roundRect(bx, by, 300, 52, 12);
  ctx.fill();
  text(ctx, "START RACE", VIEW_W / 2, by + 26, 23, "#ffffff", "center", 800);
  text(ctx, "WASD / arrows drive · SPACE drift · SHIFT boost · C camera · R reset · P pause · M mute", VIEW_W - 70, 706, 12, "rgba(244,246,248,0.55)", "right", 600);
  void input;
}

export function drawPause(ctx) {
  ctx.fillStyle = "rgba(5,8,13,0.62)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 210, VIEW_H / 2 - 110, 420, 220, 16);
  text(ctx, "PAUSED", VIEW_W / 2, VIEW_H / 2 - 58, 36, INK, "center", 800);
  text(ctx, "P resume · R reset to track · ESC menu", VIEW_W / 2, VIEW_H / 2 - 6, 15, "rgba(244,246,248,0.75)", "center", 600);
  text(ctx, "WASD drive · SPACE drift · SHIFT boost", VIEW_W / 2, VIEW_H / 2 + 30, 13, "rgba(244,246,248,0.55)", "center", 600);
}
