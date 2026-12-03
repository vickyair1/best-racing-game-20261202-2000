[![best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/vickyair1/best-racing-game-20261202-2000/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/vickyair1/best-racing-game-20261202-2000/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

# SLIPSTREAM SERPENT — Grand Circuit

A complete, original top-down circuit racer that runs offline in desktop Chrome from its own files. An entry for [make.fun's "Make the best racing game" bounty](https://make.fun/c/best-racing-game-20261202-2000).

Six cars on the grid, three circuits with shapes you can recognise from one screenshot, and a race that is won in the braking zones: drift the hairpin to charge your boost, take the chevron pads if you dare, and keep it clean — a scrape on the barrier costs speed and your clean-lap bonus. A close chase camera rides behind your car and swings with it through the bends, so speed is something you see; press C for the classic north-up view.

## What is in the game

- **Three circuits that play differently**: Serpent Coast (a hairpin and a chicane under daylight), Cinder Bowl (a tight dusk-desert bowl where grip beats top speed), Neon Harbor (fast night sweepers around the harbour). Each has its own racing line, boost pads and mood.
- **Three cars with distinct silhouettes and handling**: the balanced KEPLER GT coupe, the featherweight WASP RX hatch that brakes late and turns hard, and the LANCE X open-wheeler — fastest of all and happy to bite back.
- **A field that stays close**: five named rivals (MIRA, KODA, JUNO, PIKE, SOLA) drive the racing line, brake from the same corner-speed law your car obeys, swing wide to overtake, make seeded mistakes, and rubber-band gently so the pack is still fighting on the final lap.
- **Drift-to-boost economy**: hold Space to slide — the slide charges the tank, releasing it fires a burst. Clean laps bank boost, chevron pads on the asphalt pay out to whoever takes the risky line, Shift spends it all on the straight.
- **A complete race loop**: grid start under three red lights, lap counter with last/best lap times, live position and gap, FINAL LAP banner, chequered finish under a named gantry, confetti, and a full results board. Wrong-way warning and an R-key reset keep a spin from ending your race.
- **Feel you can see**: a rotating chase camera that keeps your car large in frame (C toggles the north-up view), speed-sensitive zoom, tyre smoke and persistent skid marks, barrier sparks, boost flames, speed streaks at the top end, a minimap with the whole field, and synthesised engine/skid/countdown audio (WebAudio, no audio files; M mutes).
- **Deterministic screenshot scenes**: open with `?shot=cover|menu|start|finish&seed=7` to replay a fixed scene frame for frame.

## Play it

Serve `game/` with any static server and open `index.html` — no install, no network. With Node: `node serve.ts`, then http://localhost:8080.

Controls: WASD or arrows drive (or hold the mouse on the road to steer), Space handbrake/drift, Shift boost, C camera (chase / north-up), R reset to track, P pause, M mute. Menus take mouse clicks or arrow keys + Enter; L changes the lap count.

## Files

- `main.ts` — the handover program; `vendor/makefun-game.ts` is the kit's file, unchanged.
- `game/` — the playable game as static files: `index.html`, `src/config.js` (cars, rivals, tuning), `src/tracks-data.js` (the three circuit shapes), `src/track.js` (centreline spline, curvature, racing line), `src/car.js` (arcade physics: grip, drift, boost, laps), `src/ai.js` (rival drivers), `src/race.js` (grid, countdown, positions, results), `src/render.js` (world drawing), `src/hud.js` (timing tower, speedometer, minimap, menus), `src/input.js` (keyboard and mouse), `src/audio.js` (WebAudio synth), `src/shots.js` (deterministic screenshot staging), `src/main.js` (loop and screens).
- `screenshots/` — four real renders of the game: the cover drift duel out of the final S-bend toward the gantry, the circuit/car select, the grid under the lights, and the P1 finish.
- `shots.json` — the screenshot scenes and their URLs.

MIT licensed. Built for the make.fun best-racing-game bounty; the bounty page is https://make.fun/c/best-racing-game-20261202-2000.
