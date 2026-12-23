'use strict';

// Game version, shown on the title screen. major.minor.build:
//   major – breaking: something players had no longer carries over
//           (e.g. a RECORDS_VERSION bump that hides the old records)
//   minor – new features
//   build – fixes and balance tweaks
// Bump it with every deploy, tag the commit vX.Y.Z and add a CHANGELOG.md entry.
const VERSION = '2.11.0';

// ---------------------------------------------------------------------------
// World / projection constants
// ---------------------------------------------------------------------------
const SCREEN_W = 480;
const SCREEN_H = 300;
const SEG_LEN = 200;          // world units per road segment
const ROAD_W = 1600;          // half-width of the road (x = ±1 are the edges)
const LANES = 3;
const RUMBLE_LEN = 3;         // segments per rumble-strip colour block
const CAM_HEIGHT = 1000;
const CAM_DEPTH = 1 / Math.tan((100 / 2) * Math.PI / 180); // 100° FOV
const DRAW_DIST = 260;        // segments drawn ahead of the camera
const KMH = 40;               // world units per second, per km/h
const CURVE_MAX = 6;

// ---------------------------------------------------------------------------
// Championship rules
// ---------------------------------------------------------------------------
const FIELD_SIZE = 20;
const QUALIFY_POS = 10;
const LAPS = 3;
const POINTS = [15, 12, 10, 8, 6, 5, 4, 3, 2, 1];
// Bump together with RECORDS_VERSION in api/lib.php when a physics or timing
// change makes the online records unfair to compare with new times.
const RECORDS_VERSION = 2;

// ---------------------------------------------------------------------------
// Road surfaces. "wet" decides which acceleration rating a car uses.
// ---------------------------------------------------------------------------
const SURFACES = {
  dry:  { id: 'dry',  name: 'DRY',  grip: 1.00, brake: 1.00, wet: false, pace: 1.00 },
  rain: { id: 'rain', name: 'RAIN', grip: 0.80, brake: 0.78, wet: true,  pace: 0.92 },
  snow: { id: 'snow', name: 'SNOW', grip: 0.64, brake: 0.58, wet: true,  pace: 0.84 },
};

// ---------------------------------------------------------------------------
// Cars. Ratings are 1..5 and are the only thing that differs in handling;
// see physics.js for how each rating maps onto the simulation.
//   speed     – top speed
//   corner    – how little speed is scrubbed (and how little the car drifts)
//               while it is not driving straight, on dry tarmac
//   cornerWet – the same on rain / snow (optional; defaults to corner)
//   accelDry  – acceleration on dry tarmac
//   accelWet  – acceleration on rain / snow
// Since 2.5.0 four cars are won: `unlock` n opens with the player's nth
// championship win (Unlocks in records.js), and `champ: false` keeps a car
// out of the championship (the Scoupe and the 106: single races and two
// players only; the computer drivers take them in single races only).
// ---------------------------------------------------------------------------
const CARS = [
  {
    id: 'lotus',
    maker: 'LOTUS',
    model: 'ESPRIT TURBO SE',
    short: 'ESPRIT',
    year: 1990,
    spec: '2.2 L TURBO I4 · 264 HP · RWD',
    stats: { speed: 4, corner: 3.5, accelDry: 4, accelWet: 3 },
    paint: '#c8102e',
    altPaint: '#1f4fbf',
    aiPaints: ['#c8102e', '#f2f2ee', '#1d1d22', '#1f4fbf', '#d8b21a'],
    ratios: [0.27, 0.45, 0.63, 0.81, 1.0],
    redline: 6800,
    worldW: 760,
    engine: { low: 46, high: 205, sub: 0.35, turbo: 0.035, rough: 0.15 },
  },
  {
    id: 'evo',
    maker: 'MITSUBISHI',
    model: 'LANCER EVOLUTION I',
    short: 'LANCER EVO',
    year: 1992,
    spec: '2.0 L TURBO I4 · 250 HP · 4WD',
    stats: { speed: 2, corner: 5, accelDry: 4, accelWet: 5 },
    paint: '#f0f0ea',
    altPaint: '#e2b912',
    aiPaints: ['#f0f0ea', '#e2b912', '#a8adb4', '#b3121f', '#1d1d22'],
    ratios: [0.25, 0.42, 0.60, 0.80, 1.0],
    redline: 7500,
    worldW: 700,
    engine: { low: 56, high: 245, sub: 0.25, turbo: 0.05, rough: 0.2 },
  },
  {
    id: 'viper',
    maker: 'DODGE',
    model: 'VIPER RT/10',
    short: 'VIPER',
    year: 1992,
    spec: '8.0 L V10 · 400 HP · RWD',
    // Better grip in the wet than in the dry, so a snow or rain stage isn't
    // lost in the first bends (it never qualified there with cornerWet 2).
    stats: { speed: 5, corner: 2, cornerWet: 3.5, accelDry: 5, accelWet: 1 },
    paint: '#14704a',
    altPaint: '#c41020',
    aiPaints: ['#14704a', '#c41020', '#1d1d22', '#e2b912', '#2a4fd0'],
    ratios: [0.22, 0.36, 0.50, 0.65, 0.82, 1.0],
    redline: 6000,
    worldW: 790,
    engine: { low: 30, high: 150, sub: 0.7, turbo: 0, rough: 0.45 },
  },
  {
    id: 'alpine',
    maker: 'RENAULT ALPINE',
    model: 'A610 TURBO',
    short: 'A610',
    year: 1991,
    spec: '3.0 L TURBO V6 · 250 HP · RWD',
    // Rear-engined: a touch more traction in the wet, a touch less grip.
    stats: { speed: 4, corner: 3.5, cornerWet: 3, accelDry: 4, accelWet: 3.5 },
    paint: '#1d4fa8',
    altPaint: '#c81a1a',
    aiPaints: ['#1d4fa8', '#c81a1a', '#f2f2ee', '#1d1d22', '#9aa0a8'],
    ratios: [0.26, 0.44, 0.62, 0.81, 1.0],
    redline: 6000,
    worldW: 750,
    engine: { low: 44, high: 200, sub: 0.35, turbo: 0.04, rough: 0.2 },
    unlock: 1,
  },
  {
    id: 'zx',
    maker: 'NISSAN',
    model: '300ZX TWIN TURBO',
    short: '300ZX',
    year: 1992,
    spec: '3.0 L TWIN-TURBO V6 · 280 HP · RWD',
    stats: { speed: 4, corner: 3, accelDry: 4.5, accelWet: 3.5 },
    paint: '#b4b9c2',
    altPaint: '#c4161c',
    aiPaints: ['#b4b9c2', '#c4161c', '#1d1d22', '#f2f2ee', '#2a3a6a'],
    ratios: [0.25, 0.43, 0.61, 0.80, 1.0],
    redline: 7000,
    worldW: 790,
    engine: { low: 48, high: 220, sub: 0.3, turbo: 0.06, rough: 0.18 },
    unlock: 2,
  },
  {
    id: 'porsche',
    maker: 'PORSCHE',
    model: '968 TURBO S',
    short: '968',
    year: 1992,
    spec: '3.0 L TURBO I4 · 305 HP · RWD',
    stats: { speed: 3.5, corner: 4, accelDry: 4, accelWet: 3 },
    paint: '#f0c419',
    altPaint: '#1b2236',
    aiPaints: ['#f0c419', '#1b2236', '#c4161c', '#f2f2ee', '#a8adb4'],
    ratios: [0.24, 0.39, 0.53, 0.67, 0.83, 1.0],
    redline: 6500,
    worldW: 740,
    engine: { low: 40, high: 185, sub: 0.45, turbo: 0.04, rough: 0.32 },
    unlock: 3,
  },
  {
    id: 'ferrari',
    maker: 'FERRARI',
    model: '348 TB',
    short: '348',
    year: 1992,
    spec: '3.4 L V8 · 300 HP · RWD',
    stats: { speed: 4.5, corner: 3.5, accelDry: 3.5, accelWet: 2.5 },
    paint: '#d0181c',
    altPaint: '#e8c21a',
    aiPaints: ['#d0181c', '#e8c21a', '#1d1d22', '#a8adb4', '#20408a'],
    ratios: [0.26, 0.43, 0.60, 0.79, 1.0],
    redline: 7500,
    worldW: 770,
    engine: { low: 52, high: 245, sub: 0.28, turbo: 0, rough: 0.22 },
    unlock: 4,
  },
  {
    id: 'scoupe',
    maker: 'HYUNDAI',
    model: 'SCOUPE TURBO',
    short: 'SCOUPE',
    year: 1993,          // the Turbo came with the facelift
    spec: '1.5 L TURBO I4 · 115 HP · FWD',
    // The slowest car there is, but light on its feet in the wet. Its dry
    // acceleration is 2½ (still the lowest), or Autumn's first checkpoint is
    // out of reach (0.1 s to spare at 85% autopilot with 1; 5 s with 2½).
    stats: { speed: 1, corner: 3.5, cornerWet: 4, accelDry: 2.5, accelWet: 1 },
    paint: '#2450a8',
    altPaint: '#c8181c',
    aiPaints: ['#2450a8', '#c8181c'],
    ratios: [0.28, 0.47, 0.66, 0.84, 1.0],
    redline: 6300,
    worldW: 660,
    engine: { low: 60, high: 265, sub: 0.2, turbo: 0.03, rough: 0.25 },
    champ: false,
  },
  {
    id: 'p106',
    maker: 'PEUGEOT',
    model: '106 RALLYE',
    short: '106',
    year: 1993,
    spec: '1.3 L I4 · 101 HP · FWD',
    // A touch slower than the Scoupe (219 km/h to its 226), but the best
    // handling there is after the Evo, wet or dry (since 2.7.0).
    stats: { speed: 0.5, corner: 4.5, cornerWet: 4.5, accelDry: 2.5, accelWet: 1.5 },
    paint: '#f2f2ee',
    altPaint: '#c8141e',
    aiPaints: ['#f2f2ee', '#c8141e', '#1d1d22'],
    ratios: [0.27, 0.46, 0.65, 0.83, 1.0],
    redline: 7200,
    worldW: 640,
    engine: { low: 56, high: 240, sub: 0.2, turbo: 0, rough: 0.14 },
    champ: false,
  },
];
const CAR_BY_ID = Object.fromEntries(CARS.map(c => [c.id, c]));

// ---------------------------------------------------------------------------
// Seasons / stages, raced in this order.
//   fog    – distance haze (0 = none)
//   mist   – patchy fog banks along the lap (track.js, render.js)
//   night  – dark, lit by headlights; `colors` are the daylight (and headlight)
//            colours, `colors.night` the dark sky and hills, `ink` the darkness
//   dawn   – night on lap 1, getting light through lap 2, daylight on lap 3
//   sight  – poor visibility: computer drivers aim this much slower, and the
//            time allowance is built around the same reduced pace
//   sunny  – a high sun and few clouds
// ---------------------------------------------------------------------------
const SEASONS = [
  {
    id: 'autumn',
    name: 'AUTUMN',
    blurb: 'FOREST ROADS · MORNING MIST',
    surface: 'dry',
    seed: 1990,
    lapSegments: 2100,
    curvy: 0.55, hilly: 0.65, straights: 0.3,
    fog: 0.6,
    mist: true,
    sight: 0.95,
    weather: 'leaves',
    colors: {
      skyTop: '#8a9cb4', skyBottom: '#efe2d0', fog: '#e2dbcf',
      grass: ['#a5802c', '#977526'], road: ['#6e6966', '#67625f'],
      rumble: ['#ececec', '#c8102e'], lane: '#e6e1d2',
      far: '#7f7b9b', farCap: null, near: '#8a5b2c', nearTop: '#b5652b',
      sun: '#fff1c8',
    },
    scenery: [['oak_orange', 4], ['oak_red', 3], ['birch', 2], ['bush_autumn', 3], ['haybale', 1]],
  },
  {
    id: 'winter',
    name: 'WINTER',
    blurb: 'MOUNTAIN PASS · SNOW',
    surface: 'snow',
    seed: 1992,
    lapSegments: 1900,
    curvy: 0.8, hilly: 0.55, straights: 0.2,
    fog: 3.2,
    weather: 'snow',
    colors: {
      skyTop: '#8ea3b8', skyBottom: '#e3ebf2', fog: '#dce4ec',
      grass: ['#f2f5f8', '#e1e8ef'], road: ['#9aa0a8', '#939aa2'],
      rumble: ['#f4f4f4', '#2a5bc8'], lane: '#d6dce2',
      far: '#7d8ea3', farCap: '#f4f8fb', near: '#5d7488', nearTop: '#e8eef3',
      sun: null,
    },
    scenery: [['pine_snow', 6], ['pine_small', 3], ['bare_tree', 2], ['rock_snow', 2], ['snowman', 0.4]],
  },
  {
    id: 'spring',
    name: 'SPRING',
    blurb: 'COUNTRY LANES · RAIN',
    surface: 'rain',
    seed: 1993,
    lapSegments: 2100,
    curvy: 0.6, hilly: 0.7, straights: 0.3,
    fog: 2.4,
    weather: 'rain',
    colors: {
      skyTop: '#5d6772', skyBottom: '#a4adb5', fog: '#97a1a9',
      grass: ['#4f9a3a', '#468b33'], road: ['#4b4f55', '#464a4f'],
      rumble: ['#dcdcdc', '#b02020'], lane: '#c9ccd0',
      far: '#6d7a83', farCap: null, near: '#3f6e3a', nearTop: '#55894a',
      sun: null,
    },
    scenery: [['blossom', 4], ['tree_green', 4], ['bush_green', 3], ['tulips', 2], ['cottage', 0.5]],
  },
  {
    id: 'summer',
    name: 'SUMMER',
    blurb: 'COASTAL HIGHWAY · NIGHT TO DAY',
    surface: 'dry',
    seed: 1994,
    lapSegments: 2400,
    curvy: 0.35, hilly: 0.45, straights: 0.55,
    fog: 0,
    sunny: true,
    night: true,
    dawn: true,
    sight: 0.95,
    weather: 'clear',
    colors: {
      skyTop: '#1e66d0', skyBottom: '#bfe2ff', fog: '#cde6fb',
      grass: ['#86b83c', '#7aab35'], road: ['#7b7b7b', '#747474'],
      rumble: ['#ffffff', '#d81010'], lane: '#f0f0f0',
      far: '#8fa7c6', farCap: null, near: '#6f9a3c', nearTop: '#8bb44a',
      sun: '#fffbe0',
      night: {
        skyTop: '#02040d', skyBottom: '#141c36', ink: '#03050b',
        far: '#141b30', near: '#0a120d', nearTop: '#111c15', moon: '#e6ebf5',
      },
      dawn: { skyTop: '#3d4f86', skyBottom: '#f2a46e', sun: '#ffd28a' },
    },
    scenery: [['tree_summer', 3], ['cypress', 3], ['sunflowers', 3], ['haybale', 1], ['rock', 1]],
  },
];

// ---------------------------------------------------------------------------
// Tracks outside the championship (since 2.11.0): single races and two
// players only. The same fields as a season, and:
//   layout  – the course by hand instead of from the generator's knobs: pieces
//             [enter, hold, leave, curve, height, zone] (Track.addRoad; zone:
//             'forest', 'meadow' or 'sand', see Track.decorateCircuit). The
//             start straight and the run back to the start height are added.
//   forest  – a spruce forest on the near hills
//   kerbs   – 'bends': kerbs in the bends only, a white line elsewhere
//   chalk   – words fans have chalked on the road (letters in CHALK_FONT)
// ---------------------------------------------------------------------------
const EXTRA_TRACKS = [
  {
    // After the Nürburgring's Südschleife: the hairpin behind the start, the
    // long back straight, downhill sweepers to Müllenbach, and the climb home.
    id: 'ring',
    name: 'THE RING',
    blurb: 'FOREST CIRCUIT · SUNNY DAY',
    surface: 'dry',
    seed: 1927,
    fog: 0,
    sunny: true,
    forest: true,
    kerbs: 'bends',
    weather: 'clear',
    layout: [
      [30, 50, 30, 0, 6, 'forest'],
      [30, 75, 30, -6, 4, 'sand'],       // Nordkehre
      [40, 195, 40, 0, -14, 'forest'],   // Gegengerade
      [18, 38, 18, 5, -6, 'sand'],       // Scharfer Kopf
      [16, 42, 16, -6, -8, 'forest'],
      [20, 30, 20, 0, -12, 'meadow'],
      [25, 60, 25, -2, -10, 'meadow'],   // Rassrück
      [20, 45, 20, 3, 8, 'forest'],
      [15, 16, 15, 0, 9, 'forest'],      // over a crest
      [15, 16, 15, 0, -11, 'forest'],
      [18, 40, 18, -3, -10, 'meadow'],
      [20, 70, 25, 0, -8, 'forest'],
      [22, 62, 22, -6, 4, 'sand'],       // Müllenbach
      [18, 34, 18, 3, 14, 'forest'],     // Bocksberg, uphill
      [16, 32, 16, -4, 12, 'forest'],
      [14, 28, 14, 4, -6, 'forest'],
      [25, 90, 25, 0, 10, 'meadow'],     // Seifgen
      [16, 30, 16, -3, -10, 'meadow'],
      [16, 30, 16, 3, 8, 'forest'],
      [11, 10, 11, 0, 8, 'forest'],      // crests
      [11, 10, 11, 0, -8, 'forest'],
      [11, 10, 11, 0, 8, 'forest'],
      [18, 48, 18, -5, 6, 'sand'],       // Aschenschlag
      [20, 40, 20, 2, 6, 'forest'],
      [16, 28, 16, -3, 4, 'meadow'],
      [14, 34, 14, 4, 6, 'forest'],      // Bränkekopf
      [14, 34, 14, -4, 6, 'forest'],
      [14, 28, 14, 3, -4, 'meadow'],
      [14, 38, 14, -5, 4, 'forest'],
      [20, 40, 20, 2, 4, 'forest'],
    ],
    chalk: ['ISO 3200', 'GO GO', 'EVO', 'TURBO', 'LOTUS', 'RING', 'V10', '106', 'VIPER', 'GRIP'],
    colors: {
      skyTop: '#2f7bd8', skyBottom: '#cfe8fb', fog: '#cfe2ee',
      grass: ['#5f9a34', '#568e2f'], road: ['#565a62', '#51555d'],
      rumble: ['#f2f2f2', '#d0161c'], lane: '#5f636b',
      far: '#6f8fa0', farCap: null, near: '#17301f', nearTop: '#24482d', leaf: ['#4c7a2a', '#6f9c38'],
      sun: '#fffbe0', sand: ['#c2a47c', '#b89a72'], line: '#e8e8e8',
    },
    scenery: [['tree_light', 4], ['tree_green', 3], ['tree_summer', 2], ['bush_green', 2]],
  },
];
// Every track there is, the championship's four first.
const ALL_TRACKS = [...SEASONS, ...EXTRA_TRACKS];

// Each car's pace on each track: a whole race alone, on autopilot at
// 85% (seconds). A single race's field is matched to the player's car by it
// (matchField in race.js). Re-measure with measurePace() in the page console
// after a physics change, a new car or a new track, and paste the table here.
const PACE = {
  autumn: { lotus: 147.8, evo: 158.7, viper: 146.5, alpine: 147.7, zx: 148.8, porsche: 148.9, ferrari: 146.2, scoupe: 175.0, p106: 175.6 },
  winter: { lotus: 139.6, evo: 141.0, viper: 143.7, alpine: 141.8, zx: 141.8, porsche: 138.8, ferrari: 139.0, scoupe: 161.2, p106: 160.0 },
  spring: { lotus: 149.5, evo: 154.8, viper: 152.7, alpine: 151.3, zx: 151.4, porsche: 149.5, ferrari: 148.4, scoupe: 174.2, p106: 174.3 },
  summer: { lotus: 166.2, evo: 180.5, viper: 162.4, alpine: 166.2, zx: 167.0, porsche: 168.5, ferrari: 163.7, scoupe: 197.2, p106: 199.7 },
  ring: { lotus: 195.3, evo: 200.6, viper: 197.8, alpine: 195.7, zx: 198.3, porsche: 194.3, ferrari: 194.9, scoupe: 231.8, p106: 226.8 },
};

// Nineteen computer drivers. Car model and skill are fixed for a championship.
const AI_DRIVERS = [
  'N. HAWKES', 'A. MORETTI', 'K. TANAKA', 'S. LINDQVIST', 'P. DUVAL',
  'M. KOVAC', 'J. REYES', 'T. BRANDT', 'L. ESPOSITO', 'E. VIRTANEN',
  'C. BLAKE', 'D. NOVAK', 'F. ALMEIDA', 'G. HARTMANN', 'I. SATO',
  'O. JANSSEN', 'V. PETROV', 'Y. MARCHAND', 'B. OKAFOR',
];
