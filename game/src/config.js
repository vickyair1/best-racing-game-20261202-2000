// config.js — the game's catalog: three cars that drive differently, three circuits with
// their own shapes and moods, the rival roster, and the tuning constants the physics and
// the AI share. Everything here is data; the systems that use it live in their own files.

export const GAME_TITLE = "APEX SERPENT";
export const GAME_SUBTITLE = "GRAND CIRCUIT";

// Fixed simulation step: the race advances in whole 1/60 s ticks, so physics, lap timing
// and the screenshot staging are identical on every machine and every run.
export const STEP = 1 / 60;
export const VIEW_W = 1280;
export const VIEW_H = 720;

// World units are metres-ish. A car's top speed in units/second times KMH_SCALE is the
// number on the speedometer, so the readout matches what the eye sees on screen.
export const KMH_SCALE = 0.55;
export const ROAD_HALF_WIDTH = 47; // asphalt half-width; kerbs sit just outside it
export const RUNOFF = 86; // grass/gravel runoff before the barrier wall
export const CAR_LENGTH = 36;
export const CAR_WIDTH = 17;

// Three cars, three silhouettes, three ways to win: the coupe is balanced, the hatch is
// quick and grippy but runs out of top end, the open-wheeler is fastest and twitchiest.
export const CARS = [
  {
    id: "kepler",
    name: "KEPLER GT",
    tagline: "Balanced coupe — honest everywhere",
    body: "coupe",
    topSpeed: 424,
    accel: 212,
    brake: 334,
    grip: 8.6,
    driftGrip: 2.1,
    turnRate: 2.6,
    color: "#e83a30",
    accent: "#ffd23f",
    stats: { speed: 0.72, accel: 0.66, grip: 0.7 },
  },
  {
    id: "wasp",
    name: "WASP RX",
    tagline: "Featherweight hatch — brakes late, turns hard",
    body: "hatch",
    topSpeed: 376,
    accel: 224,
    brake: 366,
    grip: 9.6,
    driftGrip: 2.6,
    turnRate: 2.95,
    color: "#ffb400",
    accent: "#20242e",
    stats: { speed: 0.55, accel: 0.88, grip: 0.94 },
  },
  {
    id: "lance",
    name: "LANCE X",
    tagline: "Open-wheel arrow — fastest, bites back",
    body: "formula",
    topSpeed: 472,
    accel: 232,
    brake: 358,
    grip: 7.9,
    driftGrip: 1.9,
    turnRate: 2.85,
    color: "#2f9df4",
    accent: "#f4f7fb",
    stats: { speed: 0.97, accel: 0.78, grip: 0.52 },
  },
];

// The five rivals. skill scales their cornering courage; aggression is how hard they
// fight for a line; each has a car colour and a silhouette so the field reads at a glance.
export const RIVALS = [
  { name: "MIRA", color: "#9b5de5", accent: "#f1fa8c", body: "coupe", skill: 0.985, aggression: 0.7 },
  { name: "KODA", color: "#00c2a8", accent: "#ffffff", body: "hatch", skill: 0.965, aggression: 0.55 },
  { name: "JUNO", color: "#f15bb5", accent: "#20242e", body: "formula", skill: 0.975, aggression: 0.85 },
  { name: "PIKE", color: "#8ac926", accent: "#20242e", body: "coupe", skill: 0.945, aggression: 0.45 },
  { name: "SOLA", color: "#ff7b54", accent: "#ffffff", body: "hatch", skill: 0.955, aggression: 0.62 },
];

export const PLAYER_NAME = "YOU";
export const DEFAULT_LAPS = 3;
export const LAP_CHOICES = [3, 5];

// Boost economy: drifting and clean laps fill the tank; holding Shift spends it for a
// strong shove. Boost pads on the asphalt give a free burst to whoever takes the risk.
export const BOOST_MAX = 100;
export const BOOST_DRIFT_RATE = 26; // tank points per second of held drift
export const BOOST_CLEAN_LAP = 34; // bonus for a lap with no wall contact
export const BOOST_PAD_GAIN = 46;
export const BOOST_DRAIN = 42; // tank points per second while boosting
export const BOOST_FORCE = 265; // extra acceleration while boosting
