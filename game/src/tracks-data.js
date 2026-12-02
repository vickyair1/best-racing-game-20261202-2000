// tracks-data.js — the three circuits as closed loops of control points. track.js turns
// each loop into a smooth centreline; the shape is the track's identity, so each one is
// drawn to be recognised from a single screenshot: a hairpin and a chicane on the coast,
// a tight bowl in the desert, a harbour loop under neon at night.

export const TRACKS = [
  {
    id: "serpent-coast",
    name: "SERPENT COAST",
    mood: "Daylight · hairpin + chicane",
    // Start/finish sits on the long bottom straight; the lap runs counter-clockwise:
    // fast kink, left-right chicane, top sweepers, then the tight hairpin on the left.
    points: [
      [360, 925], [820, 945], [1240, 920], [1445, 765], [1375, 565], [1515, 385],
      [1305, 225], [955, 300], [700, 185], [425, 260], [245, 435], [335, 645], [225, 805],
    ],
    startIndex: 1,
    boostPads: [0.16, 0.52, 0.86],
    theme: {
      ground: "#3f9142", groundAlt: "#37803b", road: "#3a3f47", roadEdge: "#e8ecf1",
      kerbA: "#d93b30", kerbB: "#f4f6f8", decor: "#2c6e31", decorAlt: "#57ab5c",
      sky: "#9fd8f0", banner: "#14406b",
    },
  },
  {
    id: "cinder-bowl",
    name: "CINDER BOWL",
    mood: "Dusk desert · tight and technical",
    // A compact bowl: two slow complexes linked by short straights, where braking early
    // and a grippy car beat raw top speed.
    points: [
      [400, 855], [905, 885], [1300, 805], [1425, 565], [1205, 425], [1285, 245],
      [1005, 180], [765, 335], [525, 240], [335, 385], [435, 605], [305, 765],
    ],
    startIndex: 1,
    boostPads: [0.3, 0.68],
    theme: {
      ground: "#c98d4b", groundAlt: "#bb7f3e", road: "#4a423c", roadEdge: "#f2e3c8",
      kerbA: "#b34724", kerbB: "#f7ead2", decor: "#8a5a2b", decorAlt: "#e0aa63",
      sky: "#f7b267", banner: "#5b2a12",
    },
  },
  {
    id: "neon-harbor",
    name: "NEON HARBOR",
    mood: "Night · fast harbour sweepers",
    // Long fast arcs around the harbour, one tightening left that punishes greed, and a
    // final kink onto the start straight.
    points: [
      [355, 885], [855, 905], [1355, 855], [1505, 625], [1325, 475], [1455, 300],
      [1155, 200], [855, 305], [605, 195], [365, 305], [265, 525], [425, 705],
    ],
    startIndex: 1,
    boostPads: [0.12, 0.47, 0.8],
    theme: {
      ground: "#131c2e", groundAlt: "#0f1626", road: "#232a38", roadEdge: "#7df9ff",
      kerbA: "#ff2e88", kerbB: "#e8f6ff", decor: "#1d2c47", decorAlt: "#2c4a7c",
      sky: "#0a0f1e", banner: "#123a5e",
    },
  },
];
