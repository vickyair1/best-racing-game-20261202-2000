// main.js — SLIPSTREAM SERPENT: Grand Circuit. Boots the canvas, owns the screens (menu,
// race, pause), advances the race in fixed 1/60 s ticks from an accumulator so the
// game plays identically at any refresh rate, and stages the deterministic screenshot
// scenes when the page is opened with ?shot=.

import { CARS, LAP_CHOICES, STEP, VIEW_H, VIEW_W } from "./config.js";
import { TRACKS } from "./tracks-data.js";
import { buildTrack } from "./track.js";
import { createRace, stepRace } from "./race.js";
import { resetToTrack } from "./car.js";
import { buildScenery, cameraFor, renderWorld } from "./render.js";
import { drawHud, drawPause, drawTitleScreen } from "./hud.js";
import { createInput, hitBox } from "./input.js";
import { createAudio } from "./audio.js";
import { stageShot } from "./shots.js";

const canvas = document.getElementById("game");
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const input = createInput(canvas);
const audio = createAudio();
const menuTracks = TRACKS.map((def) => buildTrack(def));

const menu = { trackIndex: 0, carIndex: 0, lapIndex: 0 };
let screen = "menu"; // menu | race
let race = null;
let paused = false;
let accumulator = 0;
let lastTimestamp = null;

function newRace() {
  race = createRace({
    trackDef: TRACKS[menu.trackIndex],
    playerCarId: CARS[menu.carIndex].id,
    totalLaps: LAP_CHOICES[menu.lapIndex],
    seed: (Date.now() % 100000) + 1,
  });
  race.scenery = buildScenery(race.track);
  paused = false;
  screen = "race";
  statusEl.textContent = `Race started on ${race.track.definition.name}. Lap 1 of ${race.totalLaps}.`;
}

function announceRace() {
  if (!race) return;
  const p = race.player;
  statusEl.textContent = `Lap ${Math.min(p.lap, race.totalLaps)} of ${race.totalLaps}, position ${race.cars.filter((c) => c.progress > p.progress).length + 1} of ${race.cars.length}, speed ${Math.round(Math.abs(p.speed) * 0.55)} kilometres per hour.`;
}

function handleMenuInput() {
  const click = input.consumeClick();
  if (click) {
    audio.unlock();
    TRACKS.forEach((_, i) => {
      if (hitBox(click, 70 + i * 390, 228, 360, 208)) menu.trackIndex = i;
    });
    CARS.forEach((_, i) => {
      if (hitBox(click, 70 + i * 390, 488, 360, 150)) menu.carIndex = i;
    });
    if (hitBox(click, VIEW_W / 2 - 150, 652, 300, 52)) newRace();
  }
  if (input.consumePressed("ArrowLeft") || input.consumePressed("KeyA")) menu.trackIndex = (menu.trackIndex + TRACKS.length - 1) % TRACKS.length;
  if (input.consumePressed("ArrowRight") || input.consumePressed("KeyD")) menu.trackIndex = (menu.trackIndex + 1) % TRACKS.length;
  if (input.consumePressed("ArrowUp") || input.consumePressed("KeyW")) menu.carIndex = (menu.carIndex + CARS.length - 1) % CARS.length;
  if (input.consumePressed("ArrowDown") || input.consumePressed("KeyS")) menu.carIndex = (menu.carIndex + 1) % CARS.length;
  if (input.consumePressed("KeyL")) menu.lapIndex = (menu.lapIndex + 1) % LAP_CHOICES.length;
  if (input.consumePressed("Enter")) newRace();
  if (input.consumePressed("KeyM")) audio.toggleMute();
}

function handleRaceInput() {
  if (input.consumePressed("KeyM")) audio.toggleMute();
  if (input.consumePressed("KeyP")) paused = !paused;
  if (input.consumePressed("KeyC")) {
    race.cameraMode = race.cameraMode === "chase" ? "north" : "chase";
    race.camRot = null; // snap to the new view instead of swinging across
    statusEl.textContent = race.cameraMode === "chase" ? "Chase camera." : "North-up camera.";
  }
  if (input.consumePressed("Escape")) {
    screen = "menu";
    race = null;
    return;
  }
  if (input.consumePressed("KeyR") && race.phase === "racing") resetToTrack(race.player, race.track);
  if (race.phase === "finished" && input.consumePressed("Enter")) newRace();
}

function frame(timestamp) {
  requestAnimationFrame(frame);
  if (lastTimestamp == null) lastTimestamp = timestamp;
  let delta = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;
  if (delta > 0.25) delta = 0.25;

  if (screen === "menu") {
    handleMenuInput();
    drawTitleScreen(ctx, menu, menuTracks, input.state);
    input.endFrame();
    return;
  }

  handleRaceInput();
  if (!race) return;
  if (!paused) {
    accumulator += delta;
    const driving = input.poll();
    let guard = 0;
    while (accumulator >= STEP && guard < 8) {
      const events = stepRace(race, driving);
      for (const event of events) audio.event(event);
      accumulator -= STEP;
      guard++;
    }
    if (guard >= 8) accumulator = 0;
    audio.update(race.player, race);
    if (race.phase === "racing" && Math.floor(race.time * 2) !== Math.floor((race.time - delta) * 2)) announceRace();
  }
  const cam = cameraFor(race, race.player);
  renderWorld(ctx, race, cam);
  drawHud(ctx, race);
  if (paused) drawPause(ctx);
  input.endFrame();
}

// Screenshot staging: ?shot=cover|menu|start|finish&seed=N renders one frozen,
// deterministic frame of the real game and flags readiness for the capture tool.
const params = new URLSearchParams(location.search);
if (params.has("shot")) {
  const name = params.get("shot");
  const seed = Number(params.get("seed") ?? 7) || 7;
  if (name === "menu") {
    drawTitleScreen(ctx, menu, menuTracks, input.state);
  } else {
    const staged = stageShot(name, seed, TRACKS[0], CARS[0].id);
    renderWorld(ctx, staged.race, staged.cam);
    drawHud(ctx, staged.race);
  }
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
