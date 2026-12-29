import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

/* ------------------------------------------------------------------ */
/*  CRIMP QUEST — pixel-RPG training tracker                           */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "crimpquest:v1";

const C = {
  bg: "#141029",
  bgDeep: "#0C0A1C",
  panel: "#1F1A3D",
  panelHi: "#2A2352",
  bone: "#EDE6D6",
  boneDim: "#8A83A6",
  magenta: "#FF3D7F",
  cyan: "#3DE0E0",
  gold: "#FFC53D",
  red: "#E5484D",
  green: "#5CE08A",
  violet: "#A98BFF",
};

/* ---------------------------- SCALES ------------------------------ */
/* Each scale carries a `source` so invented tiers never masquerade
   as real data. */

const vGrades = (top) => Array.from({ length: top + 1 }, (_, v) => ({ min: v, name: `V${v}` }));
const vField = (label, top) => ({ id: "grade", label, options: Array.from({ length: top + 1 }, (_, v) => [v, `V${v}`]) });
const gradesTo = (m) => `${m} grade${m === 1 ? "" : "s"}`;
/* Tests where you pick the grade: a point per climb for V0, two for V1 and so
   on, so the same climbs a grade harder are worth more. */
const gradePoints = (grade, climbs) => (grade + 1) * climbs;

const SCALES = {
  send: {
    key: "send",
    name: "HARDEST SEND",
    sub: "the hardest boulder you've topped, in any number of tries",
    how: "Fills itself in when you mark a climb as sent in a gym session.",
    unit: "V",
    metricLabel: "GRADE",
    color: C.magenta,
    source: "REAL GRADES, from your gym. Gyms grade differently, so compare yourself with yourself.",
    sourceTone: "derived",
    metric: (v) => v.grade,
    fmt: (m) => `V${m}`,
    isGrade: true,
    gap: gradesTo,
    tiers: vGrades(17),
    fields: [vField("GRADE", 17)],
  },

  flash: {
    key: "flash",
    name: "BEST FLASH",
    sub: "the hardest boulder you've topped on your first try",
    how: "Fills itself in when you mark a climb as a flash in a gym session. When this gets close to your hardest send, you read well and need strength. When it's far behind, work on reading.",
    unit: "V",
    metricLabel: "GRADE",
    color: C.gold,
    source: "REAL GRADES, from your gym. Gyms grade differently, so compare yourself with yourself.",
    sourceTone: "derived",
    metric: (v) => v.grade,
    fmt: (m) => `V${m}`,
    isGrade: true,
    gap: gradesTo,
    tiers: vGrades(15),
    fields: [vField("GRADE", 15)],
  },

  powerHour: {
    key: "powerHour",
    name: "POWER HOUR",
    sub: "your 10 best sends in 60 minutes, grades added up",
    how: "Warm up, then start the clock. Repeats of the same climb don't count. Ten V3s make 30 points. In a gym session it fills itself in once you've sent 10 climbs within an hour.",
    unit: "points",
    metricLabel: "POINTS",
    color: C.green,
    source: "YOUR OWN SCALE: the rank is simply the average grade of the ten climbs.",
    sourceTone: "invented",
    metric: (v) => v.points,
    fmt: (m) => `${m}`,
    gap: (m) => `${m} points`,
    tiers: [{ min: 0, name: "WARMING UP" }, ...Array.from({ length: 12 }, (_, i) => ({ min: (i + 1) * 10, name: `V${i + 1} AVERAGE` }))],
    fields: [{ id: "points", label: "GRADES OF YOUR 10 BEST SENDS, ADDED UP", max: 170 }],
  },

  fourByFour: {
    key: "fourByFour",
    name: "4×4",
    sub: "4 climbs in a row, 4 rounds, 4 minutes between rounds",
    how: "Pick 4 climbs about two grades under your best flash. Climb all 4 without resting, rest 4 minutes, and do that 4 times. Count the tops, out of 16. A top is worth 1 point on V0, 2 on V1, 3 on V2 and so on.",
    unit: "points",
    metricLabel: "POINTS",
    color: C.cyan,
    source: "YOUR OWN SCALE: the 4×4 is a classic power endurance workout. The rank is the grade where 16 out of 16 gives your points.",
    sourceTone: "invented",
    metric: (v) => gradePoints(v.grade, v.tops),
    fmt: (m) => `${m}`,
    gap: (m) => `${m} points`,
    tiers: [{ min: 0, name: "NOT YET V0" }, ...Array.from({ length: 11 }, (_, v) => ({ min: gradePoints(v, 16), name: `ALL 16 ON V${v}` }))],
    fields: [vField("GRADE OF THE CLIMBS", 12), { id: "tops", label: "TOPS, OUT OF 16", max: 16 }],
  },

  dyno: {
    key: "dyno",
    name: "LONGEST DYNO",
    sub: "both hands on one hold, jump, stick the next one",
    how: "Start from a big hold and jump to another big hold straight above it. It counts once you've stopped the swing. Measure from hold to hold. On most boards the bolt holes are 20 cm apart. Warm up first, and check that the landing is clear.",
    unit: "cm",
    metricLabel: "DISTANCE",
    color: C.violet,
    source: "YOUR OWN SCALE, made up for fun. Tall climbers get a head start.",
    sourceTone: "invented",
    metric: (v) => v.cm,
    fmt: (m) => `${m} cm`,
    tiers: [
      { min: 0, name: "GROUNDED" },
      { min: 70, name: "BUNNY" },
      { min: 90, name: "FROG" },
      { min: 110, name: "CAT" },
      { min: 130, name: "KANGAROO" },
      { min: 150, name: "MONKEY" },
      { min: 170, name: "FLYING SQUIRREL" },
      { min: 190, name: "SNOW LEOPARD" },
      { min: 215, name: "ASTRONAUT" },
      { min: 240, name: "ROCKET" },
    ],
    fields: [{ id: "cm", label: "HOLD TO HOLD (CM)", max: 320 }],
  },

  cleanFeet: {
    key: "cleanFeet",
    name: "CLEAN FEET",
    sub: "10 climbs, and every foot stays where you first put it",
    how: "Pick 10 climbs about two grades under your best flash. A climb is clean when no foot slips, scrapes or moves after you've placed it. Film yourself or ask a friend to judge. A clean climb is worth 1 point on V0, 2 on V1, 3 on V2 and so on.",
    unit: "points",
    metricLabel: "POINTS",
    color: C.gold,
    source: "YOUR OWN SCALE, made up for fun. Nobody has data on noisy feet.",
    sourceTone: "invented",
    metric: (v) => gradePoints(v.grade, v.clean),
    fmt: (m) => `${m}`,
    gap: (m) => `${m} points`,
    tiers: [
      { min: 0, name: "ELEPHANT" },
      { min: 8, name: "TAP DANCER" },
      { min: 16, name: "TIPTOES" },
      { min: 26, name: "SOCKS ON" },
      { min: 36, name: "HOUSE CAT" },
      { min: 48, name: "NINJA" },
      { min: 60, name: "SHADOW" },
      { min: 75, name: "GHOST" },
    ],
    fields: [vField("GRADE OF THE CLIMBS", 12), { id: "clean", label: "CLEAN CLIMBS, OUT OF 10", max: 10 }],
  },

  repeaters: {
    key: "repeaters",
    name: "REPEATERS",
    sub: "bodyweight · 15mm · 7s on / 3s off · to failure",
    unit: "reps",
    metricLabel: "REPS",
    color: C.gold,
    source: "YOUR OWN SCALE — French grades borrowed for flavor. No repeater-to-redpoint-grade link exists in research; pure gamification.",
    sourceTone: "invented",
    // value entered = reps
    metric: (v) => v.reps,
    fmt: (m) => `${m}`,
    tiers: [
      { min: 0, name: "6a OR BELOW" },
      { min: 5, name: "6b" },
      { min: 10, name: "6c" },
      { min: 16, name: "7a" },
      { min: 22, name: "7b" },
      { min: 29, name: "7c" },
      { min: 37, name: "8a" },
      { min: 46, name: "8b" },
      { min: 56, name: "8c" },
      { min: 67, name: "9a" },
      { min: 78, name: "9b" },
      { min: 90, name: "9c" },
    ],
    fields: [{ id: "reps", label: "REPS COMPLETED", step: 0.5 }],
  },

  twoArm: {
    key: "twoArm",
    name: "TWO-ARM MAX",
    sub: "15mm · half-crimp · 7s · total suspended load",
    unit: "% BW",
    metricLabel: "TOTAL LOAD",
    color: C.magenta,
    source:
      "LATTICE-DERIVED (est.) — via your assumed 0.90 edge coefficient. V12+ is linear extrapolation and gets shakier the higher it goes.",
    sourceTone: "derived",
    // value entered = added kg. metric = total load as % bodyweight
    metric: (v, bw) => ((bw + v.added) / bw) * 100,
    fmt: (m) => `${m.toFixed(0)}%`,
    tiers: [
      { min: 0, name: "V3 OR BELOW" },
      { min: 115.2, name: "V4" },
      { min: 120.6, name: "V5" },
      { min: 126.0, name: "V6" },
      { min: 131.4, name: "V7" },
      { min: 136.8, name: "V8" },
      { min: 142.2, name: "V9" },
      { min: 147.6, name: "V10" },
      { min: 153.0, name: "V11" },
      { min: 158.4, name: "V12" },
      { min: 163.8, name: "V13" },
      { min: 169.2, name: "V14" },
      { min: 174.6, name: "V15" },
    ],
    fields: [{ id: "added", label: "ADDED WEIGHT (KG)", step: 0.5 }],
  },

  oneArm: {
    key: "oneArm",
    name: "ONE-ARM MAX",
    sub: "15mm · half-crimp · band-assisted · force = BW − assist",
    unit: "% BW",
    metricLabel: "FORCE",
    color: C.cyan,
    source: "LATTICE-DERIVED (est.) — one-arm chart converted via your 0.90 coefficient. V4–V13 follows the original ~3.6%/grade curve; V14–V17 steepened per your own estimate (V17 ≈ 130% BW) rather than the flatter linear extrapolation. Still speculative.",
    sourceTone: "derived",
    // value entered = assist kg + hand. metric = (bw - assist) / bw * 100
    metric: (v, bw) => ((bw - v.assist) / bw) * 100,
    fmt: (m) => `${m.toFixed(0)}%`,
    tiers: [
      { min: 0, name: "V3 OR BELOW" },
      { min: 59.4, name: "V4" },
      { min: 63.0, name: "V5" },
      { min: 66.6, name: "V6" },
      { min: 70.2, name: "V7" },
      { min: 73.8, name: "V8" },
      { min: 77.4, name: "V9" },
      { min: 81.0, name: "V10" },
      { min: 84.6, name: "V11" },
      { min: 88.2, name: "V12" },
      { min: 91.8, name: "V13" },
      { min: 101.4, name: "V14" },
      { min: 110.9, name: "V15" },
      { min: 120.5, name: "V16" },
      { min: 130.0, name: "V17" },
    ],
    fields: [{ id: "assist", label: "ASSIST ON SCALE (KG)", step: 0.5 }],
    hasHand: true,
    splitByHand: true,
  },

  pinch: {
    key: "pinch",
    name: "PINCH",
    sub: "55mm block · one hand · 7–10s",
    unit: "% BW",
    metricLabel: "LOAD",
    color: C.green,
    source: "YOUR OWN SCALE — V-grade labels invented purely for fun. No pinch-to-grade data exists anywhere, unlike the other two ladders.",
    sourceTone: "invented",
    metric: (v, bw) => (v.load / bw) * 100,
    fmt: (m) => `${m.toFixed(0)}%`,
    tiers: [
      { min: 0, name: "V3 OR BELOW" },
      { min: 23.8, name: "V6" },
      { min: 30.4, name: "V7" },
      { min: 38.0, name: "V8" },
      { min: 45.6, name: "V9" },
      { min: 55.1, name: "V10" },
      { min: 64.6, name: "V11" },
      { min: 74.1, name: "V12" },
      { min: 83.6, name: "V13" },
      { min: 93.1, name: "V14" },
    ],
    fields: [{ id: "load", label: "LOAD LIFTED (KG)", step: 0.5 }],
    hasHand: true,
    splitByHand: true,
  },
};

const GYM_SCALES = ["send", "flash", "powerHour", "fourByFour", "dyno", "cleanFeet"];
const FINGER_SCALES = ["repeaters", "twoArm", "oneArm", "pinch"];
const SCALE_ORDER = [...GYM_SCALES, ...FINGER_SCALES];

const SESSION_TYPES = [
  "MAX HANGS",
  "REPEATERS",
  "PINCH BLOCK",
  "BOARD / SPRAY",
  "CLIMBING",
  "REST",
];

/* --------------------------- RARITY -------------------------------- */
/* Shared across titles now, and future cosmetics/loot later — one
   source of truth for the color+label so the loot system can reuse it. */

const RARITY = {
  common: { label: "COMMON", color: C.boneDim },
  rare: { label: "RARE", color: C.cyan },
  epic: { label: "EPIC", color: C.magenta },
  legendary: { label: "LEGENDARY", color: C.gold },
};

// Shop economy — selling an inventory item pays out at its rarity's sell
// price, buying a shop listing costs its rarity's buy price.
const RARITY_SELL_PRICE = { common: 5, rare: 25, epic: 125, legendary: 750 };
const RARITY_BUY_PRICE = { common: 10, rare: 35, epic: 150, legendary: 1000 };

/* ---------------------------- LOOT ---------------------------------- */
/* Chests are earned 1-per-Training-Level (not Rank Level — that's
   already rewarded via titles/XP on real strength PRs). Sprites don't
   exist yet, so chests drop rarity-tagged tokens tied to the cosmetic
   slots already scaffolded in profile.sprite — banked now, spendable
   once the sprite system ships, rather than invented and thrown away.

   Randomness here is deliberately confined to flavor only (which
   rarity/slot you get) — it never touches anything real like rank or
   XP, and chest count is hard-capped by genuinely earned Training
   Level, so it can't be farmed. */

const LOOT_SLOTS = ["shoes", "chalk", "harness", "trainingTool", "wall"];

/* Holds have real sizes in centimetres and walls have real widths in metres
   (see livingWall), so a hold looks equally big on every wall. Everything is
   drawn a bit larger than life to keep small holds readable. */
const HOLD_LARGER_THAN_LIFE = 1.5;
const CM_PER_SPRITE_PX = 1.1; // flat holds: an average 14.5px sprite is a 16cm hold
const HOLD_MIN_CM = 8;
const HOLD_MAX_CM = 32;
const PREFAB_CM = 170; // whole boulders, shown at true size
const MIN_HOLD_PX = 4;
const holdMeters = (item) => {
  if (item.isPrefab) return PREFAB_CM / 100;
  const flat = Math.max(HOLD_MIN_CM, Math.min(HOLD_MAX_CM, (item.w || 14.5) * CM_PER_SPRITE_PX));
  return ((HOLD_MODELS[item.itemId]?.cm || flat) / 100) * HOLD_LARGER_THAN_LIFE;
};

/* A PNG's width and height, read from the start of its data URL. */
const PNG_URL = "data:image/png;base64,";
const pngSize = (url) => {
  if (!url?.startsWith(PNG_URL)) return null;
  const head = atob(url.slice(PNG_URL.length, PNG_URL.length + 32));
  return [16, 20].map((at) => [0, 1, 2, 3].reduce((n, i) => n * 256 + head.charCodeAt(at + i), 0));
};
/* How big a hold really is: its width and height in cm, and what that's
   called. Null for anything that isn't a hold. Works for loot, catalog items
   and shop listings alike. */
const HOLD_SIZES = [
  [10, "XS"],
  [20, "S"],
  [35, "M"],
  [55, "L"],
  [Infinity, "XL"],
];
const holdSize = (item) => {
  if (!item?.image || !(item.slot || "wall").startsWith("wall")) return null;
  const [w, h] = pngSize(item.image) || [item.w || 1, item.h || 1];
  const itemId = item.itemId || item.holdId || item.id;
  const isPrefab = item.isPrefab || item.slot === "wallPrefab";
  const flat = (holdMeters({ isPrefab, w: item.w }) * 100) / (isPrefab ? 1 : HOLD_LARGER_THAN_LIFE);
  const long = HOLD_MODELS[itemId]?.long || flat * Math.max(1, h / w);
  const k = long / Math.max(w, h);
  return { wide: w * k, tall: h * k, long, label: HOLD_SIZES.find(([upTo]) => long <= upTo)[1] };
};
/* How much of its place a hold's picture fills. True to scale, the smallest
   would be specks, so the differences are softened: a hold of a quarter of
   the length is drawn half as big. */
const FULL_PICTURE_CM = 72;
const pictureShare = ({ long }) => Math.min(1, Math.sqrt(long / FULL_PICTURE_CM));
const sizeText = ({ label, long }) => `${label} · ${Math.round(long)} cm`;

/* Four independent chest tiers, each earned a different way:
   - DAILY: earned by logging your first session of a calendar day.
     Can't drop legendary — this is the low-stakes, frequent chest.
   - STANDARD: earned per Training Level gained, plus a bonus for
     fully completing a week's 5 quests and for beating its boss. The "normal" chest.
   - RANK: earned per genuine rank-up event on any benchmark (same
     events that already grant Rank-Up XP). No commons at all, and
     weighted hard toward epic/legendary — this is the reward for
     actually getting stronger, not just logging activity.
   - HOLDBOX: earned once per calendar day the app is opened at all —
     doesn't require logging a session or entry, just showing up. Only
     ever drops holds — never gear. */
const CHEST_TIERS = {
  daily: {
    key: "daily",
    label: "COMMON CHEST",
    get image() {
      return chestPicture("daily");
    },
    color: C.cyan,
    weights: [
      ["common", 60],
      ["rare", 30],
      ["epic", 10],
    ],
  },
  standard: {
    key: "standard",
    label: "GOLD CHEST",
    get image() {
      return chestPicture("standard");
    },
    color: C.gold,
    weights: [
      ["common", 52],
      ["rare", 30],
      ["epic", 15],
      ["legendary", 3],
    ],
  },
  rankup: {
    key: "rankup",
    label: "MYTHICAL CHEST",
    get image() {
      return chestPicture("rankup");
    },
    color: C.magenta,
    weights: [
      ["rare", 50],
      ["epic", 38],
      ["legendary", 12],
    ],
  },
  holdbox: {
    key: "holdbox",
    label: "MYSTERY HOLD BOX",
    get image() {
      return chestPicture("holdbox");
    },
    color: C.green,
    weights: [
      ["common", 55],
      ["rare", 30],
      ["epic", 12],
      ["legendary", 3],
    ],
  },
};

/* Named gear items with real art — hand-converted from real photos or
   AI-generated, whichever actually looks right for that item. Keyed by
   slot then rarity. When a chest roll lands on a slot+rarity that has
   a catalog entry, it becomes that specific item instead of a bare
   token. Empty slot+rarity combos just stay abstract tokens until
   real art exists for them — nothing here is required to be filled in. */
/* The spray walls a user can fill independently: holds placed on one stay
   put when switching to another (wallHolds entries carry their own wallId).
   How each one looks is in LIVING_WALLS. */
const WALL_DEFS = {
  backyard: { key: "backyard", label: "BACKYARD", unlockLevel: 0 },
  basement: { key: "basement", label: "BASEMENT", unlockLevel: 8 },
  beachside: { key: "beachside", label: "BEACHSIDE", unlockLevel: 16 },
  mountaintop: { key: "mountaintop", label: "MOUNTAIN TOP", unlockLevel: 23 },
  space: { key: "space", label: "SPACE", unlockLevel: 30 },
};
const WALL_ORDER = ["backyard", "basement", "beachside", "mountaintop", "space"];

/* Personal gear. Pictures are drawn from the 3D models (see ITEMS), each one
   when it's first needed. */
const gearPictures = {};
const gearPicture = (id) => (gearPictures[id] = gearPictures[id] || renderToUrl(drawItem(id)));
const gearItem = (id, name) => ({
  id,
  name,
  get image() {
    return gearPicture(id);
  },
});
const GEAR_CATALOG = {
  shoes: {
    common: [
      gearItem("rental", "Rental Shoe"),
      gearItem("bd_focus", "Black Diamond Focus"),
      gearItem("la_sportiva_stick_kit", "La Sportiva Stick Kit"),
      gearItem("wild_climb_pantera_v2", "Wild Climb Pantera V2"),
    ],
    legendary: [
      gearItem("drago", "Scarpa Drago"),
      gearItem("scarpa_drago_lv", "Scarpa Drago LV"),
    ],
    rare: [
      gearItem("ocun_sigma", "Ocun Sigma"),
      gearItem("la_sportiva_miura", "La Sportiva Miura"),
      gearItem("la_sportiva_tarantula", "La Sportiva Tarantula"),
      gearItem("scarpa_zenit", "Scarpa Zenit"),
    ],
    epic: [
      gearItem("boreal_mutant", "Boreal Mutant"),
      gearItem("la_sportiva_instinct_vsr", "Scarpa Instinct VSR"),
    ],
  },
  harness: {
    rare: [
      gearItem("ct_wall", "Climbing Technology Wall"),
      gearItem("bd_momentum", "Black Diamond Momentum"),
    ],
    epic: [
      gearItem("igazu_epic", "Edelrid Igazu"),
    ],
    common: [
      gearItem("rental_harness", "Rental Harness"),
      gearItem("via_ferrata_harness", "Via Ferrata Harness"),
    ],
    legendary: [
      gearItem("petzl_astro_bod", "Petzl Astro Bod"),
    ],
  },
  chalk: {
    common: [
      gearItem("temu_chalk_bag", "Chalk Bag From Temu"),
      gearItem("black_diamond_mojo", "Black Diamond Mojo"),
      gearItem("mammut_basic_chalk_bag", "Mammut Basic Chalk Bag"),
      gearItem("ocun_push", "Ocun Push"),
    ],
    rare: [
      gearItem("shark_chalk_bag", "Shark"),
      gearItem("evolv_corduroy_chalk_bag", "Evolv Corduroy Chalk Bag"),
      gearItem("sierra_climbing_tube", "Sierra Climbing Tube"),
    ],
    epic: [
      gearItem("fancy_chalk_bag", "Fancy Chalk Bag"),
      gearItem("rugne_chalk_bucket", "Rugne Chalk Bucket"),
      gearItem("rugne_prism_bucket", "Rugne Prism Chalk Bucket"),
      gearItem("sloth_chalk_bag", "Sloth"),
      gearItem("sierra_chalk_bucket", "Sierra Chalk Bucket"),
    ],
    legendary: [
      gearItem("moritz_chalk_bag", "Moritz"),
    ],
  },
  trainingTool: {
    common: [
      gearItem("resistance_band", "Resistance Band"),
      gearItem("resistance_rings", "Resistance Rings"),
      gearItem("grip_trainer", "Grip Trainer"),
    ],
    rare: [
      gearItem("beastmaker_1000", "BeastMaker 1000"),
      gearItem("hex_finger_board", "Hex Finger Board"),
    ],
    epic: [
      gearItem("beastmaker_2000", "BeastMaker 2000"),
      gearItem("crimp_battle", "Crimp Battle"),
      gearItem("quad_block", "Quad Block"),
    ],
    legendary: [
      gearItem("woodclimb_v2", "WoodClimb Change V2"),
      gearItem("granite_finger_board", "Granite Finger Board"),
    ],
  },
  // Filled in from GYM_HOLDS, further down.
  wall: { common: [], rare: [], epic: [], legendary: [] },
};

/* --------------------------- HOLD SETS ------------------------------ */
/* --------------------------- 3D HOLDS ------------------------------- */
/* Holds modelled as real 3D shapes and drawn as pixel art by a small
   software renderer (no WebGL, no library). Because the shape is real,
   turning one or moving it to another wall relights it properly.

   A model is { mesh, ramp, gloss }: a triangle mesh, its colors from
   darkest to lightest, and how shiny it is. Mesh space is x right, y up
   the wall and z out of the wall, with the wall surface at z = 0. Any
   triangle mesh works, so imported models can use the same renderer. */

const THIN_HOLD_PX = 6;
const MODEL_SAMPLES = 4; // per axis, per output pixel
const WALL_TILT = 0.38; // radians the walls lean toward the viewer

/* `dir` points from the hold toward the light: right, up, toward viewer. */
const DEFAULT_LIGHT = { dir: [-0.45, 0.7, 0.62], ambient: 0.2, tint: [1, 1, 1] };

const normalize = ([x, y, z]) => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

/* Turns a height function into a mesh. height(x, y) covers -1.1..1.1 and
   returns how far the hold sticks out there; 0 or less means bare wall. */
const MESH_CELLS = 52;
const meshFromHeight = (height, cells = MESH_CELLS) => {
  const side = cells + 1;
  const z = new Float32Array(side * side);
  const at = (i) => -1.1 + (2.2 * i) / cells;
  let minX = 9, maxX = -9, minY = 9, maxY = -9;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const h = Math.max(0, height(at(i), at(j)));
      z[j * side + i] = h;
      if (h > 0) {
        minX = Math.min(minX, at(i));
        maxX = Math.max(maxX, at(i));
        minY = Math.min(minY, at(j));
        maxY = Math.max(maxY, at(j));
      }
    }
  }
  const points = new Float32Array(side * side * 3);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      points.set([at(i) - (minX + maxX) / 2, at(j) - (minY + maxY) / 2, z[j * side + i]], (j * side + i) * 3);
    }
  }
  const triangles = [];
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * side + i;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      if (z[a] || z[b] || z[c]) triangles.push(a, b, c);
      if (z[b] || z[c] || z[d]) triangles.push(b, d, c);
    }
  }
  return { points, triangles: Uint16Array.from(triangles), width: maxX - minX, height: maxY - minY, center: [(minX + maxX) / 2, (minY + maxY) / 2] };
};

/* Calls visit(index, z) for every sample a screen-space triangle covers. */
const rasterize = (ax, ay, az, bx, by, bz, cx, cy, cz, w, h, visit) => {
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (!area) return;
  const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
  const x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
  const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
  const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
      const v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
      const t = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || t < -1e-6) continue;
      visit(y * w + x, u * az + v * bz + t * cz);
    }
  }
};

/* Draws a model on its own, for its picture, at `k` pixels per mesh unit.
   Returns the same shape as renderHold. */
const renderModel = (model, { k, light = DEFAULT_LIGHT }) => {
  const S = MODEL_SAMPLES;
  const { points, triangles } = model.mesh;
  const count = points.length / 3;
  const ct = Math.cos(WALL_TILT);
  const st = Math.sin(WALL_TILT);
  const [lx, ly, lz] = normalize(light.dir);

  // Mesh to pixels, relative to the center. y points down from here on.
  const project = (x, y, z, out, o) => {
    const up = y * ct - z * st;
    const toward = y * st + z * ct;
    out[o + 1] = -up * k;
    out[o] = x * k;
    out[o + 2] = toward * k;
  };
  const body = new Float32Array(count * 3);
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const used = new Uint8Array(count);
  triangles.forEach((i) => (used[i] = 1));
  for (let i = 0; i < count; i++) {
    if (!used[i]) continue;
    const o = i * 3;
    project(points[o], points[o + 1], points[o + 2], body, o);
    box[0] = Math.min(box[0], body[o]);
    box[1] = Math.min(box[1], body[o + 1]);
    box[2] = Math.max(box[2], body[o]);
    box[3] = Math.max(box[3], body[o + 1]);
  }
  const left = Math.floor(box[0]);
  const top = Math.floor(box[1]);
  const w = Math.ceil(box[2]) - left;
  const h = Math.ceil(box[3]) - top;
  const sw = w * S;
  const sh = h * S;
  for (let o = 0; o < body.length; o += 3) {
    body[o] = (body[o] - left) * S;
    body[o + 1] = (body[o + 1] - top) * S;
    body[o + 2] *= S;
  }

  // Which triangle is in front at every sample.
  const depth = new Float32Array(sw * sh).fill(-Infinity);
  const front = new Int32Array(sw * sh).fill(-1);
  const normals = new Float32Array(triangles.length);
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 3;
    const b = triangles[t + 1] * 3;
    const c = triangles[t + 2] * 3;
    const ux = body[b] - body[a], uy = body[a + 1] - body[b + 1], uz = body[b + 2] - body[a + 2];
    const vx = body[c] - body[a], vy = body[a + 1] - body[c + 1], vz = body[c + 2] - body[a + 2];
    let n = normalize([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
    if (n[2] < 0) n = n.map((v) => -v);
    normals.set(n, t);
    rasterize(body[a], body[a + 1], body[a + 2], body[b], body[b + 1], body[b + 2], body[c], body[c + 1], body[c + 2], sw, sh, (i, z) => {
      if (z > depth[i]) {
        depth[i] = z;
        front[i] = t;
      }
    });
  }

  // Looks from a sample toward the light for anything standing in the way,
  // which is what darkens pockets and the underside of lips.
  const maxSteps = Math.ceil(k * S * 0.8);
  const blocked = (sx, sy, z) => {
    for (let d = 1.5; d < maxSteps; d += 1.5) {
      const x = Math.round(sx + lx * d);
      const y = Math.round(sy - ly * d);
      if (x < 0 || y < 0 || x >= sw || y >= sh) return false;
      if (depth[y * sw + x] > z + lz * d + S * 0.3) return true;
    }
    return false;
  };
  const half = normalize([lx, ly, lz + 1]);
  const brightness = (i, sx, sy) => {
    const t = front[i];
    const nx = normals[t], ny = normals[t + 1], nz = normals[t + 2];
    let value = light.ambient + 0.16 * (ny * 0.5 + 0.5);
    const facing = nx * lx + ny * ly + nz * lz;
    if (facing > 0 && !blocked(sx, sy, depth[i])) {
      value += 0.66 * facing;
      value += model.gloss * Math.pow(Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]), 24);
    }
    return value;
  };

  const tinted = (c) => c.map((v, i) => Math.min(255, v * light.tint[i]));
  const ramp = model.ramp.map(tinted);
  const secondRamp = model.second?.ramp.map(tinted);
  const data = new Uint8ClampedArray(w * h * 4);
  const shade = new Int8Array(w * h).fill(-1);
  const other = new Uint8Array(w * h); // pixels in the set's second color
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hits = 0, sum = 0, others = 0;
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          const sx = x * S + i;
          const sy = y * S + j;
          const s = sy * sw + sx;
          if (front[s] < 0) continue;
          hits++;
          sum += brightness(s, sx, sy);
          if (model.mesh.second?.[front[s] / 3]) others++;
        }
      }
      const p = y * w + x;
      if (others && others * 2 >= hits) other[p] = 1;
      // Lightest color is kept for shine; 0 is kept for the outline.
      if (hits * 2 >= S * S) shade[p] = Math.max(1, Math.min(ramp.length - 1, 1 + Math.floor((sum / hits) * (ramp.length - 1))));
    }
  }
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && shade[y * w + x] >= 0;
  // A full outline would swallow a hold only a few pixels thick.
  const thin = Math.min(model.mesh.width, model.mesh.height) * k < THIN_HOLD_PX;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      let color = shade[y * w + x];
      const colors = other[y * w + x] ? secondRamp : ramp;
      if (other[y * w + x] && model.second.grit && (left + x + top + y) % 2) color = Math.max(1, color - 1);
      if (thin) {
        color = solid(x, y + 1) ? Math.max(3, color) : 1;
        data.set([...colors[color], 255], (y * w + x) * 4);
        continue;
      }
      const lit = !solid(x, y - 1) || !solid(x + (lx < 0 ? -1 : 1), y);
      if (!solid(x, y + 1) || !solid(x + (lx < 0 ? 1 : -1), y)) color = 0;
      else if (lit) color = Math.min(color, 1);
      data.set([...colors[color], 255], (y * w + x) * 4);
    }
  }
  // Painted details: bright lines, bolt holes, logos.
  const spot = [0, 0, 0];
  const spotOf = ([px, py, pz]) => {
    project(px, py, pz, spot, 0);
    return [spot[0], spot[1]];
  };
  (model.mesh.dots || []).forEach(([point, color, stamp = ["#"], turn = null]) => {
    const [px, py] = spotOf(point);
    let angle = 0;
    if (turn !== null) {
      const [qx, qy] = spotOf(alongMark(point, turn));
      angle = (Math.atan2(py - qy, qx - px) * 180) / Math.PI;
    }
    for (const [a, b] of stampPixels(stamp, angle)) {
      const x = Math.floor(px) - left + a;
      const y = Math.floor(py) - top + b;
      if (solid(x, y)) data.set(tinted(color), (y * w + x) * 4);
    }
  });
  return trimRender({ left, top, w, h, data });
};

/* The pixels of a small painted mark (rows of "#") around its middle, as
   [x, y] steps. Leaning marks step sideways like slanted pixel lettering, so
   they never tear. `angle` is counterclockwise on the screen, in degrees. */
const stampPixels = (rows, angle) => {
  const quarters = Math.round(angle / 90);
  const lean = Math.tan(((angle - quarters * 90) * Math.PI) / 180);
  const pixels = [];
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== "#") continue;
      let a = i - Math.floor(row.length / 2);
      let b = Math.floor(rows.length / 2) - j + Math.round(a * lean);
      for (let q = 0; q < ((quarters % 4) + 4) % 4; q++) [a, b] = [-b, a];
      pixels.push([a, -b]);
    }
  });
  return pixels;
};
/* A point a little further along the line of a mark's lettering. */
const alongMark = ([x, y, z], turn) => {
  const a = (turn * Math.PI) / 180;
  return [x + 0.1 * Math.cos(a), y + 0.1 * Math.sin(a), z];
};

/* Cuts a render's box down to its solid pixels, which is what collision and
   placement go by. */
const trimRender = ({ left, top, w, h, data }) => {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!data[(y * w + x) * 4 + 3]) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const cw = Math.max(0, x1 - x0 + 1);
  const ch = Math.max(0, y1 - y0 + 1);
  const cut = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const from = ((y + y0) * w + x0) * 4;
    cut.set(data.subarray(from, from + cw * 4), y * cw * 4);
  }
  return { left: left + x0, top: top + y0, w: cw, h: ch, data: cut };
};

/* -------- shapes -------- */
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const smoothMin = (a, b, r) => {
  const t = Math.max(0, r - Math.abs(a - b)) / r;
  return Math.min(a, b) - t * t * r * 0.25;
};
// Distances to an outline: negative inside, positive outside.
const ellipse = (x, y, a, b) => (Math.hypot(x / a, y / b) - 1) * Math.min(a, b);
const capsule = (x, y, ax, ay, bx, by, r) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - r;
};
/* Rises from the outline in a quarter circle of radius r, then stays flat. */
const rounded = (d, r) => {
  if (d >= 0) return 0;
  const t = 1 - Math.min(1, -d / r);
  return r * Math.sqrt(1 - t * t);
};

const HOLD_SHAPES = {
  sloper: (x, y) => {
    const t = Math.hypot(x, (y - 0.05 * Math.sin(x * 2.5)) / 0.8);
    return t >= 1 ? 0 : 0.62 * Math.sqrt(1 - Math.pow(t, 2.3)) * (1 - 0.28 * y);
  },
  jug: (x, y) => {
    const body = Math.min(0.66, rounded(ellipse(x, y, 1, 0.68), 0.5) * 1.35);
    const lip = 0.1 + 0.22 * x * x;
    const scoop = smoothstep(lip, lip + 0.1, y) * (1 - smoothstep(0.62, 0.8, Math.abs(x)));
    return body * (1 - 0.82 * scoop);
  },
  bucket: (x, y) => {
    const body = Math.min(0.72, rounded(ellipse(x, y, 0.8, 0.8), 0.5) * 1.5);
    const scoop = 1 - smoothstep(0.75, 1.05, Math.hypot(x / 0.5, (y - 0.32) / 0.3));
    return body * (1 - 0.8 * scoop);
  },
  crimp: (x, y) => {
    const d = capsule(x, y, -0.72, 0.03, 0.72, -0.03, 0.37 + 0.03 * Math.sin(x * 5));
    if (d >= 0) return 0;
    const edge = 0.07 + 0.04 * Math.sin(x * 3.2);
    if (y > edge) return Math.min(0.12, rounded(d, 0.12));
    return Math.min(rounded(d, 0.12) * 4, 0.5 + (y - edge) * 0.8);
  },
  pinch: (x, y) => {
    const halfWidth = 0.25 + 0.3 * Math.pow(Math.abs(y), 1.5);
    const d = -smoothMin(halfWidth - Math.abs(x), -ellipse(x, y, 0.62, 1.05), 0.25);
    if (d >= 0) return 0;
    const ridge = 0.7 - Math.abs(x + 0.04) * 1.25;
    return Math.min(rounded(d, 0.12) * 3.2, ridge, 0.62 - 0.25 * smoothstep(0.55, 1.05, Math.abs(y)));
  },
  pocket: (x, y) => {
    const wobble = 0.05 * Math.sin(Math.atan2(y, x) * 3 + 0.6);
    const body = Math.min(0.55, rounded(ellipse(x, y, 0.95 + wobble, 0.78 + wobble), 0.45) * 1.25);
    const hole = 1 - smoothstep(0.85, 1.1, Math.hypot(x / 0.42, (y - 0.08) / 0.25));
    return body * (1 - 0.88 * hole);
  },
  wedge: (x, y) => {
    // Three flat faces meeting at an off-center peak.
    const faces = [
      (0.66 + y) * 1.25,
      (0.5 - 0.86 * x - 0.5 * y) * 0.95,
      (0.5 + 0.86 * x - 0.5 * y) * 1.6,
    ];
    return Math.min(...faces);
  },
  crescent: (x, y) => {
    const outer = Math.hypot(x, y + 0.1) - 0.98;
    const inner = Math.hypot(x + 0.06, y - 0.42) - 0.86;
    const d = -smoothMin(-outer, inner, 0.12);
    if (d >= 0) return 0;
    return Math.min(rounded(d, 0.24) * 1.9, 0.5);
  },
  twin: (x, y) => {
    const dome = (cx, cy, r, z) => {
      const t = Math.hypot(x - cx, y - cy) / r;
      return t >= 1 ? 0 : z * Math.sqrt(1 - t * t);
    };
    const bridge = Math.min(0.26, rounded(capsule(x, y, -0.45, 0.12, 0.55, -0.12, 0.3), 0.3));
    return Math.max(dome(-0.5, 0.12, 0.58, 0.62), dome(0.58, -0.14, 0.44, 0.48), bridge);
  },
  chip: (x, y) => {
    const faces = [
      (0.6 + y) * 0.9,
      (0.55 - y + 0.1 * x) * 1.6,
      (0.85 - x - 0.2 * y) * 1.1,
      (0.85 + x + 0.25 * y) * 0.8,
      0.5 - 0.12 * x,
    ];
    return Math.min(...faces);
  },
};

/* Every 3D hold by its catalog id. Filled in by modelledSet below. `cm` is
   how wide one is, `long` its longest side. */
const HOLD_MODELS = {};
const longSide = ({ cm, mesh }) => cm * Math.max(1, mesh.height / mesh.width);

const drawToDataUrl = (w, h, paint) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext("2d"));
  return canvas.toDataURL("image/png");
};

const renderToUrl = (r) =>
  drawToDataUrl(r.w, r.h, (ctx) => ctx.putImageData(new ImageData(r.data, r.w, r.h), 0, 0));

/* Builds a HOLD_SETS entry from shapes. Meshes and the flat pictures used
   by the tray, shop and inventory are only made when first needed. */
const ICON_SIZE = 40; // px along the longer side
const modelledSet = ({ id, name, rarity, ramp, gloss, light, shapes }) => {
  const holds = shapes.map(([shape, size, cm], i) => {
    const holdId = `${id}_${i + 1}`;
    let mesh = null;
    const model = {
      ramp,
      gloss,
      cm,
      get long() {
        return longSide(this);
      },
      height: HOLD_SHAPES[shape],
      get mesh() {
        return (mesh = mesh || meshFromHeight(HOLD_SHAPES[shape]));
      },
    };
    HOLD_MODELS[holdId] = model;
    let image = null;
    return {
      id: holdId,
      name: `${name} #${i + 1}`,
      w: size, // same scale as a flat sprite's pixel width
      h: size,
      get image() {
        const { width, height } = model.mesh;
        return (image = image || renderToUrl(renderModel(model, { k: ICON_SIZE / Math.max(width, height), light })));
      },
    };
  });
  return {
    id,
    name,
    rarity,
    holds,
  };
};

const BLOOD_ORANGE = modelledSet({
  id: "blood_orange",
  name: "Blood Orange",
  rarity: "epic",
  gloss: 0.3,
  ramp: [
    [74, 20, 24],
    [122, 32, 26],
    [172, 52, 24],
    [216, 82, 26],
    [244, 122, 38],
    [255, 164, 72],
    [255, 222, 160],
  ],
  // [shape, size next to flat sprites, real width in cm]
  shapes: [
    ["sloper", 26, 38],
    ["jug", 25, 20],
    ["bucket", 19, 16],
    ["crimp", 24, 16],
    ["pinch", 10, 9],
    ["pocket", 20, 20],
    ["wedge", 25, 30],
    ["crescent", 23, 22],
    ["twin", 26, 28],
    ["chip", 11, 7],
  ],
});


/* Bundled wall-hold sets sold only through the Shop's set slot — never
   as individual chest drops or single shop listings. Buying a set adds
   every hold in it to the inventory in one purchase. */
/* -------- 3D versions of drawn sets --------
   Sculpted from the original pictures, in the pictures' own pixels (y down).
   The pictures are still what the shop, tray and inventory show.
   - outline: traced from the picture, "x,y x,y ..."
   - ridge: the hold's highest line, "x,y,height ...". The surface falls from
     there to the outline; `sides` says how, right and left of the ridge as it
     runs: "round" bulges, "slab" is a flat cut, "pillow" has a thin rim.
   - peaks and faces: for holds with flat facets. Faces list corners by number,
     outline first and then peaks.
   - dish: a hollow, "x,y,radius,depth"
   - bolts: "x,y ...", with ",1" after one for a big bolt
   - second: where the set's second color goes. For ridges "left" or "right" of
     it, for facets the numbers of the faces.
   - logo: "x,y ...", the maker's mark
   - shine: "from,to", the stretch of the ridge (0 to 1) with a bright line on it,
     or the line itself as "x,y x,y ..." */
const numbers = (text) =>
  text
    ? text
        .trim()
        .split(/\s+/)
        .map((p) => p.split(",").map(Number))
    : [];
const FALLS = {
  round: (t) => Math.sqrt(1 - (1 - t) * (1 - t)),
  slab: (t) => t,
  scoop: (t) => 0.12 + 0.88 * t * t * t, // hollowed out
  bevel: (t) => (t < 0.14 ? t * 3 : 0.42 + (0.58 * (t - 0.14)) / 0.86), // low wall, then a flat slope
  mesa: (t) => 0.2 + 0.8 * smoothstep(0, 0.25, t), // steep edge, flat top
  wall: (t) => Math.min(1, 0.05 + t * 2.6), // flat top, then a sloping side
  pillow: (t) => 0.1 + 0.9 * Math.sin((smoothstep(0.06, 0.9, t) * Math.PI) / 2),
};
/* Closest point to (x, y) on a line of corners: [distance, x, y, segment, how far along it]. */
const nearestOnLine = (line, closed, x, y) => {
  let best = [Infinity, 0, 0, 0, 0];
  const count = closed ? line.length : Math.max(1, line.length - 1);
  for (let i = 0; i < count; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[(i + 1) % line.length];
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = long ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long)) : 0;
    const px = ax + (bx - ax) * t;
    const py = ay + (by - ay) * t;
    const d = Math.hypot(x - px, y - py);
    if (d < best[0]) best = [d, px, py, i, t];
  }
  return best;
};
const insideOutline = (outline, x, y) => {
  let inside = false;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
  });
  return inside;
};
/* The same line with its corners rounded off. */
const smoothLine = (line) => {
  if (line.length < 3) return line;
  const at = (i) => line[Math.max(0, Math.min(line.length - 1, i))];
  return line.flatMap((b, i) => {
    if (i === line.length - 1) return [b];
    const [a, c, d] = [at(i - 1), at(i + 1), at(i + 2)];
    return [0, 1, 2, 3].map((j) => {
      const t = j / 4;
      return b.map(
        (v, k) =>
          v + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + t * (3 * (v - c[k]) + d[k] - a[k])))
      );
    });
  });
};
/* The ridge as seen from (x, y): how far, how high there, and which side this is. */
const seenFromRidge = (ridge, x, y) => {
  const [near, , , i, t] = nearestOnLine(ridge, false, x, y);
  const a = ridge[i];
  const b = ridge[i + 1] || a;
  const right = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0;
  return { near, high: lerp(a[2], b[2], t), right };
};
const sculptedHeight = ({ outline, ridge, sides, dish }) => {
  const falls = [].concat(sides, sides).slice(0, 2);
  return (x, y) => {
    if (!insideOutline(outline, x, y)) return 0;
    const [out] = nearestOnLine(outline, true, x, y);
    const { near, high, right } = seenFromRidge(ridge, x, y);
    let h = high * FALLS[falls[right ? 0 : 1]](out / (out + near || 1));
    if (dish) h -= dish[3] * (1 - smoothstep(0.25, 1, Math.hypot(x - dish[0], y - dish[1]) / dish[2]));
    return Math.max(0.05, h);
  };
};
const SCULPT_CELLS = 34; // along the longer side
const SECOND_RIM = 1.5; // the main color shows this wide around the second one
/* A grid over the hold, with the corners just outside pulled onto the outline. */
const sculptedMesh = (hold) => {
  const { outline, ridge } = hold;
  const height = sculptedHeight(hold);
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const step = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) / SCULPT_CELLS;
  const wide = Math.ceil((Math.max(...xs) - x0) / step) + 1;
  const tall = Math.ceil((Math.max(...ys) - y0) / step) + 1;
  const points = [];
  for (let j = 0; j < tall; j++) {
    for (let i = 0; i < wide; i++) {
      const [x, y] = [x0 + i * step, y0 + j * step];
      const h = height(x, y);
      const [, px, py] = h ? [] : nearestOnLine(outline, true, x, y);
      points.push(h ? [x, y, h] : [px, py, 0]);
    }
  }
  // Soft shapes lose their creases; cut ones keep more of their edge.
  for (
    let pass = [].concat(hold.sides).some((side) => ["slab", "scoop", "bevel", "mesa"].includes(side)) ? 2 : 4;
    pass > 0;
    pass--
  ) {
    const before = points.map((p) => p[2]);
    points.forEach((p, a) => {
      if (p[2])
        p[2] = (before[a] * 2 + before[a - 1] + before[a + 1] + before[a - wide] + before[a + wide]) / 6 || p[2];
    });
  }
  const faces = [];
  for (let j = 0; j + 1 < tall; j++) {
    for (let i = 0; i + 1 < wide; i++) {
      const a = j * wide + i;
      const [b, c, d] = [a + 1, a + wide, a + wide + 1];
      // Split each square along its flatter diagonal, so ridges stay sharp.
      const across = Math.abs(points[a][2] - points[d][2]) < Math.abs(points[b][2] - points[c][2]);
      for (const f of across
        ? [
            [a, b, d],
            [a, d, c],
          ]
        : [
            [a, b, c],
            [b, d, c],
          ])
        if (f.some((k) => points[k][2])) faces.push(f);
    }
  }
  const second = faces.map((f) => {
    if (!hold.second) return 0;
    const [x, y] = [0, 1].map((k) => (points[f[0]][k] + points[f[1]][k] + points[f[2]][k]) / 3);
    const { right } = seenFromRidge(ridge, x, y);
    return +(right === (hold.second === "right") && nearestOnLine(outline, true, x, y)[0] > SECOND_RIM);
  });
  return { points, faces, second };
};
const facetedMesh = ({ outline, peaks, faces, second = "" }) => ({
  points: [...outline.map(([x, y]) => [x, y, 0]), ...peaks],
  faces: faces.flatMap((f) => f.slice(2).map((_, i) => [f[0], f[i + 1], f[i + 2]])),
  second: faces.flatMap((f, n) => f.slice(2).map(() => +second.split(" ").includes(String(n)))),
});
/* Height of a mesh's surface at (x, y). */
const surfaceAt = ({ points, faces }, x, y) => {
  let h = 0;
  for (const [a, b, c] of faces.map((f) => f.map((k) => points[k]))) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) continue;
    const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
    const v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
    if (u >= 0 && v >= 0 && u + v <= 1) h = Math.max(h, u * a[2] + v * b[2] + (1 - u - v) * c[2]);
  }
  return h;
};
/* Points along the bright line. */
const SHINE_POINTS = 100;
const shineLine = ({ ridge, shine }) => {
  if (!shine.length) return [];
  const [from, to] = shine.length > 1 ? [0, 1] : shine[0];
  const steps = Array.from({ length: SHINE_POINTS }, (_, i) => i / (SHINE_POINTS - 1));
  const line = shine.length > 1 ? shine : ridge;
  return steps.map((t) => {
    const at = (from + (to - from) * t) * (line.length - 1);
    const i = Math.min(line.length - 2, Math.floor(at));
    return line[i].map((v, k) => lerp(v, line[i + 1][k], at - i));
  });
};
/* Everything painted on a hold as single pixels: [x, y, color]. */
const paintedDots = (hold, { ramp, bolt, logo }) => {
  const rings = hold.bolts
    .filter((b) => b[2])
    .flatMap(([x, y]) => [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]);
  return [
    ...shineLine(hold).map(([x, y]) => [x, y, ramp[6]]),
    ...hold.logo.map(([x, y]) => [x, y, logo]),
    ...rings.map(([x, y]) => [x, y, ramp[0]]),
    ...hold.bolts.map(([x, y]) => [x, y, bolt || ramp[0]]),
  ];
};
const turnPoint = ([x, y, z], degrees) => {
  const a = (degrees * Math.PI) / 180;
  return [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a), z];
};
/* Centers a mesh and brings it to the size the renderers expect: about two
   units long, y up. */
const finishMesh = (mesh, dots) => {
  const size = (axis) => {
    const v = mesh.points.map((p) => p[axis]);
    return [Math.min(...v), Math.max(...v)];
  };
  const [[x0, x1], [y0, y1]] = [size(0), size(1)];
  const k = 2 / Math.max(x1 - x0, y1 - y0);
  const place = ([x, y, z]) => [(x - (x0 + x1) / 2) * k, ((y0 + y1) / 2 - y) * k, z * k];
  return {
    points: Float32Array.from(mesh.points.flatMap(place)),
    triangles: Uint16Array.from(mesh.faces.flat()),
    width: (x1 - x0) * k,
    height: (y1 - y0) * k,
    second: Uint8Array.from(mesh.second),
    dots: dots.map(([x, y, color]) => [place([x, y, surfaceAt(mesh, x, y)]), color]),
  };
};
const SCULPTED_SETS = {
  ocean_slopers: {
    ramp: ["#1b4a5e", "#256f98", "#3b86a0", "#4fa8ac", "#6fd3c3", "#a2e8d2", "#c9f7e8"],
    under: "#4796c0",
    gloss: 0.35,
    cmPerPixel: 1.2,
    holds: [
      {
        outline:
          "44,41.5 37.5,46 35.5,46 31.5,48 24.5,48 16.5,45 8,38.5 3,29.5 2,18.5 6,7.5 11.5,2 14.5,2 18,5.5 24,14.5 25,17.5 42,36.5 44,39.5",
        ridge: "13,4,2 13,11,11 16,20,17 21,29,19 29,35,15 37,39,8 43,40,2",
        sides: ["round", "slab"],
        shine: "0.04,0.96",
      },
      {
        outline:
          "2,29.5 3,24.5 10.5,17 13.5,16 17.5,13 29.5,2 32.5,2 38.5,5 45,12.5 45,16.5 38,27.5 30.5,35 25.5,38 12.5,37 6.5,34",
        ridge: "7,26,5 14,25,13 22,23,17 29,19,17 34,12,13 36,7,7",
        sides: "round",
        shine: "0.25,0.75",
      },
      {
        outline:
          "51,5.5 51,11.5 48,17.5 43.5,23 39.5,25 28.5,25 27.5,26 22.5,27 19.5,29 11.5,38 9.5,39 5,35.5 2,29.5 2,23.5 4,18.5 7.5,15 14.5,12 24.5,12 25.5,11 32.5,10 44.5,2 48.5,2",
        ridge: "9,33,4 9,24,9 14,18,12 22,16,12 32,16,12 40,12,11 46,6,6",
        sides: "round",
        shine: "0.45,0.8",
      },
      {
        outline:
          "2,32.5 2,29.5 9,22.5 13,13.5 18.5,8 24.5,5 26.5,5 30.5,3 33.5,3 34.5,2 37.5,3 40,5.5 41,7.5 40,17.5 36,26.5 29.5,34 25.5,36 20.5,36 19.5,35 5.5,36",
        ridge: "5,31,3 13,26,9 22,19,15 30,13,14 37,6,6",
        sides: "round",
        shine: "0.6,0.9",
      },
      {
        outline:
          "32,7.5 33,9.5 33,13.5 28.5,18 26.5,18 22,21.5 19,31.5 16.5,34 13.5,34 7.5,31 4,27.5 2,23.5 2,17.5 5,12.5 12.5,5 15.5,3 24.5,2 28.5,4",
        ridge: "15,28,6 13,20,13 17,13,15 25,9,11 29,8,7",
        sides: "round",
        shine: "0.55,0.75",
      },
      {
        outline: "5.5,31 2,28.5 2,25.5 7,19.5 8,14.5 4,6.5 7.5,2 10.5,2 12.5,3 19,10.5 18,19.5 15,26.5 12.5,29 8.5,31",
        ridge: "5,28,3 10,24,7 14,18,9 14,11,8 11,5,4",
        sides: "round",
        shine: "0.2,0.9",
      },
      {
        outline:
          "20.5,2 25,7.5 25,12.5 24,14.5 21,18.5 12.5,26 8.5,26 6.5,25 2,20.5 2,19.5 4.5,17 10.5,15 15,9.5 15,4.5 17.5,2",
        ridge: "5,20,3 12,19,7 18,14,9 20,9,7 20,5,4",
        sides: "round",
        shine: "0.45,0.95",
      },
    ],
  },
  soft_venom: {
    ramp: ["#22073c", "#3f1263", "#5f2683", "#7c3897", "#9450aa", "#a660ba", "#bd78ce"],
    under: "#6d2f9c",
    gloss: 0.08,
    cmPerPixel: 1.15,
    holds: [
      {
        outline:
          "2,30.5 2,19.5 3,18.5 4,13.5 9.5,7 16.5,3 19.5,3 20.5,2 29.5,2 38.5,6 43,10.5 47,18.5 47,29.5 45,32.5 44,36.5 37.5,43 28.5,47 20.5,47 11.5,43 5,36.5",
        ridge: "24.5,24.5,19",
        sides: "round",
      },
      {
        outline:
          "2,17.5 5,11.5 11.5,5 18.5,2 27.5,2 34.5,5 40,9.5 44,18.5 44,26.5 43,27.5 43,30.5 40,35.5 32.5,42 27.5,44 18.5,44 10.5,40 5,34.5 3,30.5 3,26.5 2,25.5",
        ridge: "23,23,17",
        sides: "round",
        dish: "23.5,25,14,9",
      },
      {
        outline: "11.5,2 13.5,2 44,34.5 43,36.5 35.5,43 30.5,45 19.5,45 11.5,41 6,35.5 2,26.5 2,15.5 6,7.5",
        ridge: "13,3,2 13,11,12 16,19,18 21,27,20 29,33,16 36,36,9 43,36,2",
        sides: ["round", "slab"],
        shine: "0.03,0.97",
      },
      {
        outline:
          "32.5,2 35,7.5 35,14.5 34,15.5 33,20.5 26.5,27 24.5,27 21.5,29 14.5,29 7.5,26 2,19.5 2,18.5 6.5,14 30.5,2",
        ridge: "4,19,2 11,20.5,9 19,19,14 26,14,13 30,8,8 32,3,2",
        sides: ["round", "slab"],
        shine: "0.03,0.97",
      },
      {
        outline:
          "16.5,35 7.5,31 5,28.5 2,21.5 2,14.5 3,13.5 3,11.5 5,7.5 11.5,2 18,2.5 18,9.5 19,10.5 19,27.5 18,28.5 18,31.5",
        ridge: "17.5,4,4 17.5,10,11 17.5,18,14 17.5,26,11 17.5,32,4",
        sides: ["round", "slab"],
      },
      {
        outline: "17.5,2 18,32.5 13.5,33 7.5,30 5,27.5 2,21.5 2,13.5 4,9.5 9.5,4 13.5,2",
        ridge: "16.5,3,2 14,9,9 13,16,13 13.5,23,11 16.5,32,2",
        sides: ["round", "slab"],
        shine: "0.05,0.95",
      },
    ],
  },
  honeycomb: {
    ramp: ["#4a2f02", "#8f5d06", "#b37c0c", "#d49b14", "#efbb22", "#f8cc30", "#ffdd68"],
    under: "#cf8a10",
    gloss: 0.1,
    cmPerPixel: 1.05,
    holds: [
      {
        outline: "22,2 32,18 27,31 23,38 2,45 3,26 4,20",
        peaks: "23,20,15 10,22,11 10,31,10 20,31,12",
        faces: "0,6,8 0,8,7 0,7,1 6,5,4,9,8 7,8,9,10 1,7,10,3,2 9,4,3,10",
        bolts: "15,26",
      },
      {
        outline: "2,4 44,2 43,9 39,16 16,24 5,12",
        peaks: "26,13,12 26,16,11",
        faces: "0,1,6 0,6,7,4,5 1,2,3,7,6 7,3,4",
        bolts: "24,8.5",
      },
      {
        outline: "2,13 24,3 33,19 22,31 8,28 4,17",
        peaks: "18,21,14 19,26,9",
        faces: "0,1,6 1,2,6 6,2,3,7 7,3,4 0,6,7,4,5",
        bolts: "20.5,18",
      },
      {
        outline: "9,6 24,2 29,4 24,17 14,36 2,34 3,20 6,7",
        peaks: "10,17,10 15,17,12",
        faces: "0,1,2,9,8 2,3,4,9 8,9,4,5 7,0,8,5,6",
        bolts: "14,13",
      },
      { outline: "2,12 38,2 38,9 17,28", peaks: "20,17,13", faces: "0,1,4 0,4,3 4,1,2,3", bolts: "18,13.5" },
      {
        outline: "23,2 28,9 27,22 24,30 7,31 2,26",
        peaks: "21,23,12 15,25,9",
        faces: "5,0,6 0,1,2,6 6,2,3 5,6,7,4 7,6,3,4",
        bolts: "16,21",
      },
      {
        outline: "18,2 28,11 25,24 12,27 8,28 2,16",
        peaks: "16,20,13",
        faces: "5,0,6 0,1,6 6,1,2 6,2,3 5,6,3,4",
        bolts: "14,15",
      },
      {
        outline: "2,15 29,2 32,11 26,26 11,23",
        peaks: "18,21,12 23,19,9",
        faces: "0,1,5 0,5,4 1,6,5 1,2,3,6 5,6,3,4",
        bolts: "16.5,15.5",
      },
      { outline: "5,2 32,18 11,29 2,5", peaks: "13,21,12", faces: "0,1,4 4,1,2 0,4,2,3", bolts: "15,18" },
      {
        outline: "20,2 21,12 22,20 12,25 4,22 2,8",
        peaks: "12,17,11",
        faces: "5,0,6 0,1,2,6 6,2,3 5,6,3,4",
        bolts: "12,12",
      },
    ],
  },
  punch_city: {
    ramp: ["#1c0406", "#5a0c10", "#7a1013", "#981619", "#9f1a19", "#b82522", "#cb3630"],
    under: "#9c1a20",
    gloss: 0.15,
    cmPerPixel: 0.9,
    holds: [
      {
        outline:
          "2,41.5 3,36.5 6,32.5 6,30.5 8,27.5 19.5,16 30.5,9 45.5,2 49.5,2 52.5,4 57.5,5 67.5,10 74,15.5 74,18.5 53,39.5 53,40.5 47.5,45 43.5,45 42.5,46 33.5,46 32.5,47 10.5,47 9.5,46 6.5,46",
        ridge: "13,36,11 26,26,18 40,20,20 53,16,17 62,15,11",
        sides: "pillow",
        bolts: "6.5,41.5 47.5,4.5 70.5,17 47,42",
      },
      {
        outline:
          "57,6.5 57,11.5 51,25.5 49,27.5 46,33.5 40.5,39 38.5,39 33.5,42 30.5,42 26.5,44 23.5,44 22.5,45 15.5,46 14.5,47 6.5,47 3,43.5 2,41.5 2,32.5 3,31.5 4,22.5 5,21.5 8,10.5 13.5,3 25.5,3 26.5,2 49.5,2 50.5,3 53.5,3",
        ridge: "13,34,12 20,23,19 31,16,20 43,12,14",
        sides: "pillow",
        bolts: "14.5,6 53,7 7,43.5",
      },
      {
        outline:
          "2,36.5 2,29.5 3,28.5 4,23.5 7,18.5 17.5,8 26.5,2 41.5,3 42.5,4 50.5,6 54,9.5 54,17.5 53,18.5 52,25.5 47,35.5 39.5,44 35.5,45 25.5,41 12.5,40 11.5,39 4.5,39",
        ridge: "12,30,11 20,22,17 31,16,18 41,14,13",
        sides: "pillow",
        bolts: "28,4.5 50.5,10.5 5,35.5 36.5,41.5",
      },
      {
        outline:
          "52,4.5 52,9.5 51,10.5 50,15.5 41,33.5 35.5,39 16.5,39 15.5,38 11.5,38 6.5,36 2,31.5 2,23.5 3,22.5 3,19.5 6,14.5 11.5,9 22.5,5 30.5,4 31.5,3 37.5,3 38.5,2 48.5,2",
        ridge: "10,27,11 18,19,17 29,15,18 40,12,12",
        sides: "pillow",
        bolts: "49.5,5.5 36,35.5",
      },
      {
        outline:
          "47,4.5 47,8.5 43,15.5 43,17.5 39,24.5 39,26.5 37,30.5 34.5,33 31.5,33 30.5,34 14.5,34 13.5,33 7.5,33 2,28.5 3,19.5 7,13.5 12.5,8 14.5,8 24.5,4 30.5,4 31.5,3 35.5,3 36.5,2 43.5,2",
        ridge: "9,26,9 16,19,15 27,14,16 37,10,10",
        sides: "pillow",
        bolts: "43.5,6.5 32.5,29.5",
      },
      {
        outline:
          "51,6.5 51,9.5 45,18.5 39,24.5 39,25.5 28.5,35 24.5,35 23.5,34 18.5,33 13.5,30 11.5,30 9.5,28 6.5,27 2,22.5 3,18.5 5.5,16 24.5,7 31.5,2 46.5,3",
        ridge: "9,20,7 19,17,12 30,13,14 40,10,10",
        sides: "pillow",
        bolts: "33.5,4.5 47,7 4.5,21.5 28.5,31",
      },
      {
        outline:
          "2,26.5 2,22.5 7,13.5 18.5,2 25.5,2 26.5,3 31.5,4 35,6.5 36,11.5 35,12.5 34,19.5 31,25.5 27.5,29 23.5,31 10.5,31 9.5,30 4.5,29",
        ridge: "10,23,9 15,17,13 21,12,14 27,9,9",
        sides: "pillow",
        bolts: "19.5,5.5",
      },
      {
        outline:
          "2,21.5 2,18.5 5,14.5 5,12.5 14.5,2 20.5,2 21.5,3 23.5,3 29.5,6 33,9.5 33,16.5 32,17.5 31,23.5 29,27.5 25.5,31 17.5,31 11.5,28 9.5,28",
        ridge: "11,18,11 16,14,14 23,12,11",
        sides: "pillow",
        bolts: "15.5,5 29.5,10.5 23.5,28.5",
      },
      {
        outline:
          "32,9.5 32,16.5 28,24.5 24.5,28 22.5,28 21.5,29 11.5,29 8.5,27 6.5,27 3,23.5 3,21.5 2,20.5 2,11.5 4,6.5 7.5,3 9.5,3 10.5,2 22.5,3 28.5,6",
        ridge: "12,14,12 17,14,14 21,14,12",
        sides: "pillow",
      },
      {
        outline:
          "2,23.5 2,19.5 7.5,14 16.5,9 23.5,2 28.5,2 36.5,6 40,9.5 40,12.5 36,18.5 31.5,23 25.5,26 21.5,26 20.5,27 6.5,27",
        ridge: "9,21,7 17,17,11 25,12,12 32,10,8",
        sides: "pillow",
        bolts: "24.5,5 37,11.5",
      },
    ],
  },
  cherry_breakers: {
    ramp: ["#250000", "#6d0000", "#980202", "#b80303", "#d10505", "#ee2a24", "#fb8080"],
    under: "#8a0202",
    second: { ramp: ["#1a0000", "#4a0000", "#6a0000", "#850202", "#a80404", "#bb0808", "#d01010"], grit: true },
    bolt: "#3f9fb0",
    gloss: 0.2,
    cmPerPixel: 0.95,
    holds: [
      {
        outline:
          "65,10.5 68,18.5 68,24.5 66,28.5 58.5,35 52.5,38 46,44.5 41,52.5 33.5,59 24.5,60 19.5,58 16,54.5 13,47.5 3,36.5 2,33.5 2,24.5 4,20.5 7.5,17 11.5,15 19.5,15 23.5,13 28.5,13 47.5,2 56.5,3",
        ridge: "51,3,7 49,13,14 41,28,17 32,40,16 19,42,12 5,37,5",
        sides: ["scoop", "round"],
        second: "right",
        shine: "51,6 53,14 47,19 42,24",
        bolts: "56,9.5,1 40,32,1 8.5,37.5,1 19.5,47.5,1",
      },
      {
        outline:
          "65,41.5 58.5,49 55.5,50 49.5,50 47.5,49 41.5,43 30.5,35 15.5,25 5.5,20 2,15.5 2,10.5 4,6.5 8.5,2 14.5,2 16.5,3 38.5,20 60.5,32 65,37.5",
        ridge: "15,3,6 18,12,12 28,20,14 42,29,14 54,35,12 64,35,5",
        sides: ["round", "scoop"],
        second: "left",
        shine: "15,8 22,16 32,23 47,32 60,36",
        bolts: "8,10,1 32.5,28,1 56.5,44,1",
      },
      {
        outline:
          "9.5,2 15.5,2 19,5.5 20,7.5 20,24.5 23.5,29 26.5,31 41.5,30 45,33.5 46,39.5 44,43.5 40.5,47 33.5,47 32.5,46 11.5,47 6,42.5 4,22.5 2,16.5 2,9.5 3,7.5",
        ridge: "17,3,6 13.5,14,12 12.5,27,13 14,34,13 20,38,13 30,37,12 38,34,10 43,31,5",
        sides: ["round", "scoop"],
        second: "left",
        shine: "15,5 14,13 12.5,20 12.5,32 17,37 25,38 35,36 41,33",
        bolts: "10,8,1 11,40,1 40,39,1",
      },
      {
        outline: "27,2 31,5 36,24 42,45 37,44 14,41 3,36 3,33 14,18",
        peaks: "26,27,16",
        faces: "0,1,9 1,2,3,9 3,4,5,6,9 6,7,9 7,8,0,9",
        second: "1",
        shine: "29,5 26,20 25,26 30,33 41,43",
        bolts: "19.5,21.5,1",
      },
      {
        outline:
          "2,28.5 2,24.5 5.5,21 14.5,16 21,9.5 23,5.5 26.5,2 31.5,2 35,4.5 38,10.5 37,21.5 34,27.5 28.5,33 26.5,33 21.5,36 13.5,36 6.5,33",
        ridge: "29,3,5 28,13,12 21,22,13 12,25,10 3,24,4",
        sides: ["scoop", "round"],
        second: "right",
        shine: "30,5 30,11 27,16",
        bolts: "33,16.5,1 25,25,1 9,30,1",
      },
    ],
  },
  mint_fire: {
    ramp: ["#00264f", "#004a75", "#0068a0", "#0085b4", "#089cc4", "#2cb2d0", "#78d8ea"],
    under: "#005c90",
    logo: "#ffb81c",
    gloss: 0.15,
    cmPerPixel: 0.85,
    holds: [
      {
        outline:
          "60.5,61 56.5,61 55.5,60 51.5,60 44.5,58 42,55.5 36,41.5 32.5,38 23.5,34 14.5,34 11.5,33 8,29.5 8,27.5 3,20.5 2,15.5 7.5,11 24.5,2 27.5,2 32.5,5 54.5,27 65,35.5 64,55.5 63,58.5",
        ridge: "6,19,7 20,25,12 32,33,14 44,45,12 57,57,7",
        shine: "7,21 17,25 25,29",
        bolts: "25,7 7,17 14,29 61,38 46,54 58,56",
        logo: "48,26 50,28 52,29.5 54,31",
        sides: "bevel",
      },
      {
        outline:
          "83,6.5 83,10.5 80,19.5 76.5,24 70.5,26 27.5,48 22.5,47 16.5,42 6.5,36 2,31.5 2,29.5 18.5,15 24.5,15 32.5,18 44.5,18 45.5,17 48.5,17 50.5,15 54.5,14 66.5,2 72.5,2 73.5,3 80.5,4",
        ridge: "6,30,6 25,31,12 40,28,13 55,22,12 71,9,7",
        shine: "9,30 17,31 26,31",
        bolts: "21,19 6.5,31 26,43 74,7 77,15",
        logo: "39,39 41,38 43,37 45,36",
        sides: "bevel",
      },
      {
        outline:
          "47,5.5 47,8.5 43,20.5 42,35.5 39.5,38 36.5,37 14.5,37 2,20.5 2,18.5 7.5,13 18.5,14 21.5,12 24.5,12 32.5,8 39.5,2 42.5,2",
        ridge: "41,6,5 32,16,12 30,27,12 29,33,8",
        shine: "7,20 11,20",
        bolts: "42,6 7,17 15.5,33 38,33",
        logo: "29,33.5 32,33.5 34,33.5",
        sides: "bevel",
      },
      {
        outline:
          "66,6.5 66,9.5 61.5,16 57.5,16 56.5,17 46.5,19 32.5,27 25.5,28 10.5,37 5.5,36 2,32.5 2,29.5 10,21.5 12,17.5 17.5,13 33.5,9 47.5,2 58.5,3 59.5,4 62.5,4",
        ridge: "7,31,5 18,24,10 33,18,12 48,11,12 62,8,6",
        shine: "7,30 12,26 17,24",
        bolts: "18.5,18 50,5.5 7,32 34,22.5 59.5,12",
        sides: "bevel",
      },
      {
        outline:
          "2,27.5 2,24.5 7,17.5 9,8.5 12.5,2 18.5,2 19.5,3 32.5,3 33.5,2 37.5,2 41,5.5 41,7.5 43,10.5 49,16.5 49,18.5 44.5,24 41.5,24 37.5,22 25.5,22 17.5,25 10.5,31 4.5,30",
        ridge: "35,6,6 30,12,12 22,19,11 8,27,5",
        shine: "11,8 10,16 7,23",
        bolts: "15,5.5 37,5.5 43,19 7,27",
        logo: "26,6.5 28,6.5 30,6",
        sides: "bevel",
      },
      {
        outline:
          "2,6.5 4.5,4 9.5,2 11.5,2 17.5,6 26.5,6 32.5,8 40.5,7 43.5,5 45.5,5 48,7.5 50,16.5 40.5,25 37.5,27 35.5,27 24.5,22 21.5,22 16.5,20 11.5,20",
        ridge: "6,8,6 20,10,11 32,13,12 40,18,7",
        shine: "8,9.5 20,10.5 30,12",
        bolts: "8,7 12.5,16 45,11 36.5,23",
        logo: "29,20.5 31,21.5 33,22",
        sides: "bevel",
      },
      {
        outline:
          "45,4.5 45,6.5 38,18.5 37,24.5 34.5,28 24.5,29 18.5,31 14.5,34 12.5,34 2,22.5 2,18.5 4.5,16 18.5,15 24.5,12 26.5,12 37.5,2 41.5,2",
        ridge: "40,5,5 32,13,11 26,20,12 25,26,7",
        shine: "12,20 14,23",
        bolts: "39,6.5 6.5,19.5 13.5,29 32,24",
        logo: "24.5,25.5 26,25.5 28,25.5",
        sides: "bevel",
      },
      {
        outline: "6.5,45 2,39.5 3,29.5 4,28.5 4,17.5 3,16.5 2,6.5 6.5,2 11.5,2 17.5,5 20,7.5 19,36.5 15.5,40",
        ridge: "6,7,5 7.5,14,9 7.5,31,9 6,40,5",
        shine: "6.5,8 7,14 7,35 5.5,38",
        bolts: "6.5,6.5 16,10 14,35 6.5,40",
        logo: "16.5,12 16.5,14 16,17",
        sides: "bevel",
      },
      {
        outline:
          "39.5,35 34.5,35 29,29.5 27,24.5 21.5,19 12.5,16 7.5,17 2,10.5 4.5,8 16.5,2 22.5,7 34.5,12 37,14.5 37,22.5 39,29.5 41,31.5 41,33.5",
        ridge: "6,10,5 16,10,9 25,17,10 31,25,9 36,31,5",
        shine: "7,10 16,10 25,16 32,26",
        bolts: "16,6.5 7.5,12 33,17 36,31",
        logo: "26,11.5 28,12.5 30,14",
        sides: "bevel",
      },
      {
        outline:
          "2,3.5 3.5,2 13.5,3 14.5,4 20.5,3 28.5,7 29,8.5 28,10.5 24,15.5 23,21.5 20.5,24 17.5,24 15,21.5 12,14.5 2,6.5",
        ridge: "5,5,4 12,9,8 17,15,8 19,20,4",
        shine: "8,7 13,11 16,16",
        bolts: "5.5,5 22,10 19.5,20",
        sides: "bevel",
      },
      {
        outline: "2,23.5 2,21.5 4.5,19 7.5,18 14,11.5 16,5.5 18.5,2 22.5,2 24,3.5 24,7.5 26,14.5 17.5,24 4.5,26",
        ridge: "6,22,4 13,17,7 18,10,8 21,4,4",
        shine: "10,19 15,14 18,9",
        bolts: "20.5,6 15,21 5.5,22.5 18,18.5",
        logo: "21,13 21,15 20,17",
        sides: "bevel",
      },
    ],
  },
  green_undies: {
    ramp: ["#0c3a18", "#185a28", "#23702a", "#3c963a", "#5ab743", "#8cd85f", "#b0f082"],
    under: "#1f6a35",
    gloss: 0.1,
    cmPerPixel: 0.9,
    holds: [
      {
        outline:
          "60,16.5 60,24.5 55.5,29 50.5,31 45.5,31 42.5,33 39.5,33 32.5,36 17.5,49 11.5,49 7,44.5 5,40.5 3,34.5 3,30.5 2,29.5 3,15.5 4,13.5 12.5,6 21.5,3 26.5,3 27.5,2 43.5,2 44.5,3 47.5,3 52.5,6 56,9.5",
        ridge: "12,41,12 15,28,14 25,18,15 40,15,15 53,19,13",
        sides: ["wall", "mesa"],
        shine: "5,26 7,17 14,10 25,6 36,4.5",
        bolts: "9,16 27,18,1 55,18 12,41",
      },
      {
        outline:
          "57,26.5 53.5,30 44.5,34 37.5,34 26.5,27 17.5,27 12.5,30 7.5,30 4,26.5 2,22.5 2,13.5 4,9.5 8.5,5 43.5,2 45.5,3 53,11.5 57,20.5",
        ridge: "8,21,11 13,14,12 26,13,13 40,14,13 47,20,12 45,27,11",
        sides: ["wall", "mesa"],
        shine: "12,6.5 24,6 36,4.5",
        bolts: "10,11 27,12,1 43,7 53,22 9.5,22.5 42,28",
      },
      {
        outline:
          "2,8.5 4.5,5 10.5,3 30.5,2 34.5,4 51,21.5 53,24.5 52,30.5 49.5,33 43.5,36 34.5,37 22.5,26 5.5,20 2,14.5",
        ridge: "7,12,11 20,12,12 30,17,13 39,23,12 48,28,10",
        sides: "wall",
        shine: "11,8 19,9 30,13",
        bolts: "7,11 27,15,1 48,28",
      },
      {
        outline: "2,6.5 6.5,2 12.5,2 18.5,5 28.5,7 31,9.5 31,13.5 19.5,27 13.5,27 9,23.5 5,17.5 2,10.5",
        ridge: "8,8,10 14,13,11 18,14,11 25,12,10",
        sides: ["wall", "mesa"],
        shine: "8,7 16,9 25,9.5",
        bolts: "8,7 15,14,1 25,12 15,22",
      },
      {
        outline:
          "6.5,32 3,28.5 4,14.5 2,11.5 2,8.5 6.5,3 9.5,2 16.5,8 20.5,10 23.5,10 26,13.5 26,17.5 23,20.5 22,23.5 16.5,29 9.5,32",
        ridge: "8,8,10 12,17,11 9,26,10",
        sides: ["mesa", "wall"],
        shine: "8,12 9.5,18 7,27",
        bolts: "8,8 13,18,1 21,15 9,26",
      },
      {
        outline:
          "29,20.5 25.5,24 19.5,24 14.5,22 13.5,23 6.5,23 2,17.5 2,11.5 4,7.5 8.5,3 10.5,2 17.5,2 26,9.5 29,16.5",
        ridge: "8,17,10 11,12,11 18,12,11 23,19,10",
        sides: ["wall", "mesa"],
        shine: "6.5,14 9,8 14,5.5 18,5.5",
        bolts: "15,12,1 8,17 23,19",
      },
      {
        outline: "31,16.5 26.5,21 19.5,24 9.5,23 5,17.5 4,12.5 2,10.5 2,6.5 5.5,3 10.5,2 19.5,8 28.5,10 31,12.5",
        ridge: "7,8,10 15,14,11 26,16,10",
        sides: ["wall", "mesa"],
        shine: "9,6.5 15,10 24,13.5",
        bolts: "7,8 15,15,1 26,16",
      },
      {
        outline: "30,4.5 30,9.5 27,15.5 24.5,18 21.5,18 18.5,16 14.5,16 8.5,19 2,9.5 2,5.5 6.5,2 11.5,2 12.5,3 26.5,2",
        ridge: "7,8,10 16,9,11 25,8,10",
        sides: ["wall", "mesa"],
        bolts: "7,8 16,9,1 26,8",
      },
    ],
  },
  lynx: {
    ramp: ["#4a2a12", "#8a5730", "#b37644", "#cd8f5a", "#e5ab78", "#f0bd88", "#f8d3a4"],
    under: "#c98a55",
    second: { ramp: ["#04080b", "#0a1015", "#0f171d", "#131b21", "#1b252b", "#222d33", "#2b373e"], grit: false },
    gloss: 0.05,
    cmPerPixel: 1.05,
    holds: [
      {
        number: 1,
        outline: "7,12 56,2 58,3 59,16 18,47 7,46 2,41",
        peaks: "20,22,15 30,15,16 42,9,12 10,33,9",
        faces: "0,1,2 0,2,9,8,7 0,7,10,6 5,6,10 5,10,7,4 4,7,8 4,8,9,3 3,9,2",
        second: "3 4 5 6 7",
      },
      {
        number: 2,
        outline: "2,3 8,2 19,3 26,10 40,31 53,50 53,57 50,63 46,62 36,53 7,33 3,28",
        peaks: "16,9,8 26,17,10 36,30,11 46,43,8 23,23,16 37,35,15",
        faces:
          "0,12,13,16 0,16,10,11 13,14,17,16 14,15,17 15,5,6,7,17 17,7,8 16,17,8,9 16,9,10 0,1,2,12 12,2,3,13 13,3,4,14 14,4,15 4,5,15",
        second: "8 9 10 11 12",
      },
      {
        number: 5,
        outline: "9,3 20,2 26,6 36,14 43,23 44,31 32,41 3,20 4,12",
        peaks: "22,9,11 31,17,15 38,25,13",
        faces: "0,1,9 1,2,9 2,3,10,9 3,4,11,10 4,5,11 8,0,9 8,9,10 8,10,7 7,10,11,6 11,5,6",
        second: "5 6 7 8 9",
      },
      {
        number: 6,
        outline: "7,2 43,2 48,15 40,27 13,27 2,15",
        peaks: "13,15,14 41,15,14",
        faces: "0,1,7,6 0,6,5 1,2,7 5,6,4 6,7,3,4 7,2,3",
        second: "3 4 5",
      },
      {
        number: 8,
        outline: "2,17 11,9 13,6 20,2 30,2 33,4 38,13 15,37 13,36 3,31",
        peaks: "15,24,15 18,16,17 24,10,15 32,9,9",
        faces: "9,0,10 7,8,9,10 0,1,11,10 1,2,3,12,11 3,4,13,12 4,5,6,13 7,10,11,12,13,6",
        second: "6",
      },
      {
        number: 9,
        outline: "9,12 16,12 36,2 39,2 40,9 14,36 2,33 3,30",
        peaks: "27,17,11 20,24,12 16,30,9",
        faces: "0,1,9 1,2,8,9 2,3,4,8 0,9,10,7 7,10,5,6 4,8,9,10,5",
        second: "5",
      },
      {
        number: 11,
        outline: "2,22 29,4 31,2 36,2 39,6 27,25 22,31 13,33 2,33",
        peaks: "11,23,9 19,18,13 26,11,10",
        faces: "1,11,10,9,0 1,2,11 2,3,4,11 11,4,5,10 5,6,10 10,6,7,9 7,8,0,9",
        second: "0 1",
      },
      {
        number: 13,
        outline: "2,12 19,2 23,2 33,5 33,14 10,31 6,31 2,28",
        peaks: "12,19,13 23,11,13",
        faces: "0,1,9,8 1,2,3,9 0,8,7 7,8,5,6 8,9,4,5 9,3,4",
        second: "3 4 5",
      },
      {
        number: 16,
        outline: "6,11 25,2 33,2 34,8 32,16 14,26 8,25 2,20",
        peaks: "12,15,13 24,9,12",
        faces: "7,0,8 0,1,9,8 1,2,9 7,8,5,6 8,9,4,5 9,2,3,4",
        second: "3 4 5",
      },
      {
        number: 17,
        outline: "13,2 40,2 42,3 42,9 12,21 9,21 3,16 2,14",
        peaks: "14,10,11 30,6,9",
        faces: "7,0,8 0,1,9,8 1,2,3,9 8,9,3,4 8,4,5,6,7",
        second: "0 1",
      },
      {
        number: 18,
        outline: "2,14 11,10 30,2 36,2 36,4 20,25 2,25",
        peaks: "13,17,12 24,10,9",
        faces: "0,1,7 1,2,8,7 2,3,8 0,7,6 6,7,5 7,8,4,5 8,3,4",
        second: "4 5 6",
      },
      {
        number: 19,
        outline: "2,9 13,2 18,2 39,12 40,15 36,18 11,17 4,14",
        peaks: "9,14,8 34,15,7 14,10,12 27,11,11",
        faces: "0,1,10 1,2,10 2,3,11,10 11,3,4,9 0,10,8,7 10,11,9,8 7,8,6 8,9,5,6 9,4,5",
        second: "6 7 8",
      },
      {
        number: 20,
        outline: "15,4 25,2 32,2 32,12 11,28 6,29 2,27 5,22",
        peaks: "14,15,12 24,7,11",
        faces: "7,0,8 0,1,9,8 1,2,9 6,7,8,4,5 8,9,3,4 9,2,3",
        second: "3 4 5",
      },
    ],
    // Lookalikes no longer in the set, for anyone who already owns one:
    // the hold it matches, turned this many degrees, at this size.
    twins: {
      3: [6, 180, 1.09],
      4: [8, 180, 1.22],
      7: [6, 325, 0.98],
      10: [6, 355, 0.76],
      12: [13, 15, 1.01],
      14: [16, 225, 1.06],
      15: [13, 80, 0.93],
    },
  },
};
for (const [setId, set] of Object.entries(SCULPTED_SETS)) {
  const toRgb = (c) => c && [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const paint = {
    ramp: set.ramp.map(toRgb),
    under: toRgb(set.under),
    second: set.second && { ...set.second, ramp: set.second.ramp.map(toRgb) },
    bolt: toRgb(set.bolt),
    logo: toRgb(set.logo),
    gloss: set.gloss,
  };
  set.holds.forEach((texts, i) => {
    const hold = { ...texts };
    for (const key of ["outline", "peaks", "faces", "bolts", "logo", "shine"]) hold[key] = numbers(texts[key]);
    hold.ridge = smoothLine(numbers(texts.ridge));
    hold.dish = numbers(texts.dish)[0];
    const [width, tall] = [0, 1].map((axis) => {
      const along = hold.outline.map((p) => p[axis]);
      return Math.max(...along) - Math.min(...along);
    });
    let mesh = null;
    HOLD_MODELS[`${setId}_${texts.number || i + 1}`] = {
      ...paint,
      cm: width * set.cmPerPixel,
      long: Math.max(width, tall) * set.cmPerPixel,
      get mesh() {
        return (mesh =
          mesh || finishMesh(hold.peaks.length ? facetedMesh(hold) : sculptedMesh(hold), paintedDots(hold, paint)));
      },
    };
  });
  for (const [number, [like, turn, size]] of Object.entries(set.twins || {})) {
    const other = HOLD_MODELS[`${setId}_${like}`];
    let mesh = null;
    HOLD_MODELS[`${setId}_${number}`] = {
      ...paint,
      cm: other.cm * size,
      get long() {
        return longSide(this);
      },
      get mesh() {
        if (mesh) return mesh;
        const { points, dots } = other.mesh;
        const turned = points.slice();
        for (let o = 0; o < points.length; o += 3) turned.set(turnPoint(points.subarray(o, o + 3), turn), o);
        return (mesh = {
          ...other.mesh,
          points: turned,
          dots: dots.map(([point, color]) => [turnPoint(point, turn), color]),
        });
      },
    };
  }
}

/* --------------------------- GYM HOLDS ------------------------------ */
/* The single holds, 80 plus the legendary macros: shapes you find in any climbing gym. A shape has no
   color of its own. Each copy gets one of HOLD_COLORS when it is found or
   bought (see fromCatalog), saved on the item as `color`. */
const HOLD_COLORS = {
  yellow: { name: "Yellow", ramp: ["#5a3300", "#9a6200", "#cf9200", "#eeb60e", "#ffd52e", "#ffe66b", "#fff6bd"] },
  orange: { name: "Orange", ramp: ["#4f1500", "#8c2c00", "#c24a04", "#e8680f", "#ff8a24", "#ffab54", "#ffdcaa"] },
  red: { name: "Red", ramp: ["#38040c", "#6d0a14", "#a01420", "#c92230", "#e8383f", "#f86a66", "#ffb9ae"] },
  pink: { name: "Pink", ramp: ["#4c0730", "#8a1457", "#c02a7c", "#e0489b", "#f76fb7", "#ff9bcf", "#ffd5ea"] },
  purple: { name: "Purple", ramp: ["#1f0b45", "#3b1a78", "#5930a8", "#7647cd", "#9566e8", "#b692f7", "#dfcdff"] },
  blue: { name: "Blue", ramp: ["#07164a", "#0f2c80", "#1a48b4", "#2867d9", "#4189f2", "#73aefb", "#c0dfff"] },
  teal: { name: "Teal", ramp: ["#032c33", "#06525a", "#0b7a80", "#14a09f", "#2bc4ba", "#6fdfd0", "#c4f7ea"] },
  green: { name: "Green", ramp: ["#06290f", "#0e4d1e", "#18742c", "#28993b", "#45bd52", "#7dd97c", "#c9f5bd"] },
  lime: { name: "Lime", ramp: ["#2b3a00", "#527000", "#7ea000", "#a5c90c", "#c8ea2e", "#def770", "#f5ffc6"] },
  white: { name: "White", ramp: ["#4b4a5c", "#7d7c90", "#a8a7b8", "#cac9d5", "#e6e5ec", "#f4f3f7", "#ffffff"] },
  grey: { name: "Grey", ramp: ["#1e2028", "#393d49", "#565c6b", "#747b8b", "#949baa", "#b5bbc6", "#dfe3e9"] },
  black: { name: "Black", ramp: ["#08080c", "#121218", "#1c1d25", "#282a34", "#363944", "#4f5360", "#8b909d"] },
};

/* Tools for the shapes below. Outlines are distances: negative inside. */
const disc = (x, y, r) => Math.hypot(x, y) - r;
const box = (x, y, w, h, r = 0.12) => {
  const a = Math.abs(x) - w + r;
  const b = Math.abs(y) - h + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};
const poly = (x, y, corners, r = 0) => {
  const [d] = nearestOnLine(corners, true, x, y);
  return (insideOutline(corners, x, y) ? -d : d) - r;
};
const arc = (x, y, radius, from, to, r) => {
  const middle = (from + to) / 2;
  let a = (Math.atan2(y, x) * 180) / Math.PI;
  a = middle + ((((a - middle) % 360) + 540) % 360) - 180;
  const b = (Math.max(from, Math.min(to, a)) * Math.PI) / 180;
  return Math.hypot(x - radius * Math.cos(b), y - radius * Math.sin(b)) - r;
};
/* Rises `high` from the outline over a rounded edge `r` wide. */
const swell = (d, high, r) => (d >= 0 ? 0 : (high * rounded(d, r)) / r);
/* 1 inside an oval, 0 outside, with a soft rim. */
const hollow = (x, y, a, b, soft = 0.2) => 1 - smoothstep(1 - soft, 1 + soft, Math.hypot(x / a, y / b));
/* Slopes from `low` at one line to `high` at another. */
const slope = (v, from, to, low, high) => lerp(low, high, Math.max(0, Math.min(1, (v - from) / (to - from))));
const spun = (x, y, degrees) => {
  const a = (degrees * Math.PI) / 180;
  return [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)];
};
/* A jug's bowl: hollow above the lip line, closed at the ends. */
const bowl = (x, y, lip, end, deep) =>
  1 - deep * smoothstep(lip, lip + 0.13, y) * (1 - smoothstep(end - 0.12, end + 0.06, Math.abs(x)));

/* A smooth stone: a curved outline through a few points, puffed up like a
   cushion. `power` below 0.5 flattens the top, above 0.5 makes it peak. */
const PUFF_CELLS = 56;
const puffed = (corners) => {
  // Runs past the start on both ends, so the curve closes without a corner.
  const line = smoothLine([corners.at(-1), ...corners, corners[0], corners[1]]).slice(4, 4 + corners.length * 4);
  const side = PUFF_CELLS + 1;
  const step = 2.2 / PUFF_CELLS;
  const inside = new Uint8Array(side * side);
  for (let j = 1; j < side - 1; j++) {
    for (let i = 1; i < side - 1; i++)
      inside[j * side + i] = insideOutline(line, -1.1 + i * step, -1.1 + j * step) ? 1 : 0;
  }
  // Settles into the shape a stretched skin takes under even pressure.
  const u = new Float32Array(side * side);
  for (let pass = 0; pass < 130; pass++) {
    for (let i = side; i < u.length - side; i++) {
      if (inside[i]) u[i] += 1.85 * ((u[i - 1] + u[i + 1] + u[i - side] + u[i + side] + 1) / 4 - u[i]);
    }
  }
  const top = Math.max(...u);
  return (x, y) => {
    if (!insideOutline(line, x, y)) return 0;
    const a = (x + 1.1) / step;
    const b = (y + 1.1) / step;
    const i = Math.max(0, Math.min(side - 2, Math.floor(a)));
    const j = Math.max(0, Math.min(side - 2, Math.floor(b)));
    const n = j * side + i;
    const value = lerp(lerp(u[n], u[n + 1], a - i), lerp(u[n + side], u[n + side + 1], a - i), b - j) / top;
    return Math.max(0.004, value);
  };
};
/* `carve(h, x, y)` shapes the stone further: lips, scoops, leaning faces. */
const stone = (corners, high, power = 0.5, carve = (h) => h) => {
  let puff = null;
  return (x, y) => {
    puff = puff || puffed(corners);
    const p = puff(x, y);
    return p ? Math.max(0.03, carve(high * Math.pow(p, power), x, y)) : 0;
  };
};
/* A soft thumb-pressed hollow, turned by `degrees`. */
const scoop = (x, y, cx, cy, a, b, degrees = 0) => {
  const [u, v] = spun(x - cx, y - cy, degrees);
  const t = Math.hypot(u / a, v / b);
  return t < 1 ? (1 - t * t) ** 1.5 : 0;
};
/* Falls away past a line: 0 before it, 1 once `width` beyond. */
const past = (v, line, width) => smoothstep(line, line + width, v);

/* A flat rim around a macro, where its screws go. */
const flange = (h) => Math.max(0.045, (h - 0.3) * 1.6);
/* Spots in a circle. */
const ring = (count, radius, cx, cy, turn) =>
  Array.from({ length: count }, (_, i) => {
    const a = ((turn + (i * 360) / count) * Math.PI) / 180;
    return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
  });

/* id: [name, size in cm along its longer side, height above the wall, bolt, slick, details].
   Shapes cover -1..1 with y up. `bolt` is the hole's place, or null.
   `slick` says where a dual-texture hold is glossy instead of grippy.
   `details` are only on the legendary macros, see there. */
const GYM_HOLDS = {
  common: {
    // Foot chips
    crescent_chip: [
      "Crescent Chip",
      8,
      (x, y) => swell(Math.max(disc(x, y, 0.98), 0.62 - Math.hypot(x, y - 0.55)), 0.5, 0.26),
    ],
    square_chip: ["Square Chip", 7, (x, y) => swell(box(x, y, 0.9, 0.9, 0.2), 0.55, 0.22)],
    wedge_chip: [
      "Wedge Chip",
      8,
      (x, y) =>
        Math.min(
          swell(
            poly(
              x,
              y,
              [
                [-0.9, -0.7],
                [0.9, -0.7],
                [0.35, 0.7],
                [-0.35, 0.7],
              ],
              0.08
            ),
            0.9,
            0.12
          ),
          slope(y, -0.75, 0.6, 0.12, 0.75)
        ),
    ],
    bar_chip: ["Bar Chip", 9, (x, y) => swell(capsule(x, y, -0.62, 0, 0.62, 0, 0.36), 0.42, 0.34)],
    half_moon_chip: ["Half Moon Chip", 9, (x, y) => swell(Math.max(disc(x, y - 0.35, 0.98), y - 0.35), 0.5, 0.3)],
    // Crimps and edges
    flat_edge: ["Flat Edge", 13, (x, y) => (box(x, y, 1, 0.34, 0.08) < 0 ? slope(y, -0.34, 0.26, 0.12, 0.44) : 0)],
    thumb_edge: [
      "Thumb Catch Edge",
      14,
      (x, y) => {
        const d = capsule(x, y, -0.7, 0, 0.5, 0, 0.27);
        return Math.max(
          d < 0 ? Math.min(swell(d, 0.5, 0.14), slope(y, -0.27, 0.12, 0.1, 0.46)) : 0,
          0.72 * Math.sqrt(Math.max(0, 1 - ((x - 0.62) ** 2 + (y + 0.06) ** 2) / 0.14))
        );
      },
    ],
    micro_crimp: [
      "Micro Crimp",
      9,
      (x, y) => Math.max(swell(ellipse(x, y, 1, 0.5), 0.14, 0.14), box(x, y - 0.06, 0.66, 0.13, 0.08) < 0 ? 0.36 : 0),
    ],
    incut_crimp: [
      "Incut Crimp",
      13,
      (x, y) => swell(box(x, y, 1, 0.42, 0.22), 0.5, 0.16) * bowl(x, y, 0.06, 0.84, 0.72),
    ],
    smile_crimp: [
      "Smile Crimp",
      14,
      (x, y) => {
        const d = arc(x, y - 0.75, 0.98, 205, 335, 0.23);
        return d < 0 ? Math.min(swell(d, 0.55, 0.12), slope(Math.hypot(x, y - 0.75), 1.21, 0.8, 0.12, 0.5)) : 0;
      },
    ],
    split_crimp: [
      "Split Crimp",
      14,
      (x, y) => {
        const d = box(Math.abs(x) - 0.56, y, 0.42, 0.32, 0.1);
        return Math.max(
          d < 0 ? slope(y, -0.32, 0.24, 0.12, 0.5) : 0,
          swell(box(x, y + 0.08, 0.9, 0.2, 0.1), 0.12, 0.08)
        );
      },
    ],
    wavy_edge: [
      "Wavy Edge",
      15,
      (x, y) => {
        const v = y - 0.13 * Math.sin(x * 6.2);
        return box(x, v, 1, 0.27, 0.12) < 0 ? slope(v, -0.27, 0.2, 0.1, 0.46) : 0;
      },
    ],
    chevron_crimp: [
      "Chevron Crimp",
      13,
      (x, y) => {
        const v = y + 0.45 - 0.75 * (1 - Math.abs(x));
        return Math.abs(x) < 0.98 && Math.abs(v) < 0.3 ? slope(v, -0.3, 0.26, 0.1, 0.52) : 0;
      },
    ],
    // Small jugs
    mini_jug: [
      "Mini Jug",
      14,
      (x, y) => swell(ellipse(x, y, 1, 0.72), 0.72, 0.42) * bowl(x, y, 0.08 + 0.2 * x * x, 0.66, 0.8),
    ],
    cup_jug: ["Cup Jug", 12, (x, y) => swell(disc(x, y, 0.95), 0.8, 0.4) * (1 - 0.82 * hollow(x, y - 0.24, 0.6, 0.46))],
    mail_slot: [
      "Mail Slot",
      17,
      (x, y) =>
        swell(box(x, y, 1, 0.5, 0.2), 0.55, 0.2) *
        (1 - 0.85 * smoothstep(0.03, -0.05, box(x, y - 0.06, 0.74, 0.15, 0.12))),
    ],
    bean_jug: [
      "Bean Jug",
      15,
      (x, y) =>
        swell(arc(x, y + 0.55, 0.72, 25, 155, 0.36), 0.66, 0.26) *
        (1 - 0.72 * smoothstep(0.02, 0.12, Math.hypot(x, y + 0.55) - 0.76) * (1 - smoothstep(0.42, 0.62, Math.abs(x)))),
    ],
    // Small pinches
    blade_pinch: [
      "Blade Pinch",
      13,
      (x, y) => (ellipse(x, y, 0.36, 1) < 0 ? Math.max(0.1, 0.78 * Math.sqrt(1 - y * y * 0.9) - 2.1 * Math.abs(x)) : 0),
    ],
    block_pinch: [
      "Block Pinch",
      12,
      (x, y) =>
        box(x, y, 0.5, 0.96, 0.06) < 0 ? Math.min(0.62, (0.52 - Math.abs(x)) * 3.4, (1 - Math.abs(y)) * 3) : 0,
    ],
    // Small pockets
    mono: [
      "Mono Pocket",
      11,
      (x, y) => swell(disc(x, y, 0.95), 0.6, 0.4) * (1 - 0.92 * hollow(x, y - 0.12, 0.27, 0.27, 0.25)),
      null,
    ],
    two_finger: [
      "Two Finger Pocket",
      13,
      (x, y) => swell(ellipse(x, y, 1, 0.78), 0.62, 0.38) * (1 - 0.92 * hollow(x, y - 0.06, 0.46, 0.24, 0.25)),
      null,
    ],
    // Knobs
    knob: ["Knob", 10, (x, y) => 1.05 * Math.sqrt(Math.max(0, 1 - (x * x + y * y) / 0.9)), null],
    egg: [
      "Egg",
      12,
      (x, y) => {
        const w = 0.66 - 0.16 * y;
        const t = Math.hypot(x / w, y / 0.98);
        return t < 1 ? 0.75 * Math.sqrt(1 - t * t) : 0;
      },
    ],
    pebble: [
      "Pebble",
      12,
      (x, y) => {
        const a = Math.atan2(y, x);
        return swell(
          disc(x, y / 0.8, 0.88 + 0.09 * Math.sin(a * 2 + 1) + 0.05 * Math.sin(a * 3)),
          0.55 + 0.14 * x,
          0.6
        );
      },
    ],
    // Smooth, modern shapes
    bean_chip: [
      "Bean Chip",
      9,
      stone(
        [
          [-0.95, -0.1],
          [-0.6, 0.5],
          [0.1, 0.38],
          [0.7, 0.5],
          [0.95, 0],
          [0.5, -0.5],
          [-0.4, -0.55],
        ],
        0.5
      ),
    ],
    slick_chip: [
      "Slick Chip",
      8,
      stone(
        [
          [-0.9, 0.1],
          [-0.3, 0.85],
          [0.6, 0.7],
          [0.92, -0.1],
          [0.3, -0.8],
          [-0.6, -0.65],
        ],
        0.55,
        0.4
      ),
      null,
      (x, y) => y > 0.1 + 0.4 * x,
    ],
    soft_edge: [
      "Soft Edge",
      15,
      stone(
        [
          [-1, -0.05],
          [-0.6, 0.27],
          [0.2, 0.32],
          [0.9, 0.2],
          [0.98, -0.1],
          [0.3, -0.34],
          [-0.6, -0.3],
        ],
        0.5,
        0.42,
        (h, x, y) => h * (1 - 0.72 * past(y, 0.05 + 0.05 * x, 0.2))
      ),
    ],
    lip_crimp: [
      "Lip Crimp",
      14,
      stone(
        [
          [-0.98, 0.3],
          [-0.4, 0.42],
          [0.4, 0.42],
          [0.98, 0.3],
          [0.6, -0.3],
          [0, -0.5],
          [-0.6, -0.3],
        ],
        0.5,
        0.5,
        (h, x, y) => h * (1 - 0.8 * past(y, 0.02 + 0.2 * x * x, 0.18))
      ),
    ],
    ear_jug: [
      "Ear Jug",
      15,
      stone(
        [
          [-0.9, 0.2],
          [-0.45, 0.72],
          [0.3, 0.75],
          [0.9, 0.35],
          [0.75, -0.3],
          [0.1, -0.7],
          [-0.65, -0.45],
        ],
        0.72,
        0.42,
        (h, x, y) => h * (1 - 0.95 * scoop(x, y, 0.05, 0.34, 0.8, 0.46, -8))
      ),
    ],
    drop_jug: [
      "Drop Jug",
      16,
      stone(
        [
          [-0.55, 0.55],
          [0, 0.85],
          [0.55, 0.55],
          [0.5, 0],
          [0.12, -0.9],
          [-0.12, -0.9],
          [-0.5, 0],
        ],
        0.68,
        0.45,
        (h, x, y) => h * (1 - 0.95 * scoop(x, y, 0, 0.42, 0.52, 0.42))
      ),
    ],
    comma_pinch: [
      "Comma Pinch",
      15,
      stone(
        [
          [-0.5, 0.45],
          [-0.05, 0.92],
          [0.5, 0.65],
          [0.5, 0.05],
          [0.2, -0.5],
          [-0.3, -0.92],
          [-0.45, -0.7],
          [-0.2, -0.3],
          [-0.32, 0.05],
        ],
        0.6,
        0.5
      ),
    ],
    leaf_pinch: [
      "Leaf Pinch",
      16,
      stone(
        [
          [-0.1, 0.98],
          [0.32, 0.45],
          [0.38, -0.15],
          [0.08, -0.95],
          [-0.3, -0.45],
          [-0.36, 0.2],
        ],
        0.62,
        0.8
      ),
    ],
    soft_mono: [
      "Soft Pocket",
      13,
      stone(
        [
          [-0.85, 0.15],
          [-0.35, 0.75],
          [0.45, 0.7],
          [0.9, 0.1],
          [0.5, -0.6],
          [-0.4, -0.68],
        ],
        0.62,
        0.42,
        (h, x, y) => h * (1 - 1.05 * scoop(x, y, 0.02, 0.14, 0.5, 0.36, 12))
      ),
      null,
    ],
    river_stone: [
      "River Stone",
      13,
      stone(
        [
          [-0.95, -0.2],
          [-0.5, 0.35],
          [0.2, 0.7],
          [0.8, 0.6],
          [0.92, 0],
          [0.5, -0.5],
          [-0.3, -0.62],
        ],
        0.58,
        0.5
      ),
    ],
    nub: [
      "Nub",
      11,
      stone(
        [
          [-0.8, 0],
          [-0.4, 0.72],
          [0.4, 0.78],
          [0.82, 0.1],
          [0.4, -0.75],
          [-0.45, -0.7],
        ],
        0.8,
        0.85,
        (h, x, y) => h * (1 + 0.25 * y)
      ),
      null,
    ],
    slick_crimp: [
      "Slick Crimp",
      15,
      stone(
        [
          [-0.98, 0],
          [-0.5, 0.36],
          [0.5, 0.36],
          [0.98, 0],
          [0.5, -0.46],
          [-0.5, -0.46],
        ],
        0.5,
        0.4,
        (h, x, y) => h * (1 - 0.7 * past(y, 0.08, 0.16))
      ),
      [0.15, -0.2],
      (x, y) => x < -0.3 + 0.5 * y,
    ],
    drip_chip: [
      "Drip Chip",
      8,
      stone(
        [
          [-0.12, 0.92],
          [0.2, 0.9],
          [0.42, 0.2],
          [0.6, -0.4],
          [0.2, -0.9],
          [-0.4, -0.85],
          [-0.6, -0.35],
          [-0.32, 0.25],
        ],
        0.55
      ),
    ],
    dimple_chip: [
      "Dimple Chip",
      8,
      stone(
        [
          [-0.88, 0],
          [-0.55, 0.7],
          [0.25, 0.85],
          [0.88, 0.25],
          [0.65, -0.6],
          [-0.2, -0.85],
        ],
        0.5,
        0.35,
        (h, x, y) => h * (1 - 0.7 * scoop(x, y, 0, 0.08, 0.62, 0.55))
      ),
    ],
    swoop_edge: [
      "Swoop Edge",
      17,
      stone(
        [
          [-0.98, 0.18],
          [-0.5, 0.36],
          [0.2, 0.18],
          [0.95, 0.12],
          [0.95, -0.06],
          [0.2, -0.2],
          [-0.5, -0.34],
          [-0.96, -0.2],
        ],
        0.42,
        0.42,
        (h, x, y) => h * (1 - 0.7 * past(y, 0.05, 0.16))
      ),
    ],
    corner_chip: [
      "Soft Corner Chip",
      9,
      stone(
        [
          [-0.9, -0.55],
          [-0.75, -0.1],
          [-0.2, 0.75],
          [0.2, 0.75],
          [0.75, -0.1],
          [0.9, -0.55],
          [0.4, -0.72],
          [-0.4, -0.72],
        ],
        0.6,
        0.45
      ),
    ],
    shield_jug: [
      "Shield Jug",
      15,
      stone(
        [
          [-0.85, 0.5],
          [0, 0.68],
          [0.85, 0.5],
          [0.6, -0.2],
          [0.12, -0.75],
          [-0.12, -0.75],
          [-0.6, -0.2],
        ],
        0.68,
        0.42,
        (h, x, y) => h * (1 - 0.95 * scoop(x, y, 0, 0.34, 0.72, 0.4))
      ),
    ],
    kidney_pinch: [
      "Kidney Pinch",
      14,
      stone(
        [
          [0.1, 0.95],
          [0.5, 0.6],
          [0.32, 0.05],
          [0.5, -0.5],
          [0.05, -0.95],
          [-0.42, -0.6],
          [-0.52, 0],
          [-0.4, 0.65],
        ],
        0.58
      ),
    ],
    thumb_pinch: [
      "Thumb Pinch",
      14,
      stone(
        [
          [-0.2, 0.92],
          [0.22, 0.95],
          [0.38, 0.4],
          [0.55, -0.3],
          [0.4, -0.88],
          [-0.4, -0.9],
          [-0.5, -0.35],
          [-0.3, 0.35],
        ],
        0.6,
        0.42
      ),
    ],
    three_pocket: [
      "Three Finger Pocket",
      17,
      stone(
        [
          [-0.95, 0.15],
          [-0.5, 0.58],
          [0.4, 0.55],
          [0.95, 0.2],
          [0.7, -0.42],
          [-0.1, -0.6],
          [-0.75, -0.4],
        ],
        0.56,
        0.4,
        (h, x, y) => h * (1 - 1.05 * scoop(x, y, 0, 0.12, 0.66, 0.34))
      ),
      null,
    ],
  },
  rare: {
    wide_jug: [
      "Wide Jug",
      26,
      (x, y) => swell(box(x, y, 1, 0.52, 0.42), 0.6, 0.3) * bowl(x, y, 0.02 + 0.12 * x * x, 0.8, 0.82),
    ],
    pick_sloper: [
      "Guitar Pick Sloper",
      27,
      (x, y) =>
        swell(
          poly(
            x,
            y,
            [
              [-0.48, 0.38],
              [0.48, 0.38],
              [0, -0.42],
            ],
            0.5
          ),
          0.5,
          0.78
        ),
    ],
    wide_sloper: [
      "Wide Sloper",
      32,
      (x, y) => {
        const d = ellipse(x, y, 1, 0.56);
        return d < 0 ? Math.min(swell(d, 0.5, 0.46), 0.42 - 0.34 * y) : 0;
      },
    ],
    // Jugs
    crescent_jug: [
      "Crescent Jug",
      28,
      stone(
        [
          [-0.98, 0.35],
          [-0.55, 0.5],
          [0, 0.42],
          [0.55, 0.5],
          [0.98, 0.35],
          [0.7, -0.25],
          [0, -0.55],
          [-0.7, -0.25],
        ],
        0.5,
        0.4,
        (h, x, y) => h * (1 - 0.9 * scoop(x, y, 0, 0.32, 0.86, 0.42))
      ),
      [0, -0.2],
    ],
    wave_jug: [
      "Wave Jug",
      30,
      stone(
        [
          [-0.98, 0],
          [-0.6, 0.45],
          [0, 0.35],
          [0.5, 0.52],
          [0.98, 0.35],
          [0.8, -0.15],
          [0.2, -0.3],
          [-0.4, -0.52],
        ],
        0.46,
        0.42,
        (h, x, y) => h * (1 - 0.8 * past(y, 0.06 + 0.13 * Math.sin(x * 3.4), 0.2))
      ),
      [0, -0.12],
    ],
    cradle_jug: [
      "Cradle Jug",
      23,
      stone(
        [
          [-0.92, 0.4],
          [-0.45, 0.72],
          [0.45, 0.72],
          [0.92, 0.4],
          [0.7, -0.35],
          [0, -0.75],
          [-0.7, -0.35],
        ],
        0.72,
        0.36,
        (h, x, y) => h * (1 - 1.0 * scoop(x, y, 0, 0.32, 0.84, 0.5))
      ),
      [0, -0.3],
    ],
    side_pull: [
      "Side Pull",
      25,
      stone(
        [
          [0.35, 0.95],
          [0.6, 0.4],
          [0.5, -0.3],
          [0.1, -0.95],
          [-0.4, -0.6],
          [-0.55, 0.1],
          [-0.2, 0.75],
        ],
        0.55,
        0.42,
        (h, x, y) => h * (1 - 0.82 * past(x, 0.1 + 0.18 * y - 0.12 * y * y, 0.2))
      ),
      [-0.15, 0],
    ],
    // Slopers
    kidney_sloper: [
      "Kidney Sloper",
      30,
      stone(
        [
          [-0.98, -0.1],
          [-0.65, 0.5],
          [0, 0.58],
          [0.7, 0.45],
          [0.98, -0.15],
          [0.6, -0.5],
          [0, -0.25],
          [-0.6, -0.5],
        ],
        0.48,
        0.5
      ),
    ],
    river_sloper: [
      "Pebble Sloper",
      29,
      stone(
        [
          [-0.7, 0.35],
          [-0.2, 0.85],
          [0.5, 0.75],
          [0.8, 0.15],
          [0.7, -0.55],
          [0.05, -0.85],
          [-0.65, -0.5],
        ],
        0.5,
        0.5,
        (h, x, y) => h * (1 + 0.3 * y - 0.2 * x)
      ),
    ],
    dune: [
      "Dune",
      32,
      stone(
        [
          [-1, -0.25],
          [-0.5, 0.3],
          [0.1, 0.55],
          [0.75, 0.4],
          [1, -0.1],
          [0.5, -0.45],
          [-0.4, -0.5],
        ],
        0.55,
        0.55,
        (h, x, y) => h * (1 - 0.6 * past(y, 0.02 + 0.3 * x - 0.25 * x * x, 0.28))
      ),
    ],
    sandstone: [
      "Sandstone Sloper",
      30,
      stone(
        [
          [-0.95, -0.2],
          [-0.75, 0.45],
          [0, 0.72],
          [0.8, 0.5],
          [0.95, -0.1],
          [0.5, -0.65],
          [-0.45, -0.62],
        ],
        0.5,
        0.42,
        (h, x, y) => h * (1 + 0.1 * Math.sin((y + 0.12 * Math.sin(x * 2.4)) * 11))
      ),
    ],
    dish: [
      "Dish",
      27,
      stone(
        [
          [-0.9, 0.1],
          [-0.4, 0.8],
          [0.45, 0.8],
          [0.92, 0.1],
          [0.5, -0.72],
          [-0.45, -0.75],
        ],
        0.46,
        0.3,
        (h, x, y) => h * (1 - 0.72 * scoop(x, y, 0, 0.05, 0.85, 0.72))
      ),
    ],
    slick_dome: [
      "Slick Sloper",
      30,
      stone(
        [
          [-0.95, 0],
          [-0.55, 0.7],
          [0.3, 0.8],
          [0.92, 0.3],
          [0.8, -0.45],
          [0.1, -0.82],
          [-0.7, -0.6],
        ],
        0.5,
        0.45
      ),
      [0.1, -0.35],
      (x, y) => y > 0.05 + 0.4 * Math.sin(x * 2.2),
    ],
    // Pinches
    teardrop_pinch: [
      "Teardrop Pinch",
      26,
      stone(
        [
          [0, 0.98],
          [0.28, 0.4],
          [0.5, -0.3],
          [0.3, -0.85],
          [-0.3, -0.85],
          [-0.5, -0.3],
          [-0.28, 0.4],
        ],
        0.6,
        0.55
      ),
    ],
    curl_pinch: [
      "Curl Pinch",
      27,
      stone(
        [
          [0.5, 0.85],
          [0.62, 0.5],
          [0.2, 0.2],
          [0.22, -0.3],
          [0.6, -0.62],
          [0.4, -0.95],
          [-0.2, -0.8],
          [-0.5, -0.2],
          [-0.45, 0.45],
          [0, 0.88],
        ],
        0.52,
        0.55
      ),
    ],
    swan_pinch: [
      "Swan Pinch",
      30,
      stone(
        [
          [-0.35, 0.95],
          [0.1, 0.75],
          [0.12, 0.25],
          [0.42, -0.2],
          [0.4, -0.8],
          [0, -0.95],
          [-0.12, -0.45],
          [-0.4, 0],
          [-0.5, 0.5],
        ],
        0.5,
        0.55
      ),
    ],
    waist_pinch: [
      "Waist Pinch",
      25,
      stone(
        [
          [-0.5, 0.85],
          [0.5, 0.92],
          [0.55, 0.5],
          [0.25, 0],
          [0.5, -0.55],
          [0.4, -0.92],
          [-0.45, -0.88],
          [-0.55, -0.45],
          [-0.27, 0.05],
          [-0.6, 0.45],
        ],
        0.52,
        0.45
      ),
    ],
    smooth_tufa: [
      "Smooth Tufa",
      34,
      stone(
        [
          [0.05, 1],
          [0.25, 0.55],
          [0.15, 0.05],
          [0.3, -0.45],
          [0.1, -0.98],
          [-0.15, -0.6],
          [-0.12, -0.1],
          [-0.28, 0.4],
          [-0.12, 0.85],
        ],
        0.42,
        0.55
      ),
    ],
    // Edges and rails
    boomerang: [
      "Boomerang",
      33,
      stone(
        [
          [-1, -0.3],
          [-0.55, 0.25],
          [0, 0.48],
          [0.55, 0.25],
          [1, -0.3],
          [0.7, -0.38],
          [0, -0.02],
          [-0.7, -0.38],
        ],
        0.42,
        0.5
      ),
    ],
    flow_rail: [
      "Flow Rail",
      38,
      stone(
        [
          [-1, 0.12],
          [-0.5, 0.3],
          [0, 0.12],
          [0.5, 0],
          [1, 0.12],
          [0.9, -0.12],
          [0.4, -0.3],
          [-0.1, -0.2],
          [-0.6, -0.04],
        ],
        0.3,
        0.45
      ),
    ],
    long_lip: [
      "Long Lip",
      36,
      stone(
        [
          [-1, 0.1],
          [-0.4, 0.26],
          [0.5, 0.3],
          [1, 0.12],
          [0.7, -0.22],
          [0, -0.34],
          [-0.75, -0.2],
        ],
        0.36,
        0.4,
        (h, x, y) => h * (1 - 0.78 * past(y, 0.03 + 0.06 * x, 0.15))
      ),
    ],
    // Pockets
    soft_slot: [
      "Soft Slot",
      27,
      stone(
        [
          [-0.98, 0],
          [-0.6, 0.52],
          [0.25, 0.58],
          [0.92, 0.25],
          [0.8, -0.35],
          [0, -0.58],
          [-0.7, -0.45],
        ],
        0.52,
        0.4,
        (h, x, y) => h * (1 - 1.0 * scoop(x, y, -0.02, 0.1, 0.68, 0.3, 6))
      ),
      [0, -0.32],
    ],
    slick_pocket: [
      "Slick Pocket",
      24,
      stone(
        [
          [-0.85, 0.1],
          [-0.45, 0.78],
          [0.4, 0.82],
          [0.88, 0.2],
          [0.6, -0.62],
          [-0.3, -0.8],
        ],
        0.56,
        0.4,
        (h, x, y) => h * (1 - 1.0 * scoop(x, y, 0.02, 0.22, 0.56, 0.38, -8))
      ),
      [0, -0.4],
      (x, y) => Math.hypot((x - 0.02) / 0.62, (y - 0.24) / 0.46) > 1,
    ],
    droplet: [
      "Droplet Jug",
      26,
      stone(
        [
          [-0.95, -0.3],
          [-0.5, 0.1],
          [0.1, 0.55],
          [0.7, 0.52],
          [0.95, 0],
          [0.65, -0.5],
          [0, -0.58],
        ],
        0.56,
        0.45,
        (h, x, y) => h * (1 - 0.95 * scoop(x, y, 0.42, 0.18, 0.6, 0.38, 14))
      ),
      [0.2, -0.35],
    ],
  },
  epic: {
    moon_macro: [
      "Giant Crescent",
      56,
      stone(
        [
          [-0.92, 0.55],
          [-0.6, 0.3],
          [0, 0.12],
          [0.6, 0.3],
          [0.92, 0.55],
          [0.98, 0.2],
          [0.65, -0.35],
          [0, -0.62],
          [-0.65, -0.35],
          [-0.98, 0.2],
        ],
        0.44,
        0.45
      ),
      [0, -0.25],
    ],
    giant_dish: [
      "Giant Dish",
      54,
      stone(
        [
          [-0.95, 0.25],
          [-0.35, 0.78],
          [0.45, 0.72],
          [0.92, 0.1],
          [0.55, -0.65],
          [-0.2, -0.7],
          [-0.8, -0.35],
        ],
        0.44,
        0.3,
        (h, x, y) => h * (1 - 0.75 * scoop(x, y, 0.02, 0.06, 0.88, 0.66, -14))
      ),
      [0, -0.5],
    ],
    manta: [
      "Giant Shield",
      52,
      stone(
        [
          [-0.85, 0.45],
          [-0.4, 0.62],
          [0.4, 0.62],
          [0.85, 0.45],
          [0.8, 0],
          [0.25, -0.68],
          [-0.25, -0.68],
          [-0.8, 0],
        ],
        0.44,
        0.45,
        (h, x, y) => h * (1 + 0.3 * y)
      ),
    ],
    big_kidney: [
      "Giant Kidney",
      54,
      stone(
        [
          [-0.75, 0.6],
          [0, 0.78],
          [0.72, 0.5],
          [0.9, -0.15],
          [0.55, -0.72],
          [0.05, -0.45],
          [-0.3, -0.12],
          [-0.85, 0.05],
        ],
        0.46,
        0.45
      ),
      [0.35, 0.05],
    ],
    long_tufa: [
      "Giant Tufa",
      66,
      stone(
        [
          [-0.05, 0.98],
          [0.2, 0.75],
          [0.12, 0.3],
          [0.3, -0.1],
          [0.32, -0.6],
          [0.12, -0.96],
          [-0.14, -0.7],
          [-0.1, -0.2],
          [-0.3, 0.2],
          [-0.28, 0.75],
        ],
        0.42,
        0.5
      ),
      [0.08, -0.1],
    ],
    wave_macro: [
      "Giant Wave",
      60,
      stone(
        [
          [-0.98, 0.15],
          [-0.6, 0.55],
          [-0.1, 0.4],
          [0.3, 0.05],
          [0.7, 0.05],
          [0.98, -0.15],
          [0.75, -0.5],
          [0.2, -0.52],
          [-0.3, -0.15],
          [-0.75, -0.12],
        ],
        0.44,
        0.45
      ),
      [0.05, 0],
    ],
    dune_macro: [
      "Giant Dune",
      60,
      stone(
        [
          [-1, 0],
          [-0.6, 0.5],
          [0.1, 0.65],
          [0.8, 0.45],
          [1, -0.05],
          [0.5, -0.55],
          [-0.4, -0.55],
        ],
        0.46,
        0.5,
        (h, x, y) => h * (1 - 0.62 * past(y, 0.05 + 0.22 * Math.sin(x * 2.6 + 0.4), 0.3))
      ),
      [0, -0.25],
    ],
    slick_moon: [
      "Slick Crescent",
      54,
      stone(
        [
          [-0.55, 0.88],
          [0.15, 0.85],
          [0.75, 0.4],
          [0.85, -0.3],
          [0.5, -0.85],
          [0.18, -0.75],
          [0.25, -0.2],
          [0, 0.25],
          [-0.55, 0.45],
        ],
        0.46,
        0.48
      ),
      [0.5, 0],
      (x, y) => y > 0.1 + 0.6 * x,
    ],
    giant_teardrop: [
      "Giant Teardrop",
      58,
      stone(
        [
          [-0.95, 0.3],
          [-0.4, 0.42],
          [0.4, 0.6],
          [0.95, 0.15],
          [0.75, -0.45],
          [0.1, -0.5],
          [-0.45, -0.05],
          [-0.92, 0.08],
        ],
        0.46,
        0.5
      ),
      [0.4, 0],
    ],
    giant_jug: [
      "Giant Jug",
      50,
      stone(
        [
          [-0.95, 0.3],
          [-0.5, 0.65],
          [0.3, 0.7],
          [0.95, 0.4],
          [0.8, -0.2],
          [0.15, -0.65],
          [-0.65, -0.35],
        ],
        0.56,
        0.38,
        (h, x, y) => h * (1 - 1.0 * scoop(x, y, 0.02, 0.3, 0.88, 0.46, 4))
      ),
      [0.05, -0.3],
    ],
    slick_giant: [
      "Slick Giant",
      54,
      stone(
        [
          [-0.92, 0.35],
          [-0.4, 0.62],
          [0.35, 0.5],
          [0.92, 0.6],
          [0.95, 0],
          [0.5, -0.55],
          [-0.3, -0.6],
          [-0.9, -0.25],
        ],
        0.48,
        0.45
      ),
      [0.1, 0.2],
      (x, y) => y < -0.12 + 0.18 * Math.sin(x * 3),
    ],
    ridge_back: [
      "Giant Fin",
      58,
      stone(
        [
          [-0.2, 0.98],
          [0.3, 0.7],
          [0.45, 0.1],
          [0.3, -0.55],
          [-0.25, -0.98],
          [-0.4, -0.4],
          [-0.5, 0.35],
        ],
        0.55,
        0.75,
        (h, x, y) => h * (1 - 0.35 * past(x, 0.12 - 0.35 * y * y, 0.25))
      ),
    ],
  },
  // Real competition macros, after the makers' own photos. The last part of
  // each is what makes it that product: where its screws sit, the maker's
  // logo ([maker, x, y, turn in degrees if it is lettering]) and the colors it is sold in.
  legendary: {
    // Cheeta Taji 1: a tall dome with a huge dish pressed into it
    taji: [
      "Taji",
      66,
      stone(
        [
          [-0.98, -0.42],
          [-0.84, 0.22],
          [-0.46, 0.74],
          [0, 0.9],
          [0.46, 0.74],
          [0.84, 0.22],
          [0.98, -0.42],
          [0.62, -0.8],
          [0, -0.92],
          [-0.62, -0.8],
        ],
        0.78,
        0.5,
        (h, x, y) => Math.min(h, 0.2 + 1.08 * (x * x + (y - 0.2) ** 2))
      ),
      null,
      (x, y) => Math.hypot(x, y - 0.2) > 0.62,
      {
        screws: [
          [-0.44, -0.72],
          [0.44, -0.72],
          [0.84, -0.36],
          [-0.84, -0.36],
          [0.62, 0.42],
          [-0.62, 0.42],
        ],
        logo: ["cheeta", 0, -0.62, 0],
        colors: ["blue", "black"],
      },
    ],
    // Cheeta Taji Pinch 1: two wings joined by one sweeping ridge
    taji_pinch: [
      "Taji Pinch",
      66,
      stone(
        [
          [-0.98, -0.62],
          [-0.62, -0.1],
          [-0.36, 0.55],
          [-0.08, 0.86],
          [0.3, 0.72],
          [0.95, 0.36],
          [0.92, 0.16],
          [0.38, 0.0],
          [0.22, -0.3],
          [0.5, -0.68],
          [0.32, -0.88],
          [-0.2, -0.92],
          [-0.82, -0.84],
        ],
        0.78,
        0.6,
        (h, x, y) => h * (1 - 0.45 * past(x, 0.06 - 0.34 * y, 0.2))
      ),
      null,
      (x, y) => x < 0.08 - 0.34 * y,
      {
        screws: [
          [-0.16, -0.76],
          [0.36, -0.72],
          [0.8, 0.26],
          [-0.84, -0.68],
          [0.24, 0.02],
        ],
        logo: ["cheeta", -0.42, -0.6, 0],
        colors: ["blue", "black", "yellow", "green", "purple"],
      },
    ],
    // Cheeta Sky-Ball: a ball with one side sliced clean off
    sky_ball: [
      "Sky-Ball",
      66,
      (x, y) => {
        const t = Math.hypot(x, y);
        if (t >= 1) return 0;
        return Math.max(0.05, Math.min(0.05 + 0.76 * (1 - t * t) ** 0.8, 0.42 - 0.1 * x - 0.5 * y));
      },
      null,
      null,
      {
        screws: [
          [-0.42, -0.8],
          [0.42, -0.8],
          [0.9, -0.1],
          [-0.9, -0.1],
          [0.55, 0.7],
          [-0.55, 0.7],
          [-0.02, 0.26],
          [0.2, 0.06],
        ],
        logo: ["cheeta", 0, -0.7, 0],
        colors: ["yellow"],
      },
    ],
    // Cheeta Sky-Hole: a giant doughnut with a glossy outside
    sky_hole: [
      "Sky-Hole",
      66,
      (x, y) => {
        const t = Math.hypot(x, y);
        if (t >= 1 || t <= 0.33) return 0;
        return Math.max(
          0.03,
          Math.min(0.06 + 0.46 * (1 - smoothstep(0.6, 1.02, t)), 0.52 * Math.sqrt(Math.min(1, (t - 0.33) / 0.24)))
        );
      },
      null,
      (x, y) => Math.hypot(x, y) > 0.72,
      {
        screws: [
          [0.18, -0.88],
          [0.88, -0.22],
          [0.2, 0.87],
          [-0.4, 0.8],
          [-0.86, 0.26],
          [-0.8, -0.4],
          [-0.44, 0.16],
          [0.44, 0.16],
        ],
        logo: ["cheeta", 0.56, 0.5, -45],
        colors: ["blue"],
      },
    ],
    // Cheeta Slide: a fat, curling claw
    slide: [
      "Slide",
      58,
      stone(
        [
          [-0.25, 0.92],
          [0.4, 0.9],
          [0.95, 0.6],
          [0.88, 0.36],
          [0.42, 0.34],
          [0.08, 0.08],
          [0.1, -0.3],
          [0.42, -0.62],
          [0.3, -0.92],
          [-0.3, -0.82],
          [-0.78, -0.25],
          [-0.75, 0.45],
        ],
        0.62,
        0.55
      ),
      [-0.3, 0.68],
      (x, y) => Math.hypot(x - 0.55, y + 0.02) > 1.02,
      {
        screws: [
          [0.76, 0.52],
          [0.1, -0.74],
          [-0.62, 0.32],
        ],
        logo: ["cheeta", -0.52, -0.24, -55],
        colors: ["blue"],
      },
    ],
    // Cheeta Odyssey 1: a wave that breaks over into a glossy face
    odyssey: [
      "Odyssey",
      74,
      stone(
        [
          [-1, 0.2],
          [-0.86, 0.4],
          [-0.52, 0.57],
          [0.05, 0.58],
          [0.34, 0.46],
          [0.66, 0.14],
          [1, -0.24],
          [0.94, -0.38],
          [0.47, -0.6],
          [0.25, -0.44],
          [-0.07, -0.04],
          [-0.47, 0.09],
          [-0.84, 0.12],
        ],
        0.5,
        0.55,
        (h, x, y) => h * (1 - 0.42 * past(x, 0.42 - 0.1 * y - 0.8 * Math.max(0, y - 0.1), 0.18))
      ),
      null,
      (x, y) => x > 0.42 - 0.1 * y - 0.8 * Math.max(0, y - 0.1),
      {
        screws: [
          [-0.86, 0.24],
          [-0.2, 0.1],
          [0.5, -0.46],
          [0.84, -0.26],
          [0.1, 0.48],
        ],
        logo: ["cheeta", 0.62, -0.06, -45],
        colors: ["blue"],
      },
    ],
    // Flathold U-Turn, Stack 3: a wide dish, a glossy collar and a crater
    uturn: [
      "U-Turn",
      76,
      (x, y) => {
        const t = Math.hypot(x, y);
        if (t >= 1) return 0;
        const c = Math.hypot(x, y - 0.12);
        const collar = 0.36 * (1 - smoothstep(0.38, 0.54, c));
        return 0.04 + 0.16 * (1 - t ** 1.6) + collar - 0.5 * (1 - smoothstep(0.08, 0.31, c));
      },
      null,
      (x, y) => {
        const c = Math.hypot(x, y - 0.12);
        return c > 0.38 && c < 0.56;
      },
      {
        screws: [...ring(8, 0.34, 0, 0.12, 22), ...ring(6, 0.9, 0, 0, 0)],
        logo: ["flathold", 0.46, -0.58],
        colors: ["black", "blue"],
      },
    ],
    // Flathold Golden Leaves: a broad leaf with a notch bitten out
    golden_leaf: [
      "Golden Leaf",
      64,
      stone(
        [
          [-0.88, 0.25],
          [-0.5, 0.8],
          [0.15, 0.92],
          [0.72, 0.62],
          [0.62, 0.28],
          [0.3, 0.02],
          [0.62, -0.25],
          [0.68, -0.7],
          [0.1, -0.94],
          [-0.55, -0.74],
          [-0.92, -0.25],
        ],
        0.6,
        0.4,
        (h, x, y) => flange(h * (1 - 0.8 * scoop(x, y, 0.2, 0.02, 0.72, 0.62, 15)))
      ),
      null,
      null,
      {
        screws: [
          [0.08, -0.84],
          [0.56, -0.62],
          [0.24, 0.02],
          [0.6, 0.56],
          [0.06, 0.82],
          [-0.52, 0.66],
          [-0.82, 0],
          [-0.52, -0.64],
        ],
        logo: ["flathold", -0.5, -0.32],
        colors: ["black", "blue", "red", "yellow", "green", "pink"],
      },
    ],
    // Flathold Thunderbirds: a long, curved wing with a flat rim
    thunderbird: [
      "Thunderbird",
      80,
      stone(
        [
          [0.27, 1],
          [0.79, 0.76],
          [0.74, 0.58],
          [0.33, 0.22],
          [0, -0.29],
          [-0.18, -0.8],
          [-0.32, -0.98],
          [-0.6, -0.98],
          [-0.78, -0.8],
          [-0.78, -0.33],
          [-0.64, 0.19],
          [-0.25, 0.71],
        ],
        0.55,
        0.5,
        (h, x, y) => flange(h * (1 - 0.5 * past(x, -0.42 + 0.3 * (y + 0.6) + 0.22 * (y + 0.6) ** 2, 0.16)))
      ),
      null,
      null,
      {
        screws: [
          [-0.03, 0.8],
          [-0.52, 0.32],
          [-0.72, -0.43],
          [-0.56, -0.9],
          [-0.2, -0.62],
          [0.08, -0.08],
          [0.42, 0.36],
          [0.7, 0.7],
        ],
        logo: ["flathold", 0.32, 0.72],
        colors: ["black", "blue", "red", "yellow", "green", "pink"],
      },
    ],
    // Flathold Damage Control: a bent back that flares into two glossy feet
    damage_control: [
      "Damage Control",
      70,
      stone(
        [
          [-1, -0.7],
          [-0.82, -0.1],
          [-0.45, 0.4],
          [0.1, 0.62],
          [0.55, 0.6],
          [0.98, 0.72],
          [1, 0.3],
          [0.88, -0.05],
          [0.5, 0.05],
          [0.1, 0.02],
          [-0.18, -0.25],
          [-0.15, -0.8],
          [-0.6, -0.95],
        ],
        0.46,
        0.4
      ),
      [-0.12, 0.28],
      (x, y) => x > 0.56 || y < -0.28 + 0.2 * x,
      {
        screws: [
          [0.86, 0.54],
          [0.82, 0.12],
          [-0.82, -0.62],
          [-0.3, -0.74],
        ],
        logo: ["flathold", -0.56, -0.68],
        colors: ["blue", "black", "red", "yellow", "purple", "pink", "orange", "green"],
      },
    ],
    // 360 Holds Lens: a low dome with one deep, friendly pocket
    lens: [
      "360 Lens",
      62,
      (x, y) => {
        const t = Math.hypot(x, y);
        return t < 1
          ? 0.52 * (1 - t ** 2.4) ** 0.75 * (1 - 0.97 * hollow(x + 0.18, y - 0.34, 0.38, 0.28, 0.2)) + 0.03
          : 0;
      },
      [0.44, -0.5],
      null,
      {
        screws: [
          [0.38, 0.82],
          [0.88, 0.06],
          [0.14, -0.88],
          [-0.82, -0.36],
          [-0.68, 0.6],
        ],
        colors: ["orange"],
      },
    ],
    // 360 Holds Asymmetrical Ball: its peak is pushed off to one side
    asymmetrical_ball: [
      "Asymmetrical Ball",
      58,
      (x, y) => {
        const t = Math.hypot(x, y);
        if (t >= 1) return 0;
        const [px, py] = [0.3, 0.34];
        const [dx, dy] = [x - px, y - py];
        const r = Math.hypot(dx, dy) || 1e-6;
        const along = (px * dx + py * dy) / r;
        const rim = -along + Math.sqrt(along * along + 1 - px * px - py * py);
        const s = r / rim;
        return 0.06 + 0.66 * (1 - smoothstep(0.02, 1, s));
      },
      [0.3, 0.34],
      null,
      {
        screws: [
          [-0.84, 0.2],
          [-0.18, -0.86],
          [0.82, -0.28],
          [-0.2, 0.84],
        ],
        colors: ["blue"],
      },
    ],
  },
};

/* Colors as [r, g, b], and each shape as a catalog entry plus a 3D model. */
const hexToRgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
for (const color of Object.values(HOLD_COLORS)) color.ramp = color.ramp.map(hexToRgb);
const NO_COLOR = "grey"; // how a shape looks in lists of shapes, where it has no color yet
const DARK_MARK = [20, 18, 24];
const LOGO_WHITE = [250, 250, 252];
const STEEL = [168, 174, 186];
/* What a painted mark looks like on a hold of some color. Dark holes don't
   show on black, so there it's the steel of the screws you see. */
const markColor = (mark, paint) => {
  if (mark === "logo") return paint === "yellow" ? DARK_MARK : LOGO_WHITE;
  return paint === "black" ? STEEL : DARK_MARK;
};
/* Marks bigger than one pixel, drawn at the size they look from across the gym. */
const STAMPS = {
  bolt: ["##", "##"],
  cheeta: ["##.#.....#.", "#..##.##.##", "##.##.##.##"],
  flathold: [".##.", "####", "#.##", ".##."],
};
const BOLT_FROM_CM = 12; // on smaller holds a bolt hole is just noise
/* Pulls the mesh's rim onto the true outline, so curves don't come out as
   little steps along the grid. */
const snapToOutline = ({ points, center }, height, cells) => {
  const side = cells + 1;
  const flat = Float32Array.from(points);
  const at = (n) => [flat[n * 3] + center[0], flat[n * 3 + 1] + center[1]];
  for (let n = 0; n < side * side; n++) {
    if (flat[n * 3 + 2] > 0) continue;
    const i = n % side;
    const j = (n - i) / side;
    let x = 0,
      y = 0,
      near = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(cells, j + 1); b++) {
      for (let a = Math.max(0, i - 1); a <= Math.min(cells, i + 1); a++) {
        const m = b * side + a;
        if (!(flat[m * 3 + 2] > 0)) continue;
        const [px, py] = at(m);
        x += px;
        y += py;
        near++;
      }
    }
    if (!near) continue;
    let out = at(n);
    let inside = [x / near, y / near];
    if (!(height(...inside) > 0)) continue;
    for (let k = 0; k < 6; k++) {
      const half = [(out[0] + inside[0]) / 2, (out[1] + inside[1]) / 2];
      if (height(...half) > 0) inside = half;
      else out = half;
    }
    points[n * 3] = out[0] - center[0];
    points[n * 3 + 1] = out[1] - center[1];
  }
};
const gymMesh = ({ height, size, bolt, slick, details }, cells = size > 60 ? 52 : size > 30 ? 40 : 26) => {
  const mesh = meshFromHeight(height, cells);
  snapToOutline(mesh, height, cells);
  if (slick) {
    const { points: p, triangles: t, center } = mesh;
    const middle = (i, axis) =>
      (p[t[i] * 3 + axis] + p[t[i + 1] * 3 + axis] + p[t[i + 2] * 3 + axis]) / 3 + center[axis];
    mesh.second = Uint8Array.from({ length: t.length / 3 }, (_, i) =>
      slick(middle(i * 3, 0), middle(i * 3, 1)) ? 1 : 0
    );
  }
  const [cx, cy] = mesh.center;
  const at = (x, y) => [x - cx, y - cy, height(x, y)];
  const dots = [];
  if (details) {
    if (bolt) dots.push([at(...bolt), "bolt", STAMPS.bolt]);
    for (const screw of details.screws) dots.push([at(...screw), "screw"]);
    if (details.logo) {
      const [maker, x, y, turn] = details.logo;
      dots.push([at(x, y), "logo", STAMPS[maker], turn]);
    }
  } else if (bolt && size >= BOLT_FROM_CM) dots.push([at(...bolt), "bolt"]);
  return { ...mesh, dots };
};
for (const [rarity, shapes] of Object.entries(GYM_HOLDS)) {
  GEAR_CATALOG.wall[rarity] = Object.entries(shapes).map(([key, [name, size, height, bolt = [0, 0], slick, details]]) => {
    const id = `gym_${key}`;
    const shape = { height, size, bolt, slick, details };
    let mesh = null;
    HOLD_MODELS[id] = {
      colored: true,
      long: size,
      gloss: 0.15,
      slick: !!slick,
      // The colors it comes in: a macro only has its maker's own.
      colors: details ? details.colors : Object.keys(HOLD_COLORS),
      get mesh() {
        return (mesh = mesh || gymMesh(shape));
      },
      // Icons are drawn once and seen up close, so they get a finer mesh.
      iconMesh: () => gymMesh(shape, 56),
      get cm() {
        return (size * this.mesh.width) / Math.max(this.mesh.width, this.mesh.height);
      },
    };
    const px = Math.round(size / CM_PER_SPRITE_PX);
    return {
      id,
      name,
      w: px,
      h: px,
      get image() {
        return holdIcon(id, details ? details.colors[0] : NO_COLOR);
      },
    };
  });
}

/* The glossy part of a dual-texture hold: a deeper shade with a hard shine. */
const slickRamp = ([outline, a, b, c, , , shine]) => [outline, outline, a, a, b, c, shine];

const withMarks = (mesh, paint) => ({
  ...mesh,
  dots: mesh.dots.map(([point, mark, ...stamp]) => [point, markColor(mark, paint), ...stamp]),
});

/* The model to draw for an item, in the item's own color if it has one. */
const coloredModels = {};
const holdModel = ({ itemId, color }) => {
  const model = HOLD_MODELS[itemId];
  if (!model || !model.colored) return model;
  const paint = HOLD_COLORS[color] ? color : NO_COLOR;
  const key = `${itemId} ${paint}`;
  if (!coloredModels[key]) {
    const { ramp } = HOLD_COLORS[paint];
    const second = model.slick ? { ramp: slickRamp(ramp) } : undefined;
    let mesh = null;
    coloredModels[key] = Object.create(model, {
      ramp: { value: ramp },
      second: { value: second },
      mesh: { get: () => (mesh = mesh || withMarks(model.mesh, paint)) },
      iconMesh: { value: () => withMarks(model.iconMesh(), paint) },
    });
  }
  return coloredModels[key];
};
const holdIcons = {};
/* A model's picture, as big as fits in w x h pixels. */
const modelPicture = (model, w, h) => {
  const { ramp, second, gloss } = model;
  const mesh = model.iconMesh ? model.iconMesh() : model.mesh;
  return renderModel({ ramp, second, gloss, mesh }, { k: Math.min(w / mesh.width, h / mesh.height) });
};
const holdIcon = (itemId, color) => {
  const key = `${itemId} ${color}`;
  if (!holdIcons[key]) {
    const model = holdModel({ itemId, color });
    holdIcons[key] = renderToUrl(modelPicture(model, ICON_SIZE, ICON_SIZE));
  }
  return holdIcons[key];
};
/* The part of a loot item that comes from the catalog. Gym holds get a
   random color out of the ones they come in, unless one is given. */
const fromCatalog = (it, color) => {
  const { id: itemId, w, h } = it;
  if (!HOLD_MODELS[itemId]?.colored) return { itemId, name: it.name, image: it.image, w, h };
  const { colors } = HOLD_MODELS[itemId];
  const paint = color || colors[Math.floor(Math.random() * colors.length)];
  return { itemId, name: `${HOLD_COLORS[paint].name} ${it.name}`, color: paint, image: holdIcon(itemId, paint), w, h };
};

/* A collection's pictures come from its 3D holds, when first needed. */
const setPictures = {};
const setPicture = (itemId) => {
  const model = HOLD_MODELS[itemId];
  const { width, height } = model.mesh;
  return (setPictures[itemId] =
    setPictures[itemId] || renderToUrl(renderModel(model, { k: ICON_SIZE / Math.max(width, height) })));
};
const collection = (set) => {
  return {
    ...set,
    holds: set.holds.map((hold) => ({
      ...hold,
      get image() {
        return setPicture(hold.id);
      },
    })),
  };
};

const HOLD_SETS = {
  ocean_slopers: collection({
    id: "ocean_slopers",
    name: "Ocean Slopers",
    rarity: "epic",
    holds: [
      { id: "ocean_slopers_1", name: "Ocean Slopers #1", w: 46, h: 50 },
      { id: "ocean_slopers_2", name: "Ocean Slopers #2", w: 47, h: 40 },
      { id: "ocean_slopers_3", name: "Ocean Slopers #3", w: 53, h: 41 },
      { id: "ocean_slopers_4", name: "Ocean Slopers #4", w: 43, h: 38 },
      { id: "ocean_slopers_5", name: "Ocean Slopers #5", w: 35, h: 36 },
      { id: "ocean_slopers_6", name: "Ocean Slopers #6", w: 21, h: 33 },
      { id: "ocean_slopers_7", name: "Ocean Slopers #7", w: 27, h: 28 },
    ],
  }),
  cherry_breakers: collection({
    id: "cherry_breakers",
    name: "Cherry Breakers",
    rarity: "epic",
    holds: [
      { id: "cherry_breakers_1", name: "Cherry Breakers #1", w: 70, h: 62 },
      { id: "cherry_breakers_2", name: "Cherry Breakers #2", w: 67, h: 52 },
      { id: "cherry_breakers_3", name: "Cherry Breakers #3", w: 48, h: 49 },
      { id: "cherry_breakers_4", name: "Cherry Breakers #4", w: 45, h: 48 },
      { id: "cherry_breakers_5", name: "Cherry Breakers #5", w: 40, h: 38 },
    ],
  }),
  soft_venom: collection({
    id: "soft_venom",
    name: "Soft Venom",
    rarity: "epic",
    holds: [
      { id: "soft_venom_1", name: "Soft Venom #1", w: 49, h: 49 },
      { id: "soft_venom_2", name: "Soft Venom #2", w: 46, h: 46 },
      { id: "soft_venom_3", name: "Soft Venom #3", w: 46, h: 47 },
      { id: "soft_venom_4", name: "Soft Venom #4", w: 37, h: 31 },
      { id: "soft_venom_5", name: "Soft Venom #5", w: 21, h: 37 },
      { id: "soft_venom_6", name: "Soft Venom #6", w: 20, h: 35 },
    ],
  }),
  honeycomb: collection({
    id: "honeycomb",
    name: "Honeycomb",
    rarity: "epic",
    holds: [
      { id: "honeycomb_1", name: "Honeycomb #1", w: 34, h: 47 },
      { id: "honeycomb_2", name: "Honeycomb #2", w: 46, h: 26 },
      { id: "honeycomb_3", name: "Honeycomb #3", w: 35, h: 33 },
      { id: "honeycomb_4", name: "Honeycomb #4", w: 31, h: 38 },
      { id: "honeycomb_5", name: "Honeycomb #5", w: 40, h: 30 },
      { id: "honeycomb_6", name: "Honeycomb #6", w: 30, h: 33 },
      { id: "honeycomb_7", name: "Honeycomb #7", w: 30, h: 30 },
      { id: "honeycomb_8", name: "Honeycomb #8", w: 34, h: 28 },
      { id: "honeycomb_9", name: "Honeycomb #9", w: 34, h: 31 },
      { id: "honeycomb_10", name: "Honeycomb #10", w: 24, h: 27 },
    ],
  }),
  mint_fire: collection({
    id: "mint_fire",
    name: "Mint Fire",
    rarity: "epic",
    holds: [
      { id: "mint_fire_1", name: "Mint Fire #1", w: 67, h: 63 },
      { id: "mint_fire_2", name: "Mint Fire #2", w: 85, h: 50 },
      { id: "mint_fire_3", name: "Mint Fire #3", w: 49, h: 40 },
      { id: "mint_fire_4", name: "Mint Fire #4", w: 68, h: 39 },
      { id: "mint_fire_5", name: "Mint Fire #5", w: 51, h: 33 },
      { id: "mint_fire_6", name: "Mint Fire #6", w: 52, h: 29 },
      { id: "mint_fire_7", name: "Mint Fire #7", w: 47, h: 36 },
      { id: "mint_fire_8", name: "Mint Fire #8", w: 22, h: 47 },
      { id: "mint_fire_9", name: "Mint Fire #9", w: 43, h: 37 },
      { id: "mint_fire_10", name: "Mint Fire #10", w: 31, h: 26 },
      { id: "mint_fire_11", name: "Mint Fire #11", w: 28, h: 28 },
    ],
  }),
  punch_city: collection({
    id: "punch_city",
    name: "Punch City",
    rarity: "epic",
    holds: [
      { id: "punch_city_1", name: "Punch City #1", w: 76, h: 49 },
      { id: "punch_city_2", name: "Punch City #2", w: 59, h: 49 },
      { id: "punch_city_3", name: "Punch City #3", w: 56, h: 47 },
      { id: "punch_city_4", name: "Punch City #4", w: 54, h: 41 },
      { id: "punch_city_5", name: "Punch City #5", w: 49, h: 36 },
      { id: "punch_city_6", name: "Punch City #6", w: 53, h: 37 },
      { id: "punch_city_7", name: "Punch City #7", w: 38, h: 33 },
      { id: "punch_city_8", name: "Punch City #8", w: 35, h: 33 },
      { id: "punch_city_9", name: "Punch City #9", w: 34, h: 31 },
      { id: "punch_city_10", name: "Punch City #10", w: 42, h: 29 },
    ],
  }),
  green_undies: collection({
    id: "green_undies",
    name: "Green Undies",
    rarity: "epic",
    holds: [
      { id: "green_undies_1", name: "Green Undies #1", w: 62, h: 51 },
      { id: "green_undies_2", name: "Green Undies #2", w: 59, h: 36 },
      { id: "green_undies_3", name: "Green Undies #3", w: 55, h: 39 },
      { id: "green_undies_4", name: "Green Undies #4", w: 33, h: 29 },
      { id: "green_undies_5", name: "Green Undies #5", w: 28, h: 34 },
      { id: "green_undies_6", name: "Green Undies #6", w: 31, h: 26 },
      { id: "green_undies_7", name: "Green Undies #7", w: 33, h: 26 },
      { id: "green_undies_8", name: "Green Undies #8", w: 32, h: 21 },
    ],
  }),
  lynx: collection({
    id: "lynx",
    name: "Lynx",
    rarity: "epic",
    holds: [
      { id: "lynx_1", name: "Lynx #1", w: 62, h: 49 },
      { id: "lynx_2", name: "Lynx #2", w: 56, h: 65 },
      { id: "lynx_5", name: "Lynx #5", w: 47, h: 43 },
      { id: "lynx_6", name: "Lynx #6", w: 50, h: 30 },
      { id: "lynx_8", name: "Lynx #8", w: 41, h: 39 },
      { id: "lynx_9", name: "Lynx #9", w: 42, h: 38 },
      { id: "lynx_11", name: "Lynx #11", w: 41, h: 35 },
      { id: "lynx_13", name: "Lynx #13", w: 35, h: 33 },
      { id: "lynx_16", name: "Lynx #16", w: 36, h: 28 },
      { id: "lynx_17", name: "Lynx #17", w: 44, h: 23 },
      { id: "lynx_18", name: "Lynx #18", w: 38, h: 27 },
      { id: "lynx_19", name: "Lynx #19", w: 43, h: 20 },
      { id: "lynx_20", name: "Lynx #20", w: 34, h: 31 },
    ],
  }),
  blood_orange: BLOOD_ORANGE,
};
const HOLD_SET_ORDER = ["ocean_slopers", "cherry_breakers", "soft_venom", "honeycomb", "mint_fire", "punch_city", "green_undies", "lynx", "blood_orange"];

/* Given away once: takes over the shop's set slot, free, until claimed. */
const GIFT_SET = "blood_orange";
const giftPending = (data) => !(data.claimedGifts || []).includes(GIFT_SET);
/* The gift can be handed back, for no coins. This is what goes: one of each
   hold, as the same set can be bought later on too. */
const giftedHolds = (data) =>
  giftPending(data)
    ? []
    : HOLD_SETS[GIFT_SET].holds.map((hold) => data.loot.find((i) => i.tier === "shop" && i.itemId === hold.id)).filter(Boolean);
const returnGift = (data) => {
  const gone = new Set(giftedHolds(data).map((i) => i.id));
  return {
    ...data,
    loot: data.loot.filter((i) => !gone.has(i.id)),
    wallHolds: (data.wallHolds || []).filter((w) => !gone.has(w.lootItemId)),
  };
};

/* Merges the built-in GEAR_CATALOG with anything the user has added
   themselves via the in-app item manager (data.customItems). Custom
   items are plain, already-transparent images — no processing needed,
   they just slot into the same slot+rarity buckets as built-in items. */
const CATALOG_SLOTS = ["shoes", "chalk", "harness", "trainingTool", "wall"];
const RARITY_KEYS = ["common", "rare", "epic", "legendary"];

/* Flattens the built-in GEAR_CATALOG into a plain list for browsing —
   rollLoot uses the nested structure directly, but the Items page wants
   a single filterable list across everything that exists. */
const allBuiltInItems = () => {
  const out = [];
  // Built on top of the catalog entry rather than copied from it: a copy would
  // draw every hold's picture right away.
  const add = (it, details) => out.push(Object.assign(Object.create(it), details));
  CATALOG_SLOTS.forEach((slot) => {
    RARITY_KEYS.forEach((r) => {
      (GEAR_CATALOG[slot]?.[r] || []).forEach((it) => {
        add(it, { slot, rarity: r, source: "built-in" });
      });
    });
  });
  HOLD_SET_ORDER.forEach((setId) => {
    const set = HOLD_SETS[setId];
    set.holds.forEach((it) => {
      add(it, { slot: "wallSet", rarity: set.rarity, source: "built-in", setName: set.name });
    });
  });
  return out;
};

const getEffectiveCatalog = (data) => {
  const effective = {};
  CATALOG_SLOTS.forEach((slot) => {
    effective[slot] = {};
    RARITY_KEYS.forEach((r) => {
      effective[slot][r] = [...(GEAR_CATALOG[slot]?.[r] || [])];
    });
  });
  effective.wallPrefabs = { legendary: [] };

  (data?.customItems || []).forEach((it) => {
    const bucket = it.slot === "wallPrefab" ? effective.wallPrefabs : effective[it.slot];
    if (!bucket || !bucket[it.rarity]) return;
    bucket[it.rarity].push({ id: it.id, name: it.name, image: it.image, w: it.w, h: it.h });
  });
  return effective;
};

/* What a slot + rarity can give. The app has no prefabs (whole boulders as
   one picture) of its own any more, but ones the user added still drop. */
const lootCandidates = (catalog, slot, rarity) => {
  const prefabs = slot === "wall" && rarity === "legendary" ? catalog.wallPrefabs.legendary : [];
  return { prefabs, candidates: [...(catalog[slot]?.[rarity] || []), ...prefabs] };
};

const rollLoot = (tierKey = "standard", data) => {
  const catalog = getEffectiveCatalog(data);
  const tier = CHEST_TIERS[tierKey] || CHEST_TIERS.standard;
  const total = tier.weights.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  let rarity = tier.weights[0][0];
  for (const [name, w] of tier.weights) {
    if (r < w) {
      rarity = name;
      break;
    }
    r -= w;
  }
  // Mystery Hold Box only ever drops wall items — never rolls a gear slot.
  const slot = tierKey === "holdbox" ? "wall" : LOOT_SLOTS[Math.floor(Math.random() * LOOT_SLOTS.length)];

  const { candidates, prefabs } = lootCandidates(catalog, slot, rarity);
  const catalogItem = candidates.length
    ? candidates[Math.floor(Math.random() * candidates.length)]
    : null;

  return {
    id: uid(),
    tier: tierKey,
    rarity,
    slot,
    isPrefab: prefabs.includes(catalogItem),
    date: today(),
    ...(catalogItem
      ? fromCatalog(catalogItem)
      : {}),
  };
};

/* --------------------------- MERGING --------------------------------- */
/* Duplicate-protection valve for the inventory: 5 same-rarity items fuse
   into 1 random item of the next rarity up. Wall holds only ever fuse
   with other wall holds (so a merge never turns shoes into a hold or
   vice versa) — everything else (shoes/chalk/harness/trainingTool) can
   fuse across types since they're all just gear-rack cosmetics. Legendary
   is the ceiling so it's excluded from selection entirely. */
const RARITY_UPGRADE = { common: "rare", rare: "epic", epic: "legendary" };

const rollMergeResult = (selected, data) => {
  const catalog = getEffectiveCatalog(data);
  const rarity = selected[0].rarity;
  const nextRarity = RARITY_UPGRADE[rarity];
  const isHoldMerge = selected.every((i) => i.slot === "wall");
  const gearSlots = LOOT_SLOTS.filter((s) => s !== "wall");
  const slot = isHoldMerge ? "wall" : gearSlots[Math.floor(Math.random() * gearSlots.length)];

  const { candidates, prefabs } = lootCandidates(catalog, slot, nextRarity);
  const catalogItem = candidates.length
    ? candidates[Math.floor(Math.random() * candidates.length)]
    : null;

  return {
    id: uid(),
    tier: "merge",
    rarity: nextRarity,
    slot,
    isPrefab: prefabs.includes(catalogItem),
    date: today(),
    ...(catalogItem
      ? fromCatalog(catalogItem)
      : {}),
  };
};

/* --------------------------- SHOP ------------------------------------ */
/* Daily-rotating hold shop: 10 single holds (4 common/4 rare/2 epic) drawn
   without replacement from the same wall-hold catalog chests use, plus
   one featured bundle from HOLD_SETS. Regenerates once per calendar day
   (see the shop-refresh effect); each listing is snapshotted at
   generation time and is limited stock — buying it removes it from
   today's shop until the next refresh. */
const generateShop = (data) => {
  const catalog = getEffectiveCatalog(data);
  const pick = (rarity, n) => {
    const pool = [...(catalog.wall?.[rarity] || [])];
    const out = [];
    for (let i = 0; i < n && pool.length; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      out.push(pool.splice(idx, 1)[0]);
    }
    return out.map((it) => ({
      id: uid(),
      holdId: it.id,
      rarity,
      ...fromCatalog(it),
    }));
  };
  const singles = [...pick("common", 4), ...pick("rare", 4), ...pick("epic", 2)];
  const setId = HOLD_SET_ORDER[Math.floor(Math.random() * HOLD_SET_ORDER.length)];
  return { date: today(), singles, boughtSingleIds: [], setId, setBought: false };
};

/* ---------------------------- TITLES ------------------------------- */
/* Each title is derived live from data (entries/sessions), not stored
   as an "unlocked" flag — so there's nothing to desync or migrate.
   Adding a new title later is just adding an entry to this array. */

const overallLevel = (data, bw) =>
  SCALE_ORDER.reduce((sum, k) => {
    const sc = SCALES[k];
    const best = bestFor(data.entries, sc, bw);
    return sum + (best ? tierIndex(sc, sc.metric(best, bw)) : 0);
  }, 0) + 1;

/* Weeks run Sunday-Saturday and are named after the Sunday they start on,
   so the week containing Jan 1 stays one week instead of splitting in two.
   Worked out in UTC so daylight-saving shifts can't nudge the day count. */
const weekKeyOf = (dateStr) => {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  const year = d.getUTCFullYear();
  const onejan = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil(((d - onejan) / 86400000 + onejan.getUTCDay() + 1) / 7);
  return `${year}-${week}`;
};

/* Week keys aren't zero-padded ("2027-9" vs "2027-10"), so comparing them
   as text gets the order wrong. Always order weeks through this. */
const weekOrder = (weekKey) => {
  const [year, week] = weekKey.split("-").map(Number);
  return year * 100 + week;
};

const weeksLogged = (sessions) => {
  const weeks = new Set();
  sessions.forEach((s) => weeks.add(weekKeyOf(s.date)));
  return weeks.size;
};

const weekEntries = (entries, wk) => entries.filter((e) => weekKeyOf(e.date) === wk);
const weekSessions = (sessions, wk) => sessions.filter((s) => weekKeyOf(s.date) === wk);

const reachesGrade = (scale, entries, bw, gradeName) => {
  const idx = scale.tiers.findIndex((t) => t.name === gradeName);
  if (idx < 0) return false;
  if (scale.splitByHand) {
    const r = bestForHand(entries, scale, bw, "R");
    const l = bestForHand(entries, scale, bw, "L");
    const tiR = r ? tierIndex(scale, scale.metric(r, bw)) : -1;
    const tiL = l ? tierIndex(scale, scale.metric(l, bw)) : -1;
    return Math.max(tiR, tiL) >= idx;
  }
  const best = bestFor(entries, scale, bw);
  if (!best) return false;
  return tierIndex(scale, scale.metric(best, bw)) >= idx;
};

const TITLES = [
  {
    id: "first_chalk",
    name: "FIRST CHALK",
    desc: "Log your first benchmark entry.",
    rarity: "common",
    check: (d) => d.entries.length >= 1,
  },
  {
    id: "all_rounder",
    name: "ALL-ROUNDER",
    desc: "Log at least one entry in all four finger benchmarks.",
    rarity: "rare",
    check: (d) => FINGER_SCALES.every((k) => d.entries.some((e) => e.scale === k)),
  },
  {
    id: "structural",
    name: "STRUCTURAL",
    desc: "Reach V8 or higher on two-arm max.",
    rarity: "rare",
    check: (d, bw) => reachesGrade(SCALES.twoArm, d.entries, bw, "V8"),
  },
  {
    id: "one_arm_operator",
    name: "ONE-ARM OPERATOR",
    desc: "Reach V8+ one-arm max on either hand.",
    rarity: "rare",
    check: (d, bw) => reachesGrade(SCALES.oneArm, d.entries, bw, "V8"),
  },
  {
    id: "vice_grip",
    name: "VICE GRIP",
    desc: "Reach V8+ pinch on either hand.",
    rarity: "rare",
    check: (d, bw) => reachesGrade(SCALES.pinch, d.entries, bw, "V8"),
  },
  {
    id: "engine",
    name: "ENGINE",
    desc: "Reach 7a+ on the repeater ladder.",
    rarity: "rare",
    check: (d, bw) => reachesGrade(SCALES.repeaters, d.entries, bw, "7a"),
  },
  {
    id: "eleven_eleven",
    name: "ELEVEN ELEVEN",
    desc: "Hit V11 in any strength benchmark.",
    rarity: "epic",
    check: (d, bw) =>
      ["twoArm", "oneArm", "pinch"].some((k) => reachesGrade(SCALES[k], d.entries, bw, "V11")),
  },
  {
    id: "ambidextrous",
    name: "AMBIDEXTROUS",
    desc: "Right and left within 5% of each other on a split benchmark.",
    rarity: "rare",
    check: (d, bw) =>
      ["oneArm", "pinch"].some((k) => {
        const sc = SCALES[k];
        const r = bestForHand(d.entries, sc, bw, "R");
        const l = bestForHand(d.entries, sc, bw, "L");
        if (!r || !l) return false;
        const mr = sc.metric(r, bw);
        const ml = sc.metric(l, bw);
        return Math.abs(mr - ml) / Math.max(mr, ml) <= 0.05;
      }),
  },
  {
    id: "rest_respecter",
    name: "RECOVERY MINDED",
    desc: "Log a REST session.",
    rarity: "common",
    check: (d) => d.sessions.some((s) => s.type === "REST"),
  },
  {
    id: "grinder",
    name: "GRINDER",
    desc: "Log 5 training sessions.",
    rarity: "common",
    check: (d) => d.sessions.length >= 5,
  },
  {
    id: "workhorse",
    name: "WORKHORSE",
    desc: "Log 15 training sessions.",
    rarity: "rare",
    check: (d) => d.sessions.length >= 15,
  },
  {
    id: "consistent",
    name: "CONSISTENT",
    desc: "Log a session in 4 different calendar weeks.",
    rarity: "epic",
    check: (d) => weeksLogged(d.sessions) >= 4,
  },
  {
    id: "apprentice",
    name: "APPRENTICE",
    desc: "Reach Level 10.",
    rarity: "common",
    check: (d, bw) => overallLevel(d, bw) >= 10,
  },
  {
    id: "journeyman",
    name: "JOURNEYMAN",
    desc: "Reach Level 25.",
    rarity: "rare",
    check: (d, bw) => overallLevel(d, bw) >= 25,
  },
  {
    id: "elite",
    name: "ELITE",
    desc: "Reach Level 35.",
    rarity: "epic",
    check: (d, bw) => overallLevel(d, bw) >= 35,
  },
  {
    id: "ceiling_breaker",
    name: "CEILING BREAKER",
    desc: "Max out any single benchmark ladder.",
    rarity: "legendary",
    check: (d, bw) =>
      SCALE_ORDER.some((k) => {
        const sc = SCALES[k];
        const best = bestFor(d.entries, sc, bw);
        return best && tierIndex(sc, sc.metric(best, bw)) === sc.tiers.length - 1;
      }),
  },
  {
    id: "collector",
    name: "COLLECTOR",
    desc: "Own 10 unlocked items total.",
    rarity: "common",
    check: (d) => (d.loot || []).length >= 10,
  },
  {
    id: "hoarder",
    name: "HOARDER",
    desc: "Own 25 unlocked items total.",
    rarity: "rare",
    check: (d) => (d.loot || []).length >= 25,
  },
  {
    id: "full_loadout",
    name: "FULL LOADOUT",
    desc: "Own at least one real item in every gear slot.",
    rarity: "rare",
    check: (d) =>
      GEAR_SLOTS.every((s) => (d.loot || []).some((i) => i.slot === s.key && i.image)),
  },
  {
    id: "legendary_owner",
    name: "LEGENDARY OWNER",
    desc: "Own at least one legendary item.",
    rarity: "epic",
    check: (d) => (d.loot || []).some((i) => i.rarity === "legendary"),
  },
  {
    id: "curator",
    name: "CURATOR",
    desc: "Add a custom item to the catalog yourself.",
    rarity: "rare",
    check: (d) => (d.customItems || []).length >= 1,
  },
  {
    id: "first_hold",
    name: "FIRST HOLD",
    desc: "Place your first hold on the spray wall.",
    rarity: "common",
    check: (d) => (d.wallHolds || []).length >= 1,
  },
  {
    id: "wall_builder",
    name: "WALL BUILDER",
    desc: "Place 25 holds on the spray wall.",
    rarity: "rare",
    check: (d) => (d.wallHolds || []).length >= 25,
  },
  {
    id: "full_send_wall",
    name: "FULL SEND WALL",
    desc: "Place 40 holds on the spray wall.",
    rarity: "epic",
    check: (d) => (d.wallHolds || []).length >= 40,
  },
  {
    id: "boulder_problem",
    name: "BOULDER PROBLEM",
    desc: "Place a legendary hold on the wall.",
    rarity: "epic",
    check: (d) => {
      const wallHolds = d.wallHolds || [];
      const loot = d.loot || [];
      return wallHolds.some((w) => loot.find((i) => i.id === w.lootItemId)?.rarity === "legendary");
    },
  },
];

/* -------------------------- TRAINING XP ----------------------------- */
/* Separate from Rank Level (which reflects your best-ever benchmarks).
   Training Level reflects activity — logging sessions and benchmarks,
   hitting new ranks, and training consistently across weeks. Fully
   derived from data.entries/data.sessions, same as titles — nothing
   stored, nothing to desync.

   Anti-exploit: logging is capped per calendar day, so spamming fake
   entries/sessions in one sitting doesn't inflate XP past the cap.
   Rank-up bonuses can only fire once per genuinely new best per scale
   (and per hand, for split scales) — you can't re-earn them by logging
   the same number twice. */

const ACTION_XP = 12; // per session or benchmark entry logged
const DAILY_ACTIVITY_XP_CAP = 30; // per calendar day, across sessions+entries combined
const RANK_UP_XP = 60; // per new best tier reached on any ladder
const CONSISTENCY_XP_PER_WEEK = 30; // per distinct calendar week with >=1 session
const TRAINING_LEVEL_MAX = 30;

const trainingLevelThreshold = (n) => (n <= 1 ? 0 : Math.round(22 * Math.pow(n, 1.35)));

const trainingLevelFromXP = (xp) => {
  let lvl = 1;
  for (let n = 2; n <= TRAINING_LEVEL_MAX; n++) {
    if (xp >= trainingLevelThreshold(n)) lvl = n;
    else break;
  }
  return lvl;
};

/* Walk a scale's entries in date order; count/award each time the
   running best tier actually increases. A fatigued/lower reading never
   claws back XP already earned — matches how "best" works everywhere
   else in the app. Returns both the event count (used to earn Rank
   Chests) and the XP total (used in the Training XP breakdown).

   The first entry in a series only establishes a baseline — it isn't a
   "rank up" yet, since there's nothing prior to improve on. Without this,
   logging your starting numbers across all benchmarks (up to 6 series,
   counting both hands) pays out a rank-up for every single one in one
   sitting, which is a wall of free XP/chests for onboarding rather than
   the reward for genuinely getting stronger. */
const rankUpEventsForSeries = (entries, scale, bw) => {
  const sorted = entries.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  let bestTier = -1;
  let count = 0;
  sorted.forEach((e) => {
    const t = tierIndex(scale, scale.metric(e, bw));
    if (t > bestTier) {
      if (bestTier >= 0) count += 1;
      bestTier = t;
    }
  });
  return count;
};

/* Total rank-up events across every scale (and both hands, for split
   scales) — this is exactly what already drives rank-up XP, reused
   here as the earn-rate for Rank Chests. */
const totalRankUpEvents = (data, bw) => {
  let count = 0;
  SCALE_ORDER.forEach((k) => {
    const scale = SCALES[k];
    if (scale.splitByHand) {
      ["R", "L"].forEach((hand) => {
        count += rankUpEventsForSeries(
          data.entries.filter((e) => e.scale === k && e.hand === hand),
          scale,
          bw
        );
      });
    } else {
      count += rankUpEventsForSeries(data.entries.filter((e) => e.scale === k), scale, bw);
    }
  });
  return count;
};

const trainingXPBreakdown = (data, bw) => {
  const byDate = {};
  data.sessions.forEach((s) => {
    byDate[s.date] = (byDate[s.date] || 0) + 1;
  });
  data.entries.forEach((e) => {
    byDate[e.date] = (byDate[e.date] || 0) + 1;
  });
  let activity = 0;
  Object.values(byDate).forEach((count) => {
    activity += Math.min(count * ACTION_XP, DAILY_ACTIVITY_XP_CAP);
  });

  const rankUps = totalRankUpEvents(data, bw) * RANK_UP_XP;

  const weeks = weeksLogged(data.sessions);
  const consistency = weeks * CONSISTENCY_XP_PER_WEEK;

  const quests = questXPEarned(data, bw);

  // Flat top-up granted by the "admin" name cheat — never earned through
  // real activity, so it's tracked separately rather than faked into one
  // of the real buckets above.
  const bonus = data.adminBonusXP || 0;

  return { activity, rankUps, consistency, quests, bonus, total: activity + rankUps + consistency + quests + bonus };
};

/* ------------------------------ GYM CLIMBS ---------------------------- */
/* A gym session keeps its climbs: { g: V-grade, r: "flash" | "send" | "fall",
   t: time }. A session typed in by hand has only the number `sent`. */
const isGymSession = (s) => s.type === "CLIMBING" || s.type === "BOARD / SPRAY";
const isTop = (climb) => climb.r !== "fall";
const topsOf = (s) => (s.climbs ? s.climbs.filter(isTop).length : Number(s.sent) || 0);

/* The best 10 tops within any 60 minutes, grades added up. Null under 10. */
const powerHourOf = (climbs) => {
  const tops = climbs.filter(isTop);
  const sums = tops.map(({ t }) => {
    const hour = tops.filter((c) => c.t >= t && c.t - t <= 3600000).map((c) => c.g);
    return hour.length < 10 ? null : hour.sort((x, y) => y - x).slice(0, 10).reduce((sum, g) => sum + g, 0);
  });
  return sums.reduce((best, sum) => (sum != null && (best == null || sum > best) ? sum : best), null);
};
/* Benchmark entries for whatever these climbs did better than ever before. */
const newGymBests = (climbs, entries, date) => {
  const hardest = (list) => (list.length ? Math.max(...list.map((c) => c.g)) : null);
  const results = [
    ["send", "grade", hardest(climbs.filter(isTop))],
    ["flash", "grade", hardest(climbs.filter((c) => c.r === "flash"))],
    ["powerHour", "points", powerHourOf(climbs)],
  ];
  return results
    .filter(([scale, field, value]) => value != null && entries.every((e) => e.scale !== scale || e[field] < value))
    .map(([scale, field, value]) => ({ id: uid(), scale, date, hand: "", note: "From a gym session", [field]: value }));
};

/* --------------------------- WEEKLY QUESTS -------------------------- */
/* Every calendar week brings five quests, one per skill, so no side of
   climbing gets forgotten, and a boss: one hard thing, with its own chest.

   Most quests are counted by tapping, because only the climber knows whether
   a climb went exactly as read. The count is kept with the week's draw:
     { weekKey, questIds, bossId, progress: { questId: count }, swapped: [ids] }
   Quests with a `check` or `count` read the training log instead. */
const SKILLS = {
  movement: { label: "MOVEMENT", color: C.cyan },
  reading: { label: "READING", color: C.gold },
  power: { label: "POWER", color: C.magenta },
  engine: { label: "ENGINE", color: C.green },
  body: { label: "BODY", color: C.violet },
  boss: { label: "BOSS", color: C.red },
};
const WEEKLY_SKILLS = ["movement", "reading", "power", "engine", "body"];
const SWAPS_PER_WEEK = 2;

const quest = (id, skill, name, goal, text, tip, log) => ({ id, skill, name, goal, text, tip, xp: skill === "boss" ? 80 : 30, ...log });

const daysBetween = (a, b) => Math.abs(Date.parse(b) - Date.parse(a)) / 86400000;
const isFingerSession = (s) => ["MAX HANGS", "REPEATERS", "PINCH BLOCK"].includes(s.type);
const loggedScale = (key) => ({ check: (d, bw, wk) => weekEntries(d.entries, wk).some((e) => e.scale === key) });

const QUEST_POOL = [
  quest("mv_silent", "movement", "SILENT FEET", 10, "Climb 10 easy climbs without a sound from your feet.", "Watch the foothold until your shoe is on it. If you hear it, it doesn't count."),
  quest("mv_glue", "movement", "GLUED DOWN", 8, "Climb 8 climbs where no foot moves once you've placed it.", "Pick the exact spot first. Fidgeting on a foothold is wasted strength."),
  quest("mv_ways", "movement", "THREE WAYS UP", 3, "Climb 3 climbs in three different ways each.", "Change the feet, the order or the hip. The first way you find is rarely the easiest."),
  quest("mv_repeat", "movement", "MAKE IT LOOK EASY", 5, "Take 5 climbs you've already sent and repeat each until it feels a grade easier.", "Sending it was step one. Smoother, slower, softer grip: that's where you get better."),
  quest("mv_hips", "movement", "HIPS IN", 6, "Climb 6 overhanging climbs with a hip turned to the wall on every big reach.", "Stand on the outside edge of your shoe. The arm on the same side as that hip reaches further."),
  quest("mv_flag", "movement", "FLAG DAY", 8, "Use a flag to stay balanced on 8 climbs.", "Try all three: out to the side, behind you, and between you and the wall."),
  quest("mv_straight", "movement", "LONG ARMS", 8, "Climb 8 climbs and come back to straight arms after every move.", "Hang from your bones, push from your legs."),
  quest("mv_hover", "movement", "HOVER HANDS", 6, "On 6 climbs, hover your hand over every hold for 2 seconds before you take it.", "If you can't hover, your feet or hips are in the wrong place. Fix those first."),
  quest("mv_slab", "movement", "PALMS ONLY", 5, "Climb 5 slabs with open palms, without grabbing a single hold.", "Trust the rubber: heels low, hips over your feet."),
  quest("mv_hook", "movement", "HOOKED", 5, "Send 5 climbs where a heel or toe hook does real work.", "Pull with the hook as if it were a third hand. Ease into heel hooks if your hamstrings are cold."),
  quest("mv_down", "movement", "REVERSE GEAR", 8, "Climb down 8 climbs after topping them.", "You have to look at your feet, and your knees get a day off."),

  quest("rd_exact", "reading", "EXACTLY AS READ", 5, "Read 5 new climbs from the ground, then climb each one exactly as you read it.", "Name every hand and every foot before you pull on. If the plan changes on the wall, it doesn't count."),
  quest("rd_flash", "reading", "FLASH HUNT", 4, "Flash 4 climbs no more than one grade under your best flash.", "Look at it from both sides. Find the crux, the rest and the finish before you touch it."),
  quest("rd_onetry", "reading", "ONE SHOT EACH", 5, "Give 5 new climbs one try each, then walk away.", "One try means you read harder and hold on longer. Come back for them next week."),
  quest("rd_crux", "reading", "CALL THE CRUX", 6, "Before you climb, point at the hardest move. Get it right 6 times.", "Bad holds, long reaches, missing feet: something always gives it away."),
  quest("rd_beta", "reading", "BETA THIEF", 3, "Watch others on climbs you've tried, and steal 3 pieces of beta that work for you.", "Don't watch their hands. Watch their hips and feet."),
  quest("rd_film", "reading", "GAME TAPE", 3, "Film 3 tries at something hard. Find one thing to fix in each, then fix it.", "Look at the second before you fell. The mistake is usually one move earlier than you think."),
  quest("rd_memory", "reading", "EYES CLOSED", 4, "Learn 4 climbs by heart: turn around and talk through every move, then send.", "Can't remember a foot? That's the one you'll miss on the wall."),
  quest("rd_planb", "reading", "PLAN B", 4, "Find two ways through the crux of 4 climbs before you leave the ground.", "If the first way fails, switch at once instead of hanging there thinking."),
  quest("rd_setter", "reading", "SETTER FOR A DAY", 3, "Make up 3 climbs of your own on the spray wall or board, and send them.", "Build each around one move you want to get better at."),
  quest("rd_commit", "reading", "NO LETTING GO", 5, "Go for the next move 5 times when you'd rather jump off.", "Falling while trying counts. Letting go doesn't. Only where the landing is clear."),

  quest("pw_dynos", "power", "LEAP OF FAITH", 3, "Stick 3 different dynos.", "Swing low, push with your legs, and keep your eyes on the target until you're holding it."),
  quest("pw_throws", "power", "FREQUENT FLYER", 12, "Jump for a dyno 12 times. Falling counts.", "Rest a minute between jumps. Touch it first, then hold it, then stop the swing."),
  quest("pw_dead", "power", "WEIGHTLESS", 10, "Catch 10 holds at the dead point: the still moment at the top of the move.", "Start the move from your hips. Caught right, the hold feels bigger than it is."),
  quest("pw_coord", "power", "PARKOUR", 2, "Stick 2 coordination climbs: a run and jump, a double catch, or a paddle.", "Learn it in halves. First only the jump, then the catch."),
  quest("pw_limit", "power", "THE IMPOSSIBLE MOVE", 3, "Pick 3 moves you can't do. Give each 5 real tries.", "Rest 3 minutes between tries. Getting closer is the win here."),
  quest("pw_rest", "power", "PATIENCE", 10, "Rest 3 full minutes before 10 hard tries.", "Strength comes back slowly. Most climbers rest half as long as they should."),
  quest("pw_board", "power", "BOARD MEETING", 8, "Send 8 climbs on a board or spray wall.", "Pull hard with your toes. On a board, when your feet cut, it's usually over."),
  quest("pw_cut", "power", "CUT LOOSE", 8, "Let your feet swing off on purpose 8 times, and place them again with control.", "Big holds only. Tighten your stomach before you let go with your feet."),
  quest("pw_squeeze", "power", "BEAR HUG", 5, "Send 5 climbs on slopers, pinches or big shapes you have to squeeze.", "Stay under the hold and keep your hips close. Squeeze from your chest, not just your hands."),
  quest("pw_fast", "power", "FAST FORWARD", 6, "Climb 6 easy overhanging climbs as fast as you can stay in control.", "Speed teaches your legs to start the move. Leave out anything with small holds."),

  quest("en_4x4", "engine", "FOUR BY FOUR", 4, "Climb 4 climbs in a row without resting. Do 4 rounds, with 4 minutes between them.", "Pick climbs two grades under your best flash. It should only get ugly in round 3."),
  quest("en_yoyo", "engine", "YO-YO", 5, "Climb up, down and up again without stepping off, 5 times.", "Pick something easy. Breathe out on every move."),
  quest("en_arc", "engine", "NEVER LET GO", 2, "Stay on the wall for 10 minutes without stopping, 2 times.", "Keep it so easy that you could talk. If your forearms burn, find bigger holds."),
  quest("en_mileage", "engine", "MILEAGE", 25, "Top 25 climbs this week.", "Any grade counts. The last five are where your technique gets tested.", {
    count: (d, wk) => weekSessions(d.sessions, wk).filter(isGymSession).reduce((sum, s) => sum + topsOf(s), 0),
  }),
  quest("en_minute", "engine", "ON THE MINUTE", 2, "Start an easy climb every minute for 10 minutes. Do 2 rounds.", "The faster you climb, the longer you rest. Take 5 minutes between rounds."),
  quest("en_shake", "engine", "FIND THE REST", 6, "Find a resting position on 6 climbs, and shake out each arm twice there.", "Straight arm, big hold, weight on your feet. Leave when your breathing is calm."),
  quest("en_sideways", "engine", "SIDEWAYS", 3, "Traverse for 5 minutes without stepping off, 3 times.", "Good for the end of a session. Keep out of other people's way."),
  quest("en_link", "engine", "LINK-UP", 4, "Top a climb, get down and start another one straight away. Do 4 pairs.", "Put the harder one second."),
  quest("en_pyramid", "engine", "PYRAMID", 10, "Climb a pyramid: 4 easy, 3 medium, 2 hard and 1 at your limit.", "Tap once per top. Take as many tries as you need on the last one."),
  quest("en_hour", "engine", "BEAT THE CLOCK", 1, "Do the POWER HOUR benchmark.", "Your 10 best sends in 60 minutes. A gym session fills it in for you.", loggedScale("powerHour")),

  quest("bd_push", "body", "THE OTHER HALF", 2, "Do 3 sets of push-ups and 3 sets of band pull-aparts, on 2 days.", "Climbing only pulls. Pushing keeps your shoulders and elbows happy."),
  quest("bd_hips", "body", "OPEN HIPS", 3, "Stretch your hips for 10 minutes, 3 times.", "Frog, deep lunge and pancake. Open hips bring you closer to the wall."),
  quest("bd_core", "body", "HOLLOW", 2, "Do 3 rounds of leg raises and hollow holds, on 2 days.", "This is what keeps your feet on when the wall gets steep."),
  quest("bd_warmup", "body", "NO COLD STARTS", 3, "Warm up for 15 minutes before you climb hard, 3 times.", "Get your pulse up, move your shoulders and wrists, then 5 climbs that slowly get harder."),
  quest("bd_wrists", "body", "BULLETPROOF WRISTS", 3, "Do 3 sets of wrist curls, up and down, on 3 days.", "Light weight, slow on the way down. It's insurance for your fingers and elbows."),
  quest("bd_fingers", "body", "STEEL FINGERS", 1, "Log 2 finger sessions this week, with a day off in between.", "Hangs, repeaters or pinch block. Fingers get stronger on the day off.", {
    check: (d, bw, wk) => {
      const days = weekSessions(d.sessions, wk).filter(isFingerSession).map((s) => s.date);
      return days.some((a) => days.some((b) => daysBetween(a, b) >= 2));
    },
  }),
  quest("bd_rest", "body", "DO NOTHING", 1, "Take a real rest day, and log it as REST.", "You don't get stronger while you train. You get stronger afterwards.", {
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "REST"),
  }),
  quest("bd_best", "body", "PERSONAL BEST", 1, "Beat your record on any benchmark, on the wall or on the hangboard.", "Test yourself when you're rested, not at the end of a session.", {
    check: (d, bw, wk) => hasNewBest(d, bw, wk),
  }),

  quest("bs_grudge", "boss", "THE GRUDGE", 1, "Send a climb that beat you on another day.", "You know the one. Rest well, and give it your first good tries."),
  quest("bs_nemesis", "boss", "YOUR NEMESIS", 3, "Send 3 climbs in the style you like least.", "Slab, roof, slopers, jumps: the one you always walk past is the one you need."),
  quest("bs_final", "boss", "FINALS NIGHT", 3, "Pick 5 new climbs. You get 5 minutes for each and 5 minutes of rest between them. Top 3.", "Just like in a competition. Read first, and don't waste tries."),
  quest("bs_decathlon", "boss", "THE DECATHLON", 5, "In one session, send a slab, a straight wall, an overhang, a dyno and an arete or a corner.", "Tap once per style. Start with the one you're worst at."),
  quest("bs_choice", "boss", "SOMEONE ELSE'S CHOICE", 3, "Let someone else pick 3 climbs for you, and send them all.", "No complaining. They can see what you've been avoiding."),
  quest("bs_giant", "boss", "THE GIANT", 1, "Send something a grade harder than you send on a normal day.", "Choose one that suits you, and rest 5 minutes between tries."),
  quest("bs_ten", "boss", "TEN IN A ROW", 10, "Send 10 different climbs in one session, all within two grades of your hardest.", "Rest well between them. Start again from zero next session if you don't make it."),
  quest("bs_leap", "boss", "THE BIG ONE", 1, "Stick a dyno that has thrown you off at least 5 times.", "Film it. You're probably looking away too early or jumping out instead of up."),
];

/* Did any benchmark (per hand, where it's split) get better this week? */
const hasNewBest = (d, bw, wk) =>
  SCALE_ORDER.some((k) => {
    const scale = SCALES[k];
    return (scale.splitByHand ? ["R", "L"] : [""]).some((hand) => {
      const mine = d.entries.filter((e) => e.scale === k && (!scale.splitByHand || e.hand === hand));
      const before = mine.filter((e) => weekOrder(weekKeyOf(e.date)) < weekOrder(wk));
      // Compares the actual number, not the tier: a record inside the same
      // tier is still a record.
      const best = Math.max(-Infinity, ...before.map((e) => scale.metric(e, bw)));
      return weekEntries(mine, wk).some((e) => scale.metric(e, bw) > best);
    });
  });

/* Quests from before the gym ones. They aren't handed out any more, but XP is
   worked out from the log each time, so past weeks still need them. */
const RETIRED_QUESTS = [
  { id: "q_onearm", text: "Log a one-arm max attempt, either hand", xp: 25,
    check: (d, bw, wk) => weekEntries(d.entries, wk).some((e) => e.scale === "oneArm") },
  { id: "q_twoarm", text: "Log a two-arm max attempt", xp: 25,
    check: (d, bw, wk) => weekEntries(d.entries, wk).some((e) => e.scale === "twoArm") },
  { id: "q_pinch", text: "Log a pinch block attempt", xp: 25,
    check: (d, bw, wk) => weekEntries(d.entries, wk).some((e) => e.scale === "pinch") },
  { id: "q_repeaters", text: "Run a repeater benchmark or training set", xp: 25,
    check: (d, bw, wk) =>
      weekEntries(d.entries, wk).some((e) => e.scale === "repeaters") ||
      weekSessions(d.sessions, wk).some((s) => s.type === "REPEATERS") },
  { id: "q_three_sessions", text: "Log 3 training sessions this week", xp: 35,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).length >= 3 },
  { id: "q_fresh", text: "Log a session with readiness 8 or higher", xp: 20,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => Number(s.readiness) >= 8) },
  { id: "q_rest", text: "Log a REST session — recovery counts", xp: 20,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "REST") },
  { id: "q_three_benchmarks", text: "Log entries across 3 different benchmark types", xp: 35,
    check: (d, bw, wk) => new Set(weekEntries(d.entries, wk).map((e) => e.scale)).size >= 3 },
  { id: "q_two_types", text: "Do a MAX HANGS session and a REPEATERS session on different days", xp: 30,
    check: (d, bw, wk) => {
      const s = weekSessions(d.sessions, wk);
      const hangDates = new Set(s.filter((x) => x.type === "MAX HANGS").map((x) => x.date));
      const repDates = new Set(s.filter((x) => x.type === "REPEATERS").map((x) => x.date));
      return [...hangDates].some((dt) => !repDates.has(dt)) && hangDates.size > 0 && repDates.size > 0;
    } },
  { id: "q_note", text: "Write a real note on a session (15+ characters)", xp: 15,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => (s.note || "").trim().length >= 15) },
  { id: "q_both_hands", text: "Log both a right-hand and left-hand entry this week", xp: 25,
    check: (d, bw, wk) => {
      const we = weekEntries(d.entries, wk);
      return we.some((e) => e.hand === "R") && we.some((e) => e.hand === "L");
    } },
  { id: "q_pinch_session", text: "Log a PINCH BLOCK training session", xp: 20,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "PINCH BLOCK") },
  { id: "q_bw_pr", text: "Set a new all-time best on any benchmark this week", xp: 40,
    check: hasNewBest },
  { id: "q_readiness_log", text: "Log readiness on every session this week", xp: 20,
    check: (d, bw, wk) => {
      const s = weekSessions(d.sessions, wk);
      return s.length > 0 && s.every((x) => x.readiness != null && x.readiness !== "");
    } },
  { id: "g_climb", text: "Log a CLIMBING session", xp: 30,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "CLIMBING") },
  { id: "g_board", text: "Log a BOARD / SPRAY session", xp: 30,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "BOARD / SPRAY") },
  { id: "g_two_gym", text: "Log 2 gym sessions (climbing or board) this week", xp: 40,
    check: (d, bw, wk) =>
      weekSessions(d.sessions, wk).filter((s) => s.type === "CLIMBING" || s.type === "BOARD / SPRAY").length >= 2 },
  { id: "g_note", text: "Log a detailed note (15+ chars) on a gym session", xp: 20,
    check: (d, bw, wk) =>
      weekSessions(d.sessions, wk).some(
        (s) => (s.type === "CLIMBING" || s.type === "BOARD / SPRAY") && (s.note || "").trim().length >= 15
      ) },
  { id: "g_both", text: "Log both a CLIMBING and a BOARD/SPRAY session this week", xp: 35,
    check: (d, bw, wk) => {
      const s = weekSessions(d.sessions, wk);
      return s.some((x) => x.type === "CLIMBING") && s.some((x) => x.type === "BOARD / SPRAY");
    } },
];

// Retired quests had no name or skill. Ones done this week can still show up.
const questById = Object.fromEntries([...RETIRED_QUESTS.map((q) => ({ skill: "body", name: "TRAINING LOG", ...q })), ...QUEST_POOL].map((q) => [q.id, q]));

/* A quest as it stands in a week: how far along it is, and whether it's done. */
const questState = (id, week, data, bw) => {
  const q = questById[id];
  if (!q) return null;
  const goal = q.goal || 1;
  const counted = q.check ? Number(q.check(data, bw, week.weekKey)) * goal : q.count ? q.count(data, week.weekKey) : week.progress?.[id] || 0;
  const count = Math.min(goal, counted);
  return { ...q, goal, count, done: count >= goal, auto: !!(q.check || q.count) };
};
const questsOf = (week, data, bw) => (week?.questIds || []).map((id) => questState(id, week, data, bw)).filter(Boolean);
const bossOf = (week, data, bw) => (week?.bossId ? questState(week.bossId, week, data, bw) : null);

/* The same text always gives the same numbers. The hash is order-sensitive
   (FNV-1a): just summing the characters gave weeks like 19, 28 and 37 the
   same seed, and so the same quests. */
const randomFrom = (text) => {
  let state = [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const pickQuest = (skill, rand, avoid) => {
  const pool = QUEST_POOL.filter((q) => q.skill === skill && !avoid.includes(q.id));
  return pool[Math.floor(rand() * pool.length)].id;
};
/* A week's draw: one quest per skill, and a boss. The same week always draws
   the same, so a reload before it's saved changes nothing. */
const drawWeek = (weekKey, avoid = []) => {
  const rand = randomFrom(weekKey);
  const [bossId, ...questIds] = ["boss", ...WEEKLY_SKILLS].map((skill) => pickQuest(skill, rand, avoid));
  return { weekKey, questIds, bossId };
};
/* Adds this week's draw to a save that hasn't got one. A week that was drawn
   before bosses gets the new quests too, but keeps the ones already done. */
const withThisWeek = (data, bw) => {
  const weekKey = weekKeyOf(today());
  const weeks = data.quests || [];
  const current = weeks.find((w) => w.weekKey === weekKey);
  if (current?.bossId) return data;
  const last = weeks.filter((w) => w !== current).sort((a, b) => weekOrder(b.weekKey) - weekOrder(a.weekKey))[0];
  const draw = drawWeek(weekKey, last ? [...last.questIds, last.bossId] : []);
  const done = questsOf(current, data, bw).filter((q) => q.done).map((q) => q.id);
  const week = { ...draw, questIds: [...done, ...draw.questIds].slice(0, WEEKLY_SKILLS.length) };
  return { ...data, quests: [...weeks.filter((w) => w !== current), week] };
};

const changeWeek = (data, weekKey, change) => ({ ...data, quests: data.quests.map((w) => (w.weekKey === weekKey ? { ...w, ...change(w) } : w)) });
const countQuest = (data, weekKey, id, by) =>
  changeWeek(data, weekKey, ({ progress = {} }) => ({
    progress: { ...progress, [id]: Math.max(0, Math.min(questById[id].goal, (progress[id] || 0) + by)) },
  }));
/* Trades a quest for another of the same skill, for gyms without a slab and
   shoulders that need a break. */
const swapsLeft = (week) => SWAPS_PER_WEEK - (week?.swapped || []).length;
const swapQuest = (data, weekKey, id) =>
  changeWeek(data, weekKey, (week) => {
    if (swapsLeft(week) <= 0) return {};
    const swapped = [...(week.swapped || []), id];
    const next = pickQuest(questById[id].skill, randomFrom(weekKey + id), [...swapped, ...week.questIds, week.bossId]);
    const swap = (other) => (other === id ? next : other);
    return { swapped, questIds: week.questIds.map(swap), bossId: swap(week.bossId) };
  });

/* This week's quests and boss, and which quests are done. */
const questsThisWeek = (data, bw) => {
  const week = (data.quests || []).find((w) => w.weekKey === weekKeyOf(today()));
  const all = questsOf(week, data, bw);
  return { week, all, done: all.filter((q) => q.done), boss: bossOf(week, data, bw) };
};

/* Weeks with every quest done, and bosses beaten: each earns a gold chest. */
const fullyCompletedQuestWeeks = (data, bw) =>
  (data.quests || []).filter((week) => {
    const all = questsOf(week, data, bw);
    return all.length > 0 && all.every((q) => q.done);
  }).length;
const bossesBeaten = (data, bw) => (data.quests || []).filter((week) => bossOf(week, data, bw)?.done).length;

/* Sum of XP from every quest ever completed, each judged in its own week. */
const questXPEarned = (data, bw) =>
  (data.quests || [])
    .flatMap((week) => [...questsOf(week, data, bw), bossOf(week, data, bw)])
    .reduce((xp, q) => xp + (q?.done ? q.xp : 0), 0);

/* --------------------------- SEED DATA ---------------------------- */

// Starter items shown off across slots/rarities — restorable via the Reset
// Items button in Profile, so a catalog art swap never leaves you stuck
// with stale baked-in images and no way to get fresh ones yourself.
const defaultLoot = () => [
  { id: "rental1", tier: "starter", rarity: "common", slot: "shoes", date: "2026-07-16", itemId: "rental", name: "Rental Shoe", image: GEAR_CATALOG.shoes.common[0].image },
  { id: "wallhold1", tier: "starter", rarity: "common", slot: "wall", date: "2026-07-16", ...fromCatalog(GEAR_CATALOG.wall.common.find((it) => it.id === "gym_mini_jug"), "yellow") },
];

const seed = () => ({
  profile: {
    name: "CLIMBER",
    equippedTitleId: null,
  },
  entries: [],
  sessions: [],
  quests: [], // one per week (see WEEKLY QUESTS)
  gymSession: null, // the gym session going on right now (see GYM SESSION)
  loot: defaultLoot(), // opened chest items: [{ id, rarity, slot, date, itemId?, name?, image?, color? }]
  wallHolds: [], // placed holds: [{ id, lootItemId, x, y }] — x/y are 0-1 fractions of the wall image
  customItems: [], // user-added catalog items: [{ id, slot, rarity, name, image, w, h }]
  equippedItems: {}, // manual gear-rack picks: { shoes: lootItemId, chalk: ..., harness: ..., trainingTool: ... } — falls back to highest-rarity owned if a slot has no entry
  loginDates: [], // calendar dates the app was opened — earn-rate for the Mystery Hold Box, independent of logging a session
  openedChests: { daily: 0, standard: 0, rankup: 0, holdbox: 0 }, // lifetime chests opened per tier — never goes down
  coins: 50, // shop currency — earned by selling inventory items, spent in the Shop tab
  shop: null, // today's rotating listings — regenerated by the shop-refresh effect: { date, singles, boughtSingleIds, setId, setBought }
});

// One-time fix for saves created before the two starter loot items carried
// a tier: untagged loot is treated as an already-opened standard chest (so
// pre-tier-system real chest history isn't miscounted as unopened), which
// meant every new account silently started 2 standard chests short. The
// starter items were never opened from a chest at all, so they're excluded
// from that count going forward — this retags them on load for saves that
// predate the fix.
const migrateStarterLootTier = (data) => {
  if (!data?.loot) return data;
  const loot = data.loot.map((i) =>
    (i.id === "rental1" || i.id === "wallhold1") && !i.tier ? { ...i, tier: "starter" } : i
  );
  return { ...data, loot };
};

/* Opened chests used to be counted from the items still in the inventory,
   so selling, merging or resetting items handed the chests back. They're
   now a lifetime counter; saves from before that start it at whatever the
   old count was. Untagged loot predates chest tiers and counts as standard. */
const migrateOpenedChests = (data) => {
  if (data.openedChests) return data;
  const opened = (tier) => (data.loot || []).filter((i) => (i.tier || "standard") === tier).length;
  return {
    ...data,
    openedChests: {
      daily: opened("daily"),
      standard: opened("standard"),
      rankup: opened("rankup"),
      holdbox: opened("holdbox"),
    },
  };
};

/* The app's first holds and boulders, flat pictures from before the 3D ones,
   are gone. This takes them out of the inventory and off the walls, along
   with the blank tokens from before holds had pictures. Holds the user added
   themselves stay. */
const RETIRED_HOLD = /^(hold_0[0-7]\d|red_boulder|yellow_v4)$/;
const isRetiredHold = (i) => i.slot === "wall" && (i.itemId ? RETIRED_HOLD.test(i.itemId) : !i.image);
const migrateRetiredHolds = ({ classicWalls, classicBackyard, ...data }) => {
  const loot = data.loot || [];
  const retired = new Set(loot.filter(isRetiredHold).map((i) => i.id));
  const staleShop = data.shop?.singles?.some((s) => RETIRED_HOLD.test(s.holdId));
  return {
    ...data,
    loot: loot.filter((i) => !retired.has(i.id)),
    wallHolds: (data.wallHolds || []).filter((w) => !retired.has(w.lootItemId)),
    shop: staleShop ? null : data.shop,
  };
};

/* Items carry their own picture. This swaps the flat one that collection
   holds had before the 3D ones, once per save. */
const migrateSetPictures = (data) => {
  if (data.has3dPictures) return data;
  const inSet = (itemId) => HOLD_SET_ORDER.some((id) => itemId?.startsWith(`${id}_`)) && HOLD_MODELS[itemId];
  const loot = data.loot.map((i) =>
    i.slot === "wall" && inSet(i.itemId) && !i.itemId.startsWith(BLOOD_ORANGE.id) ? { ...i, image: setPicture(i.itemId) } : i
  );
  return { ...data, loot, has3dPictures: true };
};

/* The same for gear, which used to be flat pictures too. Drawing all of it
   takes a moment, so this happens piece by piece after loading (see App). */
const isBuiltInGear = (i) => i.slot !== "wall" && RARITY_KEYS.some((r) => GEAR_CATALOG[i.slot]?.[r].some((it) => it.id === i.itemId));
const redrawGear = (data) => ({
  ...data,
  loot: data.loot.map((i) => (isBuiltInGear(i) ? { ...i, image: gearPicture(i.itemId) } : i)),
  has3dGear: true,
});

/* Items carry their own name too. These two shoes had the wrong maker's. */
const RENAMED = { "La Sportiva Drago": "Scarpa Drago", "La Sportiva Instinct VSR": "Scarpa Instinct VSR" };
const migrateNames = (data) => ({
  ...data,
  loot: data.loot.map((i) => (i.slot === "shoes" && i.itemId && RENAMED[i.name] ? { ...i, name: RENAMED[i.name] } : i)),
});

/* Walls used to open at lower levels. One that already had holds on it then
   stays open, or they'd be stuck there. */
const migrateOpenWalls = (data) => {
  const open = data.openWalls || data.wallHolds.map((w) => w.wallId).filter(Boolean);
  // Holds from before there was a choice of walls are in the basement.
  const oldest = data.wallHolds.some((w) => !w.wallId) ? ["basement"] : [];
  return { ...data, openWalls: [...new Set([...open, ...oldest])] };
};

const isValidSave = (d) => !!d && typeof d === "object" && !!d.profile && Array.isArray(d.entries);

/* Everything a stored or imported save goes through before use. */
const migrateSave = (data) =>
  [migrateStarterLootTier, migrateOpenedChests, migrateRetiredHolds, migrateSetPictures, migrateNames, migrateOpenWalls].reduce(
    // In this order: opened chests may be counted from holds that go next.
    (save, migrate) => migrate(save),
    { ...data, sessions: data.sessions || [] }
  );

/* Reads the save, and only reports "no save yet" when storage positively
   says there isn't one. Any other failure throws, because treating it as a
   new account would overwrite the real save with an empty one. */
const loadSave = async () => {
  let res;
  try {
    res = await window.storage.get(STORAGE_KEY);
  } catch (e) {
    // A missing key also throws, so ask storage whether the key exists.
    const { keys } = await window.storage.list(STORAGE_KEY);
    if (keys.some((k) => (k.key || k) === STORAGE_KEY)) throw e;
    return null;
  }
  if (!res) return null;
  try {
    const parsed = JSON.parse(res.value);
    if (!isValidSave(parsed)) throw new Error("save is incomplete");
    return migrateSave(parsed);
  } catch (e) {
    e.rawSave = res.value;
    throw e;
  }
};

/* --------------------------- HELPERS ------------------------------ */

const tierIndex = (scale, m) => {
  let i = 0;
  scale.tiers.forEach((t, idx) => {
    if (m >= t.min) i = idx;
  });
  return i;
};

const latestFor = (entries, scaleKey) => {
  const rows = entries
    .filter((e) => e.scale === scaleKey)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return rows[0] || null;
};

/* Best (highest metric) entry — used for the tier badge, so a fatigued
   day doesn't demote you. */
const bestFor = (entries, scale, bw) => {
  const rows = entries.filter((e) => e.scale === scale.key);
  if (!rows.length) return null;
  return rows.reduce((a, b) =>
    scale.metric(b, bw) > scale.metric(a, bw) ? b : a
  );
};

/* Same, but scoped to a single hand — for scales tracked per-arm (one-arm max). */
const bestForHand = (entries, scale, bw, hand) => {
  const rows = entries.filter((e) => e.scale === scale.key && e.hand === hand);
  if (!rows.length) return null;
  return rows.reduce((a, b) =>
    scale.metric(b, bw) > scale.metric(a, bw) ? b : a
  );
};

const uid = () => Math.random().toString(36).slice(2, 9);
/* The device's own calendar date. toISOString() would give the UTC date,
   which is still yesterday for the first hours of the day east of UTC. */
const localDateStr = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => localDateStr(new Date());

/* Shared short WebAudio blip for passive feedback (XP toast, level-up
   reveal) — separate from TimerTab's own beep, which has its own local
   mute toggle scoped to the timer only. */
let sharedAudioCtx = null;
const playTone = (freq, dur = 0.09, gain = 0.05) => {
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    const ctx = sharedAudioCtx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "square";
    o.frequency.value = freq;
    g.gain.value = gain;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  } catch {
    /* audio unavailable — silent */
  }
};

/* Plays a short sequence of notes via playTone. Each entry is either a
   single frequency or an array of frequencies played together (a chord).
   The final note rings out longer than the rest for a satisfying finish. */
const playJingle = (notes, opts = {}) => {
  const { step = 100, noteDur = 0.11, gain = 0.05 } = opts;
  notes.forEach((note, i) => {
    const freqs = Array.isArray(note) ? note : [note];
    const isLast = i === notes.length - 1;
    setTimeout(() => {
      freqs.forEach((f) => playTone(f, isLast ? noteDur * 2.5 : noteDur, gain));
    }, i * step);
  });
};

/* Loot-reveal jingle — an ascending arpeggio that gets longer and ends in
   a bigger chord the higher the rarity, so cracking a legendary feels
   more rewarding than a common. */
const RARITY_JINGLE = {
  common: [523.25, 659.25],
  rare: [523.25, 659.25, 783.99],
  epic: [523.25, 659.25, 783.99, 1046.5],
  legendary: [523.25, 659.25, 783.99, 1046.5, 1318.51, [1046.5, 1318.51, 1567.98]],
};

/* Fanfare played on the full-screen level-up reveal — fixed length since
   there's no rarity axis for a level-up, just a bigger finish than the
   plain XP toast's two-note chime. */
const LEVEL_UP_JINGLE = [523.25, 659.25, 783.99, 1046.5, [783.99, 1046.5, 1318.51]];

/* Quick two-note chimes for the Shop — ascending "cha-ching" for buying,
   the mirrored descending version for selling, so the two are easy to
   tell apart by ear without either one competing with the loot jingles. */
const BUY_JINGLE = [659.25, 1046.5];
const SELL_JINGLE = [1046.5, 659.25];

/* ------------------------- PIXEL PRIMITIVES ----------------------- */

const Panel = ({ children, style = {}, accent }) => (
  <div
    className="cq-panel"
    style={{
      background: C.panel,
      borderTop: `3px solid ${C.panelHi}`,
      borderLeft: `3px solid ${C.panelHi}`,
      borderRight: `3px solid ${C.bgDeep}`,
      borderBottom: `3px solid ${C.bgDeep}`,
      boxShadow: accent ? `0 0 0 2px ${accent}` : "none",
      ...style,
    }}
  >
    {children}
  </div>
);

const XPBar = ({ pct, color, segments = 20 }) => {
  const filled = Math.round((Math.max(0, Math.min(1, pct)) * segments));
  return (
    <div style={{ display: "flex", gap: 2 }}>
      {Array.from({ length: segments }).map((_, i) => (
        <div
          key={i}
          style={{
            flex: 1,
            height: 12,
            background: i < filled ? color : C.bgDeep,
            boxShadow:
              i < filled ? `inset 0 -3px 0 rgba(0,0,0,0.35)` : "none",
            transition: "background 0.2s ease",
          }}
        />
      ))}
    </div>
  );
};

const Btn = ({ children, onClick, color = C.magenta, small, disabled, full }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className="cq-btn"
    style={{
      fontFamily: "'Press Start 2P', monospace",
      fontSize: small ? 8 : 10,
      lineHeight: 1.6,
      padding: small ? "8px 10px" : "12px 14px",
      background: disabled ? C.panelHi : color,
      color: disabled ? C.boneDim : C.bgDeep,
      border: "none",
      borderTop: `3px solid rgba(255,255,255,0.35)`,
      borderLeft: `3px solid rgba(255,255,255,0.35)`,
      borderRight: `3px solid rgba(0,0,0,0.45)`,
      borderBottom: `3px solid rgba(0,0,0,0.45)`,
      cursor: disabled ? "not-allowed" : "pointer",
      width: full ? "100%" : "auto",
      textTransform: "uppercase",
    }}
  >
    {children}
  </button>
);

const Field = ({ label, children }) => (
  <div style={{ display: "block", marginBottom: 10 }}>
    <div
      style={{
        fontFamily: "'Press Start 2P', monospace",
        fontSize: 7,
        color: C.boneDim,
        marginBottom: 6,
        letterSpacing: 0.5,
      }}
    >
      {label}
    </div>
    {children}
  </div>
);


// Custom pixel-art gold coin — used instead of the 🪙 emoji so the
// currency icon renders consistently (some platforms draw that emoji
// as a plain silver disc instead of gold).
const COIN_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABEAAAARCAYAAAA7bUf6AAAAAXNSR0IArs4c6QAAAnNJREFUOI11lF1Ik1EYgJ/9lVPJ1JxooDnzNyUpE22Y/RilYnmRBf0KEYhQCKMk7Cavkq7ywl10402kpCBdWEIguGpDpBnLnMLErbJc6FKnWd/m18XXpl99vnA48L7ved6/c44KZRG30KuUlGolgLliJ76Bc5ElBOwIATsX9+pEpQD/ksWR9hLmfKv0j8zLDNt1Gm7Vp5NStJ+4sk7ZWe1mgKe7lrfDbkbHZ6ksTAUgMz024tDxzEPDksCirYm4sk4xDAqXI7ospgigeJ8EiNWrKawqw/t5BYCGU6n0DEwxOTyKy2IiXJoaENuqDDicfhkgMTGaymsncL6wUXOjkq7BWQAuVGfT1T8BQOelTDRanagGOH8mC6vjE4akBAB2p0RTXm/iYctTco4UY27uk/XneHEaDx6/p6Y2n1BQkHricPpZWFkn/a/T2m9pz8rYRVRmEaU5VnL36GWgteDGkCIjjtJuDGp+fhVzcx91jScBOHu1HLcnAMCPwDq+hTUZUMsWUp67g9aW59QdfkP30Ddab9dhGxgCYPmXlIUh3yjPJCxenxSl+spRkmOk7NITthFc9CCERISQBEiIUeP7OI1Gq5Mgg3YvFQfTmJr7GQE9auul0XwagMvXq+mwWBFEDQCeL98pMBq4e+8loaCgCjdCdFlM2N75ee3yk52sJyUphrGZAIcy9FhdS5TmxANgH5uhwGgAoOmJG0C1+dqLI+0luD0BBu1e8owGDPFRAGi0GgJLq3yY9kUAN3u8hIKCChTeTvjqv3L6ZYbQyjIlecn/AZQgAGLDgVju3zkWUUyOf8UxsUBL77TiOcX/IQxT0Cn6/wFd8fFUFTeKIwAAAABJRU5ErkJggg==";
const CoinIcon = ({ size = 14 }) => (
  <img
    src={COIN_ICON}
    alt="coins"
    style={{ width: size, height: size, verticalAlign: "-2px", imageRendering: "pixelated" }}
  />
);
const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  background: C.bgDeep,
  color: C.bone,
  border: `2px solid ${C.panelHi}`,
  borderRadius: 0,
  padding: "10px 8px",
  fontFamily: "'VT323', monospace",
  fontSize: 20,
  outline: "none",
};

/* ============================== APP =============================== */

const PAGE_NAMES = {
  profile: "PROFILE",
  stats: "STATS",
  wall: "WALL",
  shop: "SHOP",
  timer: "TIMER",
  log: "LOG",
  gym: "GYM",
  quests: "QUESTS",
  charts: "CHARTS",
  items: "SETTINGS",
};

export default function CrimpQuest() {
  const [page, setPage] = useState("home");
  /* The menu is one step back in the browser's history, so the phone's own
     back gesture leads there too. */
  const iris = useRef(null);
  const moving = useRef(false);
  const pageRef = useRef(page);
  const travel = async (id, go) => {
    if (moving.current) return;
    moving.current = true;
    await iris.current?.close(id);
    go();
  };
  const show = (id) => {
    if (pageRef.current === id) moving.current = false;
    pageRef.current = id;
    setPage(id);
    window.scrollTo(0, 0);
  };
  const openPage = (id) =>
    travel(id, () => {
      window.history.pushState({ page: id }, "");
      show(id);
    });
  // From one page to another: the menu stays one step back.
  const switchPage = (id) =>
    travel(id, () => {
      window.history.replaceState({ page: id }, "");
      show(id);
    });
  const back = () => travel("home", () => window.history.back());
  useEffect(() => {
    const onPop = () => {
      if (pageRef.current !== "home" && !moving.current) iris.current?.cover("home");
      show("home");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    moving.current = false;
    iris.current?.open();
  }, [page]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);

  const [loadError, setLoadError] = useState(null);

  /* -------- load -------- a failed read leaves `data` null, so none of the
     effects below can save over whatever is really in storage. */
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData((await loadSave()) || seed());
    } catch (e) {
      setLoadError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* Accepts either a plain object or an updater function (prevData) =>
     nextData — the functional form always resolves against the latest
     committed state, which matters for anything that appends to an
     array (entries, sessions, loot, quests). Without this, two rapid
     calls in the same tick (a real risk on a touchscreen double-tap)
     both read the same stale array and the second overwrites the
     first instead of stacking. */
  const persist = useCallback((updater) => {
    setData((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      window.storage.set(STORAGE_KEY, JSON.stringify(next)).then(
        () => setErr(null),
        () => setErr("SAVE FAILED — data kept in this session only")
      );
      return next;
    });
  }, []);

  const startFresh = () => {
    persist(seed());
    setLoadError(null);
  };

  const bw = data?.profile?.bodyweight || 64;

  /* -------- weekly quest draw — lives here (not in ProfileTab) so it
     fires on load regardless of which tab is open, and Training Level
     in the header is correct from the first render. -------- */
  useEffect(() => {
    if (!data) return;
    const drawn = withThisWeek(data, bw);
    if (drawn !== data) persist((prev) => withThisWeek(prev, bw));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data && !!questsThisWeek(data, bw).week?.bossId]);

  /* -------- daily login streak — records today's date the first time the
     app is opened each day, independent of whether a session/entry gets
     logged. Drives the Mystery Hold Box earn-rate. -------- */
  useEffect(() => {
    if (!data) return;
    const t = today();
    if (!(data.loginDates || []).includes(t)) {
      persist((prev) => ({ ...prev, loginDates: [...(prev.loginDates || []), t] }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data && (data.loginDates || []).includes(today())]);

  /* -------- shop refresh — regenerates the day's hold listings the
     first time the app is opened each day, independent of which tab
     is open. -------- */
  useEffect(() => {
    if (!data) return;
    if (!data.shop || data.shop.date !== today()) {
      persist((prev) => ({ ...prev, shop: generateShop(prev) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data && (!data.shop || data.shop.date === today())]);

  useEffect(() => {
    if (!data?.shop || !giftPending(data) || data.shop.setId === GIFT_SET) return;
    persist((prev) => ({ ...prev, shop: { ...prev.shop, setId: GIFT_SET, setBought: false } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data && data.shop && data.shop.setId]);

  /* -------- gear from before the 3D pictures: draws one kind at a time, so
     the app stays usable, and then swaps the pictures of all of it. -------- */
  useEffect(() => {
    if (!data || data.has3dGear) return;
    const ids = [...new Set(data.loot.filter(isBuiltInGear).map((i) => i.itemId))];
    let timer = 0;
    const next = () => {
      if (ids.length) gearPicture(ids.pop());
      else return persist(redrawGear);
      timer = setTimeout(next, 30);
    };
    timer = setTimeout(next, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data && !!data.has3dGear]);


  /* -------- rank level (best-ever benchmarks) -------- */
  const level = data ? overallLevel(data, bw) : 1;

  /* -------- training level (activity — separate system) -------- */
  const xpInfo = data ? trainingXPBreakdown(data, bw) : { total: 0 };
  const trainingXP = xpInfo.total;
  const trainingLevel = trainingLevelFromXP(trainingXP);
  const thisThresh = trainingLevelThreshold(trainingLevel);
  const nextThresh =
    trainingLevel < TRAINING_LEVEL_MAX ? trainingLevelThreshold(trainingLevel + 1) : thisThresh;
  const trainingPct =
    trainingLevel >= TRAINING_LEVEL_MAX
      ? 1
      : (trainingXP - thisThresh) / (nextThresh - thisThresh);

  /* -------- XP gain / level-up feedback — compares this render's
     training XP/level against the last one it saw, so any action
     anywhere in the app (not just Profile) can trigger the toast or
     the level-up reveal. First render after data loads just sets the
     baseline silently — a returning high-level user shouldn't get a
     level-up popup just for opening the app. -------- */
  const [xpToast, setXpToast] = useState(null);
  const [levelUp, setLevelUp] = useState(null);
  const xpTrackRef = useRef(null);

  useEffect(() => {
    if (!data) return;
    if (xpTrackRef.current === null) {
      xpTrackRef.current = { xp: trainingXP, level: trainingLevel };
      return;
    }
    const prev = xpTrackRef.current;
    if (trainingXP === prev.xp) return;
    const delta = trainingXP - prev.xp;
    xpTrackRef.current = { xp: trainingXP, level: trainingLevel };
    if (delta <= 0) return; // only celebrate gains — imports/edits can lower recomputed XP

    if (trainingLevel > prev.level) {
      setLevelUp({ level: trainingLevel, chestsUnlocked: trainingLevel - prev.level });
    } else {
      const prevThresh = trainingLevelThreshold(prev.level);
      const prevNextThresh =
        prev.level < TRAINING_LEVEL_MAX ? trainingLevelThreshold(prev.level + 1) : prevThresh;
      const prevPct =
        prev.level >= TRAINING_LEVEL_MAX ? 1 : (prev.xp - prevThresh) / (prevNextThresh - prevThresh);
      setXpToast({ id: uid(), delta, prevPct, nextPct: trainingPct });
    }
    // `loading` is in the deps (not just for its own sake) so this still
    // fires the instant data becomes available even for a brand-new
    // account sitting at exactly 0 XP both before and after load — without
    // it, trainingXP/trainingLevel would be identical across that
    // transition and the baseline would never actually get set, silently
    // swallowing that account's very first real XP gain.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, trainingXP, trainingLevel]);

  const maxLevel =
    SCALE_ORDER.reduce((s, k) => s + SCALES[k].tiers.length - 1, 0) + 1;

  if (loading) {
    return (
      <Shell>
        <div
          style={{
            fontFamily: "'Press Start 2P', monospace",
            color: C.gold,
            fontSize: 12,
            textAlign: "center",
            padding: `calc(${SAFE_TOP} + 60px) 60px`,
          }}
        >
          LOADING<span className="cq-blink">_</span>
        </div>
      </Shell>
    );
  }

  if (loadError) {
    return (
      <Shell>
        <div style={{ padding: `calc(${SAFE_TOP} + 20px) 14px 40px` }}>
          <LoadError rawSave={loadError.rawSave} onRetry={load} onStartFresh={startFresh} />
        </div>
      </Shell>
    );
  }

  const over = (
    <>
      {xpToast && <XPToast toast={xpToast} onDone={() => setXpToast(null)} />}
      <LevelUpReveal info={levelUp} onClose={() => setLevelUp(null)} />
    </>
  );
  // The iris keeps its place in the tree, so it can close on one page and open on another.
  if (page === "home") {
    return (
      <Shell>
        <Iris control={iris} />
        <MainMenu {...{ data, bw, persist, trainingLevel, trainingPct, err }} onGo={openPage} />
        {over}
      </Shell>
    );
  }

  return (
    <Shell>
      <Iris control={iris} />
      <PageBar title={PAGE_NAMES[page]} coins={data.coins ?? 50} err={err} solid={page === "wall"} onBack={back} />
      {page === "items" && <ItemsPage data={data} persist={persist} />}
      {page === "profile" && <ProfileTab data={data} bw={bw} persist={persist} />}
      {page === "stats" && (
        <StatsTab data={data} bw={bw} persist={persist} rank={level}>
          <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.gold}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                marginBottom: 10,
              }}
            >
              <span
                style={{
                  fontFamily: "'Press Start 2P', monospace",
                  fontSize: 12,
                  color: C.gold,
                }}
              >
                RANK LVL {level}
              </span>
              <span
                style={{
                  fontFamily: "'VT323', monospace",
                  fontSize: 18,
                  color: C.boneDim,
                }}
              >
                {bw} kg bodyweight
              </span>
            </div>
            <XPBar pct={(level - 1) / (maxLevel - 1)} color={C.gold} segments={16} />
            <div
              style={{
                fontFamily: "'VT323', monospace",
                fontSize: 16,
                color: C.boneDim,
                marginTop: 8,
              }}
            >
              Rank Level = sum of your best-ever ranks across all benchmarks. Max {maxLevel}.
            </div>
          </Panel>
          <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.magenta}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                marginBottom: 10,
              }}
            >
              <span
                style={{
                  fontFamily: "'Press Start 2P', monospace",
                  fontSize: 12,
                  color: C.magenta,
                }}
              >
                TRAINING LVL {trainingLevel}
              </span>
              <span
                style={{
                  fontFamily: "'VT323', monospace",
                  fontSize: 18,
                  color: C.boneDim,
                }}
              >
                {trainingXP} XP
              </span>
            </div>
            <XPBar pct={trainingPct} color={C.magenta} segments={16} />
            <div
              style={{
                fontFamily: "'VT323', monospace",
                fontSize: 16,
                color: C.boneDim,
                marginTop: 8,
              }}
            >
              {trainingLevel >= TRAINING_LEVEL_MAX
                ? "Max training level reached."
                : `${nextThresh - trainingXP} XP to Training Lvl ${trainingLevel + 1}.`}{" "}
              From logging sessions, hitting new ranks, and training consistency — separate from Rank Level.
            </div>
          </Panel>
        </StatsTab>
      )}
      {page === "wall" && <WallTab data={data} persist={persist} trainingLevel={trainingLevel} />}
      {page === "shop" && <ShopTab data={data} persist={persist} />}
      {page === "timer" && <TimerTab data={data} />}
      {page === "log" && <LogTab data={data} persist={persist} onGym={() => switchPage("gym")} />}
      {page === "gym" && <GymTab data={data} bw={bw} persist={persist} onDone={back} />}
      {page === "quests" && <QuestsTab data={data} bw={bw} persist={persist} onChest={() => switchPage("profile")} />}
      {page === "charts" && <ChartsPage data={data} bw={bw} />}
      {over}
    </Shell>
  );
}

/* --------------------------- SHELL -------------------------------- */

function Shell({ children }) {
  return (
    <div style={{ minHeight: "100vh", background: C.bg, position: "relative" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap');
        .cq-blink { animation: cqblink 1s steps(2) infinite; }
        @keyframes cqblink { 0%,49%{opacity:1} 50%,100%{opacity:0} }
        .cq-btn:active { transform: translate(2px,2px); }
        .cq-scan {
          position: fixed; inset: 0; pointer-events: none; z-index: 50;
          background: repeating-linear-gradient(
            0deg, rgba(0,0,0,0.18) 0px, rgba(0,0,0,0.18) 1px,
            transparent 1px, transparent 3px);
        }
        input, select, textarea { border-radius: 0 !important; }
        @media (max-height: 720px) { .cq-logo { display: none; } } /* it would cover the climber's face */
        .cq-rays { animation: cqspin 14s linear infinite; }
        @keyframes cqspin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .cq-pop { animation: cqpop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1); }
        @keyframes cqpop { 0% { transform: scale(0.2); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
        .cq-loot { animation: cqloot 0.55s cubic-bezier(0.2, 1.2, 0.4, 1); }
        @keyframes cqloot { 0% { transform: translateY(42vh) scale(0.1); } 65% { transform: translateY(-16px) scale(1.12); } 100% { transform: none; } }
        .cq-loot-text { animation: cqloottext 0.25s 0.4s ease-out backwards; }
        @keyframes cqloottext { from { transform: translateY(12px); opacity: 0; } to { transform: none; opacity: 1; } }
        .cq-toast-in { animation: cqtoastin 0.3s ease-out; }
        @keyframes cqtoastin { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        .cq-toast-out { animation: cqtoastout 0.4s ease-in forwards; }
        @keyframes cqtoastout { from { transform: translateY(0); opacity: 1; } to { transform: translateY(10px); opacity: 0; } }
        /* A page arriving: the place first, then the rest slides in over it. */
        .cq-arriving .cq-scene { animation: cqwalk 0.8s cubic-bezier(0.2, 0.7, 0.2, 1) backwards; }
        @keyframes cqwalk { from { transform: scale(1.22); } to { transform: none; } }
        .cq-arriving .cq-sheet { animation: cqsheet 0.45s 0.08s cubic-bezier(0.2, 1.1, 0.35, 1) backwards; }
        @keyframes cqsheet { from { transform: translateY(45vh); } to { transform: none; } }
        .cq-arriving .cq-sheet > * { animation: cqrise 0.35s 0.32s ease-out backwards; }
        .cq-arriving .cq-sheet > :nth-child(1) { animation-delay: 0.2s; }
        .cq-arriving .cq-sheet > :nth-child(2) { animation-delay: 0.26s; }
        @keyframes cqrise { from { transform: translateY(26px); opacity: 0; } to { transform: none; opacity: 1; } }
        .cq-arriving .cq-from-top { animation: cqdrop 0.4s 0.1s cubic-bezier(0.2, 1.1, 0.35, 1) backwards; }
        @keyframes cqdrop { from { transform: translateY(-140px); } to { transform: none; } }
        .cq-arriving .cq-from-below > * { animation: cqlift 0.42s 0.24s cubic-bezier(0.2, 1.1, 0.35, 1) backwards; }
        .cq-arriving .cq-from-below > :nth-child(2) { animation-delay: 0.12s; }
        .cq-arriving .cq-from-below > :nth-child(3) { animation-delay: 0.18s; }
        @keyframes cqlift { from { transform: translateY(300px); } to { transform: none; } }
        /* Nothing moves until it can be seen. */
        .cq-covered .cq-scene, .cq-covered .cq-sheet, .cq-covered .cq-sheet > *, .cq-covered .cq-from-top, .cq-covered .cq-from-below > * { animation-play-state: paused !important; }
        @media (prefers-reduced-motion: reduce) {
          .cq-blink { animation: none; }
          .cq-rays { animation: none; }
          .cq-pop, .cq-loot, .cq-loot-text { animation: none; }
          .cq-toast-in { animation: none; }
          .cq-toast-out { animation: none; }
        }
      `}</style>
      <div className="cq-scan" />
      <div style={{ maxWidth: PAGE_WIDTH, margin: "0 auto", position: "relative", zIndex: 1 }}>{children}</div>
    </div>
  );
}

/* ------------------------------ PAGES ------------------------------- */
/* Every page but the menu is a place at the top and a sheet of panels that
   slides up over it. The bar floats above both, clear of the phone's own
   clock and battery. */
const PAGE_WIDTH = 560;
const SAFE_TOP = "env(safe-area-inset-top, 0px)";
const BAR_HEIGHT = 58; // px, without the safe area

function PageBar({ title, coins, err, solid, onBack }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const isSolid = solid || scrolled;
  const glass = { background: MENU_GLASS, border: `2px solid ${C.panelHi}`, boxSizing: "border-box" };
  return (
    <div
      style={{
        ...{ position: "fixed", zIndex: 40, top: 0, left: 0, right: 0, margin: "0 auto", maxWidth: PAGE_WIDTH, boxSizing: "border-box" },
        padding: `calc(${SAFE_TOP} + 8px) 12px 8px`,
        background: isSolid ? "rgba(12,10,28,0.94)" : "linear-gradient(rgba(12,10,28,0.72), rgba(12,10,28,0))",
        boxShadow: isSolid ? `0 3px 0 ${C.panelHi}` : "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12, height: BAR_HEIGHT - 16 }}>
        <button className="cq-btn" onClick={onBack} style={{ ...glass, ...pixelFont(9, C.bone), height: 40, padding: "0 12px 0 9px", cursor: "pointer" }}>
          ◀ MENU
        </button>
        <h1 style={{ ...pixelFont(13, C.bone), flex: 1, margin: 0, textShadow: `2px 2px 0 ${C.bgDeep}` }}>{title}</h1>
        <span style={{ ...glass, ...pixelFont(10, C.gold), display: "flex", alignItems: "center", gap: 6, height: 40, padding: "0 10px", whiteSpace: "nowrap" }}>
          <CoinIcon /> {coins}
        </span>
      </div>
      {err && <div style={{ ...textFont(17, C.red), background: C.bgDeep, border: `2px solid ${C.red}`, padding: 10, marginTop: 8 }}>{err}</div>}
    </div>
  );
}

/* `def` is the scene, `show` what it needs to know, and `spots` lie over it:
   buttons and text. `overlap` is how many of its rows the sheet covers. Walls
   have no ceiling to put the bar over, so they start `below` it. An `idle`
   scene isn't drawn. */
function Page({ def, show, renders = NO_HOLDS, spots, overlap = 6, below, idle, children }) {
  const [width, height] = def.grid;
  const sceneRef = useRef(null);
  const isCovered = () => window.scrollY > sceneRef.current?.offsetHeight - BAR_HEIGHT;
  return (
    <div>
      <div style={{ position: "sticky", top: 0, isolation: "isolate", paddingTop: below ? `calc(${SAFE_TOP} + ${BAR_HEIGHT}px)` : 0, background: C.bgDeep }}>
        <div ref={sceneRef} style={{ position: "relative", aspectRatio: `${width} / ${height}`, overflow: "hidden" }}>
          <div className="cq-scene" style={{ position: "absolute", inset: 0 }}>
            {!idle && <LivingWall key={def.key} def={def} renders={renders} show={show} isCovered={isCovered} />}
            {spots}
          </div>
        </div>
      </div>
      <div
        className="cq-sheet"
        style={{
          position: "relative",
          minHeight: "40vh",
          // Both are as wide as the page, so this keeps to the scene's pixels.
          marginTop: `${(-100 * overlap) / width}%`,
          padding: "16px 14px calc(40px + env(safe-area-inset-bottom, 0px))",
          borderTop: `4px solid ${mixHex(def.floor || C.panelHi, "#ffffff", 0.28)}`,
          background: `linear-gradient(${mixHex(def.floor || C.panelHi, C.bg, 0.45)}, ${C.bg} 340px)`,
          boxShadow: "0 -5px 0 rgba(12,10,28,0.4)",
        }}
      >
        {children}
      </div>
    </div>
  );
}
const mixHex = (a, b, t) => "#" + mix3(hexColor(a), hexColor(b), t).map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");

/* What closes over one page and opens on the next: a circle of big pixels
   that starts where the finger was. It stays shut until the new place has
   been built, with the page's icon to look at. `control` gets close(id),
   cover(id) and open(). */
const IRIS_CELL = 9; // px
const IRIS_CLOSE_MS = 210;
const IRIS_OPEN_MS = 380;
const IRIS_PATIENCE_MS = 2500;
const PAGE_ICONS = { quests: "boss", gym: "power", items: "body", profile: "movement" };
function Iris({ control }) {
  const canvasRef = useRef(null);
  const finger = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const root = document.documentElement;
    let run = 0; // only the latest animation draws
    let icon = null;
    let leaving = 0;
    const down = (e) => (finger.current = { x: e.clientX, y: e.clientY, at: performance.now() });
    window.addEventListener("pointerdown", down, true);

    const paint = (share, [cx, cy], t = 0) => {
      const [w, h] = [Math.ceil(window.innerWidth / IRIS_CELL), Math.ceil(window.innerHeight / IRIS_CELL)];
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, w, h);
      const [x0, y0] = [cx / IRIS_CELL, cy / IRIS_CELL];
      const radius = share * Math.max(...[0, w].flatMap((x) => [0, h].map((y) => Math.hypot(x - x0, y - y0))));
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const d = Math.hypot(x + 0.5 - x0, y + 0.5 - y0);
          if (d < radius) continue;
          ctx.fillStyle = share > 0 && d < radius + 1.2 ? C.magenta : C.bgDeep;
          ctx.fillRect(x, y, 1, 1);
        }
      if (share > 0 || !icon) return;
      // the icon hops while it waits
      const rows = MENU_ICONS[icon];
      const hop = Math.round(2 * Math.abs(Math.sin(t / 170)));
      const [ix, iy] = [(w - rows[0].length) >> 1, ((h - rows.length) >> 1) - hop];
      rows.forEach((row, j) =>
        [...row].forEach((ch, i) => {
          if (ch === ".") return;
          ctx.fillStyle = ch === "w" ? C.bone : C.magenta;
          ctx.fillRect(ix + i, iy + j, 1, 1);
        })
      );
    };
    const animate = (ms, frame) =>
      new Promise((done) => {
        const mine = ++run;
        const start = performance.now();
        const tick = () => {
          if (mine !== run) return done(false);
          const k = Math.min(1, (performance.now() - start) / ms);
          frame(k);
          if (k < 1) requestAnimationFrame(tick);
          else done(true);
        };
        tick();
      });
    const shut = (id) => {
      run++;
      clearTimeout(leaving);
      icon = PAGE_ICONS[id] || (MENU_ICONS[id] ? id : null);
      canvas.style.display = "block";
      root.classList.add("cq-covered", "cq-arriving");
    };
    control.current = {
      close: async (id) => {
        if (isCalm()) return;
        const recent = finger.current && performance.now() - finger.current.at < 1000;
        const from = recent ? [finger.current.x, finger.current.y] : [window.innerWidth / 2, window.innerHeight / 2];
        icon = null;
        canvas.style.display = "block";
        // A hidden page gets no frames, and must not wait for them.
        await Promise.race([animate(IRIS_CLOSE_MS, (k) => paint((1 - k) ** 1.5, from)), new Promise((done) => setTimeout(done, IRIS_CLOSE_MS * 3))]);
        shut(id);
        paint(0, from);
      },
      cover: (id) => {
        if (isCalm()) return;
        shut(id);
        paint(0, [0, 0]);
      },
      open: async () => {
        if (canvas.style.display !== "block") return;
        let ready = false;
        const onReady = () => (ready = true);
        window.addEventListener(SCENE_READY, onReady, { once: true });
        const start = performance.now();
        while (!ready && performance.now() - start < IRIS_PATIENCE_MS) {
          const t = performance.now() - start;
          if (t > 160) paint(0, [0, 0], t); // quick ones don't need the icon
          await new Promise((done) => setTimeout(done, 40));
        }
        window.removeEventListener(SCENE_READY, onReady);
        root.classList.remove("cq-covered");
        canvas.style.pointerEvents = "none";
        const middle = [window.innerWidth / 2, window.innerHeight * 0.3];
        const finished = await Promise.race([animate(IRIS_OPEN_MS, (k) => paint(Math.max(0.001, k * k * (3 - 2 * k)), middle)), new Promise((done) => setTimeout(() => done(true), IRIS_OPEN_MS * 3))]);
        canvas.style.pointerEvents = "auto";
        if (!finished) return;
        canvas.style.display = "none";
        leaving = setTimeout(() => root.classList.remove("cq-arriving"), 900);
      },
    };
    return () => {
      run++;
      clearTimeout(leaving);
      root.classList.remove("cq-covered", "cq-arriving");
      window.removeEventListener("pointerdown", down, true);
    };
  }, [control]);
  return <canvas ref={canvasRef} data-iris="" aria-hidden="true" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: 300, display: "none", imageRendering: "pixelated" }} />;
}

/* ------------------------- WALL RENDERING --------------------------- */
/* Placed holds are drawn onto a canvas that has the same pixel grid as the
   wall art, instead of being laid over it as separate images. That keeps
   the pixels the same size, and lets each hold be skewed and scaled to the
   wall's perspective without producing rotated or smeared pixels. The
   original sprites are never modified. */

// How much shorter a hold looks because the wall leans toward the viewer.
const WALL_LEAN = 0.94;
const OUTLINE_BELOW = 0.65; // shrink factor under which outlines are redrawn
const SAMPLES = 4; // per axis, per output pixel

const lerp = (a, b, t) => a + (b - a) * t;

/* Left/right edge of the climbable face at height y (all 0-1 fractions). */
const faceEdgesAt = (def, y) => {
  const { top, bottom, topX, bottomX } = def.face;
  const t = (y - top) / (bottom - top);
  return [lerp(topX[0], bottomX[0], t), lerp(topX[1], bottomX[1], t)];
};

/* What the wall's perspective does to a hold at (x, y): `slope` is how far
   "straight up the wall" drifts sideways per pixel of height, `scale` is
   its size relative to the middle of the wall. */
const wallPerspective = (def, x, y) => {
  const { top, bottom, topX, bottomX } = def.face;
  const [gw, gh] = def.grid;
  const [left, right] = faceEdgesAt(def, y);
  const [midLeft, midRight] = faceEdgesAt(def, (top + bottom) / 2);
  const u = Math.max(0, Math.min(1, (x - left) / (right - left)));
  const drift = lerp(bottomX[0] - topX[0], bottomX[1] - topX[1], u) * gw;
  return {
    slope: drift / ((bottom - top) * gh),
    scale: (right - left) / (midRight - midLeft),
  };
};

/* How many wall pixels wide a hold is where the face is `scale` times as
   wide as at its middle. */
const holdPixelWidth = (item, def, scale) => {
  const [left, right] = faceEdgesAt(def, (def.face.top + def.face.bottom) / 2);
  return Math.max(MIN_HOLD_PX, (holdMeters(item) / def.meters) * (right - left) * def.grid[0]) * scale;
};

/* Resamples a sprite onto the wall's pixel grid. Returns its bounding box
   in grid pixels and its RGBA data. `rot` is degrees clockwise; it turns
   the hold on the wall, before the wall's own perspective is applied. Colors
   are snapped back to the sprite's own palette so nothing turns muddy. */
const renderHold = (sprite, item, def, x, y, rot = 0) => {
  if (HOLD_MODELS[item.itemId]) return renderModelledHold(item, def, x, y, rot);
  const [gw, gh] = def.grid;
  const { slope, scale } = wallPerspective(def, x, y);
  const k = holdPixelWidth(item, def, scale) / sprite.w;
  const ky = k * WALL_LEAN;
  const cx = Math.round(x * gw);
  const cy = Math.round(y * gh);
  const cos = Math.cos((rot * Math.PI) / 180);
  const sin = Math.sin((rot * Math.PI) / 180);
  const halfH = ((Math.abs(sprite.w * sin) + Math.abs(sprite.h * cos)) * ky) / 2;
  const halfW = ((Math.abs(sprite.w * cos) + Math.abs(sprite.h * sin)) * k) / 2 + Math.abs(slope) * halfH;
  const left = Math.floor(cx - halfW);
  const top = Math.floor(cy - halfH);
  const w = Math.ceil(cx + halfW) - left;
  const h = Math.ceil(cy + halfH) - top;
  const data = new Uint8ClampedArray(w * h * 4);
  const darkest = new Array(w * h);
  for (let gy = 0; gy < h; gy++) {
    for (let gx = 0; gx < w; gx++) {
      let r = 0, g = 0, b = 0, hits = 0;
      let dark = null;
      for (let j = 0; j < SAMPLES; j++) {
        const dy = top + gy + (j + 0.5) / SAMPLES - cy;
        const v = dy / ky;
        for (let i = 0; i < SAMPLES; i++) {
          const dx = left + gx + (i + 0.5) / SAMPLES - cx - slope * dy;
          const u = dx / k;
          const sx = Math.floor(u * cos + v * sin + sprite.w / 2);
          const sy = Math.floor(v * cos - u * sin + sprite.h / 2);
          if (sx < 0 || sx >= sprite.w || sy < 0 || sy >= sprite.h) continue;
          const o = (sy * sprite.w + sx) * 4;
          if (sprite.data[o + 3] < 128) continue;
          r += sprite.data[o];
          g += sprite.data[o + 1];
          b += sprite.data[o + 2];
          hits++;
          if (dark === null || luma(sprite.data, o) < luma(sprite.data, dark)) dark = o;
        }
      }
      if (hits * 2 < SAMPLES * SAMPLES) continue;
      const color = nearestColor(sprite, r / hits, g / hits, b / hits);
      data.set([color[0], color[1], color[2], 255], (gy * w + gx) * 4);
      darkest[gy * w + gx] = dark;
    }
  }
  // Thin outlines average away when a big sprite shrinks a lot, leaving
  // patchy edges. Redraw them: each edge pixel takes its darkest sample.
  if (k < OUTLINE_BELOW) {
    const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && darkest[y * w + x] != null;
    for (let gy = 0; gy < h; gy++) {
      for (let gx = 0; gx < w; gx++) {
        if (!solid(gx, gy)) continue;
        if (solid(gx - 1, gy) && solid(gx + 1, gy) && solid(gx, gy - 1) && solid(gx, gy + 1)) continue;
        const o = darkest[gy * w + gx];
        data.set(sprite.data.subarray(o, o + 3), (gy * w + gx) * 4);
      }
    }
  }
  return { left, top, w, h, data };
};

/* The 3D version of the above. Drags and redraws ask for the same hold in
   the same place many times over, so finished ones are kept for a while. */
const MODEL_CACHE_SIZE = 400;
const modelCache = new Map();
const renderModelledHold = (item, def, x, y, rot) => {
  const [gw, gh] = def.grid;
  const cx = Math.round(x * gw);
  const cy = Math.round(y * gh);
  const key = [item.itemId, item.color, def.key, cx, cy, rot].join();
  const known = modelCache.get(key);
  if (known) return known;
  if (modelCache.size >= MODEL_CACHE_SIZE) modelCache.clear();
  const render = getScene(def).renderModelHold(holdModel(item), item.itemId, holdMeters(item), cx, cy, rot);
  modelCache.set(key, render);
  return render;
};

const luma = (d, o) => d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11;

const nearestColor = (sprite, r, g, b) => {
  const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  const known = sprite.matches.get(key);
  if (known) return known;
  let best = sprite.palette[0];
  let bestD = Infinity;
  for (const c of sprite.palette) {
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  sprite.matches.set(key, best);
  return best;
};

const isSolid = (r, gx, gy) => {
  const x = gx - r.left;
  const y = gy - r.top;
  return x >= 0 && y >= 0 && x < r.w && y < r.h && r.data[(y * r.w + x) * 4 + 3] > 0;
};
const eachSolid = (r, fn) => {
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) if (r.data[(y * r.w + x) * 4 + 3]) fn(r.left + x, r.top + y);
};

/* Keeps a hold of this size fully on the climbable face. */
const clampToFace = (def, r, x, y) => {
  const [gw, gh] = def.grid;
  const { top, bottom } = def.face;
  const halfW = r.w / 2 / gw;
  const halfH = r.h / 2 / gh;
  const cy = Math.max(top + halfH, Math.min(bottom - halfH, y));
  const [left, right] = faceEdgesAt(def, cy);
  const cx = Math.max(left + halfW, Math.min(right - halfW, x));
  return [cx, cy];
};

/* Marks every wall pixel already covered by one of these holds. */
const buildOccupancy = (def, renders) => {
  const [gw, gh] = def.grid;
  const taken = new Uint8Array(gw * gh);
  renders.forEach((r) =>
    eachSolid(r, (x, y) => {
      if (x >= 0 && y >= 0 && x < gw && y < gh) taken[y * gw + x] = 1;
    })
  );
  return taken;
};

const overlapsTaken = (def, taken, r) => {
  const [gw, gh] = def.grid;
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const gx = r.left + x;
      const gy = r.top + y;
      if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
      if (r.data[(y * r.w + x) * 4 + 3] && taken[gy * gw + gx]) return true;
    }
  }
  return false;
};

/* Nearest spot to (x, y) where the hold's actual shape touches nothing
   else, or null if there isn't one close by. */
const NUDGE_RADIUS = 24; // wall pixels
const findFreeSpot = (def, sprite, item, taken, x, y, rot) => {
  const [gw, gh] = def.grid;
  const size = renderHold(sprite, item, def, x, y, rot);
  const reach = Math.max(NUDGE_RADIUS, size.w, size.h); // big holds may have to move further
  for (let radius = 0; radius <= reach; radius++) {
    const steps = radius ? Math.max(8, radius * 4) : 1;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = x + (Math.cos(a) * radius) / gw;
      const py = y + (Math.sin(a) * radius) / gh;
      const [cx, cy] = clampToFace(def, size, px, py);
      // Sliding the shape we have rules out most spots without redrawing it.
      const slid = { ...size, left: size.left + Math.round(cx * gw) - Math.round(x * gw), top: size.top + Math.round(cy * gh) - Math.round(y * gh) };
      if (overlapsTaken(def, taken, slid)) continue;
      const r = renderHold(sprite, item, def, cx, cy, rot);
      if (!overlapsTaken(def, taken, r)) return { x: cx, y: cy };
    }
  }
  return null;
};

/* Decoded sprites by image source, shared by every wall view. */
const spriteCache = new Map();
const loadSprite = (src) => {
  if (!spriteCache.has(src)) {
    const entry = { sprite: null, ready: null };
    entry.ready = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const colors = new Map();
        for (let o = 0; o < data.length; o += 4) {
          if (data[o + 3] < 128) continue;
          // Uploaded photos can have thousands of colors; group near-identical ones.
          const key = ((data[o] >> 3) << 10) | ((data[o + 1] >> 3) << 5) | (data[o + 2] >> 3);
          if (!colors.has(key)) colors.set(key, [data[o], data[o + 1], data[o + 2]]);
        }
        if (colors.size) {
          entry.sprite = { w: canvas.width, h: canvas.height, data, palette: [...colors.values()], matches: new Map() };
        }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = src;
    });
    spriteCache.set(src, entry);
  }
  return spriteCache.get(src);
};

const useSprites = (sources) => {
  const [version, setVersion] = useState(0);
  const missing = sources.filter((s) => !spriteCache.get(s)?.sprite);
  const key = missing.length ? missing.map((s) => s.length + s.slice(-24)).join() : "";
  useEffect(() => {
    if (!missing.length) return;
    let live = true;
    Promise.all(missing.map((s) => loadSprite(s).ready)).then(() => live && setVersion((v) => v + 1));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return version;
};

/* The active wall's holds, rendered and in paint order (prefabs behind). */
const usePlacedHolds = (data, def) => {
  const lootItems = data.loot || [];
  const allWallHolds = data.wallHolds || [];
  // Older saves predate multiple walls — those holds implicitly belong to
  // the one wall that existed back then.
  const placed = allWallHolds
    .filter((w) => (w.wallId || "basement") === def.key)
    .map((hold) => ({ hold, item: lootItems.find((i) => i.id === hold.lootItemId) }))
    .filter((p) => p.item && p.item.image)
    .sort((a, b) => (b.item.isPrefab ? 1 : 0) - (a.item.isPrefab ? 1 : 0));
  const version = useSprites(placed.map((p) => p.item.image));
  return useMemo(
    () =>
      placed
        .map((p) => ({ ...p, sprite: spriteCache.get(p.item.image)?.sprite }))
        .filter((p) => p.sprite)
        .map((p) => {
          const draw = (x, y) => renderHold(p.sprite, p.item, def, x, y, p.hold.rot);
          let { x, y } = p.hold;
          let render = draw(x, y);
          // Sets that became 3D grew to real sizes, so one placed near an edge
          // back when it was small may need to move in to stay on the board.
          // Twice, as a hold's outline changes a little with where it is.
          for (let i = 0; i < 2 && HOLD_MODELS[p.item.itemId]; i++) {
            const [cx, cy] = clampToFace(def, render, x, y);
            if (Math.hypot((cx - x) * def.grid[0], (cy - y) * def.grid[1]) < 2) break;
            [x, y] = [cx, cy];
            render = draw(x, y);
          }
          return { ...p, hold: { ...p.hold, x, y }, render };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.wallHolds, data.loot, def, version]
  );
};

/* --------------------------- LIVING WALLS --------------------------- */
/* Walls as real 3D scenes, drawn as pixel art and lit live. Units are
   metres: x right, y up, z toward the camera, with the foot of the climbing
   board at z = 0.

   Still things are drawn once into a buffer that remembers what each sample
   is and where it is, then relit as the light changes. Whatever moves is
   drawn on top every frame. createScene is the shared engine; each wall
   passes a function that takes the drawing kit and describes its scene. */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hash = (x, y = 0, z = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/* Smooth 0-1 noise. */
const noise = (x, y) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j;
  const s = (t) => t * t * (3 - 2 * t);
  return lerp(lerp(hash(i, j), hash(i + 1, j), s(u)), lerp(hash(i, j + 1), hash(i + 1, j + 1), s(u)), s(v));
};
const hexColor = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const hexColors = (colors) => Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, hexColor(v)]));
/* Repeatable random numbers, so a scene is the same every time it's built. */
const seededRandom = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/* Looks up a time-of-day table: rows of [hour, ...values], 0 to 24, where a
   value is a number or a color. */
const atHour = (table, h) => {
  let i = 0;
  while (table[i + 1][0] < h) i++;
  const [a, b] = [table[i], table[i + 1]];
  const t = (h - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((v, k) => (Array.isArray(v) ? mix3(v, b[k + 1], t) : lerp(v, b[k + 1], t)));
};

const SCENE_SAMPLES = 2; // per axis, per pixel
const LIGHT_STEPS = 9; // light comes in steps, so it reads as a limited palette
const HOLD_CELLS = 26; // holds are ~10-25 px wide here, so a coarse mesh is plenty
const LIGHT_ROWS = 12;
const LAMP_MAP = 384;
const SUN_MAP = 640;

const stepLight = (l, steps = LIGHT_STEPS) => {
  const m = Math.max(l[0], l[1], l[2], 1e-4);
  const q = Math.max(1, Math.round(Math.sqrt(m) * steps)) / steps;
  const k = (q * q) / m;
  return [l[0] * k, l[1] * k, l[2] * k];
};
const lookBasis = (d) => {
  const s = normalize(cross([0, 1, 0], d));
  return [s, cross(d, s), d];
};
const STILL_ROWS = 16; // rows of the still picture made in one step
const SHADES = 42; // screen colors come in this many shades per channel

const createScene = ({ width: W, height: H, camera: CAM, board: BOARD, holdCells = HOLD_CELLS }, describe) => {
  const SS = SCENE_SAMPLES;
  const SW = W * SS;
  const SH = H * SS;
  const upB = [0, Math.cos(BOARD.lean), Math.sin(BOARD.lean)];
  const nB = [0, -Math.sin(BOARD.lean), Math.cos(BOARD.lean)];
  /* A point on the board: u across from its middle, v up it, o off it. */
  const onBoard = (u, v, o = 0) => [u, BOARD.y + upB[1] * v + nB[1] * o, upB[2] * v + nB[2] * o];
  /* World to wall pixels. The third value is 1 / distance: bigger is nearer. */
  const project = (p) => {
    const k = CAM.f / (CAM.z - p[2]);
    return [W / 2 + p[0] * k, CAM.horizon - (p[1] - CAM.y) * k, 1 / (CAM.z - p[2])];
  };
  const projectSample = (p) => {
    const q = project(p);
    return [q[0] * SS, q[1] * SS, q[2]];
  };
  const worldAt = (x, y, inv) => {
    const d = 1 / inv;
    return [(((x + 0.5) / SS - W / 2) * d) / CAM.f, CAM.y - (((y + 0.5) / SS - CAM.horizon) * d) / CAM.f, CAM.z - d];
  };

  /* ---- geometry ---- */
  const tris = [];
  let part = 0;
  const kit = { W, H, CAM, BOARD, onBoard, project };
  kit.tri = (a, b, c, mat, o = {}) => {
    let n = normalize(cross(sub(b, a), sub(c, a)));
    if (dot(n, sub([0, CAM.y, CAM.z], a)) < 0) n = n.map((v) => -v);
    tris.push({ a, b, c, n, mat, id: part, glow: o.glow, board: !!o.board, holes: !!o.holes });
  };
  /* Starts a new object. Edges between objects are kept crisp. */
  kit.part = () => ++part;
  kit.quad = (a, b, c, d, mat, o) => {
    kit.tri(a, b, c, mat, o);
    kit.tri(a, c, d, mat, o);
  };
  kit.box = (x0, x1, y0, y1, z0, z1, mat, o) => {
    kit.part();
    kit.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], mat, o);
    kit.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], mat, o);
    kit.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], mat, o);
    kit.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], mat, o);
    kit.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], mat, o);
  };
  /* A square bar from p to q, `r` thick at p and `r2` at q (half-widths). */
  kit.beam = (p, q, r, mat, r2 = r, o) => {
    kit.part();
    const d = normalize(sub(q, p));
    const s = normalize(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const t = cross(d, s);
    const at = (c, k, i) => {
      const e = [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
      ][i % 4];
      return c.map((v, j) => v + k * (s[j] * e[0] + t[j] * e[1]));
    };
    for (let i = 0; i < 4; i++) kit.quad(at(p, r, i), at(p, r, i + 1), at(q, r2, i + 1), at(q, r2, i), mat, o);
  };
  /* The climbing face itself. */
  kit.boardFace = (mat) => {
    kit.part();
    const h = BOARD.w / 2;
    kit.quad(onBoard(-h, 0), onBoard(h, 0), onBoard(h, BOARD.len), onBoard(-h, BOARD.len), mat, {
      board: true,
      holes: true,
    });
  };

  /* What a wall may provide; see createBackyard for a full example. */
  const {
    materials, // name -> (x, y, z) => color
    build, // () => adds geometry with the kit
    timeOfDay, // hour -> T. The engine reads T.dir, T.col (sun or moon) and T.amb
    animate, // (f, T, t, wind, show) => draws sky and movement; see `f` below
    lamps = [], // up to 2-3 shadow-casting spotlights
    sunArea = { center: [0, 1.5, -2], radius: 8.5 }, // what the sun's shadows cover
    leaves = [], // loose moving flakes: { p, n, s, a, sway, c }
    bolts = [], // [u, v] of the bolt holes on the board
    glow = () => null, // (tag, T) => [r, g, b, amount] for surfaces that light up
    extraLight, // (p, n, T, out) => adds soft light without shadows
    skyFill = 0.22, // how much more light upward faces get
    bounce = 0.42, // sunlight bounced off the ground
    lampSkips = [], // materials that cast no lamp shadow
    lightSteps = LIGHT_STEPS, // more for plain boards, where each step shows
    shades = SHADES, // more for dark grays, which would otherwise pick up a tint
    setUp, // a generator for anything else that takes a while, in steps
  } = describe(kit);
  const shadeBytes = Uint8ClampedArray.from({ length: shades + 1 }, (_, i) => (i / shades) * 255);
  for (const L of lamps) {
    L.color = L.color || [1, 0.86, 0.6];
    L.power = L.power || 1.75;
    L.inner = L.inner || 0.62;
    L.outer = L.outer || 1.15;
    L.falloff = L.falloff || 0.16;
    L.on = L.on || (() => 1);
  }

  /* ---- the still picture's buffers ---- */
  build();
  const gInv = new Float32Array(SW * SH);
  const pick = new Array(W * H).fill(null);
  const baseDepth = new Float32Array(W * H);
  /* Per pixel: where the surface is, which way it faces, its own color. */
  const makeSurface = () => [new Float32Array(W * H * 3), new Float32Array(W * H * 3), new Float32Array(W * H * 3)];
  const baseSurface = makeSurface();
  const surface = makeSurface();
  const drawStill = function* () {
    const gTri = new Int32Array(SW * SH).fill(-1);
    tris.forEach((t, i) => {
      rasterize(...projectSample(t.a), ...projectSample(t.b), ...projectSample(t.c), SW, SH, (k, z) => {
        if (z > gInv[k]) {
          gInv[k] = z;
          gTri[k] = i;
        }
      });
    });
    for (let y = 0; y < H; y++) {
      if (y % STILL_ROWS === 0) yield;
      for (let x = 0; x < W; x++) {
        const seen = [];
        for (let j = 0; j < SS; j++) {
          for (let i = 0; i < SS; i++) {
            const k = (y * SS + j) * SW + x * SS + i;
            if (gTri[k] < 0) continue;
            seen.push({ p: worldAt(x * SS + i, y * SS + j, gInv[k]), z: gInv[k], t: tris[gTri[k]] });
          }
        }
        if (seen.length * 2 < SS * SS) continue;
        // One object per pixel: whichever covers most of it.
        let best = 0;
        let most = 0;
        for (const q of seen) {
          const c = seen.filter((v) => v.t.id === q.t.id).length;
          if (c > most) {
            most = c;
            best = q.t.id;
          }
        }
        const o = y * W + x;
        let list = seen.filter((q) => q.t.id === best);
        const color = [0, 0, 0];
        for (const q of list) {
          const c = materials[q.t.mat](q.p[0], q.p[1], q.p[2]);
          for (let i = 0; i < 3; i++) color[i] += c[i] / list.length;
        }
        baseDepth[o] = Math.max(...list.map((q) => q.z));
        // Light barely changes across one flat pixel, so one sample will do.
        if (list.every((q) => q.t.n === list[0].t.n || dot(q.t.n, list[0].t.n) > 0.999)) {
          const mid = [0, 1, 2].map((i) => list.reduce((sum, q) => sum + q.p[i], 0) / list.length);
          list = [{ p: mid, t: list[0].t }];
        }
        pick[o] = list;
        baseSurface[0].set(list[0].p, o * 3);
        baseSurface[1].set(list[0].t.n, o * 3);
        baseSurface[2].set(color, o * 3);
      }
    }
  };

  /* ---- shadows: the scene as each light sees it ---- */
  const leafQuad = (l, off = [0, 0, 0]) => {
    const s = normalize(cross(l.n, [Math.cos(l.a), 0.3, Math.sin(l.a)]));
    const t = cross(l.n, s);
    const r = l.s / 2;
    return [
      [1, 0.2],
      [-0.2, 1],
      [-1, -0.2],
      [0.2, -1],
    ].map(([i, j]) => [0, 1, 2].map((k) => l.p[k] + off[k] + r * (s[k] * i + t[k] * j)));
  };
  const sun = { base: new Float32Array(SUN_MAP * SUN_MAP), z: new Float32Array(SUN_MAP * SUN_MAP), b: null };
  const sunAt = (p) => {
    const q = sub(p, sunArea.center);
    const k = SUN_MAP / 2 / sunArea.radius;
    return [dot(q, sun.b[0]) * k + SUN_MAP / 2, dot(q, sun.b[1]) * k + SUN_MAP / 2, dot(q, sun.b[2])];
  };
  const keepNearest = (map) => (k, z) => {
    if (z > map[k]) map[k] = z;
  };
  const drawSunMap = (dir) => {
    sun.base.fill(-1e9);
    sun.b = lookBasis(dir);
    const keep = keepNearest(sun.base);
    const put = (a, b, c) => rasterize(...sunAt(a), ...sunAt(b), ...sunAt(c), SUN_MAP, SUN_MAP, keep);
    tris.forEach((t) => put(t.a, t.b, t.c));
    leaves.forEach((l) => {
      const q = leafQuad(l);
      put(q[0], q[1], q[2]);
      put(q[0], q[2], q[3]);
    });
  };
  const inSun = (p, n) => {
    const q = sunAt([p[0] + n[0] * 0.03, p[1] + n[1] * 0.03, p[2] + n[2] * 0.03]);
    const x = Math.floor(q[0]);
    const y = Math.floor(q[1]);
    if (x < 0 || y < 0 || x >= SUN_MAP || y >= SUN_MAP) return true;
    return sun.z[y * SUN_MAP + x] <= q[2] + 0.035;
  };
  const LF = LAMP_MAP * 0.42;
  const drawLampMap = (L) => {
    const b = lookBasis(normalize(sub(L.p, L.aim)));
    L.at = (p) => {
      const q = sub(p, L.p);
      const d = -dot(q, b[2]);
      return d < 0.25 ? null : [LAMP_MAP / 2 + (dot(q, b[0]) / d) * LF, LAMP_MAP / 2 + (dot(q, b[1]) / d) * LF, 1 / d];
    };
    L.base = new Float32Array(LAMP_MAP * LAMP_MAP);
    L.map = new Float32Array(LAMP_MAP * LAMP_MAP);
    const keep = keepNearest(L.base);
    tris.forEach((t) => {
      if (lampSkips.includes(t.mat)) return;
      const [p, q, r] = [L.at(t.a), L.at(t.b), L.at(t.c)];
      if (p && q && r) rasterize(...p, ...q, ...r, LAMP_MAP, LAMP_MAP, keep);
    });
  };
  const fromLamp = (L, p, n) => {
    const d = sub(L.p, p);
    const r = Math.hypot(d[0], d[1], d[2]);
    const facing = dot(n, d) / r;
    if (facing <= 0) return 0;
    const q = L.at([p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02]);
    if (!q) return 0;
    const cone = 1 - smoothstep(L.inner, L.outer, Math.hypot(q[0] - LAMP_MAP / 2, q[1] - LAMP_MAP / 2) / LF);
    if (cone <= 0) return 0;
    const x = Math.floor(q[0]);
    const y = Math.floor(q[1]);
    if (x >= 0 && y >= 0 && x < LAMP_MAP && y < LAMP_MAP && 1 / L.map[y * LAMP_MAP + x] < 1 / q[2] - 0.03) return 0;
    return (cone * Math.pow(facing, 0.7) * L.power) / (1 + L.falloff * r * r);
  };

  /* Light arriving at a point: sky, bounce, sun, lamps. */
  const lit = (p, n, T) => {
    const k = 1 - skyFill + skyFill * n[1];
    const b = bounce * (0.55 - 0.45 * n[1]) * (T.day === false ? 0.3 : 1);
    const out = [T.amb[0] * k + T.col[0] * b, T.amb[1] * k + T.col[1] * b, T.amb[2] * k + T.col[2] * b * 0.85];
    const s = dot(n, T.dir);
    if (s > 0 && inSun(p, n)) for (let i = 0; i < 3; i++) out[i] += T.col[i] * s;
    for (const L of lamps) {
      if (L.level <= 0) continue;
      const v = fromLamp(L, p, n) * L.level;
      for (let i = 0; i < 3; i++) out[i] += L.color[i] * v;
    }
    if (extraLight) extraLight(p, n, T, out);
    return out;
  };

  /* ---- holds ----
     A hold in the scene keeps, for every sample it covers, where that is and
     which way it faces, so it can be lit like everything else. */
  const meshes = {};
  /* Where the line of sight through a sample meets the board's plane, `out` off it. */
  const boardHit = (sx, sy, out) => {
    const d = [(sx / SS - W / 2) / CAM.f, -(sy / SS - CAM.horizon) / CAM.f, -1];
    const eye = [0, CAM.y, CAM.z];
    const k = dot(sub(onBoard(0, 0, out), eye), nB) / dot(d, nB);
    return [d[0] * k, eye[1] + d[1] * k, eye[2] - k];
  };
  /* Draws a 3D hold centred on pixel (cx, cy). Same result shape as renderHold. */
  const renderModelHold = (model, id, metres, cx, cy, rot) => {
    const mesh = (meshes[id] = meshes[id] || (model.height ? meshFromHeight(model.height, holdCells) : model.mesh));
    const k = metres / mesh.width;
    const c = boardHit((cx + 0.5) * SS, (cy + 0.5) * SS, 0);
    const cos = Math.cos((rot * Math.PI) / 180);
    const sin = Math.sin((rot * Math.PI) / 180);
    // A point of the mesh, out in the scene.
    const place = (x, y, z) => {
      const u = (x * cos + y * sin) * k;
      const v = (y * cos - x * sin) * k;
      const out = z * k + 0.002;
      return [c[0] + u, c[1] + upB[1] * v + nB[1] * out, c[2] + upB[2] * v + nB[2] * out];
    };
    const count = mesh.points.length / 3;
    const world = [];
    const flat = [];
    const used = new Uint8Array(count);
    mesh.triangles.forEach((i) => (used[i] = 1));
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      world[i] = place(mesh.points[i * 3], mesh.points[i * 3 + 1], mesh.points[i * 3 + 2]);
      const q = (flat[i] = projectSample(world[i]));
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      y0 = Math.min(y0, q[1]);
      y1 = Math.max(y1, q[1]);
    }
    const left = Math.floor(x0 / SS);
    const top = Math.floor(y0 / SS);
    const w = Math.ceil(x1 / SS) - left;
    const h = Math.ceil(y1 / SS) - top;
    const sw = w * SS;
    const sh = h * SS;
    const inv = new Float32Array(sw * sh);
    const face = new Int32Array(sw * sh).fill(-1);
    const normals = [];
    const holdTris = [];
    const local = (q) => [q[0] - left * SS, q[1] - top * SS, q[2]];
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      const [i, j, l] = [mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]];
      let n = normalize(cross(sub(world[j], world[i]), sub(world[l], world[i])));
      if (dot(n, nB) < 0) n = n.map((v) => -v);
      const f = normals.push(n) - 1;
      holdTris.push([world[i], world[j], world[l]]);
      rasterize(...local(flat[i]), ...local(flat[j]), ...local(flat[l]), sw, sh, (o, z) => {
        if (z > inv[o]) {
          inv[o] = z;
          face[o] = f;
        }
      });
    }
    const data = new Uint8ClampedArray(w * h * 4);
    const samples = new Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const list = [];
        let others = 0; // samples in the set's second color
        for (let j = 0; j < SS; j++) {
          for (let i = 0; i < SS; i++) {
            const o = (y * SS + j) * sw + x * SS + i;
            if (face[o] < 0) continue;
            list.push({ p: worldAt((left + x) * SS + i, (top + y) * SS + j, inv[o]), n: normals[face[o]] });
            if (mesh.second?.[face[o]]) others++;
          }
        }
        if (list.length * 2 < SS * SS) continue;
        let own = model.ramp[4];
        if (others * 2 > list.length) {
          const { ramp, grit } = model.second;
          own = ramp[grit && (left + x + top + y) % 2 ? 2 : 4];
        } else if (model.under) {
          // Some sets are painted a cooler or deeper color underneath.
          const up = list.reduce((sum, q) => sum + dot(q.n, upB), 0) / list.length;
          own = mix3(own, model.under, smoothstep(0.05, -0.6, up));
        }
        data.set([...own, 255], (y * w + x) * 4);
        samples[y * w + x] = list;
      }
    }
    // Painted details: bright lines, bolt holes, logos.
    (mesh.dots || []).forEach(([point, color, stamp = ["#"], turn = null]) => {
      const q = projectSample(place(...point));
      const sx = Math.floor(q[0]) - left * SS;
      const sy = Math.floor(q[1]) - top * SS;
      if (!(q[2] > inv[sy * sw + sx] * 0.985)) return;
      let angle = 0;
      if (turn !== null) {
        const next = projectSample(place(...alongMark(point, turn)));
        angle = (Math.atan2(q[1] - next[1], next[0] - q[0]) * 180) / Math.PI;
      }
      for (const [a, b] of stampPixels(stamp, angle)) {
        const x = Math.floor(sx / SS) + a;
        const y = Math.floor(sy / SS) + b;
        if (x >= 0 && y >= 0 && x < w && y < h && samples[y * w + x]) data.set(color, (y * w + x) * 4);
      }
    });
    const cut = trimRender({ left, top, w, h, data });
    const kept = Array.from(
      { length: cut.w * cut.h },
      (_, i) => samples[(Math.floor(i / cut.w) + cut.top - top) * w + (i % cut.w) + cut.left - left]
    );
    const thin = (Math.min(mesh.width, mesh.height) * k * CAM.f) / (CAM.z - c[2]) < THIN_HOLD_PX;
    return {
      left: cut.left,
      top: cut.top,
      w: cut.w,
      h: cut.h,
      data: cut.data,
      samples: kept,
      tris: holdTris,
      modelled: true,
      thin,
    };
  };
  /* Flat art gets a place in the scene too: a cut-out standing off the board. */
  const placeFlat = (r) => {
    if (r.samples) return r;
    r.samples = new Array(r.w * r.h);
    r.tris = [];
    const out = r.w > 40 ? 0.12 : 0.045;
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        if (!r.data[(y * r.w + x) * 4 + 3]) continue;
        const X = (r.left + x) * SS;
        const Y = (r.top + y) * SS;
        r.samples[y * r.w + x] = [{ p: boardHit(X + SS / 2, Y + SS / 2, out), n: nB }];
        const [a, b] = [boardHit(X, Y, out), boardHit(X + SS, Y, out)];
        const [c, d] = [boardHit(X + SS, Y + SS, out), boardHit(X, Y + SS, out)];
        r.tris.push([a, b, c], [a, c, d]);
      }
    }
    return r;
  };
  /* Calls each(pixel, lit color, sample, own color) for a hold's pixels. */
  const holdPixels = (r, T, each) => {
    const has = (x, y) => x >= 0 && y >= 0 && x < r.w && y < r.h && r.samples[y * r.w + x];
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        const list = r.samples[y * r.w + x];
        const X = r.left + x;
        const Y = r.top + y;
        const o = (y * r.w + x) * 4;
        if (!list || X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const L = [0, 0, 0];
        for (const q of list) {
          const l = lit(q.p, q.n, T);
          for (let i = 0; i < 3; i++) L[i] += l[i] / list.length;
        }
        let edge = 1;
        if (r.modelled && !(has(x, y + 1) && has(x, y - 1) && has(x + 1, y) && has(x - 1, y))) {
          edge = has(x, y + 1) ? (r.thin ? 1 : 0.68) : r.thin ? 0.6 : 0.42;
        }
        const own = [0, 1, 2].map((i) => (r.data[o + i] / 255) * edge);
        each(
          Y * W + X,
          stepLight(L, lightSteps).map((v, i) => v * own[i]),
          list[0],
          own
        );
      }
    }
  };

  /* ---- everything that stands still, lit for one moment ----
     With `boardOnly`, the rest of the scene is kept: moving a hold can't
     change it. Done a few rows at a time, so the clock moving on never
     freezes the app. */
  const still = new Float32Array(W * H * 3);
  const draft = new Float32Array(W * H * 3); // the next `still`, shown only once complete
  const depthStill = new Float32Array(W * H);
  const boltPixels = bolts.map(([u, v]) => {
    const q = project(onBoard(u, v));
    return Math.floor(q[1]) * W + Math.floor(q[0]);
  });
  function* lightInSteps(T, holds, boardOnly) {
    lamps.forEach((L) => (L.level = L.on(T)));
    draft.set(still);
    if (!boardOnly) drawSunMap(T.dir);
    sun.z.set(sun.base);
    lamps.forEach((L) => L.map.set(L.base));
    const onSun = keepNearest(sun.z);
    const onLamp = lamps.map((L) => keepNearest(L.map));
    holds.forEach((r) =>
      placeFlat(r).tris.forEach(([a, b, c]) => {
        rasterize(...sunAt(a), ...sunAt(b), ...sunAt(c), SUN_MAP, SUN_MAP, onSun);
        lamps.forEach((L, i) => {
          if (L.level <= 0) return;
          const [p, q, s] = [L.at(a), L.at(b), L.at(c)];
          if (p && q && s) rasterize(...p, ...q, ...s, LAMP_MAP, LAMP_MAP, onLamp[i]);
        });
      })
    );
    yield;
    for (let o = 0; o < W * H; o++) {
      if (o % (W * LIGHT_ROWS) === 0) yield;
      const list = pick[o];
      if (!list || (boardOnly && !list[0].t.board)) continue;
      const L = [0, 0, 0];
      for (const { p, t } of list) {
        const l = lit(p, t.n, T);
        for (let i = 0; i < 3; i++) L[i] += l[i] / list.length;
      }
      let c = stepLight(L, lightSteps).map((v, i) => v * baseSurface[2][o * 3 + i]);
      const g = list[0].t.glow && glow(list[0].t.glow, T);
      if (g) c = mix3(c, g, g[3]);
      draft.set(c, o * 3);
    }
    yield;
    depthStill.set(baseDepth);
    surface.forEach((s, i) => s.set(baseSurface[i]));
    for (const o of boltPixels) {
      if (!pick[o] || !pick[o][0].t.holes) continue;
      for (let i = 0; i < 3; i++) {
        draft[o * 3 + i] *= 0.3;
        surface[2][o * 3 + i] *= 0.3;
      }
    }
    holds.forEach((r) =>
      holdPixels(r, T, (o, c, q, own) => {
        draft.set(c, o * 3);
        depthStill[o] = Math.max(depthStill[o], 1 / (CAM.z - q.p[2]));
        surface[0].set(q.p, o * 3);
        surface[1].set(q.n, o * 3);
        surface[2].set(own, o * 3);
      })
    );
    still.set(draft);
    if (!boardOnly) leaves.forEach((l) => (l.lit = stepLight(lit(l.p, l.n, T), lightSteps).map((v, i) => v * l.c[i])));
  }
  const lightStill = (T, holds, boardOnly) => {
    for (const _ of lightInSteps(T, holds, boardOnly));
  };

  /* ---- one frame ----
     `f` is what a wall's animate() draws with. Colors are 0-1. */
  const frame = new Float32Array(W * H * 3);
  const depth = new Float32Array(W * H);
  const f = {
    W,
    H,
    CAM,
    frame,
    project,
    /* True where nothing solid stands, so the sky shows. */
    isSky: (o) => !pick[o],
    /* True where nothing at all has been drawn in front yet. */
    isClear: (o) => !pick[o] && depth[o] === 0,
    /* Paints one pixel, no depth check. */
    pixel: (x, y, c, a = 1) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const o = (y * W + x) * 3;
      for (let i = 0; i < 3; i++) frame[o + i] = lerp(frame[o + i], c[i], a);
    },
    /* Paints the pixel a world point lands on, unless something hides it. */
    point: (p, c, a = 1) => {
      const q = project(p);
      const x = Math.floor(q[0]);
      const y = Math.floor(q[1]);
      if (x < 0 || y < 0 || x >= W || y >= H || q[2] < depth[y * W + x]) return;
      f.pixel(x, y, c, a);
    },
    /* Whether a world point can be seen. */
    visible: (p) => {
      const q = project(p);
      const x = Math.floor(q[0]);
      const y = Math.floor(q[1]);
      return x >= 0 && y >= 0 && x < W && y < H && q[2] >= depth[y * W + x];
    },
    /* A soft stepped halo, `r` pixels wide, added over everything. */
    halo: (p, r, c, a) => {
      const q = project(p);
      for (let y = Math.max(0, Math.floor(q[1] - r)); y <= Math.min(H - 1, q[1] + r); y++) {
        for (let x = Math.max(0, Math.floor(q[0] - r)); x <= Math.min(W - 1, q[0] + r); x++) {
          const d = Math.hypot(x + 0.5 - q[0], y + 0.5 - q[1]) / r;
          if (d >= 1) continue;
          const k = (a * Math.ceil((1 - d) * 3)) / 3;
          for (let i = 0; i < 3; i++) frame[(y * W + x) * 3 + i] += c[i] * k;
        }
      }
    },
    /* Fills a world-space triangle, hidden by whatever is in front. */
    tri: (a, b, c, color) => {
      rasterize(...project(a), ...project(b), ...project(c), W, H, (o, z) => {
        if (z <= depth[o]) return;
        depth[o] = z;
        frame.set(color, o * 3);
      });
    },
    /* Adds moving light to solid surfaces, holds included, without shadows:
       fn(x, y, z, nx, ny, nz) returns a color or null. Cheap enough for one
       or two passes a frame, more so between two rows of the picture. */
    addLight: (fn, top = 0, bottom = H) => {
      const [pos, nrm, own] = surface;
      for (let o = W * top; o < W * bottom; o++) {
        if (!pick[o]) continue;
        const i = o * 3;
        const l = fn(pos[i], pos[i + 1], pos[i + 2], nrm[i], nrm[i + 1], nrm[i + 2]);
        if (!l) continue;
        for (let k = 0; k < 3; k++) frame[i + k] += own[i + k] * l[k];
      }
    },
    drawLeaves: (offset) => {
      for (const l of leaves) {
        const q = leafQuad(l, offset(l));
        f.tri(q[0], q[1], q[2], l.lit);
        f.tri(q[0], q[2], q[3], l.lit);
      }
    },
  };
  const drawFrame = (T, t, wind, show) => {
    frame.set(still);
    depth.set(depthStill);
    animate(f, T, t, wind, show);
  };

  /* Puts the last frame on screen, with outlines and the hold being dragged
     (which is lit but casts no shadow until it's let go). */
  const present = (T, floating, outlined, out) => {
    for (let i = 0, o = 0; i < frame.length; o++) {
      if ((o & 3) === 3) out[o] = 255;
      else {
        const v = frame[i++];
        out[o] = v <= 0 ? 0 : v >= 1 ? 255 : shadeBytes[(v * shades + 0.5) | 0];
      }
    }
    out[out.length - 1] = 255;
    outlined.forEach(([r, color]) => {
      const put = (x, y) => {
        if (x >= 0 && y >= 0 && x < W && y < H && !isSolid(r, x, y)) out.set(color, (y * W + x) * 4);
      };
      eachSolid(r, (x, y) => {
        put(x + 1, y);
        put(x - 1, y);
        put(x, y + 1);
        put(x, y - 1);
      });
    });
    if (floating)
      holdPixels(placeFlat(floating), T, (o, c) =>
        out.set(
          c.map((v) => shadeBytes[Math.round(clamp(v) * shades)]),
          o * 4
        )
      );
  };

  /* Everything that only has to be done once, in steps. The scene can't be
     used before it's through; getScene sees to that. */
  const prepare = (function* () {
    yield* drawStill();
    if (setUp) yield* setUp();
    for (const lamp of lamps) {
      drawLampMap(lamp);
      yield;
    }
  })();
  return { prepare, width: W, height: H, timeOfDay, lightStill, lightInSteps, drawFrame, present, renderModelHold };
};

/* The sun and moon's path, shared by every wall that has a sky. `dir` points
   at whichever is up, `m` is how far across the sky it is (0-1), `lamps` and
   `night` fade in after sunset. */
const SUNRISE = 6;
const SUNSET = 18.2;
const daylight = (h) => {
  const up = (h - SUNRISE) / (SUNSET - SUNRISE);
  const day = up > 0 && up < 1;
  const m = day ? up : ((h - SUNSET + 24) % 24) / (24 - SUNSET + SUNRISE);
  const angle = Math.PI * clamp(m, 0.04, 0.96);
  const height = Math.sin(angle);
  const edge = clamp(Math.min(m, 1 - m) / 0.06);
  const color = day ? mix3([1.0, 0.5, 0.22], [0.72, 0.68, 0.58], smoothstep(0.05, 0.6, height)) : [0.1, 0.13, 0.22];
  return {
    h,
    day,
    m,
    dir: normalize([-Math.cos(angle) * 1.05, 0.12 + height * 0.95, 0.62]),
    col: color.map((v) => v * edge),
    lamps: h < 12 ? 1 - smoothstep(5.6, 6.3, h) : smoothstep(17.8, 18.5, h),
    night: h < 12 ? 1 - smoothstep(4.8, 6, h) : smoothstep(18.4, 20, h),
  };
};

/* -------------------------- LIVING BACKYARD ------------------------- */
/* Sun and shadows by day, floodlights and string lights after dark, and a
   tree that sways and drops leaves. */
const BACKYARD_VIEW = {
  width: 240,
  height: 131,
  camera: { y: 1.5, z: 6.9, f: 277, horizon: 66 },
  board: { w: 2.44, len: 2.55, y: 0.35, lean: (26 * Math.PI) / 180 },
};
const createBackyard = () =>
  createScene(BACKYARD_VIEW, (kit) => {
    const { W, H, BOARD, onBoard, project, part, quad, box, beam, boardFace } = kit;
    const rnd = seededRandom(7);
    /* ---- materials: position in, color out ---- */
    const P = Object.fromEntries(
      Object.entries({
        grassA: "#7fa045",
        grassB: "#67893b",
        grassC: "#94b355",
        soil: "#5a4032",
        fenceA: "#8b7a66",
        fenceB: "#7c6c5a",
        gap: "#3f362d",
        siding: "#ddd4c1",
        sidingLine: "#b9af9c",
        brick: "#b57f69",
        brickLine: "#9a6a57",
        roof: "#77706a",
        roofB: "#69625d",
        trim: "#efeae0",
        glass: "#6f8ea6",
        plyA: "#d9ab70",
        plyB: "#cb9a61",
        plyC: "#dfb47c",
        seam: "#96683f",
        timber: "#cf9c6c",
        matA: "#2f6fc4",
        matB: "#3a7dd4",
        black: "#33323b",
        paveA: "#b99e8a",
        paveB: "#a98d79",
        bark: "#4a392e",
        metal: "#4a4a55",
        lens: "#fff2c4",
        post: "#6b5644",
      }).map(([k, v]) => [k, hexColor(v)])
    );
    const materials = {
      ground: (x, y, z) => {
        if (z < -3.35 - 0.25 * noise(x * 1.4, 2)) return P.soil;
        if (x < -1.95 - 0.55 * (z + 2.2) - 0.5 && z > -2.7)
          return Math.floor(z * 4) % 2 && hash(Math.floor(x * 3 + Math.floor(z * 4) / 2)) > 0.1 ? P.paveA : P.paveB;
        const n = noise(x * 1.3, z * 2.6) * 0.7 + noise(x * 5, z * 9) * 0.3;
        return n > 0.62 ? P.grassC : n > 0.4 ? P.grassA : P.grassB;
      },
      fence: (x, y) => {
        const c = x / 0.17,
          k = c - Math.floor(c);
        return k < 0.16 ? P.gap : y > 1.68 ? P.fenceB : hash(Math.floor(c)) > 0.5 ? P.fenceA : P.fenceB;
      },
      siding: (x, y) =>
        y < 2.7 ? ((y / 0.16) % 1 < 0.25 ? P.brickLine : P.brick) : (y / 0.24) % 1 < 0.28 ? P.sidingLine : P.siding,
      roof: (x, y, z) => ((y / 0.3) % 1 < 0.35 ? P.roofB : P.roof),
      trim: () => P.trim,
      glass: () => P.glass,
      timber: () => P.timber,
      bark: (x, y, z) => mix3(P.bark, P.post, noise(x * 14, y * 4) * 0.5),
      metal: () => P.metal,
      lens: () => P.lens,
      post: () => P.post,
      black: () => P.black,
      mat: (x, y, z) =>
        y < 0.13 || Math.abs(x) > 1.12 - Math.max(0, 0.14 - Math.min(z + 0.55, 1.9 - z)) * 1.2
          ? P.black
          : Math.abs(x) < 0.02
            ? P.black
            : noise(x * 1.5 + 4, z * 2) > 0.5
              ? P.matA
              : P.matB,
      ply: (x, y, z) => {
        const v = y < BOARD.y ? y - BOARD.y : (y - BOARD.y) / Math.cos(BOARD.lean);
        const row = Math.floor(v / 0.9),
          col = x > 0 ? 1 : 0;
        if (Math.abs(x) < 0.013 || (v > 0.1 && v - row * 0.9 < 0.024) || (v < 0 && v > -0.024)) return P.seam;
        const g = noise(x * 1.7 + row * 9 + col * 5, v * 7 + col * 3);
        return g > 0.72 ? P.plyB : g < 0.3 ? P.plyC : hash(row, col) > 0.55 ? P.plyC : P.plyA;
      },
    };

    const LAMPS = [-1, 1].map((s) => ({ p: [s * 2.05, 0.4, 0.95], aim: [-s * 0.246, 1.75, 0.45], on: (T) => T.lamps }));

    const build = () => {
      part();
      quad([-16, 0, 1.4], [16, 0, 1.4], [16, 0, -24], [-16, 0, -24], "ground");
      box(-11, 11, 0, 1.8, -4.55, -4.5, "fence");
      for (let x = -9.6; x < 10; x += 2.4) box(x, x + 0.13, 0, 1.92, -4.5, -4.42, "post");
      // left house, seen along its side
      const window3 = (x0, x1, y0, y1, z, glow) => {
        box(x0 - 0.12, x1 + 0.12, y0 - 0.12, y1 + 0.12, z, z + 0.04, "trim");
        box(x0, x1, y0, y1, z + 0.04, z + 0.07, "glass", { glow });
      };
      box(-14, -5.2, 0, 5.4, -16, -6.2, "siding");
      part();
      quad([-4.8, 5.3, -5.8], [-4.8, 5.3, -16.4], [-9.6, 8.6, -16.4], [-9.6, 8.6, -5.8], "roof");
      part();
      quad([-4.8, 5.3, -5.8], [-4.8, 5.3, -16.4], [-4.8, 5.05, -16.4], [-4.8, 5.05, -5.8], "trim");
      for (const [z, y, g] of [
        [-8.6, 3.4, "evening"],
        [-12.6, 3.4],
        [-8.6, 0.9],
        [-12.6, 0.9, "late"],
      ]) {
        box(-5.2, -5.16, y - 0.12, y + 1.42, z - 0.67, z + 0.67, "trim");
        box(-5.16, -5.12, y, y + 1.3, z - 0.55, z + 0.55, "glass", { glow: g });
      }
      // house behind
      box(-6.6, 5.6, 0, 5.2, -26, -19, "siding");
      part();
      quad([-7.1, 5, -18.5], [6.1, 5, -18.5], [5, 7.6, -22.5], [-6, 7.6, -22.5], "roof");
      part();
      quad([-7, 2.9, -17.6], [6, 2.9, -17.6], [5.8, 3.7, -19], [-6.8, 3.7, -19], "roof");
      for (const x of [-6.1, 5]) box(x, x + 0.3, 0, 2.9, -18, -17.8, "post");
      window3(-5.4, -4.2, 3.9, 5, -19, "evening");
      window3(-5.3, -4.4, 0.9, 2.4, -19, "late");
      window3(4, 4.8, 0.9, 2.4, -19, "evening");
      // climbing wall
      const h = BOARD.w / 2;
      box(-h, h, 0.05, BOARD.y, -0.04, 0, "ply", { board: true });
      boardFace("ply");
      const cap = [onBoard(-h - 0.03, BOARD.len, 0.02), onBoard(h + 0.03, BOARD.len, 0.02)];
      part();
      quad(cap[0], cap[1], [cap[1][0], cap[1][1] + 0.1, cap[1][2]], [cap[0][0], cap[0][1] + 0.1, cap[0][2]], "timber");
      for (const s of [-1, 1]) {
        part();
        quad(
          onBoard(s * h, 0),
          onBoard(s * h, BOARD.len),
          onBoard(s * h, BOARD.len, -0.09),
          onBoard(s * h, 0, -0.09),
          "timber"
        );
        const X = s * (h + 0.05);
        beam([X + s * 0.17, 0, 0.62], [X, 1.32, 0.36], 0.035, "timber");
        beam([X + s * 0.17, 0.04, 0.62], [X, 0.04, -0.6], 0.035, "timber");
        beam([X, 0, -0.5], [X, 2.2, 0.75], 0.04, "timber");
      }
      box(-1.25, 1.25, 0, 0.14, -0.55 + 0.6, 1.35, "mat");
      // tree
      const limbs = [
        [[4.6, 0, -3.1], [4.3, 2.2, -3], 0.2, 0.15],
        [[4.3, 2.2, -3], [3.6, 3.7, -2.8], 0.14, 0.09],
        [[3.6, 3.7, -2.8], [2.4, 4.3, -2.5], 0.09, 0.05],
        [[4.3, 2.2, -3], [5.1, 4, -2.8], 0.12, 0.08],
        [[4.05, 2.8, -2.95], [3, 2.9, -2.6], 0.06, 0.03],
      ];
      limbs.forEach(([p, q, r, r2]) => beam(p, q, r, "bark", r2));
      // floodlights
      for (const L of LAMPS) {
        const [x, , z] = L.p,
          s = Math.sign(x);
        box(x - 0.03, x + 0.03, 0, 0.3, z - 0.03, z + 0.03, "metal");
        beam([x - 0.13 * 1, 0.02, z], [x + 0.13, 0.02, z], 0.02, "metal");
        beam([x - s * 0.02, 0.36, z + 0.03], [x + s * 0.05, 0.31, z + 0.1], 0.115, "metal");
        beam([x - s * 0.025, 0.365, z + 0.02], [x - s * 0.045, 0.38, z], 0.095, "lens", 0.095, { glow: "lens" });
      }
      for (const s of [-1, 1]) beam([s * 4.35, 0, -4.35], [s * 4.35, 2.75, -4.35], 0.045, "post");
    };

    /* ---- foliage: loose leaves, each with a rest place and a color ---- */
    const LEAVES = [];
    const GREENS = ["#2f5a2c", "#3c6f31", "#4f8a3a", "#6da548", "#27492a"].map(hexColor);
    const clump = (cx, cy, cz, rx, ry, rz, n, size, sway, tones) => {
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283,
          b = Math.acos(2 * rnd() - 1),
          r = Math.pow(rnd(), 0.4);
        const d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
        LEAVES.push({
          p: [cx + d[0] * rx * r, Math.max(0.04, cy + d[1] * ry * r), cz + d[2] * rz * r],
          n: normalize([d[0] + rnd() - 0.5, d[1] + 0.5, d[2] + 0.5]),
          s: size * (0.6 + rnd() * 0.8),
          a: rnd() * 6.283,
          sway,
          c: GREENS[tones[Math.floor(rnd() * tones.length)]],
        });
      }
    };
    [
      [4.6, 4.3, -3, 1.5, 1, 1.1, 420],
      [3, 4.4, -2.6, 1.2, 0.7, 0.9, 330],
      [5.3, 3.1, -2.7, 0.9, 0.9, 0.8, 230],
      [3.1, 3.15, -2.6, 0.75, 0.45, 0.6, 170],
      [3.9, 3.7, -2.4, 0.9, 0.6, 0.7, 190],
    ].forEach((c) => clump(...c, 0.13, 1, [0, 1, 1, 2, 4]));
    [
      [-4.3, 0.55, -3.3, 0.85, 0.65, 0.5, 260, [1, 2, 3]],
      [-2.7, 0.5, -3.7, 0.65, 0.6, 0.4, 170, [0, 1, 4]],
      [-3.4, 0.3, -2.9, 0.5, 0.35, 0.3, 100, [2, 3]],
      [2.8, 0.4, -3.6, 0.7, 0.45, 0.4, 170, [1, 2, 0]],
      [4, 0.35, -3.2, 0.5, 0.4, 0.35, 120, [2, 3]],
      [4.9, 0.45, -3.4, 0.7, 0.5, 0.4, 150, [0, 1, 2]],
    ].forEach(([x, y, z, a, b, c, n, t]) => clump(x, y, z, a, b, c, n, 0.1, 0.35, t));
    // trees past the fence
    [
      [6.2, 2.7, -9, 1.6, 1.5, 1, 260],
      [8, 3, -8, 1.8, 2, 1, 240],
    ].forEach((c) => clump(...c, 0.24, 0.5, [2, 3, 3]));

    /* ---- string lights ---- */
    const strand = (a, b, n, sag) =>
      Array.from({ length: n }, (_, i) => {
        const t = (i + 0.5) / n,
          p = mix3(a, b, t);
        p[1] -= sag * 4 * t * (1 - t);
        return p;
      });
    const STRANDS = [-1, 1].map((s) => [[s * 1.27, 2.7, 1.13], [s * 4.35, 2.72, -4.35], 11, 0.4]);
    const BULBS = STRANDS.flatMap((s) => strand(...s));
    const WIRES = STRANDS.flatMap(([a, b, n, sag]) => strand(a, b, 90, sag));
    const STRING_GLOW = BULBS.filter((_, i) => i % 3 === 1);

    const BOLTS = [];
    for (let v = 0.09; v < BOARD.len; v += 0.127) for (let u = -1.14; u < 1.2; u += 0.127) BOLTS.push([u, v]);

    /* ---- time of day: hour, sky top, sky low, light ---- */
    const DAY = [
      [0, "#0a1030", "#1d2856", [0.17, 0.21, 0.38]],
      [4.8, "#0c1336", "#26305f", [0.18, 0.22, 0.39]],
      [5.7, "#33417f", "#d9826a", [0.36, 0.34, 0.47]],
      [6.5, "#6a8fcb", "#ffc46b", [0.55, 0.47, 0.45]],
      [7.8, "#74afe6", "#ffe7ae", [0.62, 0.58, 0.54]],
      [9.5, "#62a9e8", "#cfe9f5", [0.64, 0.67, 0.7]],
      [15.5, "#62a9e8", "#d3e9f2", [0.64, 0.67, 0.7]],
      [17, "#6f9fd8", "#ffd591", [0.6, 0.55, 0.5]],
      [18, "#5b5fa3", "#ff8a4c", [0.46, 0.37, 0.42]],
      [18.9, "#2a2a63", "#a7526f", [0.28, 0.25, 0.4]],
      [20, "#0d1438", "#28305f", [0.18, 0.22, 0.39]],
      [24, "#0a1030", "#1d2856", [0.17, 0.21, 0.38]],
    ].map(([h, top, low, light]) => [h, hexColor(top), hexColor(low), light]);

    const timeOfDay = (h) => {
      const [top, low, amb] = atHour(DAY, h);
      return { ...daylight(h), top, low, amb };
    };

    /* ---- movement ---- */
    const FALL = Array.from({ length: 16 }, (_, i) => ({
      s: hash(i, 3),
      x: 2.2 + hash(i) * 3.2,
      z: -3.4 + hash(i, 1) * 3.6,
      c: i % 4 ? (i % 3 ? hexColor("#8fae45") : hexColor("#c9a23a")) : hexColor("#5f8a3a"),
    }));
    const animate = (f, T, t, wind) => {
      const drift = t * 0.35 * (0.4 + wind),
        sunX = 120 - Math.cos(Math.PI * T.m) * 150,
        sunY = 72 - Math.sin(Math.PI * T.m) * 66;
      const cloudLit = mix3(T.low, [1, 1, 1], 0.55 * (1 - T.night)),
        cloudDim = mix3(T.top, T.low, 0.55);
      for (let y = 0; y < 90; y++)
        for (let x = 0; x < W; x++) {
          const o = y * W + x;
          if (!f.isSky(o)) continue;
          let c = mix3(T.top, T.low, Math.round(Math.pow(clamp(y / 62), 1.2) * 12) / 12);
          const r = Math.hypot(x - sunX, y - sunY);
          if (T.day) {
            if (r < 26) c = mix3(c, [1, 0.9, 0.62], r < 14 ? 0.4 : 0.2);
            if (r < 6) c = [1, 0.97, 0.8];
          } else {
            if (T.night > 0.3 && hash(x, y) > 0.985)
              c = mix3(c, [1, 1, 1], T.night * (0.45 + 0.4 * Math.sin(t * 2 + x * 7 + y)));
            if (r < 5.5) c = Math.hypot(x - sunX + 2.4, y - sunY - 1) < 4.6 ? c : [0.95, 0.95, 0.85];
          }
          const n = noise((x + drift) * 0.035, y * 0.11) * 0.65 + noise((x + drift) * 0.1, y * 0.26 + 9) * 0.35;
          if (n > 0.6) c = mix3(c, n > 0.68 ? cloudLit : cloudDim, 0.8 - 0.55 * T.night);
          f.pixel(x, y, c);
        }
      for (const w of WIRES)
        f.point(
          w,
          P.gap.map((v) => v * T.amb[0]),
          0.7
        );
      // leaves
      const gust = wind * (0.55 + 0.45 * Math.sin(t * 0.6) * Math.sin(t * 0.23 + 1));
      f.drawLeaves((l) => {
        const k = l.sway * gust;
        const phase = t * 2.1 - l.p[0] * 0.9 + l.p[1] * 0.4;
        return [
          k * (0.1 * Math.sin(phase) + 0.035 * Math.sin(t * 6 + l.a * 3)),
          k * 0.035 * Math.sin(phase * 1.7 + l.a),
          0,
        ];
      });
      if (wind > 0)
        for (const leaf of FALL) {
          const life = 13,
            a = (t * (0.7 + 0.5 * wind) + leaf.s * life * 3) % life,
            y = Math.max(0.02, 3.5 - a * 0.42),
            air = y > 0.02 ? a : 3.48 / 0.42;
          const p = [
            leaf.x - air * 0.32 * wind + 0.18 * Math.sin(air * 2.2 + leaf.s * 9),
            y,
            leaf.z + 0.12 * Math.cos(air * 1.7),
          ];
          const c = leaf.c.map((v, i) => v * Math.min(1.1, T.amb[i] * 1.2 + T.col[i] * 0.4 + T.lamps * 0.25));
          f.point(p, c);
          if (Math.sin(air * 5 + leaf.s * 6) > 0) f.point([p[0] + 0.03, p[1] + 0.01, p[2]], c);
        }
      // birds by day, moths round the lamps by night
      if (T.day)
        for (let i = 0; i < 3; i++) {
          const x = ((t * 9 + i * 7) % 420) - 60,
            y = 16 + i * 3 + Math.sin(t + i) * 2,
            up = Math.sin(t * 9 + i) > 0 ? 1 : 0;
          for (const [dx, dy] of [
            [0, 0],
            [-1, -up],
            [1, -up],
          ]) {
            const X = Math.floor(x + dx),
              Y = Math.floor(y + dy);
            if (X >= 0 && X < W && f.isClear(Y * W + X)) f.pixel(X, Y, [0.2, 0.2, 0.28]);
          }
        }
      if (T.lamps > 0) {
        BULBS.forEach((b, i) => {
          const p = [b[0] + 0.03 * wind * Math.sin(t * 1.6 + i), b[1] - 0.05, b[2]];
          f.point(p, [1, 0.9, 0.6], T.lamps);
          if (f.visible(p)) f.halo(p, 4, [1, 0.6, 0.22], 0.2 * T.lamps);
        });
        LAMPS.forEach((L, k) => {
          f.halo([L.p[0], 0.38, L.p[2]], 9, [1, 0.85, 0.55], 0.3 * T.lamps);
          for (let i = 0; i < 3; i++) {
            const a = t * (2.2 + i * 0.7) + i * 2 + k;
            f.point(
              [L.p[0] - Math.sign(L.p[0]) * 0.15 + 0.24 * Math.sin(a), 0.62 + 0.18 * Math.cos(a * 1.3), L.p[2]],
              [1, 0.96, 0.8],
              T.lamps * 0.9
            );
          }
        });
      } else for (const b of BULBS) f.point([b[0], b[1] - 0.05, b[2]], [0.85, 0.82, 0.72]);
    };

    return {
      materials,
      build,
      timeOfDay,
      animate,
      lamps: LAMPS,
      lampSkips: ["metal", "lens", "timber"],
      leaves: LEAVES,
      bolts: BOLTS,
      glow: (tag, T) => {
        if (tag === "lens") return [1, 0.97, 0.82, T.lamps];
        const amount = tag === "late" ? T.night * 0.85 : T.h > 23 || T.h < 5 ? 0 : T.night;
        return [1, 0.78, 0.4, 0.92 * amount];
      },
      extraLight: (p, n, T, out) => {
        if (T.lamps <= 0) return;
        let g = 0;
        for (const b of STRING_GLOW) {
          const d = sub(b, p);
          const r2 = dot(d, d);
          g += (0.24 * (0.4 + 0.6 * Math.max(0, dot(n, d) / Math.sqrt(r2)))) / (0.35 + r2);
        }
        out[0] += g * T.lamps;
        out[1] += g * 0.66 * T.lamps;
        out[2] += g * 0.28 * T.lamps;
      },
    };
  });

/* -------------------------- LIVING BASEMENT ------------------------- */
/* A garage gym. Sunlight only gets in where there is an opening: high windows
   on the left in the morning, the half-open garage door in the evening. Work
   lights take over at night. Lamps, slings and rings sway, dust drifts through
   the sunbeams, and now and then a car or a cat goes by. */
const BASEMENT_VIEW = {
  width: 348,
  height: 185,
  camera: { y: 1.6, z: 8.91, f: 359.4, horizon: 118.7 },
  board: { w: 4.88, len: 3.67, y: 0.3, lean: (22 * Math.PI) / 180 },
};
const createBasement = () =>
  createScene(BASEMENT_VIEW, (kit) => {
    const { W, H, CAM, BOARD, onBoard, project, part, quad, box, beam, boardFace } = kit;
    /* ---- the room and its openings ---- */
    const ROOM = { left: -6.2, right: 7.4, back: -6.5, front: 7.7, top: 4.3 };
    const DOOR = { x0: 3.9, x1: 7, open: 2.35, top: 3 };
    // The nearer window is out of the picture, but its sun lands on the board.
    const WINDOWS = [
      { z0: -6.1, z1: -4.2, y0: 2.5, y1: 3.55 },
      { z0: 1.9, z1: 5.6, y0: 2.6, y1: 3.75 },
    ];
    // the middle of each opening, and how much sky it lets in
    const OPENINGS = [
      [ROOM.left, 3, -5.1, 0.6],
      [ROOM.left, 3.1, 3.7, 1.1],
      [5.45, 1.2, ROOM.back, 1],
    ];
    const HALF = BOARD.w / 2;

    /* ---- materials: position in, color out ---- */
    const P = hexColors({
      cream: "#f8efda",
      creamB: "#f3e9d2",
      seam: "#b9b2a0",
      nut: "#d5cbb4",
      orange: "#c96f2a",
      orangeB: "#b55f22",
      orangeC: "#8f4517",
      brown: "#6e3315",
      brownB: "#5e2a10",
      steel: "#3d4657",
      steelB: "#2c3443",
      black: "#14171f",
      slate: "#46505f",
      slateB: "#3b4452",
      joist: "#2a3140",
      block: "#9a999a",
      blockB: "#8e8e91",
      mortar: "#77787d",
      paint: "#566477",
      paintLine: "#475466",
      concrete: "#98918a",
      concreteB: "#8b857f",
      crack: "#6b6865",
      matA: "#175a9c",
      matB: "#144f8a",
      matC: "#5d6168",
      matD: "#54585f",
      matEdge: "#123f6d",
      door: "#a9a49a",
      doorLine: "#7d7a74",
      trim: "#d8d2c4",
      drive: "#7d7872",
      road: "#3d3f47",
      lawn: "#5c7c36",
      lawnB: "#4d6c2f",
      siding: "#a3937c",
      sidingB: "#8a7b66",
      roof: "#6b5a55",
      glass: "#6f8ea6",
      tube: "#dfe8ea",
      lens: "#fff0c8",
      red: "#c4322b",
      yellow: "#e2a41f",
      green: "#6fa524",
      blue: "#2b78c0",
      wood: "#9a7448",
      enamel: "#33604f",
    });
    const pixelOf = (p) => {
      const q = project(p);
      return Math.floor(q[1]) * W + Math.floor(q[0]);
    };
    // The bolt holes are faint dashes in the original, so they are painted on, not drilled.
    const NUTS = new Set();
    for (let v = 0.5; v < BOARD.len - 0.05; v += 0.2033)
      for (let i = 0; i < 24; i++) {
        const o = pixelOf(onBoard((i - 11.5) * 0.2033, v));
        NUTS.add(o).add(o + 1);
      }
    /* Timber grain: long streaks that run with the piece. `across` is how far over it. */
    const grain = (across, along) => {
      const streak = Math.floor(across / 0.055);
      const n = hash(streak, 4) * 0.6 + noise(along * 0.7 + streak * 7, streak) * 0.4;
      return n > 0.64 ? P.orangeC : n > 0.36 ? P.orange : P.orangeB;
    };
    const plain = (name) => () => P[name];
    const materials = {
      cream: (x, y, z) => {
        const v = (y - BOARD.y) / Math.cos(BOARD.lean);
        const nearSeam = (a, b) => Math.abs(a - b) < 0.012;
        if ([-1.22, 0, 1.22].some((u) => nearSeam(x, u)) || [0.36, 1.58, 2.8].some((s) => nearSeam(v, s)))
          return P.seam;
        if (NUTS.has(pixelOf([x, y, z]))) return P.nut;
        return noise(x * 1.1 + 3, v * 4) > 0.62 ? P.creamB : P.cream;
      },
      orange: (x, y) => grain(Math.abs(x) - 0.256 * y, y),
      plank: (x, y, z) => grain(y < 3.565 ? x : y, z),
      brown: (x, y, z) => (noise(x * 9, y * 1.2 + z) > 0.55 ? P.brownB : P.brown),
      // Painted dark to shoulder height, bare block above.
      wall: (x, y, z) => {
        const along = z < ROOM.back + 0.02 ? x : z;
        const row = Math.floor(y / 0.2);
        const col = (along + (row % 2) * 0.2) / 0.4;
        const line = y / 0.2 - row < 0.2 || col - Math.floor(col) < 0.1;
        if (y < 1.4) return line ? P.paintLine : P.paint;
        return line ? P.mortar : hash(row, Math.floor(col)) > 0.6 ? P.blockB : P.block;
      },
      ceiling: (x, y, z) =>
        ((z + 20) / 1.2) % 1 < 0.04 ? P.black : Math.floor((x + 20) / 1.12) % 2 ? P.slate : P.slateB,
      floor: (x, y, z) => {
        if (Math.abs(((x + 30.2) % 2.4) - 1.2) < 0.02 || Math.abs(((z + 20) % 2.2) - 1.1) < 0.03) return P.crack;
        return noise(x * 1.3, z * 1.6) > 0.55 ? P.concreteB : P.concrete;
      },
      pad: (x, y) => {
        if (y < 0.24) return P.matEdge;
        if (Math.abs(Math.abs(x) - 1.22) < 0.02) return P.black;
        const worn = noise(x * 1.6 + 4, y * 9) > 0.5;
        return Math.abs(x) < 1.22 ? (worn ? P.matC : P.matD) : worn ? P.matA : P.matB;
      },
      tile: (x, y, z) => {
        const seam = Math.abs(((x + 20) % 1) - 0.5) < 0.015 || Math.abs(((z + 20.9) % 1) - 0.5) < 0.02;
        return seam ? P.matEdge : noise(x * 2, z * 3) > 0.5 ? P.matA : P.matB;
      },
      garage: (x, y) => ((y - DOOR.open) % 0.33 < 0.05 ? P.doorLine : P.door),
      ground: (x, y, z) => {
        if (z > -14 && x > DOOR.x0 - 0.6 && x < DOOR.x1 + 1.6) return P.drive;
        if (z < -14 && z > -20.5) return Math.abs(z + 17.3) < 0.15 && (x + 40) % 3 < 1.6 ? P.trim : P.road;
        return noise(x * 1.2, z * 1.4) > 0.5 ? P.lawn : P.lawnB;
      },
      stairs: (x, y) => ((y / 0.24) % 1 < 0.2 ? P.brown : P.black),
      siding: (x, y) => ((y / 0.45) % 1 < 0.25 ? P.sidingB : P.siding),
      ...Object.fromEntries(
        "steel steelB black joist trim roof glass tube lens red yellow green blue wood enamel matEdge"
          .split(" ")
          .map((name) => [name, plain(name)])
      ),
    };

    /* ---- lamps ---- */
    // Work lights clamped to the ends of the timber beams, just above the picture.
    const WORK = [-1, 1].map((s) => ({
      p: [s * 2.8, 2.9, 4.3],
      aim: [0, 1.55, 0.5],
      power: 1.22,
      inner: 0.7,
      outer: 1.12,
      falloff: 0.07,
      color: [1, 0.92, 0.8],
      on: (T) => T.work,
    }));
    const PENDANTS = [
      { x: -4.35, z: -0.9, y: 3.5, k: 0 },
      { x: 4.4, z: -0.9, y: 3.5, k: 2 },
    ];
    const TUBES = [-1, 1].map((s) => ({ x: s * 1.45, y: 4.12, z: 0.35 }));
    const CLOCK = { x: 0, y: 3.99, z: 0.95 };
    const FAN = { x: 6.3, y: 3.62, z: ROOM.back + 0.1, r: 0.4 };

    const build = () => {
      const { left, right, back, front, top } = ROOM;
      // The shell. Walls overlap a little at the corners so no sun leaks in.
      part();
      quad([left - 0.2, 0, front], [right + 0.2, 0, front], [right + 0.2, 0, back], [left - 0.2, 0, back], "floor");
      part();
      quad(
        [left - 0.3, top, front],
        [right + 0.3, top, front],
        [right + 0.3, top, back - 0.3],
        [left - 0.3, top, back - 0.3],
        "ceiling"
      );
      part();
      quad([right, 0, front], [right, 0, back - 0.1], [right, top, back - 0.1], [right, top, front], "wall");
      const backWall = (x0, x1, y0, y1) => quad([x0, y0, back], [x1, y0, back], [x1, y1, back], [x0, y1, back], "wall");
      part();
      backWall(left - 0.1, DOOR.x0, 0, top);
      backWall(DOOR.x0, DOOR.x1, DOOR.top, top);
      backWall(DOOR.x1, right + 0.1, 0, top);
      const leftWall = (z0, z1, y0, y1) => quad([left, y0, z0], [left, y0, z1], [left, y1, z1], [left, y1, z0], "wall");
      part();
      let from = back - 0.1;
      for (const w of WINDOWS) {
        leftWall(from, w.z0, 0, top);
        leftWall(w.z0, w.z1, 0, w.y0);
        leftWall(w.z0, w.z1, w.y1, top);
        from = w.z1;
      }
      leftWall(from, front, 0, top);
      for (const { z0, z1, y0, y1 } of WINDOWS) {
        const x = [left - 0.04, left + 0.05];
        box(...x, y0 - 0.08, y0, z0 - 0.08, z1 + 0.08, "trim");
        box(...x, y1, y1 + 0.08, z0 - 0.08, z1 + 0.08, "trim");
        const panes = Math.round((z1 - z0) / 0.95);
        for (let i = 0; i <= panes; i++) {
          const z = lerp(z0, z1, i / panes);
          box(...x, y0, y1, z - 0.045, z + 0.045, "trim");
        }
      }

      // overhead: joists, a pipe run and the timber beams that carry the board
      for (let x = -5.6; x < right; x += 1.12) box(x - 0.05, x + 0.05, top - 0.17, top, back, 0.15, "joist");
      box(left, right, top - 0.17, top, 0.15, 0.22, "steelB");
      beam([left, 4.02, -2.2], [right, 4.02, -2.2], 0.05, "steel");
      beam([left, 3.96, -4.6], [right, 3.96, -4.6], 0.08, "steelB");
      for (const s of [-1, 1]) {
        const x = [s * 2.52, s * 3.06].sort((a, b) => a - b);
        box(...x, 3.56, 3.96, 0.9, 4, "plank");
        box(s * 2.58 - 0.07, s * 2.58 + 0.07, 3.3, top, 1.16, 1.3, "steelB");
        // outer frame: a splayed timber leg with a plywood web behind it
        const foot = [s * 2.58, 0.06, 0.1];
        const head = [s * 3.46, 3.5, 0.5];
        part();
        const web = [onBoard(s * HALF, 0, -0.08), onBoard(s * HALF, 3.1, -0.08), [s * 3.3, 3.3, 0.42], foot];
        quad(...web, "brown");
        beam(foot, head, 0.075, "orange");
        beam([s * 3.38, 3.3, 0.5], onBoard(s * 2.5, 3.0, -0.1), 0.045, "steelB");
        beam([s * 2.93, 1.7, 0.27], onBoard(s * 2.46, 1.75, -0.02), 0.05, "steel");
      }
      for (const { x, y, z } of TUBES) {
        box(x - 0.72, x + 0.72, y + 0.05, y + 0.13, z - 0.12, z + 0.12, "trim");
        beam([x - 0.66, y, z + 0.02], [x + 0.66, y, z + 0.02], 0.032, "tube", 0.032, { glow: "tube" });
      }
      box(CLOCK.x - 0.36, CLOCK.x + 0.36, CLOCK.y - 0.14, CLOCK.y + 0.14, CLOCK.z - 0.08, CLOCK.z, "black");
      for (const s of [-1, 1]) beam([s * 0.28, 4.1, 0.9], [s * 0.28, 4.3, 0.9], 0.015, "steel");

      // climbing wall, with a dark backing that shows as its outline
      part();
      const edge = HALF + 0.035;
      const backing = [
        [-edge, -0.02],
        [edge, -0.02],
        [edge, BOARD.len + 0.035],
        [-edge, BOARD.len + 0.035],
      ];
      quad(...backing.map(([u, v]) => onBoard(u, v, -0.03)), "black", { board: true });
      boardFace("cream");
      box(-HALF, HALF, 0.02, BOARD.y - 0.02, -0.08, -0.03, "steelB");

      // mats
      box(-2.62, 2.62, 0, 0.27, 0.06, 1.7, "pad");
      for (const s of [-1, 1]) box(...[s * 2.75, s * 5.75].sort((a, b) => a - b), 0, 0.05, -1.4, 1.6, "tile");

      // the way out, back left, and pegs for slings
      box(-5.98, -4.92, 0, 2.13, back, back + 0.05, "steelB");
      box(-5.9, -5, 0, 2.05, back + 0.05, back + 0.07, "stairs", { glow: "stairs" });
      box(left, left + 0.06, 2.12, 2.24, -6.2, -4.1, "wood");
      // a crash pad on its side, a rope bag and a few loose holds
      box(-4.75, -3.6, 0, 0.95, -6.3, -6.05, "blue");
      box(-4.75, -3.6, 0.4, 0.5, -6.05, -6.03, "matEdge");
      beam([-5.5, 0, -5.3], [-5.5, 0.36, -5.3], 0.2, "red", 0.12);
      [
        [-3.45, -1.9, "yellow"],
        [-3.2, -2.3, "green"],
        [3.5, -2.1, "blue"],
        [3.75, -1.8, "red"],
        [4.05, -2.2, "yellow"],
      ].forEach(([x, z, mat]) => beam([x, 0, z], [x + 0.04, 0.12, z], 0.1, mat, 0.05));

      // garage door: the lower half is rolled up out of the way
      box(DOOR.x0 - 0.1, DOOR.x0, 0, DOOR.top + 0.1, back, back + 0.08, "trim");
      box(DOOR.x1, DOOR.x1 + 0.1, 0, DOOR.top + 0.1, back, back + 0.08, "trim");
      box(DOOR.x0 - 0.1, DOOR.x1 + 0.1, DOOR.top, DOOR.top + 0.1, back, back + 0.08, "trim");
      box(DOOR.x0, DOOR.x1, DOOR.open, DOOR.top, back - 0.02, back + 0.03, "garage");
      box(DOOR.x0, DOOR.x1, DOOR.open - 0.05, DOOR.open, back - 0.02, back + 0.04, "black");
      const { x: fx, y: fy, r } = FAN;
      box(fx - r - 0.08, fx + r + 0.08, fy - r - 0.08, fy + r + 0.08, back, back + 0.05, "steelB");

      // shelf of spare holds
      const S = { x0: 4.55, x1: 5.3, z0: -2.6, z1: -2.2 };
      for (const x of [S.x0, S.x1])
        for (const z of [S.z0, S.z1]) box(x - 0.025, x + 0.025, 0, 2.15, z - 0.02, z + 0.02, "steel");
      const colors = ["green", "yellow", "red", "blue", "orange"];
      [0.25, 0.85, 1.45, 2.05].forEach((y, row) => {
        box(S.x0, S.x1, y, y + 0.04, S.z0, S.z1, "wood");
        for (let i = 0; i < 4; i++) {
          const x = S.x0 + 0.11 + i * 0.18;
          const tall = 0.13 + 0.16 * hash(i, row);
          beam([x, y + 0.04, -2.35], [x, y + 0.04 + tall, -2.35], 0.075, colors[(i * 2 + row * 3) % 5], 0.045);
        }
      });

      // outside
      part();
      quad([-14, -0.02, back - 0.05], [40, -0.02, back - 0.05], [40, -0.02, -60], [-14, -0.02, -60], "ground");
      box(6.5, 15.4, 0, 3.1, -36, -29, "siding");
      part();
      quad([6, 3, -28.6], [15.9, 3, -28.6], [14, 5.2, -32], [7.5, 5.2, -32], "roof");
      box(13, 14.2, 0.95, 2.1, -29, -28.95, "glass", { glow: "house" });
      box(9.4, 10.4, 0, 2.1, -29, -28.95, "roof");
      box(11.6, 12.4, 0.95, 2.1, -29, -28.95, "glass", { glow: "house" });
    };

    // a garden tree across the street
    const rnd = seededRandom(11);
    const LEAVES = Array.from({ length: 150 }, () => {
      const a = rnd() * 6.283;
      const r = Math.sqrt(rnd());
      return {
        p: [15.4 + Math.cos(a) * r * 1.5, 2.6 + Math.sin(a) * r * 1.5, -24 + rnd()],
        n: normalize([rnd() - 0.5, 0.6, 0.7]),
        s: 0.5,
        a: rnd() * 6.283,
        sway: 1,
        c: rnd() > 0.5 ? P.lawn : P.lawnB,
      };
    });

    /* ---- time of day ---- */
    // hour, sky top, sky low, daylight outside, light in the room
    const DAY = [
      [0, "#0a1030", "#1d2856", [0.15, 0.19, 0.34], [0.17, 0.18, 0.27]],
      [4.8, "#0c1336", "#26305f", [0.16, 0.2, 0.35], [0.17, 0.18, 0.27]],
      [5.7, "#33417f", "#d9826a", [0.36, 0.34, 0.47], [0.2, 0.19, 0.26]],
      [6.5, "#6a8fcb", "#ffc46b", [0.62, 0.52, 0.48], [0.36, 0.32, 0.34]],
      [8, "#74afe6", "#ffe7ae", [0.75, 0.7, 0.64], [0.45, 0.43, 0.43]],
      [10, "#62a9e8", "#cfe9f5", [0.85, 0.88, 0.9], [0.5, 0.49, 0.51]],
      [15.5, "#62a9e8", "#d3e9f2", [0.85, 0.88, 0.9], [0.5, 0.49, 0.51]],
      [17, "#6f9fd8", "#ffd591", [0.72, 0.62, 0.52], [0.44, 0.39, 0.38]],
      [18, "#5b5fa3", "#ff8a4c", [0.52, 0.4, 0.42], [0.31, 0.26, 0.32]],
      [18.9, "#2a2a63", "#a7526f", [0.27, 0.24, 0.38], [0.2, 0.19, 0.28]],
      [20, "#0d1438", "#28305f", [0.16, 0.2, 0.35], [0.17, 0.18, 0.27]],
      [24, "#0a1030", "#1d2856", [0.15, 0.19, 0.34], [0.17, 0.18, 0.27]],
    ].map(([h, top, low, ...light]) => [h, hexColor(top), hexColor(low), ...light]);
    // hour, compass angle of the sun (0 is behind the viewer, 90 left, 180 ahead), height, in degrees
    const SUN_PATH = [
      [0, 52, 4],
      [6, 52, 4],
      [7, 57, 8],
      [8.5, 62, 14],
      [10, 67, 22],
      [11, 78, 34],
      [12.2, 105, 48],
      [13.5, 140, 50],
      [15, 163, 42],
      [16.5, 180, 27],
      [18.2, 200, 6],
      [24, 200, 6],
    ];
    const timeOfDay = (h) => {
      const [top, low, outside, amb] = atHour(DAY, h);
      const base = daylight(h);
      const moon = [88 + 100 * base.m, 14 + 30 * Math.sin(Math.PI * base.m)];
      const [turn, rise] = (base.day ? atHour(SUN_PATH, h) : moon).map((d) => (d * Math.PI) / 180);
      return {
        ...base,
        dir: [-Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)],
        col: base.col.map((v) => v * (base.day ? lerp(1.4, 2.4, smoothstep(15, 17, h)) : 1.6)),
        top,
        low,
        amb,
        outside,
        work: lerp(0.56, 0.86, base.lamps), // the room is dim, so some lamps stay on all day
        warm: lerp(0.45, 1, base.lamps),
      };
    };
    /* Whether direct sun reaches a point in the room, through any opening. */
    const inBeam = (p, d) => {
      if (d[0] < 0) {
        const k = (ROOM.left - p[0]) / d[0];
        const y = p[1] + d[1] * k;
        const z = p[2] + d[2] * k;
        if (k > 0 && WINDOWS.some((w) => z > w.z0 && z < w.z1 && y > w.y0 && y < w.y1)) return true;
      }
      if (d[2] >= 0) return false;
      const k = (ROOM.back - p[2]) / d[2];
      const x = p[0] + d[0] * k;
      return k > 0 && x > DOOR.x0 && x < DOOR.x1 && p[1] + d[1] * k < DOOR.open;
    };

    /* ---- movement ---- */
    const tubeLight = (x, y, z, ny, tubes = TUBES) => {
      let g = 0;
      for (const q of tubes)
        g += (0.3 + 0.3 * Math.abs(ny)) / (0.4 + 1.6 * ((x - q.x) ** 2 * 0.4 + (y - q.y) ** 2 + (z - q.z) ** 2));
      return g;
    };
    // The left tube dips softly a couple of times about twice a minute.
    const tubeDip = (t, wind) => {
      const a = t % 31;
      if (!wind || a > 1.5) return 0;
      return a < 0.35 || (a > 0.8 && a < 1.3) ? 0.5 : 0.2;
    };
    // hung things: where from, how long, color, how wide a loop
    const SLINGS = [
      [-4.35, 1.15, "red", 0.12],
      [-4.65, 0.8, "yellow", 0.1],
      [-4.95, 1.3, "blue", 0.14],
      [-5.3, 0.9, "green", 0.1],
      [-5.6, 1.2, "yellow", 0.13],
      [-5.95, 1, "red", 0.1],
    ];
    const RINGS = [-4.95, -4.5];
    const MOTES = Array.from({ length: 170 }, (_, i) => [hash(i), hash(i, 1), hash(i, 2), hash(i, 3)]);
    const DIGITS = {
      0: "111101101101111",
      1: "010110010010111",
      2: "111001111100111",
      3: "111001111001111",
      4: "101101111001001",
      5: "111100111001111",
      6: "111100111101111",
      7: "111001001001001",
      8: "111101111101111",
      9: "111101111001111",
    };
    // # fur, w white fur, o eyes
    const CAT_BODY = [
      "............#.#.",
      "#...........###.",
      "#...........#o#w",
      ".#.#########w##.",
      "..##########ww..",
      "..##########w...",
    ];
    const CAT_STEPS = [
      ["..##......##....", ".#..#....#..#...", ".w...w..w....w.."],
      ["..##......##....", "..##......##....", "..ww......ww...."],
    ];
    const CAT_SIT = [
      "......#.#.",
      "......###.",
      "......o#o.",
      "......#w#.",
      ".....###..",
      "....###w..",
      "...####w..",
      "...#####..",
      "#..#####..",
      ".#####ww..",
    ];

    /* Sunbeams hang in the dusty air. When the time changes they are worked out
       again a band of rows at a time, so no single frame takes long. */
    const SHAFT_W = W / 2;
    const SHAFT_H = Math.ceil(H / 2);
    const SHAFT_BAND = 24;
    const shaft = new Uint8Array(SHAFT_W * SHAFT_H);
    let shaftHour = -1;
    let shaftRow = 0;
    let shaftLeft = 0; // rows still to do
    const findShafts = (f, T) => {
      if (shaftHour !== T.h) shaftLeft = SHAFT_H;
      shaftHour = T.h;
      const { f: zoom, y: eye, z, horizon } = CAM;
      for (let done = 0; done < SHAFT_BAND && shaftLeft > 0; done++) {
        const sy = (horizon - shaftRow * 2 - 1) / zoom;
        for (let i = 0; i < SHAFT_W; i++) {
          const sx = (i * 2 + 1 - W / 2) / zoom;
          let n = 0;
          for (let d = 5.4; d < 15.4; d += 0.8) {
            const p = [sx * d, eye + sy * d, z - d];
            if (!inBeam(p, T.dir)) continue;
            if (!f.visible(p)) break;
            n++;
          }
          shaft[shaftRow * SHAFT_W + i] = Math.min(3, Math.ceil(n / 2));
        }
        shaftRow = (shaftRow + 1) % SHAFT_H;
        shaftLeft--;
      }
    };

    const drawSky = (f, T, t, wind) => {
      const drift = t * 0.35 * (0.4 + wind);
      for (let y = 50; y < 122; y++)
        for (let x = 0; x < W; x++) {
          if (x === 40) x = 240; // no openings behind the board
          if (!f.isSky(y * W + x)) continue;
          let c = mix3(T.top, T.low, Math.round(clamp((y - 55) / 62) * 8) / 8);
          if (T.night > 0.3 && hash(x, y) > 0.97)
            c = mix3(c, [1, 1, 1], T.night * (0.5 + 0.3 * Math.sin(t * 2 + x * 7 + y)));
          const n = noise((x + drift) * 0.09, y * 0.2);
          if (n > 0.62) c = mix3(c, n > 0.74 ? mix3(T.low, [1, 1, 1], 0.5) : T.low, 0.7 - 0.5 * T.night);
          f.pixel(x, y, c);
        }
      // grass at the foot of the window, which sits at ground level
      for (let x = 0; x < 32; x++) {
        const foot = 98 - x * 0.05;
        const tall = 3 + hash(x) * 6 + Math.sin(t * 1.7 + x * 0.6) * wind;
        for (let y = Math.floor(foot - tall); y < foot; y++)
          if (f.isSky(y * W + x))
            f.pixel(
              x,
              y,
              (hash(x, 5) > 0.5 ? P.lawn : P.lawnB).map((v, i) => v * T.outside[i])
            );
      }
    };

    /* A car on the street: where it is, or null. */
    const carAt = (t) => {
      const a = (t + 14) % 43;
      if (a > 6.5) return null;
      const way = Math.floor((t + 14) / 43) % 2 ? 1 : -1;
      return { x: 10 + way * (a - 3.25) * 9, z: -17.4 + way * 1.4, way };
    };
    const drawCar = (f, T, { x, z, way }) => {
      const shade = (c, k = 1) => c.map((v, i) => v * k * (T.outside[i] + T.col[i] * 0.15));
      const slab = (x0, x1, y0, y1, c) => {
        f.tri([x + way * x0, y0, z], [x + way * x1, y0, z], [x + way * x1, y1, z], c);
        f.tri([x + way * x0, y0, z], [x + way * x1, y1, z], [x + way * x0, y1, z], c);
      };
      slab(-2, 2, 0.35, 0.95, shade(P.red));
      slab(-1.3, 0.8, 0.95, 1.45, shade(P.red, 0.8));
      for (const [a, b] of [
        [-1.15, -0.3],
        [-0.15, 0.65],
      ]) {
        f.tri([x + way * a, 1, z + 0.01], [x + way * b, 1, z + 0.01], [x + way * b, 1.36, z + 0.01], shade(P.glass));
        f.tri([x + way * a, 1, z + 0.01], [x + way * b, 1.36, z + 0.01], [x + way * a, 1.36, z + 0.01], shade(P.glass));
      }
      for (const w of [-1.3, 1.3]) slab(w - 0.3, w + 0.3, 0.03, 0.55, P.black);
      if (T.lamps <= 0) return;
      const lamp = [x + way * 2.05, 0.7, z + 0.05];
      f.point(lamp, [1, 0.97, 0.8], T.lamps);
      if (f.visible(lamp)) f.halo(lamp, 9, [1, 0.9, 0.65], 0.45 * T.lamps);
      f.point([x - way * 1.98, 0.7, z + 0.05], [1, 0.15, 0.1], T.lamps);
    };
    /* The house cat: crosses the room behind the board, stopping for a look around. */
    const drawCat = (f, T, t) => {
      const a = (t + 32) % 67;
      const walked = a < 2.4 ? a : a < 8 ? 2.4 : a - 5.6;
      if (walked > 16) return;
      const sitting = a >= 2.4 && a < 8;
      const rows = sitting ? CAT_SIT : [...CAT_BODY, ...CAT_STEPS[Math.floor(a * 5) % 2]];
      const x = -5.9 + walked * 0.75;
      const px = 1 / 31.8;
      const light = [0, 1, 2].map((i) => T.amb[i] + 0.4 * T.warm);
      const colors = { "#": P.joist.map((v, i) => v * light[i]), w: P.trim.map((v, i) => v * light[i]) };
      colors.o = sitting && t % 3 < 0.2 ? colors["#"] : [0.72, 0.9, 0.3];
      rows.forEach((row, j) =>
        [...row].forEach((c, i) => {
          if (c === ".") return;
          const tail = sitting && i === 0 && Math.sin(t * 2.4) > 0 ? 1 : 0;
          f.point([x + i * px, (rows.length - j + tail) * px, -2.4], colors[c]);
        })
      );
    };

    const animate = (f, T, t, wind) => {
      findShafts(f, T);
      drawSky(f, T, t, wind);
      f.drawLeaves((l) => [wind * 0.12 * Math.sin(t * 1.8 + l.a), 0, 0]);
      const car = wind > 0 && carAt(t);
      if (car) drawCar(f, T, car);

      // the fan turns slowly in front of daylight
      const { x: fx, y: fy, z: fz, r } = FAN;
      const rim = (a, k, dz) => [fx + Math.cos(a) * r * k, fy + Math.sin(a) * r * k, fz + dz];
      for (let i = 0; i < 12; i++)
        f.tri([fx, fy, fz], rim(i * 0.5236, 1, 0), rim((i + 1) * 0.5236, 1, 0), mix3(T.top, T.low, 0.6));
      for (let i = 0; i < 4; i++) {
        const a = i * 1.5708 - t * 1.3;
        f.tri([fx, fy, fz + 0.03], rim(a, 0.95, 0.03), rim(a + 0.75, 0.95, 0.03), mix3(P.black, T.amb, 0.25));
      }

      /* ---- light that moves ---- */
      const bulbs = PENDANTS.map((q) => {
        const a = wind * (0.2 * Math.sin(t * 1.5 + q.k) + 0.05 * Math.sin(t * 0.37 + q.k));
        const b = wind * 0.1 * Math.sin(t * 1.23 + q.k * 2);
        const len = ROOM.top - q.y;
        return {
          top: [q.x, ROOM.top, q.z],
          p: [q.x + Math.sin(a) * len, q.y + (1 - Math.cos(a)) * len, q.z + b * len],
          a,
        };
      });
      const dip = tubeDip(t, wind);
      const beamOn = car && T.lamps > 0;
      f.addLight((x, y, z, nx, ny, nz) => {
        if (z < ROOM.back - 0.01) return null;
        let warm = 0;
        for (const { p, a } of bulbs) {
          const dx = p[0] - x;
          if (dx > 4 || dx < -4) continue;
          const dy = p[1] - y;
          const dz = p[2] - z;
          const rr = dx * dx + dy * dy + dz * dz;
          const d = Math.sqrt(rr);
          const facing = (nx * dx + ny * dy + nz * dz) / d;
          // the shade throws a cone straight down its own axis
          const down = (dy * Math.cos(a) - dx * Math.sin(a)) / d;
          if (facing > 0 && down > 0.2) warm += ((down > 0.45 ? 3 : 1.8) * facing) / (1 + 0.07 * rr);
        }
        warm = (Math.round(warm * T.warm * 12) / 12) * 0.95;
        let cool = dip && y > 3.7 ? -dip * tubeLight(x, y, z, ny, [TUBES[0]]) : 0;
        if (beamOn) {
          // headlights come in through the garage door and nowhere else
          const dx = car.x - x;
          const dz = car.z - z;
          const k = (ROOM.back - z) / dz;
          const hx = x + dx * k;
          const hy = y + (0.7 - y) * k;
          if (hx > DOOR.x0 && hx < DOOR.x1 && hy < DOOR.open && nx * dx + ny * (0.7 - y) + nz * dz > -0.2)
            cool += 0.35 * T.lamps;
        }
        return warm || cool ? [warm + cool, warm * 0.76 + cool, warm * 0.44 + cool] : null;
      });

      /* ---- sunbeams and dust ---- */
      const haze = T.day ? 0.06 : 0.03;
      for (let i = 0; i < shaft.length; i++) {
        if (!shaft[i]) continue;
        const x = (i % SHAFT_W) * 2;
        const y = Math.floor(i / SHAFT_W) * 2;
        for (let j = 0; j < 4; j++) {
          const o = ((y + (j >> 1)) * W + x + (j & 1)) * 3;
          if (o < f.frame.length) for (let k = 0; k < 3; k++) f.frame[o + k] += T.col[k] * haze * shaft[i];
        }
      }
      MOTES.forEach(([a, b, c, d], i) => {
        const x = -6 + ((a + t * 0.004 * (0.5 + b)) % 1) * 13;
        const y = 0.2 + ((b + t * 0.006 * (d - 0.35) + 1) % 1) * 3.7;
        const p = [x + 0.12 * Math.sin(t * 0.4 + i), y, -5.8 + c * 8.5];
        if (inBeam(p, T.dir)) f.point(p, [1, 0.95, 0.8], (T.day ? 0.45 : 0.2) + 0.25 * Math.sin(t * 0.9 + i));
        else if (T.lamps > 0 && Math.abs(Math.abs(x) - 4.4) < 1 && y < 3.4) f.point(p, [1, 0.85, 0.55], 0.4 * T.lamps);
      });

      /* ---- things on cords ---- */
      const dim = (c, k = 1) => c.map((v, i) => v * k * (T.amb[i] * 1.5 + 0.45 * T.warm));
      const line = (p, q, c) => {
        const [a, b] = [project(p), project(q)];
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))));
        for (let i = 0; i <= n; i++) f.point(mix3(p, q, i / n), c);
      };
      SLINGS.forEach(([z, len, color, wide], i) => {
        const s = wind * 0.09 * Math.sin(t * 1.1 + i * 1.3);
        const at = (k, side) => [
          ROOM.left + 0.12,
          2.12 - len * k,
          z + side * wide * Math.sin(Math.min(1, k * 1.3) * 2.4) + s * k,
        ];
        for (let k = 0; k < 8; k++) {
          line(at(k / 8, -1), at((k + 1) / 8, -1), dim(P[color], 0.75));
          line(at(k / 8, 1), at((k + 1) / 8, 1), dim(P[color]));
        }
        const end = at(1, 0);
        line(end, [end[0], end[1] - 0.13, end[2]], dim(P.trim, 0.8));
      });
      RINGS.forEach((x, i) => {
        const a = wind * 0.07 * Math.sin(t * 0.95 + i * 0.7);
        const hang = [x + Math.sin(a) * 2.3, 2.05, -2.6];
        line([x, ROOM.top, -2.6], hang, dim(P.yellow));
        for (let k = 0; k < 16; k++) {
          const b = (k / 16) * 6.283;
          f.point([hang[0] + Math.cos(b) * 0.11, hang[1] - 0.11 + Math.sin(b) * 0.11, -2.59], dim(P.wood, 1.25));
        }
      });
      bulbs.forEach(({ top, p, a }) => {
        line(top, p, P.black);
        const tilt = (u, v) => [
          p[0] + u * Math.cos(a) + v * Math.sin(a),
          p[1] + v * Math.cos(a) - u * Math.sin(a),
          p[2],
        ];
        const shade = dim(P.enamel, 1.1);
        f.tri(tilt(-0.27, 0), tilt(0.27, 0), tilt(0.06, 0.2), shade);
        f.tri(tilt(-0.27, 0), tilt(0.06, 0.2), tilt(-0.06, 0.2), shade);
        const lit = mix3(P.lens, [1, 0.78, 0.42], 0.25);
        f.tri(tilt(-0.17, 0), tilt(0.17, 0), tilt(0, -0.09), lit);
        f.halo(tilt(0, -0.06), 13, [1, 0.62, 0.26], 0.32 * T.warm);
      });
      if (dip) {
        const q = TUBES[0];
        for (let x = -0.64; x < 0.65; x += 0.02) f.point([q.x + x, q.y, q.z + 0.06], P.steel, dip);
      }

      // gym clock
      const hour = Math.floor(T.h) % 12 || 12;
      const minute = Math.floor((T.h % 1) * 60 + 1e-6);
      const text = `${hour < 10 ? " " : ""}${hour}${String(minute).padStart(2, "0")}`;
      const q = project([CLOCK.x, CLOCK.y, CLOCK.z]);
      const [cx, cy] = [Math.round(q[0]) - 9, Math.round(q[1]) - 2];
      const led = [1, 0.2, 0.12];
      [...text].forEach((c, i) => {
        if (c === " ") return;
        [...DIGITS[c]].forEach((on, k) => {
          if (on === "1") f.pixel(cx + i * 4 + (i > 1 ? 3 : 0) + (k % 3), cy + Math.floor(k / 3), led);
        });
      });
      if (!wind || t % 2 < 1) for (const y of [1, 3]) f.pixel(cx + 8, cy + y, led);
      if (wind > 0) drawCat(f, T, t);
    };

    return {
      materials,
      build,
      timeOfDay,
      animate,
      lamps: WORK,
      sunArea: { center: [0.5, 2, 0], radius: 9 },
      leaves: LEAVES,
      lightSteps: 20,
      skyFill: 0.3,
      bounce: 0.03,
      glow: (tag, T) => {
        if (tag === "tube") return [0.9, 1, 1, 1];
        if (tag === "stairs") return [0.45, 0.24, 0.1, 0.2 * T.night];
        return [1, 0.78, 0.4, T.h > 23.5 || T.h < 5 ? 0 : 0.9 * T.night];
      },
      extraLight: (p, n, T, out) => {
        if (p[2] < ROOM.back - 0.03) {
          // a porch light over the garage door comes on after dark
          const porch = T.lamps / (1 + 0.05 * ((p[0] - 5.5) ** 2 + (p[2] - ROOM.back) ** 2));
          for (let i = 0; i < 3; i++) out[i] += T.outside[i] - T.amb[i] + [0.8, 0.62, 0.36][i] * porch;
          return;
        }
        // soft daylight from the sky side of each opening
        let g = 0;
        for (const [x, y, z, k] of OPENINGS) {
          const d = [x - p[0], y - p[1], z - p[2]];
          const rr = dot(d, d);
          g += (k * Math.max(0, dot(n, d) / Math.sqrt(rr) + 0.1)) / (1 + 0.2 * rr);
        }
        // lamplight coming back up off the mats, so the foot of the board isn't gloomy
        const low = p[2] > -0.2 && p[1] > 0.28 && Math.abs(p[0]) < 3 ? 0.3 * T.work * clamp(1 - p[1] / 2.4) : 0;
        out[0] += low;
        out[1] += low * 0.9;
        out[2] += low * 0.76;
        const tube = tubeLight(p[0], p[1], p[2], n[1]);
        for (let i = 0; i < 3; i++) out[i] += T.outside[i] * g + tube;
      },
    };
  });

/* -------------------------- LIVING BEACHSIDE ------------------------- */
/* A gym hall on the seafront. The sun rises over the promenade on the right
   and sets into the sea on the left, throwing the shadows of the window
   frames across the polished floor. After dark the spotlights take over, and
   the promenade, a lighthouse and passing ships light up outside. */
const BEACHSIDE_VIEW = {
  width: 312,
  height: 170,
  camera: { y: 1.6, z: 9.32, f: 373.4, horizon: 94.1 },
  board: { w: 4.88, len: 3.27, y: 0.3, lean: (28 * Math.PI) / 180 },
};
const createBeachside = () =>
  createScene(BEACHSIDE_VIEW, (kit) => {
    const { W, H, CAM, BOARD, onBoard, project, part, quad, box, beam, boardFace } = kit;
    const HZ = CAM.horizon;
    const P = hexColors({
      floorA: "#b4b3b0",
      floorB: "#a5a4a2",
      floorC: "#c2c1bd",
      joint: "#75726f",
      frame: "#75818c",
      frameDark: "#5d666f",
      steel: "#56636f",
      steelBlue: "#7d91a5",
      bolt: "#2a313a",
      concrete: "#8a8175",
      concreteB: "#7a7268",
      stain: "#645d55",
      ceiling: "#4b4a4a",
      seam: "#1c2022",
      edge: "#2a2f32",
      mat: "#a9b1ba",
      matTop: "#c3cad1",
      wood: "#b98a58",
      woodB: "#a67848",
      black: "#2b2d33",
      red: "#c2463c",
      blue: "#3f7fb5",
      lens: "#fff0cc",
    });
    /* ---- the board: dark sheets, no two quite the same grey ---- */
    const ROWS = [0.22, 0.96, 1.73, 2.5]; // seams up the board
    const TONES = [
      [0.84, 0.96, 0.9, 0.84],
      [0.78, 0.84, 0.92, 0.76],
      [0.8, 1.04, 1.1, 0.86],
      [0.84, 1.28, 1.34, 0.96],
      [0.74, 1.12, 1.18, 1.04],
    ];
    const CHARCOAL = hexColor("#3c4450");
    const FLOOR = new Set(); // pixels of polished floor, noted as they are drawn
    const materials = {
      floor: (x, y, z) => {
        const q = project([x, y, z]);
        FLOOR.add(Math.floor(q[1]) * W + Math.floor(q[0]));
        const u = x / 1.62 + 0.5;
        const v = z / 2.1 + 0.32;
        if (Math.abs(u - Math.round(u)) < 0.013 || Math.abs(v - Math.round(v)) < 0.014) return P.joint;
        const n = noise(x * 0.8 + 7, z * 1.5) + 0.07 * hash(Math.round(u), Math.round(v));
        return n > 0.64 ? P.floorC : n > 0.42 ? P.floorA : P.floorB;
      },
      frame: () => P.frame,
      frameDark: () => P.frameDark,
      steel: () => P.steel,
      steelBlue: () => P.steelBlue,
      bolt: () => P.bolt,
      ceiling: () => P.ceiling,
      concrete: (x, y) => {
        if (Math.abs(((x + 30.6) % 2.44) - 1.22) < 0.02) return P.stain;
        const n = noise(x * 5, y * 0.7) * 0.6 + noise(x * 1.3 + 3, y * 3) * 0.4;
        return n > 0.66 ? P.stain : n > 0.45 ? P.concreteB : P.concrete;
      },
      panel: (x, y) => {
        const v = y < BOARD.y ? y - BOARD.y : (y - BOARD.y) / Math.cos(BOARD.lean);
        if (v < 0) return v > -0.024 || Math.abs(x % 1.22) < 0.012 ? P.seam : CHARCOAL.map((c) => c * 0.82);
        const row = ROWS.filter((r) => r < v).length;
        const col = clamp(Math.floor(x / 1.22) + 2, 0, 3);
        if (ROWS.some((r) => Math.abs(v - r) < 0.011)) return P.seam;
        if (Math.abs(x) < 0.013 || Math.abs(Math.abs(x) - 1.22) < 0.012) return P.seam;
        // the odd offcut let into the top corner, as in the original
        if (row === 4 && Math.abs(x - 1.78) < 0.011) return P.seam;
        const tone = row === 4 && col === 3 && x < 1.78 ? TONES[3][3] * 1.12 : TONES[row][col];
        const worn = noise(x * 1.6 + row * 5, v * 2.4 + col * 7) > 0.66 ? 1.06 : 1;
        return CHARCOAL.map((c) => c * tone * worn);
      },
      edge: () => P.edge,
      mat: (x, y) => (Math.abs((y % 0.3) - 0.15) < 0.015 ? P.joint : P.mat),
      matTop: () => P.matTop,
      wood: (x) => (noise(x * 3, 2) > 0.5 ? P.wood : P.woodB),
      black: () => P.black,
      red: () => P.red,
      blue: () => P.blue,
      lens: () => P.lens,
    };

    /* ---- lamps: two ceiling spots, and the last sun of the day ----
       The spots stay on low by day, so holds always have a shape. The board
       faces away from the sea, so the evening sun reaches it through the side
       windows, off screen on the left. */
    const LAMPS = [-1, 1].map((s) => ({
      p: [s * 2.3, 3.7, 6.2],
      aim: [s * 1.25, 1.75, 0.8],
      color: [1, 0.92, 0.79],
      power: 1.4,
      falloff: 0.02,
      inner: 0.1,
      outer: 1.15,
      on: (T) => Math.max(0.42 * T.daytime, T.lamps),
    }));
    const EVENING = {
      p: [-8, 2.7, 5.2],
      aim: [0, 1.6, 0.8],
      color: [1, 0.52, 0.27],
      power: 1.05,
      falloff: 0.0001,
      on: (T) => T.golden,
    };

    const WIN = { z: -4.4, top: 4.39, step: 0.93 };
    const FLOOR_CORNERS = [
      [-14, 0, 5],
      [14, 0, 5],
      [14, 0, WIN.z],
      [-14, 0, WIN.z],
    ];
    const build = () => {
      const h = BOARD.w / 2;
      part();
      quad(...FLOOR_CORNERS, "floor");
      // window wall, all the way behind the board so the sun finds every pane
      for (let i = -14; i <= 14; i++) {
        const x = (i + 0.24) * WIN.step + (i < 0 ? 0.18 : 0);
        box(x - 0.04, x + 0.04, 0, WIN.top, WIN.z - 0.08, WIN.z + 0.05, "frame");
      }
      box(-14, 14, 2.23, 2.5, WIN.z - 0.1, WIN.z + 0.12, "frameDark");
      box(-14, 14, 2.5, 2.54, WIN.z - 0.1, WIN.z + 0.16, "frame");
      box(-14, 14, 0, 0.08, WIN.z - 0.08, WIN.z + 0.06, "frameDark");
      box(-14, 14, WIN.top - 0.05, WIN.top + 0.03, WIN.z - 0.08, WIN.z + 0.1, "frame");
      box(-14, 14, WIN.top, 4.94, WIN.z - 0.1, WIN.z, "concrete");
      box(-14, 14, 4.94, 5.3, WIN.z - 0.1, WIN.z + 0.2, "steel");
      part();
      quad([-14, 5.3, WIN.z], [14, 5.3, WIN.z], [14, 5.3, 8], [-14, 5.3, 8], "ceiling");
      // steel columns and braces carrying the board
      for (const s of [-1, 1]) {
        box(s * 1.72 - 0.1, s * 1.72 + 0.1, 0, 5.3, -1.1, -1, "steelBlue");
        box(s * 1.72 - 0.03, s * 1.72 + 0.03, 0, 5.3, -1, -0.98, "bolt");
        box(s * 2.12 - 0.05, s * 2.12 + 0.05, 0, 5.3, -2.1, -2, "concrete");
        beam([s * 1.72, 3.55, -0.9], [s * 2.25, 4.35, -0.9], 0.04, "steel");
      }
      box(4.85, 9, 2.36, 2.42, -3.3, -2.9, "steelBlue");
      box(4.85, 9, 2.42, 2.7, -3.12, -3.08, "steel");
      box(4.85, 9, 2.7, 2.76, -3.3, -2.9, "steelBlue");
      for (const y of [2.48, 2.62]) box(4.9, 4.94, y, y + 0.04, -3.08, -3.06, "frame");
      // climbing wall
      box(-h, h, 0, BOARD.y, -0.06, 0, "panel", { board: true });
      boardFace("panel");
      for (const s of [-1, 1]) {
        part();
        quad(
          onBoard(s * h, 0),
          onBoard(s * h, BOARD.len),
          onBoard(s * h, BOARD.len, -0.12),
          onBoard(s * h, 0, -0.12),
          "edge"
        );
        beam([s * 2.2, 0, -1.6], onBoard(s * 2.2, 2.6, -0.14), 0.04, "steel");
      }
      part();
      quad(
        onBoard(-h, BOARD.len),
        onBoard(h, BOARD.len),
        onBoard(h, BOARD.len, -0.12),
        onBoard(-h, BOARD.len, -0.12),
        "edge"
      );
      // side window bars: never seen, only their shadows in the evening
      for (let z = 2.7; z < 4.6; z += 0.36) box(-5.52, -5.48, 0, 4.4, z, z + 0.045, "frame");
      box(-5.52, -5.48, 2.3, 2.38, 2.6, 4.6, "frame");
      // folded mats, bench, and what climbers leave lying about
      for (const [x, y, z] of [
        [-4.02, 0, -1.7],
        [-4.38, 0.3, -1.8],
      ]) {
        box(-6.4, x, y, y + 0.3, z - 1, z, "mat");
        part();
        quad([-6.4, y + 0.302, z], [x, y + 0.302, z], [x, y + 0.302, z - 1], [-6.4, y + 0.302, z - 1], "matTop");
      }
      box(3.15, 4.5, 0.38, 0.44, -0.8, -0.45, "wood");
      for (const x of [3.3, 4.3]) box(x, x + 0.05, 0, 0.38, -0.75, -0.5, "black");
      box(3.24, 3.42, 0.44, 0.62, -0.75, -0.57, "red");
      box(3.74, 3.8, 0.44, 0.65, -0.7, -0.64, "blue");
      // track lights over the board
      for (const u of [-0.95, 0, 0.95]) {
        box(u - 0.015, u + 0.015, 3.62, 4.2, 0.6, 0.63, "bolt");
        box(u - 0.07, u + 0.07, 3.46, 3.64, 0.55, 0.7, "black");
        box(u - 0.05, u + 0.05, 3.43, 3.5, 0.7, 0.72, "lens", { glow: "lens" });
      }
    };

    const BOLTS = [];
    for (let v = 0.1; v < BOARD.len - 0.04; v += 0.122) {
      if (ROWS.some((r) => Math.abs(r - v) < 0.03)) continue;
      for (let i = -20; i < 20; i++) BOLTS.push([(i + 0.5) * 0.122, v]);
    }

    /* ---- time of day: hour, sky top, sky middle, sky low, light outside, light inside ---- */
    const DAY = [
      [0, "#070c26", "#0f1a40", "#1f2f5c", [0.15, 0.19, 0.34], [0.2, 0.23, 0.36]],
      [4.6, "#0a1130", "#1a2650", "#35436f", [0.17, 0.21, 0.36], [0.21, 0.24, 0.37]],
      [5.6, "#2f3d7a", "#8a6a98", "#f0957a", [0.42, 0.38, 0.5], [0.36, 0.35, 0.46]],
      [6.4, "#5a86c8", "#f0c3a0", "#ffcf72", [0.85, 0.7, 0.6], [0.52, 0.47, 0.48]],
      [7.8, "#5ea3e0", "#aed4ee", "#ffeec0", [0.98, 0.92, 0.82], [0.6, 0.6, 0.6]],
      [9.5, "#4f9fe2", "#8fc8ee", "#d8eef6", [1, 1, 1], [0.64, 0.66, 0.69]],
      [15, "#4f9fe2", "#8fc8ee", "#d8eef6", [1, 1, 1], [0.64, 0.66, 0.69]],
      [16.6, "#5b98d6", "#b8cfdc", "#ffe0a0", [1, 0.9, 0.74], [0.58, 0.55, 0.53]],
      [17.7, "#4c5fae", "#f08a68", "#ffc054", [0.86, 0.6, 0.48], [0.46, 0.37, 0.4]],
      [18.3, "#363a82", "#d45870", "#ff8a3c", [0.58, 0.4, 0.44], [0.36, 0.29, 0.38]],
      [19.1, "#161c4e", "#4a3a78", "#b0587a", [0.28, 0.26, 0.42], [0.25, 0.24, 0.37]],
      [20.2, "#090f2c", "#131f48", "#28386a", [0.16, 0.2, 0.35], [0.2, 0.23, 0.36]],
      [24, "#070c26", "#0f1a40", "#1f2f5c", [0.15, 0.19, 0.34], [0.2, 0.23, 0.36]],
    ].map(([h, top, mid, low, out, amb]) => [h, hexColor(top), hexColor(mid), hexColor(low), out, amb]);

    const timeOfDay = (h) => {
      // Low sun skims the floor so flatly that it would shadow itself in specks.
      // By now it is drawn, so sinking it only takes it out of the shadow maps.
      for (const p of FLOOR_CORNERS) p[1] = -0.3;
      const [top, mid, low, out, amb] = atHour(DAY, h);
      const T = { ...daylight(h), top, mid, low, out, amb };
      const c = Math.cos(Math.PI * T.m);
      const s = Math.sin(Math.PI * T.m);
      // Where the sun or moon stands in the windows. The moon keeps to the sea.
      // Both start and end below the horizon, so neither pops in or out.
      const sunk = 7 - 8 * clamp(s / 0.045);
      T.orb = T.day
        ? [W / 2 + c * (c > 0 ? 143 : 128), HZ + sunk - s * 150]
        : [34 - T.m * 14, HZ + sunk - 5 * clamp(s * 6) - s * 46];
      // Its light comes in from right there, so the window bars' shadows fan out
      // from under it. Low sun is lifted a little, or they would never end.
      const aside = (T.orb[0] - W / 2) / CAM.f;
      T.dir = normalize([aside, T.day ? 0.21 + s * 1.15 : 0.4 + s * 0.4, -1]);
      T.dusk = T.day ? 1 - smoothstep(0.12, 0.6, s) : 0;
      if (T.day) {
        // Kept strong right up to the horizon, to flood the room.
        const strength = (1 + T.dusk * 1.5) * clamp(Math.min(T.m, 1 - T.m) / 0.02);
        T.col = mix3([0.78, 0.74, 0.65], [1, 0.52, 0.22], T.dusk).map((v) => v * strength);
      } else T.col = T.col.map((v) => v * 1.6);
      T.golden = smoothstep(15.6, 17.2, h) * (1 - smoothstep(17.9, 18.4, h));
      T.daytime = 1 - T.night;
      return T;
    };

    /* ---- outside, painted flat: it is too far off for depth to matter ---- */
    const EYE = 4.6; // metres from the beach up to the camera
    const K = CAM.f * EYE;
    const VX = 364; // the promenade runs off to a point past the right edge
    /* A spot on the shore road: `m` is which strip, `d` how far off. */
    const onShore = (m, d) => [VX - K / d / m, HZ + K / d];
    const metres = (m, d) => (m * CAM.f) / d;
    const S = hexColors({
      deep: "#2a7590",
      sea: "#4495ab",
      light: "#7dbcc6",
      shallow: "#8fd0c4",
      foam: "#f4f8f4",
      sand: "#e2c48f",
      sandB: "#d3b27c",
      wet: "#b7966a",
      path: "#c9a392",
      pathB: "#bb9382",
      plaza: "#d2c4ae",
      hedge: "#5e8a3c",
      hedgeB: "#46702f",
      rail: "#efe7d8",
      railB: "#8d8073",
      land: "#6f8f6c",
      landB: "#4f7558",
      house: "#e6d9c4",
      stone: "#8b8f8f",
      wall: "#767b84",
      awningA: "#d8574a",
      awningB: "#f3ead9",
      trunk: "#7b6148",
      frond: "#4d8a3f",
      frondB: "#2f6334",
      gold: "#f0b548",
      white: "#ffffff",
      hull: "#33475c",
      rust: "#a5473c",
      skin: "#d39a72",
      dark: "#2c2f3a",
      whale: "#2f4658",
    });
    const WARM = [1, 0.74, 0.4];
    const POSTS = [70, 85, 107].map((d) => ({ base: onShore(0.247, d), tall: metres(6.6, d) }));
    const LIGHTHOUSE = { x: 277, y: 84 };

    /* Land that never moves: own color, and how much lamplight falls on it. */
    const landAt = (x, y) => {
      const dy = y + 0.5 - HZ;
      const right = x > W / 2;
      if (!right) return null;
      // headland and breakwater on the horizon
      const hill = x < 283 ? 0 : 2 + 5 * noise(x * 0.16, 4) * smoothstep(282, 296, x);
      if (dy < 0) {
        if (y > HZ - hill) {
          if (x % 7 < 2 && hill > 3 && y > HZ - 3) return [S.house, x % 7 < 1 && hash(x) > 0.3 ? "window" : 0];
          return [noise(x * 0.7, y * 0.7) > 0.5 ? S.land : S.landB, 0];
        }
        if (y > HZ - 2 && x > 264 && x < 284) return [S.stone, 0];
        return null;
      }
      const m = dy / (VX - x);
      if (dy < 1.6 && x > 262) return [S.stone.map((v) => v * 0.8), 0];
      if (dy < 4 && x > 297 - dy * 3) return [S.sand, 0];
      if (m < 0.215) return null;
      // café on the corner of the plaza
      if (x > 299 && y > 121) {
        if (y < 123) return [S.stone, 0];
        if (y < 127) return [Math.floor(x / 2) % 2 ? S.awningA : S.awningB, 0.5];
        if (y > 128 && y < 134 && x > 301 && x !== 306) return [S.dark, "window"];
        return [S.wall, 0.4];
      }
      const pool = POSTS.reduce(
        (sum, p) => sum + Math.max(0, 1 - Math.hypot((x - p.base[0]) / 13, (y - p.base[1]) / 5)),
        0
      );
      const lamp = Math.ceil(clamp(pool) * 4) / 4;
      if (m < 0.247) return [noise(x * 0.5, y * 1.3) > 0.55 ? S.sandB : S.sand, lamp * 0.7];
      if (m < 0.305) return [(Math.floor((K / dy) * 0.25) + (m > 0.276 ? 1 : 0)) % 2 ? S.path : S.pathB, lamp];
      if (m < 0.345) {
        const gap = Math.floor((K / dy) * 0.12) % 4 === 0;
        return gap ? [S.plaza, lamp * 0.7] : [noise(x * 0.9, y * 0.9) > 0.5 ? S.hedge : S.hedgeB, lamp * 0.6];
      }
      return [S.plaza, lamp * 0.4];
    };

    /* The polish on the floor: which pixels each floor pixel mirrors. Rows are
       averaged in threes, so the image is soft, as it is on worn concrete. */
    const mirror = [];
    const lookAtFloor = () => {
      const back = HZ + (CAM.y * CAM.f) / (CAM.z - WIN.z);
      const front = HZ + (CAM.y * CAM.f) / CAM.z;
      const wideAt = (BOARD.w / 2) * (CAM.f / CAM.z);
      for (const o of FLOOR) {
        const x = o % W;
        const y = Math.floor(o / W);
        const board = Math.abs(x + 0.5 - W / 2) < wideAt && y > front;
        // The windows' image is squeezed, so the horizon and the sun fit in it.
        const row = board ? 2 * front - y - 1 : back - (y - back) * 2.1;
        mirror.push({
          o: o * 3,
          from: [-1, 0, 1].map((k) => (Math.floor(clamp(row + k * (board ? 1 : 3), 0, H - 1)) * W + x) * 3),
          a: board ? 0.35 : 0.4 - 0.16 * ((y - back) / (H - back)),
        });
      }
    };

    let view = null; // the pixels seen through the glass, found on the first frame
    const lookOutside = (f) => {
      lookAtFloor();
      view = [];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (!f.isSky(y * W + x)) continue;
          const dy = y + 0.5 - HZ;
          const land = landAt(x, y);
          view.push({
            x,
            y,
            dy,
            o: y * W + x,
            land,
            sky: dy < 0 && !land,
            far: Math.log(Math.max(0.5, dy)) * 5,
            c: [0, 0, 0],
          });
        }
      }
    };

    /* ---- sky: clouds are slow, so it is worked out four times a second ---- */
    const cloud = (x, y) =>
      noise(x * 0.045, y * 0.075) * 0.62 + noise(x * 0.13, y * 0.2 + 9) * 0.28 + noise(x * 0.33, y * 0.4) * 0.1;
    let skyKey = "";
    const paintSky = (T, t, wind) => {
      const key = T.h + "/" + Math.floor(t * 4);
      if (key === skyKey) return;
      skyKey = key;
      const [ox, oy] = T.orb;
      const drift = t * (0.5 + wind) * 0.6;
      const white = mix3(mix3(T.low, [1, 1, 1], 0.6 * T.daytime), T.mid, T.night * 0.6);
      const shade = mix3(T.mid, T.low, 0.45).map((v) => v * (0.92 - 0.1 * T.night));
      for (const q of view) {
        if (!q.sky) continue;
        const { x, y } = q;
        const k = Math.round(clamp((y - 12) / (HZ - 14)) * 14) / 14;
        let c = k < 0.55 ? mix3(T.top, T.mid, k / 0.55) : mix3(T.mid, T.low, (k - 0.55) / 0.45);
        const r = Math.hypot(x + 0.5 - ox, y + 0.5 - oy);
        const sun = mix3([1, 0.72, 0.3], [1, 0.95, 0.75], smoothstep(4, 60, HZ - oy));
        if (T.day) {
          if (r < 34) c = mix3(c, sun, r < 11 ? 0.55 : r < 20 ? 0.32 : 0.16);
          if (r < 6.6) c = mix3(sun, [1, 1, 0.9], r < 5 ? 0.75 : 0.35);
        } else {
          if (hash(x, y) > 0.984 && y < HZ - 6)
            c = mix3(c, [1, 1, 1], T.night * (0.4 + 0.35 * Math.sin(t * 1.7 + x * 7 + y)));
          if (r < 15) c = mix3(c, [0.6, 0.7, 0.95], (r < 9 ? 0.22 : 0.1) * T.night);
          if (r < 5.2)
            c =
              hash(Math.floor((x - ox) / 2), Math.floor((y - oy) / 2)) > 0.75 ? [0.8, 0.82, 0.84] : [0.96, 0.96, 0.88];
        }
        const n = cloud(x + drift, y);
        const cover = 0.565 + 0.05 * smoothstep(0.6, 1, k) + (r < 18 ? 0.05 : 0);
        if (n > cover) {
          const top = cloud(x + drift + (ox < x ? -2 : 2), y - 3) < cover - 0.01;
          c = mix3(
            c,
            top ? white : n > cover + 0.09 ? shade : mix3(white, shade, 0.4),
            (0.92 - 0.5 * T.night) * (r < 7 ? 0.45 : 1)
          );
        }
        q.c = c;
      }
    };

    /* ---- sea, ten times a second ---- */
    const BREAKERS = 3;
    const SHORE = 127;
    const columns = Array.from({ length: W }, (_, x) => ({
      swell: noise(x * 0.09, 3) * 3 - 1.5,
      crest: Array.from({ length: BREAKERS }, (_, i) => noise(x * 0.16 + i * 9, i) * 2),
      edge: noise(x * 0.09, 8) * 4,
    }));
    let seaKey = "";
    const paintSea = (T, t) => {
      const key = T.h + "/" + Math.floor(t * 10);
      if (key === seaKey) return;
      seaKey = key;
      // Low sun turns the troughs the color of the high sky and the crests gold.
      const dim = 0.55 + 0.45 * T.daytime;
      const tint = (c, sky, k) => c.map((v, i) => lerp(v * T.out[i], sky[i] * dim, k + (0.68 - k) * T.dusk));
      const deep = tint(S.deep, mix3(T.top, T.mid, 0.25), 0.14);
      const sea = tint(S.sea, mix3(T.top, T.mid, 0.75), 0.2);
      const light = tint(S.light, mix3(T.mid, T.low, 0.6), 0.4);
      const shallow = tint(S.shallow, mix3(T.mid, T.low, 0.3), 0.18);
      const foam = S.foam.map((v, i) => v * Math.min(1, T.out[i] * 1.15 + 0.06));
      const [wet, sandA, sandB] = [S.wet, S.sand, S.sandB].map((c) => c.map((v, i) => v * T.out[i]));
      const glitter = T.day ? mix3([1, 0.75, 0.35], [1, 1, 0.92], smoothstep(0.1, 0.5, T.dir[1])) : [0.82, 0.88, 1];
      // the water's edge breathes in and out; crests start far off and grow
      const edge = SHORE + 1.6 * Math.sin(t * 0.55);
      const crests = Array.from({ length: BREAKERS }, (_, i) => {
        const p = (t / 13 + i / BREAKERS) % 1;
        return { row: K / lerp(92, 52, p), thick: Math.round(3.2 * smoothstep(0.12, 0.6, p)), i, p };
      });
      const shine = clamp((HZ + 6 - T.orb[1]) / 7) * (T.day ? 0.85 : 0.75);
      const beat = Math.floor(t * 4);
      const shift = t * 0.55;
      for (const q of view) {
        const { x, y, dy, land } = q;
        if (q.sky || land) continue;
        const left = x < W / 2;
        const n = noise(x * (0.17 - dy * 0.0028) + Math.floor(q.far) * 3.7, q.far - shift);
        let c = n > 0.66 ? light : n > 0.4 ? sea : deep;
        if (dy < 1) c = mix3(sea, T.low, 0.45);
        if (left && dy > 21 && n > 0.3) c = n > 0.6 ? mix3(light, shallow, 0.6) : shallow;
        // sparkle under the sun or moon, wider the nearer it gets
        const wide = 3 + dy * 0.32;
        const off = Math.abs(x + 0.5 - T.orb[0]) / wide;
        const spark = hash(x >> 1, y, beat + (y & 3));
        if (off < 1.6 && spark > 0.35 + off * 0.42) c = mix3(c, glitter, shine);
        else if (T.day && spark > 0.985) c = mix3(c, [1, 1, 1], 0.6);
        if (left) {
          const col = columns[x];
          for (const w of crests) {
            const e = Math.floor(dy - w.row - col.swell - col.crest[w.i]);
            if (w.thick && e >= 0 && e < w.thick) c = foam;
            else if (w.thick && e === w.thick) c = deep;
            else if (e < 0 && e > -1 - w.thick * 1.6 && noise(x * 0.3 + w.i * 5, dy * 1.3 - w.row) > 0.63)
              c = mix3(c, foam, 0.7);
          }
          const e = Math.floor(y - edge - col.edge);
          if (e === 0) c = foam;
          else if (e > 0) c = y < SHORE + 4 ? wet : noise(x * 0.4, y) > 0.6 ? sandB : sandA;
        } else {
          const m = dy / (VX - x) + 0.004 * Math.sin(t * 0.7 + x * 0.12);
          const roll = (t / 7) % 1;
          if (m > 0.211 || (dy > 7 && Math.abs(m - 0.17 - 0.04 * roll) < 0.0035)) c = foam;
          else if (m > 0.18) c = shallow;
        }
        q.c = c;
      }
    };

    let landKey = null;
    const paintLand = (T) => {
      if (landKey === T.h) return;
      landKey = T.h;
      for (const q of view) {
        if (!q.land) continue;
        const [c, lamp] = q.land;
        if (lamp === "window")
          q.c = mix3(
            c.map((v, i) => v * T.out[i]),
            [1, 0.8, 0.45],
            T.lamps * 0.95
          );
        else q.c = c.map((v, i) => v * Math.min(1.1, T.out[i] + WARM[i] * lamp * T.lamps * 0.95));
        // far things take on the sky's color
        if (q.dy < 1.6) q.c = mix3(q.c, T.low, 0.3);
      }
    };

    const PALMS = [
      { x: 302, y: 119, tall: 73, size: 17, lean: -7, id: 0 },
      { x: 258, y: 129, tall: 47, size: 14, lean: 2, id: 1 },
    ];
    /* Going up, level and coming down, nose to the left. */
    const DOLPHIN = [
      ["##......", ".###....", ".-####..", "..-####.", "....-###", "......##"],
      ["...#.....", ".######..", "#########", ".----..##"],
      ["....###..", "..#####.#", ".####-.##", "###-.....", "#........"],
    ];
    const WALKERS = Array.from({ length: 9 }, (_, i) => ({
      m: 0.257 + 0.04 * hash(i, 5),
      way: i % 2 ? 1 : -1,
      speed: i % 4 === 3 ? 3.1 : 0.9 + 0.5 * hash(i, 2),
      from: hash(i, 7),
      shirt: ["#d8483f", "#3f78c0", "#f0c04a", "#f2f0e8", "#4a9b6a", "#8a5bb0"].map(hexColor)[i % 6],
      late: i < 3,
    }));

    const animate = (f, T, t, wind) => {
      if (!view) lookOutside(f);
      const shade = (c) => c.map((v, i) => v * T.out[i]);
      const put = (x, y, c, a = 1) => {
        const X = Math.floor(x);
        const Y = Math.floor(y);
        if (X >= 0 && Y >= 0 && X < W && Y < H && f.isClear(Y * W + X)) f.pixel(X, Y, c, a);
      };
      const block = (x, y, w, h, c, a) => {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, a);
      };
      /* Someone on foot, `h` pixels tall, standing at (x, y). */
      const person = (x, y, h, shirt, step) => {
        const w = h > 11 ? 3 : h > 6 ? 2 : 1;
        const leg = Math.round(h * 0.42);
        const top = Math.round(y - h);
        const X = Math.round(x);
        const swing = Math.sin(step) > 0 ? 1 : 0;
        for (let j = 0; j < leg; j++) {
          put(X + (swing && j < leg / 2 ? -1 : 0), y - 1 - j, shade(S.dark));
          if (w > 1) put(X + w - 1 + (swing && j < leg / 2 ? 1 : 0), y - 1 - j, shade(S.dark));
        }
        block(X, top + Math.max(1, w - 1), w, Math.round(y) - leg - top - Math.max(1, w - 1), shade(shirt));
        block(X + (w > 2 ? 1 : 0), top, Math.max(1, w - 1), Math.max(1, w - 1), shade(S.skin));
      };
      const boat = (x, y, size, sail, way) => {
        const sway = Math.round(Math.sin(t * 0.9 + size));
        for (let j = 0; j < size; j++) {
          const w = Math.round((size - j) * 0.55);
          for (let i = 0; i < w; i++) put(x + way * (i + 1) + (j > size / 2 ? sway * wind : 0), y - 2 - j, sail, 1);
          if (j < size * 0.7)
            for (let i = 0; i < w * 0.6; i++)
              put(
                x - way * (i + 1),
                y - 2 - j,
                sail.map((v) => v * 0.82)
              );
          put(x, y - 2 - j, shade(S.dark));
        }
        for (let i = -Math.round(size * 0.5); i <= size * 0.6; i++) put(x + way * i, y - 1, shade(S.hull));
        for (let i = 0; i < size; i += 2) put(x + Math.round(Math.sin(t * 2 + i)), y + i / 2, sail, 0.3);
        if (T.lamps > 0) put(x, y - 3 - size, WARM, T.lamps);
      };

      paintSky(T, t, wind);
      paintSea(T, t);
      paintLand(T);
      for (const q of view) if (f.isClear(q.o)) f.frame.set(q.c, q.o * 3);

      /* ---- the far sea ---- */
      const row = Math.floor(HZ);
      // a cargo ship along the horizon, lit up after dark
      const shipX = 90 - ((t * 0.9 + 40) % 170);
      block(shipX, row - 2, 24, 2, shade(S.hull));
      block(shipX + 1, row - 1, 22, 1, shade(S.rust));
      for (let i = 0; i < 4; i++)
        block(shipX + 7 + i * 4, row - 4 - (i % 2), 3, 2 + (i % 2), shade([S.awningA, S.sea, S.rail, S.hedge][i]));
      block(shipX + 2, row - 7, 4, 5, shade(S.white));
      if (T.lamps > 0) {
        for (const [i, j] of [
          [3, 6],
          [5, 4],
          [12, 6],
          [22, 4],
        ]) {
          put(shipX + i, row - j, WARM, T.lamps);
          put(shipX + i, row + 2 + (Math.floor(t * 2 + i) % 3), WARM, T.lamps * 0.45);
        }
        // fishing boats that stay out all night
        for (const [x, y] of [
          [6, 1],
          [53, 2],
          [270, 3],
        ]) {
          put(x, row + y, [1, 0.95, 0.75], T.lamps);
          for (let i = 1; i < 6; i++)
            if (hash(x, i, Math.floor(t * 3)) > 0.35) put(x, row + y + i, WARM, 0.4 * T.lamps);
        }
        // the headland's lights drawn out over the bay
        for (let x = 285; x < W; x += 6)
          for (let i = 0; i < 7; i++)
            if (hash(x, i, Math.floor(t * 3)) > 0.45) put(x + (i % 2), row + 3 + i, WARM, T.lamps * (0.5 - i * 0.05));
      }
      const sail = shade(S.foam).map((v, i) => Math.min(1, v + T.low[i] * 0.12));
      boat(76 - ((t * 0.75 + 46) % 104), row + 5, 11, sail, -1);
      boat(((t * 0.42 + 60) % 130) - 40, row + 2, 6, mix3(sail, shade(S.awningA), 0.55), 1);
      boat(267, row + 9 + Math.round(Math.sin(t * 0.8) * 0.6 * wind), 7, sail, 1);

      /* ---- lighthouse ---- */
      const L = LIGHTHOUSE;
      for (let j = 0; j < 9; j++) block(L.x - 1, L.y + 1 + j, 3, 1, shade(j % 4 < 2 ? S.white : S.awningA));
      block(L.x - 1, L.y, 3, 1, shade(S.dark));
      put(L.x, L.y - 1, mix3(shade(S.white), [1, 0.95, 0.7], T.lamps));
      put(L.x, L.y - 2, shade(S.awningA));
      if (T.lamps > 0) {
        const a = wind > 0 ? (t * 6.283) / 12 : 0.6;
        const reach = Math.cos(a) * 60;
        for (let i = 2; i < Math.abs(reach); i++) {
          const x = L.x + Math.sign(reach) * i;
          const w = Math.floor(i / 11);
          for (let j = -w; j <= w; j++) put(x, L.y - 1 + j, [1, 0.94, 0.7], T.lamps * Math.max(0.05, 0.34 - i * 0.005));
        }
        f.halo([(L.x + 0.5 - W / 2) / CAM.f, CAM.y + (HZ - L.y + 0.5) / CAM.f, CAM.z - 1], 5, WARM, 0.22 * T.lamps);
      }

      /* ---- rare sights ---- */
      // dolphins, three in a row, every 41 seconds
      const leap = (t + 14) % 41;
      if (leap < 8)
        for (let i = 0; i < 3; i++) {
          const since = leap - i * 0.6;
          const hop = Math.floor(since / 2);
          const a = (since - hop * 2) / 1.3;
          if (since < 0 || a > 1 || hop > 2) continue;
          const x = 34 - hop * 15 - a * 9 + i * 10;
          const y = row + 13 - Math.sin(Math.PI * a) * 9;
          DOLPHIN[a < 0.3 ? 0 : a < 0.7 ? 1 : 2].forEach((line, j) =>
            [...line].forEach((ch, k) => {
              if (ch !== "." && y + j < row + 13) put(x + k, y + j, shade(ch === "#" ? S.whale : S.light));
            })
          );
          if (a < 0.25 || a > 0.75) block(x + (a > 0.5 ? 0 : 3), row + 12, 5, 1, shade(S.foam));
        }
      // a whale: back, blow, then the tail, every 97 seconds
      const dive = (t + 40) % 97;
      if (dive < 11) {
        const [x, y] = [21, row + 9];
        const up = Math.min(1, dive, 11 - dive);
        if (dive < 6.5) {
          for (let i = 0; i < 15; i++) {
            const tall = Math.round(Math.sin((Math.PI * (i + 0.5)) / 15) * 4 * Math.min(up, 6.5 - dive));
            block(x + i, y - tall, 1, tall, shade(i > 2 && i < 12 ? S.whale : S.dark));
          }
          if (dive > 1.5 && dive < 4.5) {
            const tall = Math.min(9, (dive - 1.5) * 12);
            for (let j = 0; j < tall; j++) {
              put(x + 4, y - 4 - j, shade(S.white), 0.8);
              if (j > 4)
                for (const s of [-1, 1]) put(x + 4 + s * (j - 3), y - 4 - j + (j > 7 ? 3 : 0), shade(S.white), 0.8);
            }
          }
        } else {
          const tall = Math.round(clamp((dive - 6.5) * 1.6, 0, 1) * clamp((11 - dive) * 1.2) * 8);
          for (let j = 0; j < tall; j++) block(x + 15, y - j, j < 3 ? 3 : 2, 1, shade(S.whale));
          if (tall > 5)
            for (let i = 1; i < 6; i++)
              for (const s of [-1, 1]) block(x + 16 + s * i, y - tall - Math.floor(i / 2), 1, 2, shade(S.whale));
        }
        for (let i = -2; i < 19; i += 2) put(x + i + (Math.floor(t * 3) % 2), y, shade(S.foam), 0.8);
      }
      if (T.day) {
        // a hot-air balloon drifting along the coast
        const bx = 330 - ((t * 0.8 + 20) % 380);
        const by = 42 + Math.sin(t * 0.21) * 4;
        for (let j = -7; j < 9; j++) {
          const w = j < 1 ? Math.sqrt(56 - j * j) : 7.4 - j * 0.72;
          for (let i = -Math.floor(w); i <= w; i++) {
            const stripe = Math.floor(((i / w) * 0.5 + 0.5) * 4.99);
            const c = shade([S.awningA, S.gold, S.awningB, S.gold, S.awningA][stripe]);
            put(bx + i, by + j, i > w * 0.45 ? c.map((v) => v * 0.8) : c);
          }
        }
        for (const s of [-1, 1]) put(bx + s, by + 10, shade(S.dark));
        block(bx - 1, by + 11, 3, 2, shade(S.trunk));
      } else if (wind > 0 && T.night > 0.9) {
        // some nights there are fireworks far down the coast
        const show = (t + 60) % 170;
        const n = Math.floor(show / 10);
        const a = show - n * 10;
        if (n < 5) {
          const x = 281 + hash(n, 1) * 24;
          const y = 28 + hash(n, 2) * 12;
          const c = [hexColor("#ff8a5c"), hexColor("#ffd76a"), hexColor("#7fd4ff"), hexColor("#e58aff")][n % 4];
          if (a < 1) put(x, lerp(HZ - 4, y, a), WARM, 0.8);
          else if (a < 3.6)
            for (let i = 0; i < 34; i++) {
              const r = (i % 2 ? 12 : 7) * (1 - Math.exp(-(a - 1) * 2.2));
              const g = i * 2.4;
              const fall = (a - 1) * (a - 1) * 1.3;
              put(x + Math.cos(g) * r, y + Math.sin(g) * r + fall, c, 0.95 * (1 - smoothstep(1.8, 3.6, a)));
              put(
                x + Math.cos(g) * r * 0.75,
                y + Math.sin(g) * r * 0.75 + fall * 0.7,
                c,
                0.45 * (1 - smoothstep(1.4, 3, a))
              );
            }
        }
      }

      /* ---- the promenade ---- */
      // railing, one post every two metres
      for (let x = 252; x < W; x++) {
        const y = HZ + 0.247 * (VX - x);
        const tall = metres(1.1, K / (y - HZ));
        put(x, y - tall, shade(S.rail));
        put(x, y - tall / 2, shade(S.railB), 0.7);
        const d = K / (y - HZ);
        if (Math.floor(d / 2.4) !== Math.floor(K / (0.247 * (VX - x - 1)) / 2.4))
          block(x, y - tall, 1, Math.ceil(tall), shade(S.rail));
      }
      for (const w of WALKERS) {
        if (T.night > 0.5 && !w.late) continue;
        const along = (w.from * 90 + t * w.speed * (0.4 + wind)) % 90;
        const d = w.way > 0 ? 58 + along : 148 - along;
        const [x, y] = onShore(w.m, d);
        person(x, y, metres(1.75, d), w.shirt, t * (4 + w.speed) + w.from * 9);
      }
      for (const p of POSTS) {
        const [x, y] = p.base;
        block(x, y - p.tall, 1, p.tall, shade(S.dark));
        block(x - 1, y - p.tall, 3, 1, shade(S.dark));
        block(x - 1, y - p.tall + 1, 3, 2, mix3(shade(S.rail), [1, 0.92, 0.66], T.lamps));
        if (T.lamps > 0)
          for (let j = -5; j <= 5; j++)
            for (let i = -5; i <= 5; i++) {
              const r = Math.hypot(i, j);
              if (r < 5.4) put(x + i, y - p.tall + 1.5 + j, WARM, T.lamps * (r < 3 ? 0.3 : 0.13));
            }
      }
      for (const p of PALMS) {
        const gust = wind * (Math.sin(t * 0.9 + p.id) + 0.5 * Math.sin(t * 2.3 + p.id * 2));
        const at = (k) => [p.x + p.lean * k * k + gust * 1.6 * k * k, p.y - p.tall * k];
        for (let j = 0; j <= p.tall; j++) {
          const [x, y] = at(j / p.tall);
          block(x, y, j < p.tall * 0.3 ? 3 : 2, 1, shade(j % 4 ? S.trunk : S.dark));
        }
        const [cx, cy] = at(1);
        for (let i = 0; i < 11; i++) {
          const a = (i / 10) * 3.9 - 0.38 + 0.05 * gust * Math.sin(i * 2 + t * 1.3);
          const len = p.size * (0.85 + 0.3 * hash(i, p.id));
          for (let s = 0; s < len; s += 0.7) {
            const k = s / len;
            const x = cx + Math.cos(a) * s + gust * k * 1.5;
            const y =
              cy - Math.sin(a) * s * 0.75 + k * k * p.size * 0.72 + Math.sin(t * 3 + i + k * 2) * k * 0.7 * wind;
            const c = shade(i % 3 ? S.frond : S.frondB);
            put(x, y, c);
            const hang = Math.round(3 * Math.sin(Math.PI * Math.min(1, k + 0.15)));
            for (let j = 1; j <= hang; j++) if ((Math.floor(s) + j) % 2) put(x, y + j, shade(S.frondB));
          }
        }
        block(cx - 1, cy + 1, 3, 2, shade(S.trunk));
      }

      /* ---- the beach below the left windows ---- */
      if (T.daytime > 0.5) {
        for (let j = 0; j < 4; j++)
          for (let i = -j * 2; i <= j * 2; i++)
            put(33 + i, 118 + j, shade(Math.floor((i / (j + 1) + 2) * 1.6) % 2 ? S.gold : S.awningA));
        block(33, 122, 1, 14, shade(S.rail));
        // someone walking the dog along the water
        const x = ((t * 2.6 * (0.4 + wind) + 20) % 150) - 30;
        person(x, 136, 14, S.awningB, t * 5);
        const hop = Math.floor(t * 5) % 2;
        block(x + 9, 131 - hop, 5, 2, shade(S.trunk));
        block(x + 13, 129 - hop, 2, 2, shade(S.trunk));
        put(x + 8, 130 - hop - (Math.floor(t * 7) % 2), shade(S.trunk));
        for (const i of [9, 13]) block(x + i, 133 - hop, 1, 2, shade(S.trunk));
      }
      if (T.day)
        for (let i = 0; i < 5; i++) {
          const left = i < 3;
          const far = i % 2;
          const x = left ? 24 + 34 * Math.sin(t * (0.19 + i * 0.031) + i * 2) : 290 + 30 * Math.sin(t * 0.16 + i * 2);
          const y = 40 + i * 9 + 8 * Math.sin(t * 0.27 + i * 1.7);
          const glide = Math.sin(t * 0.5 + i) > 0.2;
          const flap = glide ? 0 : Math.round(Math.sin(t * 7 + i * 2) * 1.4);
          const span = far ? 2 : 4;
          for (let k = -span; k <= span; k++) {
            const w = Math.abs(k);
            const lift = w < 2 ? 0 : flap * (w > 2 ? 1 : 0.5) + (glide && w === 2 ? 1 : 0);
            put(x + k, y - lift, w === span ? shade(S.dark) : k ? shade(S.foam) : shade(S.rail).map((v) => v * 0.9));
          }
        }

      /* ---- the glass, and the room mirrored in the floor ---- */
      for (const q of view) {
        const g = (q.x + q.y * 0.55) % 97;
        if (g > 20 && g < 34 && g !== 29) f.pixel(q.x, q.y, T.low, f.isClear(q.o) ? 0.07 : 0);
      }
      for (const q of mirror) {
        for (let k = 0; k < 3; k++) {
          const seen = (f.frame[q.from[0] + k] + f.frame[q.from[1] + k] * 2 + f.frame[q.from[2] + k]) / 4;
          f.frame[q.o + k] = lerp(f.frame[q.o + k], seen, q.a);
        }
      }
      if (T.lamps > 0) for (const u of [-0.95, 0, 0.95]) f.halo([u, 3.46, 0.72], 8, [1, 0.8, 0.5], 0.25 * T.lamps);
    };

    /* Daylight pouring in low through the glass, strongest on the floor by it. */
    const extraLight = (p, n, T, out) => {
      const near = 1 / (1 + 0.16 * (p[2] - WIN.z) * (p[2] - WIN.z));
      const k = (n[1] > 0.9 ? 0.4 : 0.12) * near * T.daytime;
      for (let i = 0; i < 3; i++) out[i] += T.out[i] * k;
    };

    return {
      materials,
      build,
      timeOfDay,
      animate,
      extraLight,
      lamps: [...LAMPS, EVENING],
      lampSkips: ["lens", "black", "bolt", "ceiling", "panel", "edge"],
      sunArea: { center: [0, 1.4, -1.6], radius: 7 },
      bolts: BOLTS,
      bounce: 0.2,
      lightSteps: 24,
      shades: 126,
      glow: (tag, T) => [1, 0.95, 0.78, Math.max(0.6, T.lamps)],
    };
  });

/* ------------------------- LIVING MOUNTAIN TOP ----------------------- */
/* A timber wall on a summit above a drifting sea of clouds. Prayer flags,
   eagles and balloons by day; a campfire, a lit tent and aurora by night. */
const MOUNTAINTOP_VIEW = {
  width: 330,
  height: 175,
  camera: { y: 1.6, z: 7.29, f: 286, horizon: 90.8 },
  board: { w: 4.88, len: 2.96, y: 0.45, lean: (30 * Math.PI) / 180 },
};
const createMountaintop = () =>
  createScene(MOUNTAINTOP_VIEW, (kit) => {
    const { W, H, CAM, BOARD, onBoard, project, part, tri, quad, box, beam, boardFace } = kit;
    const half = BOARD.w / 2;

    /* ---- materials: position in, color out ---- */
    const P = hexColors({
      wood: "#b5651a",
      woodLight: "#c27425",
      core: "#98500f",
      coreLight: "#a35912",
      seam: "#6b3407",
      trim: "#cf8630",
      plank: "#c57a28",
      plankLight: "#d08a35",
      post: "#7d3f0c",
      rock: "#55575c",
      rockDark: "#3f4147",
      rockLight: "#6d6f73",
      snow: "#e9f1f5",
      iron: "#3b3d46",
      lens: "#fff0c0",
      tent: "#e0563a",
      tentDark: "#b93f2c",
      log: "#5a3a25",
      stone: "#77787c",
      rope: "#3a3340",
    });
    const COLUMNS = [0.141, 0.285, 0.5, 0.715, 0.859];
    const materials = {
      board: (x, y, z) => {
        const u = x / BOARD.w + 0.5;
        const v = (y - BOARD.y) / Math.cos(BOARD.lean) / BOARD.len;
        if (COLUMNS.some((c) => Math.abs(u - c) < 0.0028) || Math.abs(v * 4 - Math.round(v * 4)) < 0.022) return P.seam;
        const core = u > 0.285 && u < 0.715;
        const grain = noise(x * 2.5 + Math.floor(u * 7) * 9, v * 46) * 0.7 + noise(x * 20, v * 60) * 0.3;
        return grain > 0.56 ? (core ? P.coreLight : P.woodLight) : core ? P.core : P.wood;
      },
      deck: (x, y, z) => {
        if (y < 0.36) return P.post;
        const plank = (x + z * 0.05) / 0.61;
        if (plank - Math.floor(plank) < 0.045 || Math.abs(z - 1.05) < 0.02) return P.seam;
        return noise(x * 3 + Math.floor(plank) * 5, z * 14) > 0.5 ? P.plankLight : P.plank;
      },
      rock: (x, y, z) => {
        const n = noise(x * 2.2 + 3, z * 2.2) * 0.6 + noise(x * 7, z * 7 + y * 5) * 0.4;
        if (noise(x * 1.1 + 20, z * 1.4 + 8) + y * 0.25 > 0.78) return P.snow;
        return n > 0.6 ? P.rockLight : n > 0.4 ? P.rock : P.rockDark;
      },
      tent: (x, y, z) => ((x * 3 + y) % 0.9 < 0.07 ? P.tentDark : P.tent),
      ...Object.fromEntries(
        ["trim", "post", "iron", "lens", "log", "stone", "rope", "snow", "tentDark"].map((k) => [k, () => P[k]])
      ),
    };

    /* ---- the summit ---- */
    const FIRE = [-3.05, 0.42, 0.95];
    const TENT = [3.35, 0.35, 0.2];
    const ground = (x, z) => {
      const side = smoothstep(2.3, 3.4, Math.abs(x));
      const crag = noise(x * 1.3 + 7, z * 1.3 + 2) * 0.5 + Math.abs(noise(x * 3 + 1, z * 3) - 0.5) * 0.5;
      const cliff = smoothstep(-1.2, -3, z) * 2.4; // drops away behind the wall
      const flat = Math.min(1, Math.hypot(x - FIRE[0], z - FIRE[2]) * 1.4, Math.hypot(x - TENT[0], z - TENT[2]) * 0.9);
      return lerp(0.36, crag * 0.9 + 0.1, flat) * (0.18 + 0.82 * side) - cliff;
    };
    const LAMPS = [-1, 1].map((s) => ({
      p: [s * 2.3, 0.78, 1.95],
      aim: [s * 0.55, 1.95, 0.9],
      color: [1, 0.9, 0.72],
      power: 1.5,
      inner: 0.7,
      outer: 1.75,
      falloff: 0.07,
      on: (T) => T.lamps,
    }));
    const FLAG_LINES = [-1, 1].map((s) => [onBoard(s * half, BOARD.len + 0.08), [s * 4.3, 1.75, -0.9], 0.34]);
    const hang = ([a, b, sag], t) => {
      const p = mix3(a, b, t);
      p[1] -= sag * 4 * t * (1 - t);
      return p;
    };
    const build = () => {
      part();
      const step = 0.24;
      for (let x = -6.6; x < 6.6; x += step) {
        for (let z = -3.4; z < 3.2; z += step) {
          const at = (i, j) => [x + i * step, ground(x + i * step, z + j * step), z + j * step];
          quad(at(0, 0), at(1, 0), at(1, 1), at(0, 1), "rock");
        }
      }
      boardFace("board");
      part();
      const [a, b] = [onBoard(-half - 0.05, BOARD.len, 0.03), onBoard(half + 0.05, BOARD.len, 0.03)];
      quad(a, b, [b[0], b[1] + 0.13, b[2]], [a[0], a[1] + 0.13, a[2]], "trim");
      for (const s of [-1, 1]) {
        part();
        quad(
          onBoard(s * half, 0),
          onBoard(s * half, BOARD.len),
          onBoard(s * half, BOARD.len, -0.12),
          onBoard(s * half, 0, -0.12),
          "post"
        );
        const x = s * (half + 0.07);
        beam([x + s * 0.12, 0.42, 1.15], onBoard(x, 1.05, -0.06), 0.045, "trim");
        beam([x + s * 0.1, 0.42, 0.1], onBoard(x, 1.25, -0.06), 0.045, "post");
        beam([s * 4.3, 0, -0.9], [s * 4.3, 1.85, -0.9], 0.04, "post");
      }
      box(-half, half, 0.32, 0.43, -0.1, 2.08, "deck", { board: true });
      for (const x of [-2.36, -1.55, 1.55, 2.36]) box(x - 0.06, x + 0.06, -0.3, 0.34, 1.9, 2.02, "post");
      for (const L of LAMPS) {
        const [x, , z] = L.p;
        const s = Math.sign(x);
        box(x - 0.025, x + 0.025, 0.43, 0.7, z - 0.02, z + 0.02, "iron");
        beam([x, 0.72, z + 0.02], [x + s * 0.04, 0.68, z + 0.08], 0.09, "iron");
        beam([x, 0.73, z], [x - s * 0.02, 0.75, z - 0.03], 0.07, "lens", 0.07, { glow: "lamp" });
      }
      // tent: a ridge with two sloping sides and a door toward us
      const [tx, ty, tz] = TENT;
      const y = ground(tx, tz) - 0.05;
      const [fl, fr, ft] = [
        [tx - 0.62, y, tz + 0.75],
        [tx + 0.62, y, tz + 0.75],
        [tx, y + 0.98, tz + 0.6],
      ];
      const [bl, br, bt] = [
        [tx - 0.62, y, tz - 0.9],
        [tx + 0.62, y, tz - 0.9],
        [tx, y + 0.9, tz - 0.8],
      ];
      part();
      quad(fl, ft, bt, bl, "tent", { glow: "tent" });
      quad(fr, ft, bt, br, "tent", { glow: "tent" });
      part();
      tri(fl, fr, ft, "tent", { glow: "tentFront" });
      part();
      const door = tz + 0.78;
      tri([tx - 0.2, y, door], [tx + 0.2, y, door], [tx, y + 0.66, door - 0.09], "tentDark", { glow: "door" });
      // fire ring
      const [fx, , fz] = FIRE;
      const fy = ground(fx, fz);
      for (let i = 0; i < 8; i++) {
        const r = (i / 8) * Math.PI * 2;
        const [sx, sz] = [fx + Math.cos(r) * 0.27, fz + Math.sin(r) * 0.22];
        box(sx - 0.07, sx + 0.07, fy - 0.1, fy + 0.09, sz - 0.06, sz + 0.06, "stone");
      }
      beam([fx - 0.2, fy + 0.05, fz], [fx + 0.18, fy + 0.13, fz + 0.05], 0.04, "log");
      beam([fx + 0.2, fy + 0.05, fz], [fx - 0.14, fy + 0.15, fz + 0.03], 0.04, "log");
      beam([fx - 0.75, fy + 0.1, fz - 0.45], [fx + 0.2, fy + 0.1, fz - 0.6], 0.1, "log");
    };

    /* ---- time of day: hour, sky top, sky low, light ---- */
    const DAY = [
      [0, "#070d2b", "#1b2a5c", [0.17, 0.21, 0.4]],
      [4.6, "#0a1233", "#243064", [0.18, 0.22, 0.41]],
      [5.6, "#2f3f86", "#e08a78", [0.36, 0.34, 0.48]],
      [6.5, "#5f8fd6", "#ffc97e", [0.55, 0.48, 0.47]],
      [7.8, "#5bb0e6", "#ffe9bd", [0.62, 0.59, 0.56]],
      [9.5, "#4fb3e6", "#c4ebf6", [0.66, 0.69, 0.72]],
      [15.5, "#4fb3e6", "#c9ecf5", [0.66, 0.69, 0.72]],
      [17, "#5f9fdc", "#ffd79a", [0.6, 0.55, 0.52]],
      [18, "#4f58a6", "#ff8f5c", [0.47, 0.38, 0.45]],
      [18.9, "#232a68", "#b0587c", [0.29, 0.26, 0.42]],
      [20, "#0b1335", "#26336a", [0.18, 0.22, 0.41]],
      [24, "#070d2b", "#1b2a5c", [0.17, 0.21, 0.4]],
    ].map(([h, top, low, light]) => [h, hexColor(top), hexColor(low), light]);
    const timeOfDay = (h) => {
      const [top, low, amb] = atHour(DAY, h);
      const T = { ...daylight(h), top, low, amb };
      // A sun further round to the front, so noon doesn't rake straight down the wall.
      T.dir = normalize([T.dir[0], T.dir[1], T.dir[2] + 0.3]);
      const tone = (color, a, c) => color.map((v, i) => v * (amb[i] * a + T.col[i] * c));
      const moon = T.day ? 0 : 0.35;
      // Clouds and far snow, from brightest to deepest shade. Haze ties them to the sky.
      T.clouds = [
        tone([1, 0.98, 0.95], 0.75, 0.85 + moon),
        mix3(tone([0.9, 0.96, 1], 0.9, 0.35 + moon), low, 0.2),
        mix3(tone([0.62, 0.78, 0.92], 0.95, 0.1), low, 0.12),
        mix3(tone([0.32, 0.55, 0.78], 0.95, 0.05), top, 0.15),
      ];
      T.snowLit = tone([1, 0.98, 0.97], 0.7, 0.9 + moon);
      T.snowShade = tone([0.62, 0.74, 0.95], 0.85, 0.05);
      T.stoneLit = tone([0.5, 0.52, 0.6], 0.8, 0.5);
      T.stoneShade = tone([0.27, 0.35, 0.52], 0.9, 0);
      T.fire = T.lamps;
      return T;
    };

    /* ---- the view: sky, peaks and a sea of clouds ----
     Slow and costly, so it's kept in a layer and refreshed a few rows a
     frame. */
    const HORIZON = Math.round(CAM.horizon);
    // Cloud banks, far to near. Each hides the feet of the peaks behind it.
    const BANKS = Array.from({ length: 8 }, (_, i) => ({
      y: HORIZON + 1 + Math.pow(i, 1.6) * 3.9,
      rise: 2.5 + i * 2.1,
      scale: 0.06 / (1 + i * 0.3),
      speed: 0.3 + i * 0.34,
      tops: new Float32Array(W),
    }));
    // [middle, top row, half-width at the horizon, bank in front, haze]
    const PEAKS = [
      [66, 78, 26, 1, 0.55],
      [246, 76, 30, 1, 0.55],
      [10, 79, 30, 1, 0.5],
      [318, 77, 24, 1, 0.5],
      [27, 57, 34, 2, 0.25],
      [303, 49, 36, 2, 0.22],
      [272, 74, 18, 2, 0.32],
      [57, 75, 16, 2, 0.32],
      [4, 106, 30, 5, 0.08],
      [322, 112, 26, 5, 0.08],
    ].map(([x, top, spread, bank, haze], i) => {
      // Jagged edges, worked out once per row.
      const rows = Array.from({ length: H }, (_, y) => {
        const d = y - top;
        if (d < 0) return null;
        const w = (spread * Math.pow(d / 30, 0.86)) | 0;
        const jag = (k) => (noise(d * 0.33 + k, i * 7) - 0.5) * Math.min(9, 2 + d * 0.3);
        return [x - w - jag(3), x + w + jag(8), x + jag(20) + d * 0.12];
      });
      return { top, bank, haze, rows, i };
    });
    const layer = new Float32Array(W * H * 3);
    const paintRow = (f, T, t, y) => {
      const sunX = W / 2 - Math.cos(Math.PI * T.m) * W * 0.58;
      const sunY = HORIZON - 4 - Math.sin(Math.PI * T.m) * 82;
      const lightLeft = T.dir[0] < 0;
      for (let x = 0; x < W; x++) {
        const o = y * W + x;
        if (!f.isSky(o)) continue;
        let c = null;
        for (let b = BANKS.length; b >= 0 && !c; b--) {
          for (const m of PEAKS) {
            if (m.bank !== b || !m.rows[y]) continue;
            const [l, r, ridge] = m.rows[y];
            if (x < l || x > r) continue;
            const lit = x < ridge === lightLeft;
            const deep = y - m.top;
            const bare = noise(x * 0.17 + m.i * 5 + y * (lit ? -0.1 : 0.1), y * 0.2) + deep * 0.006 > 0.74;
            c = mix3(bare ? (lit ? T.stoneLit : T.stoneShade) : lit ? T.snowLit : T.snowShade, T.low, m.haze);
          }
          if (c || !b) continue;
          const { tops, rise, scale, speed } = BANKS[b - 1];
          const deep = y - tops[x];
          if (deep < 0) continue;
          const n = noise((x + t * speed) * scale * 1.3 + 40, (y - tops[x] * 0.8) * 0.13 + b * 11);
          const shade = deep / (rise * 1.7) + (n - 0.5) * 0.55;
          c = T.clouds[shade < 0.26 ? 0 : shade < 0.6 ? 1 : shade < 1.1 ? 2 : 3];
          if (b < 4) c = mix3(c, T.low, 0.42 - b * 0.1);
        }
        if (!c) {
          c = mix3(T.top, T.low, Math.round(Math.pow(clamp(y / HORIZON), 1.5) * 13) / 13);
          const r = Math.hypot(x - sunX, y - sunY);
          if (T.day) {
            if (r < 34) c = mix3(c, [1, 0.92, 0.68], r < 18 ? 0.4 : 0.2);
            if (r < 7) c = [1, 0.98, 0.84];
          } else {
            const milky = noise(x * 0.05 + 3, y * 0.05 + x * 0.03) * smoothstep(26, 4, Math.abs(y - 62 + x * 0.16));
            if (T.night > 0.3 && milky > 0.45)
              c = mix3(c, [0.5, 0.52, 0.85], milky > 0.62 ? 0.26 * T.night : 0.14 * T.night);
            if (r < 6.5 && Math.hypot(x - sunX + 2.8, y - sunY - 1.2) >= 5.4) c = [0.96, 0.96, 0.88];
          }
          const wisp = noise((x + t * 0.5) * 0.022, y * 0.13) * 0.68 + noise((x + t * 0.7) * 0.07, y * 0.3 + 9) * 0.32;
          if (wisp > 0.61) c = mix3(c, wisp > 0.69 ? T.clouds[0] : T.clouds[1], 0.75 - 0.5 * T.night);
        }
        layer.set(c, o * 3);
      }
    };
    let shown = null;
    let shownAt = 0;
    let turn = 0;
    const REFRESH = 6;
    const drawView = (f, T, t) => {
      const all = shown !== T || Math.abs(t - shownAt) > 2;
      for (const b of BANKS) {
        const i = BANKS.indexOf(b);
        for (let x = 0; x < W; x++) {
          const u = (x + t * b.speed) * b.scale;
          // Folding the noise gives round, billowing tops.
          const puff = 1 - Math.abs(noise(u * 2.6, i * 13 + 5) * 2 - 1);
          b.tops[x] = b.y - b.rise * (noise(u, i * 9) * 1.15 + puff * 0.42 - 0.35);
        }
      }
      for (let y = all ? 0 : turn; y < H; y += all ? 1 : REFRESH) paintRow(f, T, t, y);
      turn = (turn + 1) % REFRESH;
      shown = T;
      shownAt = t;
      for (let o = 0; o < W * H; o++) {
        if (!f.isSky(o)) continue;
        f.frame[o * 3] = layer[o * 3];
        f.frame[o * 3 + 1] = layer[o * 3 + 1];
        f.frame[o * 3 + 2] = layer[o * 3 + 2];
      }
    };

    /* ---- movement ---- */
    // Only over open sky, so nothing crosses the wall or the summit.
    const skyPixel = (f, x, y, c, a) => {
      const [X, Y] = [Math.floor(x), Math.floor(y)];
      if (X >= 0 && Y >= 0 && X < W && Y < H && f.isClear(Y * W + X)) f.pixel(X, Y, c, a);
    };
    const FLAG_COLORS = ["#3f7fd0", "#f1f1ea", "#d8453c", "#4fa35a", "#f0c23f"].map(hexColor);
    const drawFlags = (f, T, t, wind) => {
      const shine = [0, 1, 2].map((i) => Math.min(1.15, T.amb[i] + T.col[i] * 0.5 + T.lamps * 0.3));
      FLAG_LINES.forEach((line, s) => {
        for (let i = 0; i < 60; i++)
          f.point(
            hang(line, i / 60),
            P.rope.map((v, k) => v * shine[k])
          );
        for (let i = 0; i < 9; i++) {
          const [a, b] = [hang(line, (i + 0.25) / 9.2), hang(line, (i + 0.95) / 9.2)];
          const phase = t * 5 - i * 1.1 + s;
          const blow = wind * (0.12 + 0.1 * Math.sin(phase));
          const drop = 0.2 - wind * 0.05 * Math.sin(phase + 1);
          const [c, d] = [b, a].map((p) => [p[0] + blow, p[1] - drop, p[2] + 0.06 * Math.sin(phase)]);
          const color = FLAG_COLORS[i % 5].map((v, k) => v * shine[k] * (Math.sin(phase) > 0 ? 1 : 0.8));
          f.tri(a, b, c, color);
          f.tri(a, c, d, color);
        }
      });
    };
    const EMBERS = Array.from({ length: 9 }, (_, i) => ({ s: hash(i, 5), r: hash(i, 9) - 0.5 }));
    const FLAMES = ["#fff3b0", "#ffc24a", "#f57f22", "#c9401c"].map(hexColor);
    const drawFire = (f, T, t, wind) => {
      const [x, , z] = FIRE;
      const y = ground(x, z) + 0.1;
      const flicker = wind > 0 ? 0.86 + 0.14 * noise(t * 5, 3) : 0.93;
      if (T.fire > 0) {
        const glow = T.fire * flicker;
        const from = [x, y + 0.35, z];
        f.addLight((px, py, pz, nx, ny, nz) => {
          const [dx, dy, dz] = [from[0] - px, from[1] - py, from[2] - pz];
          const r2 = dx * dx + dy * dy + dz * dz;
          if (r2 > 7) return null;
          const facing = (nx * dx + ny * dy + nz * dz) / Math.sqrt(r2);
          const v =
            Math.round(((glow * (0.25 + 0.75 * Math.max(0, facing)) * 0.8) / (0.35 + r2 * 0.9)) * (1 - r2 / 7) * 7) / 7;
          return v > 0 ? [v * 1.25, v * 0.62, v * 0.2] : null;
        });
        f.halo(from, 17, [1, 0.5, 0.16], 0.2 * glow);
        const [fx, fy] = project([x, y + 0.02, z + 0.2]).map(Math.floor);
        for (let dx = -6; dx <= 6; dx++) {
          const tall = (17 - dx * dx * 0.42) * (0.55 + 0.75 * (wind > 0 ? noise(t * 3.5 + dx * 0.45, dx * 0.3) : 0.6));
          for (let up = 0; up < tall; up++) {
            const lean = Math.round(wind * 2.4 * Math.sin(t * 4 + up * 0.4) * (up / 14));
            const heat = up / tall + Math.abs(dx) * 0.085;
            f.pixel(fx + dx + lean, fy - up, FLAMES[heat < 0.42 ? 0 : heat < 0.74 ? 1 : heat < 1.05 ? 2 : 3], T.fire);
          }
        }
        for (const e of EMBERS) {
          const age = (t * 0.45 + e.s) % 1;
          f.point(
            [x + e.r * 0.4 + 0.3 * wind * age + 0.06 * Math.sin(t * 3 + e.s * 20), y + 0.3 + age * 1.5, z],
            [1, 0.6, 0.2],
            T.fire * (1 - age)
          );
        }
      }
      // A thread of smoke, also over the morning's cold ashes.
      for (let i = 0; i < 22; i++) {
        const age = (t * 0.09 + i / 22) % 1;
        const drift = wind * age * age * 1.5 + 0.09 * Math.sin(age * 9 + t * 0.8);
        const gray = [0, 1, 2].map((k) => 0.72 * (T.amb[k] + T.col[k] * 0.5));
        f.point([x + drift, y + 0.35 + age * 2.4, z - 0.05], gray, 0.4 * (1 - age));
      }
    };
    const FLAKES = Array.from({ length: 34 }, (_, i) => [hash(i, 1), hash(i, 2), 0.6 + hash(i, 3) * 0.8]);
    const drawSnow = (f, T, t, wind) => {
      // Powder blown in gusts across the summit; it thins out over the wall.
      const gust = wind * smoothstep(0.35, 0.8, 0.5 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.083 + 2));
      if (gust <= 0) return;
      const white = [0, 1, 2].map((k) => Math.min(1, T.amb[k] * 1.1 + T.col[k] * 0.5 + T.lamps * 0.2));
      for (const [a, b, s] of FLAKES) {
        const x = ((a * W + t * 34 * s) % (W + 20)) - 10;
        const y = H * (0.35 + b * 0.62) + 5 * Math.sin(t * s + a * 30) - (x / W) * 12;
        const o = Math.floor(y) * W + Math.floor(x);
        f.pixel(Math.floor(x), Math.floor(y), white, f.isSky(o) || y > 134 ? 0.9 * gust * 1.6 : 0.18);
      }
    };
    const drawSpindrift = (f, T, t, wind) => {
      // Snow streaming off the two big peaks.
      for (const [x0, y0] of [
        [27, 57],
        [303, 49],
      ]) {
        for (let i = 0; i < 26; i++) {
          const age = (t * 0.16 + i / 26) % 1;
          const y = y0 + 1 - age * 4 + 2.4 * Math.sin(i * 2.4 + age * 5) * age;
          skyPixel(f, x0 + age * 24, y, T.snowLit, wind * 1.1 * (1 - age));
        }
      }
    };
    /* Wing poses for the eagle, as [dx, dy] from its body: glide, up, down. */
    const WINGS = [
      [
        [1, 0],
        [2, -1],
        [3, -1],
        [4, -1],
        [5, 0],
      ],
      [
        [1, -1],
        [2, -2],
        [3, -3],
        [4, -3],
      ],
      [
        [1, 0],
        [2, 1],
        [3, 1],
        [4, 2],
      ],
    ];
    const drawEagle = (f, T, t) => {
      const color = [0.24, 0.17, 0.14].map((v, i) => v * (0.5 + T.amb[i]));
      for (const [cx, cy, rx, speed, start] of [
        [40, 34, 52, 0.23, 0],
        [296, 26, 46, -0.19, 2],
      ]) {
        const a = t * speed + start;
        const [x, y] = [cx + Math.cos(a) * rx, cy + Math.sin(a) * 9 + Math.sin(a * 2.7) * 3];
        const beat = (t * 0.17 + start) % 1 < 0.22; // glides, then a few beats
        const pose = WINGS[beat ? 1 + (Math.floor(t * 5) % 2) : 0];
        const ahead = -Math.sin(a) * speed > 0 ? 1 : -1;
        skyPixel(f, x, y, color);
        skyPixel(
          f,
          x + ahead,
          y,
          [0.95, 0.92, 0.85].map((v, i) => v * (0.4 + T.amb[i]))
        );
        skyPixel(f, x - ahead, y + 1, color);
        for (const [dx, dy] of pose) for (const s of [-1, 1]) skyPixel(f, x + dx * s, y + dy, color);
      }
    };
    const BALLOONS = [
      ["#d8453c", "#f4e3c1", 97, 0, 30],
      ["#3f8fd0", "#f0c23f", 131, 60, 46],
    ].map(([a, b, ...rest]) => [hexColor(a), hexColor(b), ...rest]);
    const drawBalloons = (f, T, t) => {
      const lightAt = [0, 1, 2].map((k) => T.amb[k] * 0.8 + T.col[k] * 0.5);
      for (const [a, b, period, start, row] of BALLOONS) {
        const x = -14 + (((t + start) % period) / period) * (W + 28);
        const y = row + 3 * Math.sin(t * 0.3 + start);
        const burn = !T.day && Math.sin(t * 1.3 + start) > 0.2 ? 0.55 : 0;
        for (let dy = -7; dy <= 7; dy++) {
          const w = dy < 2 ? Math.sqrt(49 - dy * dy) : 6.7 - (dy - 1) * 0.85;
          for (let dx = -Math.floor(w); dx <= w; dx++) {
            const stripe = Math.abs(Math.floor((dx / (w + 0.5)) * 2.5 + 0.5)) % 2 ? a : b;
            const side = dx / 7 > 0.35 === T.dir[0] < 0 ? 0.74 : 1;
            skyPixel(
              f,
              x + dx,
              y + dy,
              mix3(
                stripe.map((v, k) => v * lightAt[k] * side),
                [1, 0.72, 0.36],
                burn
              )
            );
          }
        }
        for (const [dx, dy] of [
          [-1, 9],
          [0, 9],
          [1, 9],
          [-1, 10],
          [0, 10],
          [1, 10],
        ])
          skyPixel(
            f,
            x + dx,
            y + dy + 1,
            P.log.map((v, k) => v * lightAt[k] * 1.2)
          );
      }
    };
    const drawNight = (f, T, t, wind) => {
      // Stars, over the open sky only: the layer below holds no stars.
      for (let i = 0; i < 190; i++) {
        const [x, y] = [Math.floor(hash(i, 1) * W), Math.floor(Math.pow(hash(i, 2), 1.4) * 84)];
        if (PEAKS.some((m) => m.bank < 5 && m.rows[y] && x >= m.rows[y][0] && x <= m.rows[y][1])) continue;
        const twinkle = 0.55 + 0.45 * Math.sin(t * (1 + hash(i, 4) * 2) + i);
        skyPixel(
          f,
          x,
          y,
          hash(i, 3) > 0.8 ? [1, 0.85, 0.7] : [0.9, 0.95, 1],
          T.night * (0.35 + 0.65 * twinkle) * (i % 5 ? 0.6 : 1)
        );
      }
      // Aurora: curtains of light with a wavering lower hem.
      const strength = T.night * (0.55 + 0.45 * Math.sin(t * 0.07 + T.h));
      for (let x = 0; x < W; x++) {
        const u = x * 0.02 + t * 0.03;
        const hem = 46 + 13 * Math.sin(u * 1.7) + 6 * Math.sin(u * 4.3 + t * 0.1);
        const ray = noise(x * 0.24 + t * 0.35, 2) * 0.6 + noise(x * 0.06 - t * 0.12, 7) * 0.7;
        const tall = 13 + 22 * ray;
        for (let y = Math.max(0, Math.floor(hem - tall)); y < hem; y++) {
          const v = (y - hem + tall) / tall;
          const a = strength * ray * (v > 0.94 ? 0.5 : v * v * 0.5);
          if (a > 0.04)
            skyPixel(
              f,
              x,
              y,
              v > 0.55 ? [0.25, 0.95, 0.6] : v > 0.25 ? [0.25, 0.7, 0.75] : [0.6, 0.35, 0.85],
              Math.ceil(a * 9) / 9
            );
        }
      }
      // A shooting star now and then.
      const age = (t % 23) / 0.9;
      if (wind > 0 && age < 1) {
        const n = Math.floor(t / 23);
        const [x, y] = [hash(n, 1) * W, 6 + hash(n, 2) * 22];
        for (let i = 0; i < 13; i++)
          skyPixel(f, x + age * 46 - i * 1.6, y + age * 19 - i * 0.66, [1, 1, 0.95], T.night * (1 - i / 13));
      }
    };
    const drawLightning = (f, T, t, wind) => {
      // A storm far below, lighting one cloud bank from inside.
      const cycle = 31;
      const age = t % cycle;
      if (wind <= 0 || age > 0.9 || T.night < 0.5) return;
      const n = Math.floor(t / cycle);
      const x = hash(n, 7) > 0.5 ? 18 + hash(n, 8) * 40 : 268 + hash(n, 8) * 44;
      const y = HORIZON + 14 + hash(n, 9) * 22;
      const power = 0.6 * Math.sin((age / 0.9) * Math.PI);
      for (let dy = -14; dy <= 14; dy++) {
        for (let dx = -30; dx <= 30; dx++) {
          const r = Math.hypot(dx / 30, dy / 14) + (noise(dx * 0.2 + n, dy * 0.3) - 0.5) * 0.5;
          if (r < 1) skyPixel(f, x + dx, y + dy, [0.72, 0.76, 1], (power * Math.ceil((1 - r) * 3)) / 3);
        }
      }
    };
    /* A mountain goat that wanders up onto the rocks at the right. */
    const GOAT = [
      "..#.....",
      "..##....",
      "#wWw....",
      "WWww....",
      "..wwwwww",
      "..wWWWWw",
      "..wwwwww",
      "..w.w.w.",
      "..#.#.#.",
    ];
    const drawGoat = (f, T, t) => {
      const cycle = 67;
      const age = (t + 30) % cycle;
      if (age > 19) return;
      const walk = age < 4 ? 1 - age / 4 : age > 15 ? (age - 15) / 4 : 0;
      const moving = walk > 0;
      const x = 3.15 + walk * 0.8;
      const z = 1.05;
      const [px, py] = project([x, ground(x, z) + 0.02, z]);
      const nibble = !moving && Math.sin(age * 1.4) > 0.55 ? 1 : 0;
      const turned = age > 15; // leaves the way it came
      GOAT.forEach((row, r) => {
        [...row].forEach((ch, i) => {
          if (ch === ".") return;
          if (r > 6 && moving && (i + Math.floor(t * 5)) % 4 === 0) return;
          const own = ch === "#" ? [0.25, 0.22, 0.22] : ch === "W" ? [0.98, 0.96, 0.92] : [0.8, 0.78, 0.76];
          const c = own.map((v, k) => v * Math.min(1, T.amb[k] + T.col[k] * 0.6 + T.lamps * 0.12));
          f.pixel(Math.floor(px) + (turned ? 7 - i : i) - 4, Math.floor(py) - 7 + r + (r < 4 ? nibble : 0), c);
        });
      });
    };

    const animate = (f, T, t, wind) => {
      drawView(f, T, t);
      if (T.night > 0) drawNight(f, T, t, wind);
      drawSpindrift(f, T, t, wind);
      drawLightning(f, T, t, wind);
      if (T.night < 0.6) drawEagle(f, T, t);
      drawBalloons(f, T, t);
      drawFlags(f, T, t, wind);
      drawFire(f, T, t, wind);
      drawGoat(f, T, t);
      if (T.lamps > 0) for (const L of LAMPS) f.halo(L.p, 11, [1, 0.82, 0.5], 0.26 * T.lamps);
      drawSnow(f, T, t, wind);
    };

    return {
      materials,
      build,
      timeOfDay,
      animate,
      lamps: LAMPS,
      lampSkips: ["iron", "lens", "trim"],
      lightSteps: 18,
      sunArea: { center: [0, 1.3, 0], radius: 6.5 },
      glow: (tag, T) => {
        if (tag === "lamp") return [1, 0.96, 0.8, T.lamps];
        if (tag === "door") return [1, 0.9, 0.55, T.lamps];
        return tag === "tentFront" ? [1, 0.6, 0.27, 0.85 * T.lamps] : [0.93, 0.42, 0.2, 0.7 * T.lamps];
      },
    };
  });

/* ---------------------------- LIVING SPACE --------------------------- */
/* A white panel board on a moon, under a nebula. There is no day here: the
   key light circles once in 24 h and passes behind the striped planet. Star
   whales, mantas, jellyfish and wormholes come and go behind the board. */
const SPACE_VIEW = {
  width: 310,
  height: 175,
  camera: { y: 1.6, z: 7.59, f: 300.4, horizon: 86.1 },
  board: { w: 4.88, len: 2.87, y: 0.45, lean: (30 * Math.PI) / 180 },
};
const createSpace = () =>
  createScene(SPACE_VIEW, (kit) => {
    const { W, H, CAM, BOARD, onBoard, project, part, tri, quad, box, beam, boardFace } = kit;
    const TAU = Math.PI * 2;
    const rnd = seededRandom(11);
    const steps = (v, n) => Math.floor(clamp(v) * n) / n;
    /* Time in held poses, `fps` a second, so motion looks hand-animated. */
    const pose = (t, fps) => Math.floor(t * fps) / fps;
    /* Repeating events: seconds since the current one began, and its number. */
    const cycle = (t, period, offset) => {
      const n = Math.floor((t + offset) / period);
      return [t + offset - n * period, Math.max(0, n)];
    };
    /* 4 x 4 ordered dither, -0.5 to 0.5. */
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.47);
    const dither = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

    /* ---- the board's panel lines, one crisp pixel wide ----
       Worked out per pixel row, because thin seams would blur otherwise. */
    const HALF = BOARD.w / 2;
    const DECK_Y = BOARD.y;
    const DECK_Z = 1.8;
    const sin = Math.sin(BOARD.lean);
    const cos = Math.cos(BOARD.lean);
    const SEAMS_UP = [
      ...[-1.83, -1.7, -1.57, 1.57, 1.7, 1.83].map((u) => [u, 0, BOARD.len]),
      [-0.99, 0, BOARD.len],
      [0.99, 0, BOARD.len],
      [-0.86, 0, 2.08],
      [0.86, 0, 0.7],
      [0, 0, BOARD.len],
    ];
    const SEAMS_ACROSS = [
      [2.08, -0.99, 0.99],
      [2.12, -HALF, -1.57],
      [2.08, 1.57, HALF],
      [0.79, -HALF, -1.57],
      [0.79, 1.57, HALF],
      [1.27, -0.86, 0],
      [0.79, -0.86, 0],
      [1.35, 0, 0.99],
      [0.7, 0, 0.99],
      [0.36, -0.86, -0.24],
      [0.36, 0.24, 0.86],
      [0.27, -0.2, 0.2],
    ];
    const ACROSS_ROWS = SEAMS_ACROSS.map(([v, a, b]) => [Math.floor(project(onBoard(0, v))[1]), v, a, b]);
    const onSeam = (p) => {
      const q = project(p);
      const px = Math.floor(q[0]);
      const py = Math.floor(q[1]);
      const up = CAM.horizon - py - 0.5;
      const v = (up * CAM.z - CAM.f * (BOARD.y - CAM.y)) / (CAM.f * cos + up * sin);
      const k = CAM.f / (CAM.z - v * sin);
      const u = (px + 0.5 - W / 2) / k;
      if (SEAMS_UP.some(([s, a, b]) => v >= a && v <= b + 0.03 && Math.floor(W / 2 + s * k) === px)) return true;
      if (ACROSS_ROWS.some(([row, , a, b]) => row === py && u >= a - 0.01 && u <= b + 0.01)) return true;
      // the little notch at the foot of the middle panel
      return Math.abs(Math.abs(u) - 0.22) < 0.03 && v > 0.26 && v < 0.37;
    };
    const onDeckSeam = (x, y, z) => {
      const q = project([x, y, z]);
      const px = Math.floor(q[0]);
      const py = Math.floor(q[1]);
      const k = (py + 0.5 - CAM.horizon) / (CAM.y - DECK_Y);
      const u = Math.abs((px + 0.5 - W / 2) / k);
      const row = (d) => Math.floor(project([0, DECK_Y, d])[1]) === py;
      if ([0.56, 1.57, 1.7, 1.83].some((s) => Math.floor(s * k) === Math.floor(u * k))) return true;
      return (row(0.32) || row(1.62)) && u > 0.56 && u < 1.57;
    };

    /* ---- materials: position in, color out ---- */
    const P = hexColors({
      blue: "#c4d7e6",
      lilac: "#d9d3d5",
      peach: "#ecdbce",
      mint: "#cfeae7",
      cream: "#f8eed7",
      seam: "#5b82a6",
      edge: "#5f86ae",
      strut: "#7d93ab",
      dark: "#23293f",
      rockA: "#cbb8a8",
      rockB: "#a19389",
      rockC: "#756d74",
      rockD: "#48475e",
      crack: "#25273f",
      cyan: "#2fa9c4",
      cyanTip: "#a8f4ff",
      cyanDark: "#1c5a94",
      pink: "#c8479f",
      pinkTip: "#ffc4ec",
      pinkDark: "#6e2a86",
      lens: "#eafcff",
    });
    /* The pearly tint of the panels, in flat patches with dithered edges. */
    const pearl = (u, v, x, y) => {
      const d = dither(x, y);
      const s = u + d * 0.16 + Math.sin(v * 2.1) * 0.12;
      if (Math.abs(v - 1.86 + d * 0.08) < 0.14 && Math.abs(s) < 1.45) return P.mint;
      if (s > 1.5 + 0.5 * Math.sin(v * 1.6 + 0.4) && v < 1.9) return P.cream;
      if (s < -1.55 - 0.4 * Math.sin(v * 1.7) && v < 1.5) return P.mint;
      return s < -0.93 ? P.blue : s > 0.95 ? P.peach : P.lilac;
    };
    const pixelOf = (p) => project(p).map(Math.floor);
    const CRATERS = [
      [-4.3, -0.6, 0.62],
      [-3.35, 0.75, 0.34],
      [-5.6, -2.6, 0.8],
      [4.1, -0.4, 0.7],
      [3.3, 1.05, 0.32],
      [5.5, -2.7, 0.75],
      [-1.1, 2.05, 0.2],
      [1.5, 2.1, 0.24],
      [0.2, 2.15, 0.13],
    ];
    const materials = {
      rock: (x, y, z) => {
        const n = noise(x * 2.3 + 7, z * 2.1 + y * 3) * 0.6 + noise(x * 8, z * 6 + y * 9) * 0.4;
        const crack = Math.abs(noise(x * 1.7 + z * 0.6, z * 1.3 + y * 4 + 3) - 0.5);
        // bare dark rock in the deck's shade, as in a crater floor
        const deep = z > 1 && Math.abs(x) < 2.9 ? 1 : 0;
        if (crack < 0.024) return P.crack;
        if (deep) return n > 0.62 ? P.rockC : n > 0.44 ? P.rockD : P.crack;
        for (const [a, b, r] of CRATERS) {
          const d = Math.hypot(x - a, z - b) / r;
          if (d < 0.62) return P.rockD;
          if (d > 0.88 && d < 1.12) return P.rockA;
        }
        return n > 0.63 ? P.rockA : n > 0.45 ? P.rockB : n > 0.3 ? P.rockC : P.rockD;
      },
      panel: (x, y, z) => {
        const v = (y - BOARD.y) / cos;
        const [px, py] = pixelOf([x, y, z]);
        return onSeam([x, y, z]) ? P.seam : pearl(x, v, px, py);
      },
      deck: (x, y, z) => {
        if (onDeckSeam(x, y, z)) return P.seam;
        const [px, py] = pixelOf([x, y, z]);
        const s = Math.abs(x) + dither(px, py) * 0.2;
        return s < 0.62 ? P.lilac : z > 0.9 + 0.3 * Math.sin(x * 2) || s > 1.9 ? P.cream : x < 0 ? P.blue : P.peach;
      },
      cap: () => P.cream,
      edge: () => P.edge,
      strut: () => P.strut,
      dark: () => P.dark,
      lens: () => P.lens,
      ...Object.fromEntries(
        ["cyan", "cyanTip", "cyanDark", "pink", "pinkTip", "pinkDark"].map((name) => [name, () => P[name]])
      ),
    };

    /* ---- the moon's surface ---- */
    const groundAt = (x, z) => {
      const ax = Math.abs(x);
      const side = smoothstep(2.45, 4.6, ax);
      const back = smoothstep(1.2, -4, z);
      const fold = 1 - Math.abs(noise(x * 0.9 + 3, z * 0.8 + 5) * 2 - 1);
      const crag = 1 - Math.abs(noise(x * 2.4 + 9, z * 1.9) * 2 - 1);
      let y = side * (0.32 + 0.42 * back + 0.42 * fold + 0.24 * crag) + 0.07 * crag + 0.06 * noise(x * 5, z * 5) - 0.04;
      for (const [a, b, r] of CRATERS) {
        const d = Math.hypot(x - a, z - b) / r;
        if (d < 1.5) y += r * (d < 1 ? 0.42 * d * d - 0.3 : 0.12 * smoothstep(1.5, 1, d));
      }
      return y - 0.5 * smoothstep(-6.5, -9, z);
    };
    const CRYSTALS = [
      { at: [-3.05, 0.62], mat: "cyan", size: 0.5, n: 6 },
      { at: [-4.5, -1.9], mat: "pink", size: 0.62, n: 6 },
      { at: [3.12, 0.5], mat: "pink", size: 0.5, n: 6 },
      { at: [4.2, -1], mat: "cyan", size: 0.6, n: 6 },
      { at: [-1.75, 2.0], mat: "pink", size: 0.2, n: 4 },
      { at: [0.95, 2.02], mat: "cyan", size: 0.18, n: 4 },
    ].map((c, i) => ({
      ...c,
      p: [c.at[0], groundAt(...c.at) + c.size * 0.4, c.at[1]],
      glow: c.mat === "cyan" ? [0.1, 0.5, 0.6] : [0.6, 0.14, 0.46],
      phase: i * 1.7,
    }));

    /* Tall crystals on both sides of the deck. The star shines through them,
       so they throw tinted shadows across the board.
       [foot x, z, height, half width, lean, color] */
    const SPEARS = [
      [-2.98, 1.12, 1.95, 0.2, 0.1, "cyan"],
      [-3.2, 0.85, 1.4, 0.15, -0.12, "cyan"],
      [-2.76, 1.3, 1.0, 0.11, 0.16, "cyan"],
      [-3.22, 1.4, 0.8, 0.12, -0.14, "cyan"],
      [3.0, 1.12, 1.85, 0.2, -0.12, "pink"],
      [3.22, 0.85, 1.35, 0.15, 0.1, "pink"],
      [2.78, 1.32, 0.95, 0.11, -0.16, "pink"],
      [3.2, 1.42, 0.75, 0.12, 0.14, "pink"],
    ].map(([x, z, tall, wide, lean, mat]) => {
      const y = groundAt(x, z) - 0.05;
      return { foot: [x, y, z], tip: [x + lean, y + tall, z], wide, mat };
    });
    const TINTS = { cyan: [0.08, 0.5, 0.62], pink: [0.62, 0.14, 0.5] };
    /* How much of the star's light reaches `p` through a crystal: closest
       pass between the light's path and the crystal's middle line. */
    const throughCrystal = (p, d) => {
      for (const { foot, tip, wide, mat } of SPEARS) {
        const e = sub(tip, foot);
        const w = sub(p, foot);
        const [b, c] = [dot(d, e), dot(e, e)];
        const [g, h] = [dot(d, w), dot(e, w)];
        const m = c - b * b;
        const along = (b * h - c * g) / m;
        const up = (h - b * g) / m;
        if (along < 0.1 || up < 0 || up > 1) continue;
        const gap = Math.hypot(...[0, 1, 2].map((i) => w[i] + d[i] * along - e[i] * up));
        const reach = wide * 0.8 * Math.min(1, (1 - up) / 0.3);
        if (gap < reach) return [TINTS[mat], gap < reach * 0.45 ? 1 : 0.6];
      }
      return null;
    };
    /* Colored glow that fades across the board and its holds: the crystals at
       its feet, and light thrown back by the planet. [place, color] */
    const GLOWS = [
      [
        [-2.7, 0.75, 1.75],
        [0.08, 0.58, 0.7],
      ],
      [
        [2.75, 0.7, 1.7],
        [0.68, 0.16, 0.52],
      ],
      [
        [2.5, 3.7, 2.7],
        [0.6, 0.33, 0.15],
      ],
    ];
    const LAMPS = [-1, 1].map((s) => ({
      p: [s * 2.3, 0.62, 1.95],
      aim: [-s * 0.5, 1.75, 0.6],
      color: [0.86, 0.95, 1],
      power: 0.54,
      falloff: 0.035,
      inner: 1.3,
      outer: 3.2,
      on: (T) => T.lamps,
    }));

    /* One crystal: a lit left side, a dark right side and a bright point. */
    const shard = (foot, tip, wide, mat) => {
      const waist = mix3(foot, tip, 0.7);
      const at = (p, dx, dz) => [p[0] + dx, p[1], p[2] + dz];
      const [left, mid, right] = [
        [-wide, 0],
        [wide * 0.1, wide],
        [wide, 0],
      ];
      const side = ([a, b], own, top) => {
        part();
        quad(at(foot, ...a), at(foot, ...b), at(waist, ...b), at(waist, ...a), own, { glow: own });
        tri(at(waist, ...a), at(waist, ...b), tip, top, { glow: top === mat ? mat : own });
      };
      side([left, mid], mat, `${mat}Tip`);
      side([mid, right], `${mat}Dark`, mat);
    };
    const build = () => {
      // Rows and columns widen with distance, so facets stay a few pixels big.
      part();
      const columns = 88;
      const rows = [];
      for (let d = 5.25; d < 17; d *= 1.026) rows.push(d);
      const grid = rows.map((d, j) =>
        Array.from({ length: columns + 1 }, (_, i) => {
          const px = -40 + ((i + hash(i, j) * 0.6) * (W + 80)) / columns - W / 2;
          const x = (px * d) / CAM.f;
          const z = CAM.z - d - hash(j, i) * 0.04;
          return [x, groundAt(x, z), z];
        })
      );
      for (let j = 0; j + 1 < rows.length; j++)
        for (let i = 0; i < columns; i++) quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i], "rock");
      for (const c of CRYSTALS)
        for (let i = 0; i < c.n; i++) {
          const a = (i / c.n) * TAU + c.phase;
          const r = c.size * (i ? 0.28 : 0);
          const foot = [c.at[0] + Math.cos(a) * r, 0, c.at[1] + Math.sin(a) * r * 0.7];
          foot[1] = groundAt(foot[0], foot[2]) - 0.05;
          const tall = c.size * (i ? 0.45 + 0.5 * hash(i, c.phase) : 1.15);
          const tip = [foot[0] + Math.cos(a) * r * 1.1, foot[1] + tall, foot[2] + Math.sin(a) * r * 0.5];
          shard(foot, tip, c.size * (i ? 0.1 : 0.13), c.mat);
        }
      for (const c of SPEARS) shard(c.foot, c.tip, c.wide, c.mat);
      // landing deck
      box(-HALF, HALF, DECK_Y - 0.03, DECK_Y, 0, DECK_Z, "deck");
      box(-HALF, HALF, DECK_Y - 0.13, DECK_Y - 0.03, 0, DECK_Z - 0.01, "edge");
      for (const s of [-1, 1]) {
        box(s * 2.1 - 0.34, s * 2.1 + 0.34, DECK_Y - 0.1, DECK_Y - 0.06, DECK_Z - 0.01, DECK_Z, "cap");
        box(s * 1.72 - 0.05, s * 1.72 + 0.05, 0.1, DECK_Y - 0.13, 1.6, 1.7, "edge");
        box(s * 1.72 - 0.14, s * 1.72 + 0.14, 0, 0.1, 1.5, 1.8, "strut");
        beam([s * 1.72, 0.12, 1.4], [s * 1.2, 0.4, 0.4], 0.04, "dark");
      }
      // climbing wall, with a white lip and struts behind
      boardFace("panel");
      box(-HALF, HALF, DECK_Y, DECK_Y + 0.03, 0, 0.03, "edge");
      part();
      quad(
        onBoard(-HALF - 0.03, BOARD.len),
        onBoard(HALF + 0.03, BOARD.len),
        onBoard(HALF + 0.03, BOARD.len + 0.07),
        onBoard(-HALF - 0.03, BOARD.len + 0.07),
        "cap"
      );
      for (const s of [-1, 1]) {
        part();
        quad(
          onBoard(s * HALF, 0),
          onBoard(s * HALF, BOARD.len),
          onBoard(s * HALF, BOARD.len, -0.14),
          onBoard(s * HALF, 0, -0.14),
          "edge"
        );
        beam([s * 2.62, 0.1, -1.1], [s * 2.4, 2.1, 0.8], 0.05, "strut");
        // floodlight pods on the deck's corners
        const [x, y] = LAMPS[0].p;
        const X = -s * x;
        box(X - 0.05, X + 0.05, DECK_Y, y - 0.05, 1.6, 1.7, "strut");
        box(X - 0.11, X + 0.11, y - 0.07, y + 0.07, 1.6, 1.74, "edge");
        box(X - 0.08, X + 0.08, y - 0.04, y + 0.05, 1.74, 1.76, "lens", { glow: "lens" });
      }
    };

    /* ---- the light's day: hour, compass angle (0 = from behind the player,
       180 = behind the board), height, light, sky fill, lamps, nebula tint,
       and how much of it is warm ---- */
    const DAY = [
      [0, 185, 15, [0.6, 0.4, 0.78], [0.29, 0.28, 0.4], 1, [0.95, 0.8, 1.15], 0.62],
      [2.2, 202, 16, [0.95, 0.34, 0.72], [0.33, 0.25, 0.39], 0.9, [1.2, 0.72, 1.1], 0.95],
      [4.4, 250, 13, [0.18, 0.62, 0.66], [0.27, 0.33, 0.41], 0.7, [0.55, 1.15, 1.05], 0.15],
      [5.7, 292, 14, [0.7, 0.72, 0.74], [0.3, 0.33, 0.42], 0.7, [0.7, 1.1, 1.05], 0.25],
      [6.4, 300, 14, [1.3, 0.94, 0.76], [0.2, 0.22, 0.33], 0, [0.8, 1.05, 1.05], 0.35],
      [8.5, 312, 21, [1.2, 1.06, 0.92], [0.2, 0.23, 0.33], 0, [0.95, 1, 1.05], 0.4],
      [12, 338, 33, [1.12, 1.1, 1.06], [0.2, 0.23, 0.33], 0, [1, 1, 1], 0.45],
      [15, 414, 24, [1.2, 1.04, 0.84], [0.2, 0.22, 0.33], 0, [1, 0.95, 1.05], 0.5],
      [18, 421, 13, [1.4, 0.78, 0.46], [0.22, 0.2, 0.33], 0, [1.15, 0.85, 0.9], 0.8],
      [19.5, 460, 12, [0.7, 0.34, 0.24], [0.35, 0.3, 0.42], 0.8, [1, 0.75, 1.05], 0.7],
      [20.6, 516, 14, [0.5, 0.26, 0.16], [0.27, 0.28, 0.46], 1, [0.6, 0.62, 0.95], 0.35],
      [21.8, 521, 14.5, [0.5, 0.26, 0.16], [0.27, 0.28, 0.46], 1, [0.6, 0.62, 0.95], 0.35],
      [22.8, 532, 15.5, [0.8, 0.6, 0.6], [0.28, 0.28, 0.42], 1, [0.8, 0.74, 1.1], 0.5],
      [24, 545, 15, [0.6, 0.4, 0.78], [0.29, 0.28, 0.4], 1, [0.95, 0.8, 1.15], 0.62],
    ];
    const timeOfDay = (h) => {
      const [turn, height, col, amb, lampPower, tint, warm] = atHour(DAY, h);
      const lampLevel = smoothstep(0.3, 0.6, lampPower); // they come on briskly
      const a = (turn * Math.PI) / 180;
      const e = (height * Math.PI) / 180;
      return {
        h,
        day: lampLevel < 0.5,
        dir: [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)],
        col,
        amb: amb.map((v) => v * lerp(1, 0.8, lampLevel)),
        lamps: lampLevel,
        tint,
        warm,
        eclipse: smoothstep(19.9, 20.8, h) * (1 - smoothstep(21.9, 22.9, h)),
      };
    };

    /* ---- sky, baked once: two nebula layers that slide past each other ---- */
    const SKY_H = 118;
    const NW = 512;
    const LATTICE = Array.from({ length: 4096 }, () => rnd());
    const softNoise = (x, y, wrap) => {
      const i = Math.floor(x);
      const j = Math.floor(y);
      const s = (v) => v * v * (3 - 2 * v);
      const at = (a, b) => LATTICE[((a % wrap) + (b & 63) * 64) & 4095];
      const u = s(x - i);
      return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), s(y - j));
    };
    const bakeClouds = (seed) => {
      const out = new Float32Array(NW * SKY_H);
      for (let y = 0; y < SKY_H; y++)
        for (let x = 0; x < NW; x++) {
          const bend = softNoise((x * 8) / NW, y * 0.03 + seed, 8) * 2.2;
          let v = 0;
          let a = 0.52;
          for (let k = 8; k <= 64; k *= 2, a *= 0.52)
            v += a * softNoise((x * k) / NW, (y * k) / 300 + bend * (k / 16) + seed, k);
          out[y * NW + x] = v;
        }
      return out;
    };
    const CLOUDS = [bakeClouds(3), bakeClouds(29)];
    const COOL = ["#03062a", "#07104a", "#0d2478", "#1450a4", "#2390c0", "#5ce0d8"].map(hexColor);
    const HOT = ["#2a0f52", "#5a1a6e", "#9a2c74", "#d84c66", "#f58a52", "#ffd07a"].map(hexColor);
    /* Where the nebula is always brightest: [x, y, reach, strength]. */
    const HOT_SPOTS = [
      [104, 5, 44, 0.55],
      [288, 62, 34, 0.26],
      [4, 26, 26, 0.24],
    ];
    const COOL_SPOTS = [
      [14, 50, 40, 0.42],
      [170, 4, 46, 0.18],
      [300, 88, 24, 0.16],
    ];
    const spotAt = (spots, x, y) =>
      spots.reduce((sum, [a, b, r, k]) => sum + k * Math.max(0, 1 - Math.hypot(x - a, (y - b) * 1.3) / r), 0);

    /* ---- the planet: every pixel knows its latitude and longitude ---- */
    const PLANET = { x: 266, y: -22, r: 80, tilt: 0.3 };
    const RING = { tilt: 0.13, flat: 0.3, inner: 1.24, outer: 1.72 };
    const BANDS = ["#f6e6cb", "#e9c79c", "#d29a6c", "#b27050", "#f0d3aa", "#8a4a3e", "#c98a5e", "#5f2f36"].map(
      hexColor
    );
    const MAP_W = 256;
    const MAP_H = 96;
    const planetMap = Uint8Array.from({ length: MAP_W * MAP_H }, (_, i) => {
      const x = i % MAP_W;
      const y = Math.floor(i / MAP_W);
      const swirl =
        softNoise((x * 16) / MAP_W, y * 0.16, 16) - 0.5 + (softNoise((x * 32) / MAP_W, y * 0.4, 32) - 0.5) * 0.5;
      const spot = Math.hypot((x - 90) / 20, (y - 60) / 8);
      if (spot < 1) return spot < 0.45 ? 0 : spot < 0.75 ? 3 : 5;
      const band = (y + swirl * 6 + Math.max(0, 1.6 - spot) * 6) * 0.19;
      return [0, 1, 4, 2, 0, 3, 5, 2, 6, 1, 3, 7, 5, 2, 6, 3, 7, 5][Math.floor(band) % 18];
    });
    const RING_COLORS = ["#fbeed2", "#cdb6d4", "#8f80b4", "#e9d3d6", "#a893c6"].map(hexColor);

    /* ---- the way across the sky ----
       Travelers rise from behind the left hills, pass over the board and sink
       behind the right hills. TRACK holds [x, y, outward x, outward y] every
       pixel along; outward always points away from the board. */
    const TRACK = (() => {
      const pins = [
        [12, 300],
        [12, 210],
        [13, 130],
        [17, 82],
        [29, 38],
        [64, 14],
        [118, 10],
        [192, 10],
        [246, 14],
        [281, 38],
        [293, 82],
        [297, 130],
        [298, 210],
        [298, 300],
      ];
      const fine = [];
      for (let i = 1; i + 2 < pins.length; i++)
        for (let s = 0; s < 1; s += 0.005)
          fine.push(
            [0, 1].map((k) => {
              const [a, b, c, d] = [pins[i - 1][k], pins[i][k], pins[i + 1][k], pins[i + 2][k]];
              return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)));
            })
          );
      const even = [fine[0]];
      for (const p of fine) {
        const q = even[even.length - 1];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 1) even.push(p);
      }
      return even.map((p, i) => {
        const a = even[Math.max(0, i - 7)];
        const b = even[Math.min(even.length - 1, i + 7)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [...p, (b[1] - a[1]) / l, (a[0] - b[0]) / l];
      });
    })();
    const nearestOnTrack = (x, y) =>
      TRACK.reduce(
        (best, p, i) => (Math.hypot(p[0] - x, p[1] - y) < best[1] ? [i, Math.hypot(p[0] - x, p[1] - y)] : best),
        [0, 1e9]
      )[0];
    /* A frame of reference for a creature whose nose is `s` along the track:
       at(d, w) is the pixel d behind the nose and w outward. */
    const follow = (s, way) => (d, w) => {
      const along = clamp(s - way * d, 0, TRACK.length - 2);
      const i = Math.floor(along);
      const k = along - i;
      const p = TRACK[i];
      const q = TRACK[i + 1];
      return [p[0] + (q[0] - p[0]) * k + p[2] * w, p[1] + (q[1] - p[1]) * k + p[3] * w];
    };

    /* ---- what the sky painters use; set up on the first frame ---- */
    let f;
    let open; // 1 where the sky shows
    let skyPixels;
    let planetPixels;
    let ringPixels;
    let stars;
    let ridge; // the row where the rocks start, per column
    const prepare = () => {
      open = Uint8Array.from({ length: W * H }, (_, o) => (f.isSky(o) ? 1 : 0));
      skyPixels = [];
      planetPixels = [];
      ringPixels = [];
      ridge = Array.from({ length: W }, (_, x) => {
        let y = H - 1;
        while (y > 0 && open[y * W + x] === 0) y--;
        while (y < H && open[y * W + x] === 1) y++;
        return y;
      });
      const [pc, ps] = [Math.cos(PLANET.tilt), Math.sin(PLANET.tilt)];
      const [rc, rs] = [Math.cos(RING.tilt), Math.sin(RING.tilt)];
      for (let y = 0; y < SKY_H; y++)
        for (let x = 0; x < W; x++) {
          const o = y * W + x;
          if (!open[o]) continue;
          skyPixels.push({
            o,
            x,
            y,
            hot: spotAt(HOT_SPOTS, x, y),
            cool: spotAt(COOL_SPOTS, x, y),
            d: dither(x, y) * 0.09,
          });
          const dx = (x + 0.5 - PLANET.x) / PLANET.r;
          const dy = (PLANET.y - y - 0.5) / PLANET.r;
          const r = Math.hypot(dx, dy);
          if (r < 1.22) {
            const nz = Math.sqrt(Math.max(0, 1 - r * r));
            const [e, n] = [dx * pc + dy * ps, dy * pc - dx * ps];
            const row = Math.floor((0.5 - Math.asin(clamp(n, -1, 1)) / Math.PI) * (MAP_H - 1)) * MAP_W;
            const column = ((Math.atan2(e, nz) / TAU) * MAP_W + MAP_W) % MAP_W;
            const under = Math.hypot(dx * rc - (dy + 0.1) * rs, ((dy + 0.1) * rc + dx * rs) / RING.flat);
            const shadow = dy < 0.1 && under > RING.inner && under < RING.outer ? 0.62 : 1;
            planetPixels.push({ x, y, r, n: [dx, dy, nz], row, column, shadow, d: dither(x, y) * 0.16 });
          }
          const [a, b] = [dx * rc - dy * rs, (dy * rc + dx * rs) / RING.flat];
          const q = Math.hypot(a, b);
          if (q > RING.inner && q < RING.outer && (b < 0 || r > 1))
            ringPixels.push({
              x,
              y,
              q: (q - RING.inner) / (RING.outer - RING.inner),
              a: Math.atan2(b, a),
              n: [dx, dy, 0.3],
            });
        }
      stars = skyPixels
        .filter(({ o }) => hash(o, 5) > 0.972)
        .map(({ x, y, o }) => ({ x, y, size: hash(o, 1), speed: 0.6 + hash(o, 2) * 1.8, tone: hash(o, 3) }));
    };
    /* Paints sky only: anything solid stays in front. */
    const put = (x, y, c, a = 1) => {
      const i = Math.floor(x);
      const j = Math.floor(y);
      if (i >= 0 && j >= 0 && i < W && j < H && open[j * W + i]) f.pixel(i, j, c, a);
    };
    const glowAt = (x, y, c, a) => {
      const i = Math.floor(x);
      const j = Math.floor(y);
      if (i < 0 || j < 0 || i >= W || j >= H || !open[j * W + i]) return;
      for (let k = 0; k < 3; k++) f.frame[(j * W + i) * 3 + k] += c[k] * a;
    };
    /* A filled polygon in the sky. */
    const shape = (points, c, a = 1) => {
      for (let i = 1; i + 1 < points.length; i++)
        rasterize(...points[0], 0, ...points[i], 0, ...points[i + 1], 0, W, H, (o) => {
          if (open[o]) f.pixel(o % W, Math.floor(o / W), c, a);
        });
    };
    const line = (p, q, c) => {
      const n = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]), 1));
      for (let i = 0; i <= n; i++) put(lerp(p[0], q[0], i / n), lerp(p[1], q[1], i / n), c);
    };

    /* ---- backdrop ---- */
    const drawNebula = (T, t) => {
      const [slow, fast] = [Math.floor(t * 0.7), Math.floor(t * 1.3)];
      const cool = COOL.map((c) => c.map((v, i) => v * T.tint[i]));
      const hot = HOT.map((c) => c.map((v, i) => v * lerp(1, T.tint[i], 0.6)));
      const { frame } = f;
      for (const p of skyPixels) {
        const a = CLOUDS[0][p.y * NW + ((p.x + slow) & 511)];
        const b = CLOUDS[1][p.y * NW + ((p.x - fast) & 511)];
        const warmth = (a * 0.4 + b * 0.75 - 0.72 + T.warm * 0.16) * 2.6 + p.hot * (0.6 + T.warm) + p.d;
        let c;
        if (warmth > 0.12) c = hot[Math.min(5, Math.floor(warmth * 6.4))];
        else c = cool[clamp(Math.floor((a * 0.85 + b * 0.3 - 0.38 + p.cool * 0.8 + p.d) * 8), 0, 5)];
        frame.set(c, p.o * 3);
      }
      for (const s of stars) {
        const k = 0.45 + 0.4 * Math.sin(pose(t, 5) * s.speed + s.tone * 40) + T.eclipse * 0.2;
        const c = s.tone > 0.8 ? [1, 0.8, 0.65] : s.tone > 0.5 ? [0.7, 0.88, 1] : [1, 1, 1];
        put(s.x, s.y, c, clamp(k));
        if (s.size > 0.9)
          for (const [i, j] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ])
            put(s.x + i, s.y + j, c, clamp(k - 0.35));
      }
    };
    /* The star that lights the scene, in view when it passes behind. */
    const drawKeyStar = (T, t) => {
      if (T.dir[2] > -0.6) return;
      const x = W / 2 - (CAM.f * T.dir[0]) / T.dir[2];
      const y = CAM.horizon + (CAM.f * T.dir[1]) / T.dir[2];
      const c = T.col.map((v) => v / Math.max(...T.col));
      for (let j = -16; j <= 16; j++)
        for (let i = -16; i <= 16; i++) {
          const r = Math.hypot(i, j);
          if (r < 3.4) put(x + i, y + j, r < 2.5 ? [1, 1, 0.95] : mix3(c, [1, 1, 1], 0.5));
          else if (r < 15) glowAt(x + i, y + j, c, (Math.ceil((1 - r / 15) * 4) / 4) * 0.4);
        }
      const reach = 9 + Math.round(Math.sin(pose(t, 3) * 1.3));
      for (let i = 4; i < reach; i++)
        for (const [a, b] of [
          [i, 0],
          [-i, 0],
          [0, i],
          [0, -i],
        ])
          glowAt(x + a, y + b, [1, 1, 1], 0.5 * (1 - i / reach));
    };
    const shadeOf = (n, T, d) => steps(dot(n, T.dir) * 1.3 + d + 0.3, 6);
    const NIGHT_SIDE = hexColor("#120a26");
    const drawMoon = (T, t, front) => {
      const a = (t / 92) * TAU + 2.6;
      if (Math.sin(a) < 0 !== front) return;
      const [i, j] = [Math.cos(a) * PLANET.r * 1.85, -Math.sin(a) * PLANET.r * 0.52];
      const x = Math.round(PLANET.x + i);
      const y = Math.round(PLANET.y + j + i * RING.tilt + 3);
      for (let b = -5; b <= 5; b++)
        for (let c = -5; c <= 5; c++) {
          const r = Math.hypot(b, c) / 5.3;
          if (r > 1) continue;
          const k = shadeOf([c / 5.3, -b / 5.3, Math.sqrt(1 - r * r)], T, 0);
          const crater = hash(Math.floor((c + 9) / 2), Math.floor((b + 9) / 2)) > 0.7;
          put(x + c, y + b, mix3([0.16, 0.14, 0.28], crater ? [0.55, 0.62, 0.72] : [0.82, 0.88, 0.92], k));
        }
    };
    const drawPlanet = (T, t) => {
      const turn = t * 1.1;
      const rim = mix3(
        T.col.map((v) => v / Math.max(...T.col)),
        [1, 0.62, 0.3],
        T.eclipse
      );
      for (const p of planetPixels) {
        if (p.r >= 1) {
          // air, brightest on the side the light comes from
          const k = T.eclipse * 0.75 + 0.35 * clamp(dot(p.n, T.dir) + 0.25);
          glowAt(p.x, p.y, rim, k * (Math.ceil((1.22 - p.r) * 18 + p.d * 3) / 4) * 0.55);
          continue;
        }
        const base = BANDS[planetMap[p.row + (Math.floor(p.column + turn) % MAP_W)]];
        const light = shadeOf(p.n, T, p.d) * p.shadow;
        let c = mix3(
          mix3(NIGHT_SIDE, base, 0.14),
          base.map((v, i) => v * (0.72 + 0.34 * rim[i])),
          light
        );
        if (T.eclipse > 0)
          c = mix3(
            c,
            base.map((v, i) => v * [0.3, 0.16, 0.24][i]),
            T.eclipse * 0.7
          );
        if (p.r > 0.978) c = mix3(c, rim, Math.max(0.5 * light, T.eclipse));
        put(p.x, p.y, c);
      }
      for (const p of ringPixels) {
        if (p.q > 0.5 && p.q < 0.6) continue;
        const grain = hash(Math.floor(p.q * 14), Math.floor(((p.a + t * 0.02) / TAU) * 200));
        const c = RING_COLORS[Math.floor(p.q * 14) % 5];
        const k = 0.45 + 0.55 * clamp(0.6 + T.dir[2] * 0.5 + T.eclipse * 0.4);
        put(p.x, p.y, grain > 0.97 ? [1, 0.98, 0.9] : c.map((v, i) => v * k * lerp(1, rim[i], 0.4)), 0.9);
      }
    };

    /* ---- creatures ----
       Drawn in slices from nose to tail along the track, so they bend with it. */
    const WHALE = {
      ...hexColors({
        rim: "#a5f0ff",
        back: "#3a62cc",
        side: "#2c479f",
        low: "#223479",
        belly: "#cfd6fb",
        groove: "#8c9ae0",
        mark: "#7dfcff",
        fin: "#4d7fe0",
        finDark: "#1d2c69",
        eye: "#0a0d28",
      }),
      top: [
        [0, 1.5],
        [0.05, 4.5],
        [0.16, 7.5],
        [0.36, 8.5],
        [0.6, 6.4],
        [0.82, 3],
        [0.95, 1.7],
        [1, 1.6],
      ],
      bottom: [
        [0, 1.5],
        [0.04, 4],
        [0.14, 7.6],
        [0.3, 8.6],
        [0.46, 6.6],
        [0.64, 3.8],
        [0.84, 1.9],
        [1, 1.4],
      ],
    };
    const drawWhale = (s, way, size, t) => {
      const at = follow(s, way);
      const long = 112 * size;
      const p = pose(t, 6);
      const wave = (d) => 1.8 * size * Math.sin(p * 1.5 - (d / long) * 4) * (d / long);
      const spot = (d, w) => at(d, w + wave(d));
      // the far fin and the tail go behind the body
      const beat = Math.sin(p * 1.15);
      const flap = Math.sin(p * 1.5 - 4.4);
      const fin = (root, reach, lift, c) =>
        shape(
          [
            spot(root, 1 * size),
            spot(root + 9 * size, 2 * size),
            spot(root + reach, lift),
            spot(root + reach * 0.72, lift * 1.02),
          ],
          c
        );
      fin(33 * size, 25 * size, (10 + 7 * beat) * size, WHALE.finDark);
      for (const [lift, c] of [
        [10 + 4 * flap, WHALE.side],
        [-9 + 5 * flap, WHALE.back],
      ]) {
        const root = long - 3 * size;
        shape(
          [
            spot(root, 1.5 * size),
            spot(root, -1.5 * size),
            spot(root + 15 * size, lift * size),
            spot(root + 8 * size, lift * 1.05 * size),
          ],
          c
        );
        line(spot(root + 1, (lift > 0 ? 1.5 : -1.5) * size), spot(root + 8 * size, lift * 1.05 * size), WHALE.rim);
      }
      for (let d = 0; d <= long; d += 0.5) {
        const k = d / long;
        const top = atHour(WHALE.top, k)[0] * size;
        const low = atHour(WHALE.bottom, k)[0] * size;
        for (let w = -low; w <= top; w += 0.5) {
          let c = w > top * 0.45 ? WHALE.back : w > -low * 0.1 ? WHALE.side : WHALE.low;
          const jaw = -low * (0.15 + 0.5 * clamp((k - 0.18) * 3));
          if (w < jaw && k < 0.62) c = k < 0.42 && Math.floor((w + 40) / size) % 2 ? WHALE.groove : WHALE.belly;
          if (w > top - 1) c = WHALE.rim;
          // constellation markings, lit by a slow wave from nose to tail
          const cell = hash(Math.floor(d / (5 * size)), Math.floor(w / (3 * size)), 4);
          const inCell = d % (5 * size) < 1.6 && Math.abs(w) % (3 * size) < 1.4;
          if (w > jaw + 1 && w < top - 1.5 && k > 0.2 && cell > 0.45 && inCell)
            c = mix3(c, WHALE.mark, steps(0.75 + 0.5 * Math.sin(k * 9 - p * 1.8), 3));
          put(...spot(d, w), c);
        }
      }
      for (const [dd, ww, c] of [
        [0, 0, WHALE.eye],
        [1, 0, WHALE.eye],
        [0, 1, WHALE.eye],
        [1, 1, [1, 1, 1]],
        [0, 2, WHALE.mark],
        [1, 2, WHALE.mark],
      ])
        put(...spot(17 * size + dd, ww), c);
      // a nub on the back, then the near fin sweeping up and down
      shape([spot(68 * size, 5 * size), spot(76 * size, 4 * size), spot(77 * size, 9 * size)], WHALE.back);
      const lift = (-7 - 12 * beat) * size;
      const root = 31 * size;
      const tip = spot(root + 27 * size, lift);
      shape(
        [spot(root, -2 * size), spot(root + 10 * size, -3 * size), tip, spot(root + 17 * size, lift * 0.95)],
        WHALE.fin
      );
      line(spot(root, -2 * size), spot(root + 17 * size, lift * 0.95), WHALE.rim);
      line(spot(root + 17 * size, lift * 0.95), tip, WHALE.rim);
    };
    /* Star dust shaken loose behind anything big. */
    const drawWake = (s, way, from, c, t) => {
      const at = follow(s, way);
      for (let i = 0; i < 26; i++) {
        const age = (t * 0.25 + hash(i, 8)) % 1;
        const d = from + age * 70;
        const w = (hash(i, 9) - 0.5) * (8 + age * 14);
        if (age < 0.9) put(...at(d, w), c, steps(1.1 - age, 4) * (0.5 + 0.5 * Math.sin(t * 4 + i * 2)));
      }
    };
    const MANTA = hexColors({
      back: "#4b2a96",
      wing: "#6f3cc4",
      tip: "#a052e0",
      rim: "#ff9be6",
      mark: "#7ff5ff",
      dark: "#28145c",
    });
    const drawManta = (s, way, size, t, late) => {
      const at = follow(s, way);
      const p = pose(t, 7) * 1.9 + late;
      const long = 38 * size;
      const flap = Math.sin(p);
      const tail = (d) => Math.sin(p * 0.8 - d * 0.12) * 2.2 * clamp((d - long) / 20);
      for (let d = long - 2; d < long + 46 * size; d += 0.5)
        put(...at(d, tail(d)), Math.floor(d / 4) % 3 ? MANTA.wing : MANTA.rim);
      for (const side of [-1, 1])
        for (let i = 0; i < 8 * size; i += 0.5)
          put(...at(-i, side * (3.2 * size - i * 0.12 * (1 + flap))), i > 5 * size ? MANTA.rim : MANTA.back);
      for (let d = 0; d <= long; d += 0.5) {
        const k = d / long;
        // the wing: a long leading edge, then a scooped trailing one
        const reach = k < 0.52 ? 0.2 + 0.8 * Math.pow(k / 0.52, 0.75) : Math.pow(1 - (k - 0.52) / 0.48, 1.7);
        const half = Math.max(1.4, reach * (19 + 3.5 * flap)) * size;
        for (let w = -half; w <= half; w += 0.5) {
          const q = Math.abs(w) / half;
          const sweep = d + Math.pow(Math.abs(w) / (20 * size), 2) * (7 - 5 * flap) * size;
          let c = Math.abs(w) < 3.4 * size ? MANTA.back : q < 0.66 ? MANTA.wing : MANTA.tip;
          if (Math.abs(w) < 0.8) c = MANTA.dark;
          if (Math.abs(w) > half - 1.1) c = MANTA.rim;
          const lane = Math.abs(Math.abs(w) - (5 + 9 * clamp(1 - Math.abs(k - 0.45) * 2.4)) * size) < 0.8;
          if (lane && Math.floor(d) % 5 < 2 && k > 0.12 && k < 0.8)
            c = mix3(MANTA.wing, MANTA.mark, steps(0.8 + 0.4 * Math.sin(p * 1.3 - k * 6), 3));
          put(...at(sweep, w), c);
        }
      }
      for (const side of [-1, 1]) put(...at(4 * size, side * 3.6 * size), [1, 1, 1]);
    };

    const JELLY = [
      ["#ff8fd6", "#c44fb8", "#ffe3f7", "#7a2f9a"],
      ["#7ff0ea", "#2fa3c8", "#eaffff", "#1e5fa0"],
      ["#ffc27a", "#e0705a", "#fff3d0", "#96406e"],
    ].map((c) => c.map(hexColor));
    const drawJelly = (x, y, r, tone, t, late) => {
      const [skin, shade, lit, trail] = JELLY[tone];
      const beat = Math.sin(pose(t, 6) * 2.4 + late);
      const wide = r * (1 + 0.16 * beat);
      const tall = r * (1.05 - 0.18 * beat);
      const count = Math.round(r * 0.9);
      for (let i = 0; i < count; i++) {
        const u = (i / (count - 1)) * 2 - 1;
        const reach = r * (2.1 + 0.6 * hash(i, late));
        for (let d = 0; d < reach; d++) {
          const sway = Math.sin(d * 0.45 - pose(t, 6) * 2.4 + i * 1.3 + late) * (0.4 + d * 0.09);
          put(x + u * wide * 0.72 + sway, y + d, Math.floor(d / 2 + i) % 3 ? trail : skin, d > reach * 0.7 ? 0.5 : 0.9);
        }
      }
      for (let j = -Math.ceil(tall); j <= 1; j++) {
        const half = wide * Math.sqrt(Math.max(0, 1 - Math.pow(j / (tall + 0.4), 2)));
        for (let i = -Math.ceil(half); i <= half; i++) {
          const edge = Math.abs(i) > half - 1.2 || j < -tall + 0.8;
          let c = i < -half * 0.2 ? skin : shade;
          if (edge) c = lit;
          if (j === 1) c = (i + 40) % 2 ? lit : trail;
          if (Math.abs(i) < wide * 0.3 && j > -tall * 0.62 && j < 0) c = lit;
          put(x + i, y + j, c, edge || j === 1 ? 1 : 0.88);
        }
      }
    };
    const SCHOOL = [
      [-3, 0, 8, 0],
      [9, 22, 6, 1],
      [-9, 34, 5, 2],
      [2, 50, 7, 1],
      [11, 66, 4.5, 0],
      [-6, 74, 6, 0],
    ];

    /* ---- the shy local ---- */
    const ALIEN = {
      colors: hexColors({
        g: "#8fe36c",
        l: "#c8ff9a",
        d: "#4a9a52",
        k: "#1a1440",
        w: "#ffffff",
        p: "#ff8fb8",
        s: "#4a9a52",
      }),
      art: [
        "...s......s...",
        "....s....s....",
        "...gllllggg...",
        "..glllggggggd.",
        ".gkkkkggkkkkgd",
        ".gkwkkggkwkkgd",
        ".gkkkkggkkkkgd",
        ".ggkkggggkkggd",
        ".ppgggggggggpp",
        "..dgggkkkgggd.",
        "...ddggggggd..",
        "....dggggd....",
        "...ggggggggd..",
        "..gggllllgggd.",
        "..gggllllgggd.",
      ],
    };
    const drawAlien = (x, a, long, t) => {
      const ground = ridge[Math.round(x + 7)];
      const rise = Math.min(a, long - a) * 9;
      // peeks with its eyes first, waits, then comes up properly
      const up = Math.round(a < 1.6 ? Math.min(rise, 7) : Math.min(14, 7 + (a - 1.6) * 14, rise * 1.6));
      const top = ground - up;
      const tone = 0.5 + 0.5 * Math.sin(t * 4);
      const tilt = Math.floor(t * 2.5) % 2;
      const blink = a % 2.7 > 2.5;
      const look = Math.floor(a / 1.3) % 3;
      ALIEN.art.forEach((row, j) =>
        [...row].forEach((key, i) => {
          if (key === ".") return;
          let c = key;
          if (blink && (key === "k" || key === "w") && j < 8) c = j === 6 ? "k" : "g";
          else if (key === "w") c = look === 0 ? "w" : "k";
          else if (key === "k" && look === 1 && j === 5 && row[i + 1] !== "k" && i !== 6) c = "w";
          put(x + i, top + j, ALIEN.colors[c]);
        })
      );
      for (const [i, s] of [
        [2 + tilt, 1],
        [11 - tilt, 2],
      ]) {
        put(x + i, top - 1, mix3(ALIEN.colors.p, [1, 1, 0.8], tone));
        glowAt(x + i, top - 2, [1, 0.5, 0.7], 0.3 * tone * s * 0.7);
      }
      if (a > 3 && a < long - 1.5) {
        // a wave hello
        const wag = Math.floor(t * 4) % 2;
        line([x + 13, top + 13], [x + 15 + wag, top + 8], ALIEN.colors.g);
        for (const i of [0, 2]) put(x + 14 + wag + i, top + 6, ALIEN.colors.l);
        put(x + 15 + wag, top + 7, ALIEN.colors.g);
      }
    };

    /* ---- wormholes ---- */
    const HOLES = [
      { x: 23, y: 53, r: 17 },
      { x: 289, y: 55, r: 15 },
    ].map((h) => ({
      ...h,
      s: nearestOnTrack(h.x, h.y),
      p: [(h.x - W / 2) / 26, CAM.y - (h.y - CAM.horizon) / 26, -2.6],
    }));
    const HOLE_COLORS = [
      ["#0c0630", "#2c1a86", "#5a35d8", "#3f9cf0", "#8ff4ff", "#ffffff"],
      ["#1a0428", "#5a1078", "#b02aa8", "#ff5fa8", "#ffc07a", "#fff6d8"],
      ["#03140f", "#0a4a4a", "#0f8a70", "#4fdc7a", "#d2ff8a", "#ffffe8"],
      ["#071a34", "#0d5a7c", "#1fb0a8", "#ffae42", "#ffe48a", "#ffffff"],
    ].map((c) => c.map(hexColor));
    const HOLE_LONG = 13.5;
    /* Which wormhole is open, how wide, and what it is up to. */
    const wormholeAt = (t) => {
      const [a, n] = cycle(t, 37, 20);
      if (a > HOLE_LONG) return null;
      const wide = smoothstep(0, 1.8, a) * (1 - smoothstep(HOLE_LONG - 1.6, HOLE_LONG, a));
      const kind = n % 4;
      const side = (n + Math.floor(n / 4)) % 2;
      return { a, kind, side, wide, ...HOLES[side], colors: HOLE_COLORS[kind] };
    };
    const drawWormhole = (h, t) => {
      const R = h.r * h.wide;
      if (R < 1) return;
      const spin = pose(t, 10) * 2.6;
      const out = R * 1.6;
      for (let y = Math.floor(h.y - out); y <= h.y + out; y++)
        for (let x = Math.floor(h.x - out); x <= h.x + out; x++) {
          const dx = x + 0.5 - h.x;
          const dy = (y + 0.5 - h.y) * 1.06;
          const a = Math.atan2(dy, dx);
          const r = Math.hypot(dx, dy) / (R * (1 + 0.035 * Math.sin(a * 5 + spin)));
          if (r > 1.6) continue;
          if (r > 1) {
            glowAt(x, y, h.colors[3], Math.ceil((1.6 - r) * 5 + dither(x, y)) * 0.1 * h.wide);
            continue;
          }
          // spiral arms, tighter and brighter toward the throat
          const arm = Math.sin(a * 3 + Math.log(r + 0.12) * 5 + spin);
          let v = 1.9 + arm * 1.5 + (1 - r) * 0.9 + dither(x, y) * 0.6;
          if (r > 0.86) v = 4 + arm;
          if (r < 0.2) v = 5;
          put(x, y, h.colors[clamp(Math.round(v), 0, 5)]);
        }
      for (let i = 0; i < 12; i++) {
        const k = (t * 0.33 + i / 12) % 1;
        const a = i * 2.4 + k * 5;
        put(h.x + Math.cos(a) * R * 1.8 * (1 - k), h.y + Math.sin(a) * R * 1.7 * (1 - k), h.colors[5], steps(k * 2, 3));
      }
    };
    const EYE = hexColors({
      white: "#fff3c4",
      iris: "#ff8a2a",
      ring: "#b8341f",
      pupil: "#16061f",
      lid: "#5b2a86",
      crease: "#8a48bc",
    });
    const TENTACLE = hexColors({ skin: "#8a48bc", dark: "#4c2276", rim: "#d694ff", cup: "#ffb7d8" });
    /* Something very large takes a look through. */
    const drawVisitor = (h, t) => {
      const grow = smoothstep(2.6, 5, h.a) * (1 - smoothstep(9.6, 11.2, h.a));
      const p = pose(t, 7);
      if (h.a > 2 && h.a < 11.4) {
        const lids = smoothstep(2, 3, h.a) * (1 - smoothstep(10.6, 11.4, h.a)) * (h.a % 3.1 > 2.85 ? 0.15 : 1);
        const look = [0, -1, -1, 1, 1, 0][Math.floor(h.a / 1.25) % 6] * 3;
        const R = h.r * 0.74;
        for (let y = -Math.ceil(R); y <= R; y++)
          for (let x = -Math.ceil(R); x <= R; x++) {
            const r = Math.hypot(x, y) / R;
            if (r > 1) continue;
            const slit = 0.74 * lids * Math.sqrt(1 - Math.pow(x / R, 2));
            const iris = Math.hypot(x - look, y * 1.05) / R;
            let c = EYE.white;
            if (iris < 0.5) c = iris > 0.4 ? EYE.ring : EYE.iris;
            if (iris < 0.44 && Math.abs(x - look) < 1.8) c = EYE.pupil;
            if (x - look === -3 && y === -3) c = [1, 1, 1];
            if (Math.abs(y / R) > slit) c = Math.abs(y / R) < slit + 0.14 ? EYE.crease : EYE.lid;
            put(h.x + x, h.y + y, c);
          }
      }
      if (grow <= 0) return;
      for (let i = 0; i < 4; i++) {
        let a = [2.5, 0.75, -2.3, -0.8][i] + 0.25 * Math.sin(p * 1.1 + i * 2);
        let x = h.x + Math.cos(a) * h.r * 0.72;
        let y = h.y + Math.sin(a) * h.r * 0.72;
        const long = (25 + 5 * hash(i, 6)) * grow;
        for (let d = 0; d < long; d += 0.5) {
          const wide = 3.1 * (1 - d / (long + 3)) + 0.5;
          a += 0.5 * (0.075 * (i % 2 ? -1 : 1) * (d / 14) + 0.09 * Math.sin(p * 1.6 - d * 0.22 + i));
          x += Math.cos(a) * 0.5;
          y += Math.sin(a) * 0.5;
          for (let w = -wide; w <= wide; w += 0.5) {
            let c = w < 0 ? TENTACLE.skin : TENTACLE.dark;
            if (w < 1 - wide) c = TENTACLE.rim;
            if (w > wide - 1.4 && Math.floor(d) % 3 === 0) c = TENTACLE.cup;
            put(x - Math.sin(a) * w * (i % 2 ? 1 : -1), y + Math.cos(a) * w * (i % 2 ? 1 : -1), c);
          }
        }
      }
    };
    const HOLD = ["#ff8a2c", "#ffb35c", "#c4521c"].map(hexColor);
    const ROCK = ["#9a8f92", "#cfc2b8", "#565468"].map(hexColor);
    /* Loose rocks, and a climbing hold somebody dropped, spiral in. */
    const drawSwallowed = (h, t) => {
      for (let i = 0; i < 6; i++) {
        const k = (h.a - 1.6 - i * 1.1) / 4.6;
        if (k <= 0 || k >= 1) continue;
        const far = 62 * Math.pow(1 - k, 0.8);
        const a = -1.57 + (h.side ? -0.5 : 0.5) + ((i % 3) - 1) * 0.35 + 5 * k * k; // from high up
        const [x, y] = [h.x + Math.cos(a) * far, h.y + Math.sin(a) * far * 0.9];
        const big = (i % 3 === 1 ? 7.5 : 4) * (1 - 0.75 * k * k);
        const turn = pose(t, 8) * 1.6 + i;
        const lump = (r, dx, dy) =>
          Array.from({ length: 7 }, (_, j) => {
            const b = turn + (j / 7) * TAU;
            const q = r * (0.75 + 0.4 * hash(j, i));
            return [x + dx + Math.cos(b) * q, y + dy + Math.sin(b) * q];
          });
        const [body, lit, dark] = i % 3 === 1 ? HOLD : ROCK;
        shape(lump(big, 0, 0), dark);
        shape(lump(big * 0.8, -0.6, -0.8), body);
        shape(lump(big * 0.42, -1.2, -1.4), lit);
        if (i % 3 === 1 && big > 3) put(x, y, [0.2, 0.1, 0.15]);
      }
    };
    const SHIP = hexColors({
      hull: "#f4f1ec",
      shade: "#a9b6cc",
      red: "#e8423c",
      dark: "#8c2036",
      glass: "#59d8f2",
      fire: "#ffd25a",
      ember: "#ff7a2c",
    });
    /* A little rocket, 17 px long, shot out along the track. */
    const drawRocket = (h, t) => {
      const go = h.a - 2.6;
      if (go < 0) return;
      const way = h.side ? -1 : 1;
      const at = follow(h.s + way * (go * 16 + go * go * 5), way);
      const hidden = Math.max(0, 1.2 - go) * 14; // still inside the throat
      const flick = Math.floor(t * 12) % 3;
      for (let d = 0; d < 17 - hidden; d += 0.5) {
        const half = d < 5 ? Math.sqrt(d / 5) * 3.2 : 3.2 - Math.max(0, d - 12) * 0.25;
        for (let w = -half; w <= half; w += 0.5) {
          let c = w > 0.3 ? SHIP.hull : SHIP.shade;
          if (d < 4) c = w > 0 ? SHIP.red : SHIP.dark;
          if (Math.hypot(d - 8, w - 0.3) < 1.6) c = SHIP.glass;
          put(...at(d, w), c);
        }
      }
      if (hidden < 5)
        for (const s of [-1, 1]) shape([at(10, s * 2.5), at(18, s * 6), at(16, s * 2)], s > 0 ? SHIP.red : SHIP.dark);
      if (hidden > 0) return;
      for (let d = 17; d < 25 + flick * 2; d += 0.5)
        for (let w = -2; w <= 2; w += 0.5)
          if (Math.abs(w) < 2.2 * (1 - (d - 17) / 14))
            put(...at(d, w), d < 20 ? [1, 1, 0.85] : d < 23 ? SHIP.fire : SHIP.ember);
      for (let i = 0; i < 14; i++) {
        const d = 26 + i * 4 + (hash(i, Math.floor(t * 8)) - 0.5) * 3;
        put(...at(d, (hash(i, 7) - 0.5) * (1 + i * 0.5)), i < 5 ? SHIP.ember : SHIP.shade, 1 - i / 15);
      }
    };
    /* A shoal of glowing fish pours out and away. */
    const drawShoal = (h, t) => {
      const way = h.side ? -1 : 1;
      for (let i = 0; i < 18; i++) {
        const go = h.a - 2.2 - i * 0.24 - hash(i, 2) * 0.5;
        if (go < 0) continue;
        const at = follow(h.s + way * go * (34 + hash(i, 4) * 8), way);
        const w =
          Math.sin(go * 2.2 + i) * (2 + 5 * hash(i, 5)) * Math.min(1, go) + (hash(i, 6) - 0.5) * 9 * Math.min(1, go);
        const c = JELLY[i % 3];
        const flick = Math.floor(t * 8 + i) % 2 ? 1 : -1;
        for (const [d, k, j] of [
          [0, 0, 2],
          [1, 0, 2],
          [2, 0, 0],
          [3, 0, 0],
          [4, 0, 1],
          [1, 1, 0],
          [2, 1, 2],
          [3, 1, 0],
          [1, -1, 0],
          [2, -1, 1],
          [3, -1, 1],
          [5, flick, 0],
          [6, flick * 2, 2],
          [6, 0, 0],
        ])
          put(...at(d, w + k), c[j]);
      }
    };

    /* ---- small traffic ---- */
    const drawTraffic = (t, wind) => {
      if (wind > 0) {
        const [a, n] = cycle(t, 7.7, 3);
        if (a < 0.9) {
          const from = [
            [8, 8],
            [70, 2],
            [298, 58],
            [150, 1],
            [40, 4],
          ][n % 5];
          const [x, y] = [from[0] + a * 46, from[1] + a * 20];
          for (let i = 0; i < 11; i++)
            put(x - i * 1.0, y - i * 0.43, i < 2 ? [1, 1, 1] : [0.62, 0.86, 1], steps(1 - i / 11, 4) * (1 - a * 0.6));
        }
      }
      // three freighters in line, high above the board
      const [a, n] = cycle(t, 53, 8);
      const way = n % 2 ? 1 : -1;
      for (let i = 0; i < 3; i++) {
        const x = Math.floor(W / 2 + way * (a * 13 - 190 - i * 17));
        const y = 5 + i * 2;
        for (let d = 0; d < 9; d++) put(x - way * d, y, d < 2 ? SHIP.glass : SHIP.shade);
        for (let d = 3; d < 8; d++) put(x - way * d, y - 1, SHIP.hull);
        for (let d = 2; d < 8; d++) put(x - way * d, y + 1, [0.28, 0.32, 0.5]);
        for (let d = 9; d < 15; d++) put(x - way * d, y, SHIP.ember, steps(1 - (d - 9) / 6, 3));
        if (Math.sin(t * 2 + i) > 0.6) put(x - way * 4, y + 1, SHIP.red);
      }
    };

    /* ---- moving light ---- */
    const SHEEN = [
      [0, 0.075, 0.07],
      [0.07, 0.016, 0.062],
      [0.074, 0.05, 0],
    ];
    /* Three soft bands of color, 64 entries each, looked up per pixel. */
    const SWEEP = Array.from({ length: 192 }, (_, i) => {
      const band = Math.ceil(clamp(1.05 - 1.4 * Math.abs(((i % 64) - 32) / 16)) * 5) / 5;
      return SHEEN[Math.floor(i / 64)].map((v) => v * band);
    });
    const addMovingLight = (t, lights) => {
      const pulses = CRYSTALS.map((c) => {
        const k = 0.35 + 0.65 * steps(0.5 + 0.5 * Math.sin(t * 0.9 + c.phase), 6);
        return { p: c.p, reach: 14 * c.size * c.size, c: c.glow.map((v) => v * k) };
      });
      const left = pulses.filter((c) => c.p[0] < 0);
      const right = pulses.filter((c) => c.p[0] >= 0);
      // things behind the board light it from just in front instead
      const onBoardLights = lights.map(({ front: [x, y, z], c, k, dim = 1, fade, reach }) => {
        return { x, y, z, c, k: k * dim, fade, reach };
      });
      const offBoardLights = lights.map(({ p: [x, y, z], c, k, far = 40 }) => ({
        x,
        y,
        z,
        c,
        k,
        fade: 0.16,
        reach: far,
      }));
      const slide = 18 - ((t * 0.17) % 9); // the bands repeat every 9 units
      const out = [0, 0, 0];
      const add = (c, k) => {
        out[0] += c[0] * k;
        out[1] += c[1] * k;
        out[2] += c[2] * k;
      };
      f.addLight((x, y, z, nx, ny, nz) => {
        out[0] = out[1] = out[2] = 0;
        const off = z * cos - (y - BOARD.y) * sin;
        const board = off > -0.05 && off < 0.4 && y > BOARD.y && x < 2.48 && x > -2.48;
        if (board) add(SWEEP[Math.floor((x * 0.55 + y * 0.8 + slide) * (64 / 3)) % 192], 1);
        else
          for (const l of x < 0 ? left : right) {
            const a = l.p[0] - x;
            const b = l.p[1] - y;
            const d = l.p[2] - z;
            const r2 = a * a + b * b + d * d;
            if (r2 < l.reach) add(l.c, Math.ceil((1 - r2 / l.reach) * 5) / 5 / (1 + r2 * 9));
          }
        for (const l of board ? onBoardLights : offBoardLights) {
          const a = l.x - x;
          const b = l.y - y;
          const d = l.z - z;
          const r2 = a * a + b * b + d * d;
          if (r2 >= l.reach) continue;
          const facing = (nx * a + ny * b + nz * d) / Math.sqrt(r2);
          if (board && facing <= 0) continue;
          const near = 1 - r2 / l.reach;
          const k = (l.k * (board ? facing : 0.3 + 0.9 * Math.max(0, facing)) * near) / (1 + l.fade * r2);
          const step = Math.ceil(k * 28) / 28;
          out[0] += l.c[0] * step;
          out[1] += l.c[1] * step;
          out[2] += l.c[2] * step;
        }
        return out;
      });
    };
    /* Sparks that run along the seams. */
    const SPARK_PATHS = [
      ...SEAMS_UP.filter((s, i) => i % 2 === 0).map(([u, a, b]) => [u, a, u, b]),
      ...SEAMS_ACROSS.slice(0, 10).map(([v, a, b]) => [a, v, b, v]),
    ].map(([u0, v0, u1, v1], i) => ({
      long: Math.hypot(u1 - u0, v1 - v0),
      at: (d) => onBoard(u0 + (u1 - u0) * d, v0 + (v1 - v0) * d, 0.012),
      period: 7 + hash(i, 12) * 9,
      offset: hash(i, 13) * 16,
    }));
    const SPARK = hexColor("#4fd4ee");
    const drawSparks = (t) => {
      for (const s of SPARK_PATHS) {
        const [a] = cycle(t, s.period, s.offset);
        const head = a * 0.75;
        if (head > s.long + 0.6) continue;
        for (let d = 0; d < 0.55; d += 0.02) {
          const k = (head - d) / s.long;
          if (k > 0 && k < 1) f.point(s.at(k), d < 0.06 ? P.cyanTip : SPARK, steps(1 - d / 0.6, 3) * 0.6);
        }
      }
    };

    /* Little star creatures that drift in front of the board, lighting the
       panels and holds they pass. */
    const WISPS = [
      { glow: [1, 0.66, 0.24], body: hexColor("#fff2c4"), tail: hexColor("#ffb648"), pace: 0.17, start: 0.6 },
      { glow: [0.28, 0.85, 1], body: hexColor("#e8fdff"), tail: hexColor("#58d6ff"), pace: 0.13, start: 3.9 },
    ];
    const wispAt = (w, t) => {
      const a = t * w.pace + w.start;
      const v = 1.5 + 1.05 * Math.sin(a * 1.7 + w.start) + 0.06 * Math.sin(t * 1.9 + w.start);
      return onBoard(2.35 * Math.sin(a), v, 0.5 + 0.12 * Math.sin(a * 2.3));
    };
    const drawWisp = (w, p, t) => {
      for (let i = 7; i > 0; i--) f.point(wispAt(w, t - i * 0.16), w.tail, 0.75 - i * 0.09);
      f.halo(p, 6, w.glow, 0.3);
      const [x, y] = pixelOf(p);
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ])
        f.pixel(x + dx, y + dy, w.tail);
      f.pixel(x, y, w.body);
    };

    const animate = (engine, T, t, wind) => {
      f = engine;
      if (!open) prepare();
      const lights = [];
      drawNebula(T, t);
      drawKeyStar(T, t);
      drawMoon(T, t, false);
      drawPlanet(T, t);
      drawMoon(T, t, true);
      drawTraffic(t, wind);

      // a colossal star whale and her calf, or a family of mantas
      const [ride, rider] = cycle(t, 83, 15);
      const nose = 95 + ride * 13.5;
      const way = rider % 4 < 2 ? 1 : -1;
      const s = way > 0 ? nose : TRACK.length - nose;
      if (rider % 2 === 0) {
        drawWake(s, way, 118, WHALE.mark, t);
        drawWhale(s - way * 138, way, 0.4, t + 1);
        drawWhale(s, way, 1, t);
      } else {
        drawWake(s, way, 40, MANTA.rim, t);
        drawManta(s - way * 118, way, 0.5, t, 2);
        drawManta(s - way * 86, way, 0.42, t, 4);
        drawManta(s, way, 1, t, 0);
      }
      const belly = TRACK[clamp(Math.round(s - way * 40), 0, TRACK.length - 1)];
      if (belly[1] < 130)
        lights.push({
          p: [(belly[0] - W / 2) / 26, CAM.y - (belly[1] - CAM.horizon) / 26, -2.6],
          front: [(belly[0] - W / 2) / 40, 3.8, 2.5],
          fade: 0.4,
          reach: 13,
          c: rider % 2 ? [0.6, 0.25, 0.9] : [0.15, 0.6, 0.9],
          k: 0.9,
        });

      // jellyfish drift up from behind the rocks, one side then the other
      const [drift, school] = cycle(t, 61, 44);
      SCHOOL.forEach(([dx, dy, r, tone], i) => {
        const y = 122 + dy - drift * 4.4 - 3 * Math.max(0, Math.sin(drift * 1.2 + i));
        const x = (school % 2 ? 289 : 22) + dx + 4 * Math.sin(drift * 0.35 + i * 1.4);
        if (y > -30 && y < 125) drawJelly(Math.round(x), Math.round(y), r, tone, t, i * 1.9);
      });

      const hole = wormholeAt(t);
      if (hole) {
        drawWormhole(hole, t);
        [drawRocket, drawSwallowed, drawVisitor, drawShoal][hole.kind](hole, t);
        lights.push({
          p: hole.p,
          front: [Math.sign(hole.p[0]) * 2.6, 2.1, 1.75],
          fade: 0.75,
          dim: 0.45,
          reach: 14,
          c: hole.colors[3],
          k: 1.5 * hole.wide * (0.9 + 0.1 * Math.sin(t * 2)),
        });
      }
      const [peek, turn] = cycle(t, 27, 15);
      if (peek < 8.5) drawAlien(turn % 2 ? 266 : 29, peek, 8.5, pose(t, 8));

      const wisps = WISPS.map((w) => wispAt(w, t));
      wisps.forEach((p, i) => lights.push({ p, front: p, fade: 1.9, reach: 4.6, far: 3, c: WISPS[i].glow, k: 1 }));

      addMovingLight(t, lights);
      drawSparks(t);
      wisps.forEach((p, i) => drawWisp(WISPS[i], p, t));
      // landing lights run along the deck, dust floats over the rocks
      for (let i = 0; i < 17; i++) {
        const near = Math.abs(((i - t * 3 + 1000 * 17) % 17) - 8);
        f.point([(i - 8) * 0.2, DECK_Y - 0.08, DECK_Z + 0.02], mix3(P.edge, P.cyanTip, steps(near / 8, 4)));
      }
      for (let i = 0; i < 22; i++) {
        const x = (hash(i, 21) - 0.5) * 8 + 0.4 * Math.sin(t * 0.13 + i);
        const z = 1.9 - hash(i, 22) * 3;
        const y =
          Math.abs(x) < 2.6 ? 0.1 + 0.2 * hash(i, 23) : 0.3 + 0.9 * hash(i, 23) + 0.15 * Math.sin(t * 0.3 + i * 2);
        f.point([x, y, z], [0.8, 0.92, 1], 0.25 + 0.25 * Math.sin(t * 0.9 + i * 3));
      }
      if (T.lamps > 0) for (const L of LAMPS) f.halo([L.p[0], L.p[1], 1.76], 7, [0.6, 0.85, 1], 0.24 * T.lamps);
    };

    return {
      materials,
      build,
      timeOfDay,
      animate,
      lamps: LAMPS,
      lampSkips: ["strut", "edge", "lens", "deck", "cap"],
      sunArea: { center: [0, 1.2, -1], radius: 7.5 },
      bounce: 0.1,
      extraLight: (p, n, T, out) => {
        const off = p[2] * cos - (p[1] - BOARD.y) * sin;
        if (off < -0.05 || off > 0.4 || p[1] < BOARD.y || Math.abs(p[0]) > 2.48) return;
        const facing = dot(n, T.dir);
        const tint = facing > 0 && throughCrystal(p, T.dir);
        if (tint) for (let i = 0; i < 3; i++) out[i] += tint[0][i] * T.col[i] * facing * tint[1] * 1.3;
        for (const [at, c] of GLOWS) {
          const a = at[0] - p[0];
          const b = at[1] - p[1];
          const d = at[2] - p[2];
          const r2 = a * a + b * b + d * d;
          const k =
            (Math.max(0, n[0] * a + n[1] * b + n[2] * d) / Math.sqrt(r2) / (1 + r2 * 0.75)) * (1 - 0.6 * T.lamps);
          for (let i = 0; i < 3; i++) out[i] += c[i] * k;
        }
      },
      lightSteps: 24,
      glow: (tag, T) => {
        if (tag === "lens") return [0.92, 1, 1, 0.35 + 0.65 * T.lamps];
        return [...P[tag], 0.6];
      },
    };
  });

/* ----------------------------- FIGURES ------------------------------ */
/* Characters, built out of soft 3D shapes and drawn as pixel art. Units are
   metres: x to the figure's left (our right), y up, z toward us.

   A shape is { c, r, d }: a sphere around it, and the distance from a point
   to its surface. A group is shapes that melt together over `blend` metres,
   as [shape, color] pairs, where a color may depend on the point. */
const egg = (c, r, turn = 0) => {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [ix, iy, iz] = r.map((v) => 1 / v);
  const least = Math.min(...r);
  return {
    c,
    r: Math.max(...r),
    d: (x, y, z) => {
      const dx = x - c[0];
      const dy = y - c[1];
      const a = (dx * cos - dy * sin) * ix;
      const b = (dx * sin + dy * cos) * iy;
      const e = (z - c[2]) * iz;
      const k = Math.sqrt(a * a + b * b + e * e);
      const g = Math.sqrt((a * ix) ** 2 + (b * iy) ** 2 + (e * iz) ** 2);
      return g < 1e-6 ? -least : (k * (k - 1)) / g;
    },
  };
};
/* A rounded stick from a to b, `ra` thick at one end and `rb` at the other. */
const bone = (a, b, ra, rb = ra) => {
  const [ux, uy, uz] = sub(b, a);
  const uu = ux * ux + uy * uy + uz * uz;
  return {
    c: mix3(a, b, 0.5),
    r: Math.sqrt(uu) / 2 + Math.max(ra, rb),
    d: (x, y, z) => {
      const dx = x - a[0];
      const dy = y - a[1];
      const dz = z - a[2];
      const t = clamp((dx * ux + dy * uy + dz * uz) / uu);
      return Math.sqrt((dx - ux * t) ** 2 + (dy - uy * t) ** 2 + (dz - uz * t) ** 2) - ra - (rb - ra) * t;
    },
  };
};

/* Six shades of a color, with cool shadows and warm lights. `vivid` ones stay
   closer to the color itself, which suits small pictures of things. */
const FIGURE_SHADES = [0.2, 0.36, 0.56, 0.82, 1];
const figureRamps = {};
const figureRamp = (hex, vivid) => {
  const key = vivid ? `${hex} vivid` : hex;
  if (!figureRamps[key]) {
    const c = hexColor(hex);
    const dark = [0.15, 0.08, 0.24];
    const bright = [1, 0.96, 0.84];
    const b = 0.35 + 0.65 * Math.min(1, Math.max(...c) * 1.275);
    // Vivid shadows lose the least red, so yellow goes to orange, not to olive.
    const shadows = vivid
      ? [0.44, 0.65, 0.84].map((k) => mix3(c.map((v, i) => v * k ** [0.8, 1.2, 1.1][i]), dark, 0.12))
      : [0.72, 0.5, 0.26].map((k) => mix3(c, dark, k));
    const shine = vivid ? 0.7 : 1;
    figureRamps[key] = [...shadows, c, mix3(c, bright, 0.2 * b * shine), mix3(c, bright, 0.42 * b * b * shine)];
  }
  return figureRamps[key];
};
const FIGURE_LINE = [0.07, 0.05, 0.13];

/* Draws groups of shapes at `scale` pixels per metre, with the point (0, 0, 0)
   at pixel `origin`. `turn` and `nod` are the angles they're seen from: below
   zero, `nod` shows them from above, or a head looking down. `roll` tips the
   picture clockwise.
   `ledge` is how far back something has to be to darken where it goes behind
   something else, `soft` how much edges are rounded off by the light, and for
   `vivid` see figureRamp.
   Without a `light`, shading is skipped, for when only the outline matters.
   `casters` are shapes that only throw shadow. Returns colors (0-1, one
   [r, g, b] or null per pixel) and `spot(point)`: the pixel a point on the
   surface lands on, or null if something is in front of it. */
const FIGURE_REACH = 2; // everything is within this many metres of the origin
const drawFigure = (groups, { w, h, scale, origin, turn = 0, nod = 0.13, roll = 0, ledge = 0.045, soft = 0.004, vivid, light, casters = [] }) => {
  const [ct, st, cn, sn, cr, sr] = [turn, nod, roll].flatMap((a) => [Math.cos(a), Math.sin(a)]);
  const toModel = ([u, v, z]) => {
    const [x, y] = [u * cr - v * sr, u * sr + v * cr];
    const back = y * sn + z * cn;
    return [x * ct - back * st, y * cn - z * sn, x * st + back * ct];
  };
  const toView = ([x, y, z]) => {
    const back = z * ct - x * st;
    const [u, v] = [x * ct + z * st, y * cn + back * sn];
    return [u * cr + v * sr, v * cr - u * sr, back * cn - y * sn];
  };
  const [ax, ay, az] = toModel([0, 0, -1]);
  const [lx, ly, lz] = toModel(light ? normalize(light) : [0, 0, 1]);
  // Shapes that don't melt together are quicker to skip one by one.
  const apart = groups.flatMap((g) => (g.blend ? [g] : g.parts.map((part) => ({ parts: [part] }))));
  const bounded = apart.map(({ blend = 0, parts }) => {
    const c = [0, 1, 2].map((i) => parts.reduce((sum, [s]) => sum + s.c[i], 0) / parts.length);
    const r = Math.max(...parts.map(([s]) => Math.hypot(...sub(s.c, c)) + s.r)) + blend / 4;
    return { c, r, blend, shapes: parts.map(([s]) => s), parts };
  });
  const shading = [...bounded, ...casters.map((s) => ({ c: s.c, r: s.r, blend: 0, shapes: [s] }))];
  // The surface nearest to a point: how far, and which shape of which group.
  let hitGroup = null;
  let hitShape = 0;
  const groupDistance = (g, x, y, z) => {
    g.nearest = 0;
    if (g.shapes.length === 1) return g.shapes[0].d(x, y, z);
    let d = 1e9;
    let least = 1e9;
    for (let i = 0; i < g.shapes.length; i++) {
      const e = g.shapes[i].d(x, y, z);
      if (e < least) {
        least = e;
        g.nearest = i;
      }
      const t = g.blend && d < 1e8 ? clamp(0.5 + (0.5 * (e - d)) / g.blend) : e < d ? 0 : 1;
      d = d > 1e8 ? e : e + (d - e) * t - g.blend * t * (1 - t);
    }
    return d;
  };
  const distance = (list, x, y, z) => {
    let best = 1e9;
    // This runs millions of times: no Math.hypot, which is slow, and no arrays.
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      const dx = x - g.c[0];
      const dy = y - g.c[1];
      const dz = z - g.c[2];
      const q = dx * dx + dy * dy + dz * dz;
      if (q >= (best + g.r) * (best + g.r)) continue;
      const away = Math.sqrt(q) - g.r;
      const d = away > 0.08 ? away : groupDistance(g, x, y, z);
      if (d < best) {
        best = d;
        hitGroup = g;
        hitShape = g.nearest;
      }
    }
    return best;
  };
  /* The groups a ray comes within `slack` of. */
  const alongRay = (list, x, y, z, dx, dy, dz, slack) =>
    list.filter((g) => {
      const [a, b, c] = [g.c[0] - x, g.c[1] - y, g.c[2] - z];
      const t = a * dx + b * dy + c * dz;
      return a * a + b * b + c * c - t * t < (g.r + slack) ** 2;
    });

  const depth = new Float32Array(w * h).fill(-1e9);
  const paint = new Array(w * h).fill(null);
  const shade = new Uint8Array(w * h);
  for (let o = 0; o < w * h; o++) {
    const [x0, y0, z0] = toModel([
      ((o % w) + 0.5 - origin[0]) / scale,
      (origin[1] - Math.floor(o / w) - 0.5) / scale,
      FIGURE_REACH,
    ]);
    const near = alongRay(bounded, x0, y0, z0, ax, ay, az, 0);
    if (!near.length) continue;
    let t = 0;
    let d = 1;
    for (let i = 0; i < 80 && t < FIGURE_REACH * 2; i++) {
      d = distance(near, x0 + ax * t, y0 + ay * t, z0 + az * t);
      if (d < 0.002) break;
      t += d * 0.9;
    }
    if (d >= 0.002) continue;
    const g = hitGroup;
    const [x, y, z] = [x0 + ax * t, y0 + ay * t, z0 + az * t];
    const color = g.parts[hitShape][1];
    paint[o] = typeof color === "function" ? color(x, y, z) : color;
    depth[o] = FIGURE_REACH - t;
    if (!light) continue;
    const here = [g];
    const e = soft;
    const slope = (i, j, k) =>
      distance(here, x + i * e, y + j * e, z + k * e) - distance(here, x - i * e, y - j * e, z - k * e);
    const [nx, ny, nz] = normalize([slope(1, 0, 0), slope(0, 1, 0), slope(0, 0, 1)]);
    const facing = nx * lx + ny * ly + nz * lz;
    let sun = facing > 0 ? 1 : 0;
    if (sun) {
      const between = alongRay(shading, x, y, z, lx, ly, lz, 0.1);
      for (let s = 0.03, i = 0; i < 14 && s < 0.8; i++) {
        const gap = distance(between, x + lx * s, y + ly * s, z + lz * s);
        sun = Math.min(sun, (9 * gap) / s);
        if (gap < 0.002) break;
        s += clamp(gap, 0.03, 0.12);
      }
      sun = Math.max(0, sun);
    }
    const open = clamp(0.35 + (distance(bounded, x + nx * 0.07, y + ny * 0.07, z + nz * 0.07) / 0.07) * 0.65);
    const l = (0.36 + 0.16 * ny) * open + Math.max(0, facing) * (0.25 + 0.75 * sun) * 0.78;
    shade[o] = FIGURE_SHADES.filter((v) => l >= v).length;
  }

  const beside = (o) => [o % w ? o - 1 : -1, o % w < w - 1 ? o + 1 : -1, o - w, o + w < w * h ? o + w : -1];
  // A lone pixel of another shade is noise.
  for (let o = 0; o < w * h; o++) {
    if (!paint[o]) continue;
    const same = beside(o).filter((n) => n >= 0 && paint[n] === paint[o]);
    if (same.length > 2 && same.every((n) => shade[n] !== shade[o])) shade[o] = shade[same[0]];
  }
  const pixels = paint.map((color, o) => {
    if (!color) return null;
    const ramp = figureRamp(color, vivid);
    const around = beside(o);
    if (around.some((n) => n < 0 || !paint[n])) return mix3(ramp[0], FIGURE_LINE, 0.55);
    // Where something stands in front, what's behind darkens at its edge.
    return ramp[around.some((n) => depth[n] - depth[o] > ledge) ? Math.max(0, shade[o] - 2) : shade[o]];
  });
  const spot = (point, slack = 0.05) => {
    const v = toView(point);
    const x = Math.floor(origin[0] + v[0] * scale);
    const y = Math.floor(origin[1] - v[1] * scale);
    return depth[y * w + x] > v[2] + slack || !paint[y * w + x] ? null : [x, y];
  };
  return { w, h, pixels, spot };
};

/* ------------------------------ BILLY ------------------------------- */
/* The shopkeeper, a mountain goat. Only drawn from the waist up, as he never
   leaves his counter. Body and head are drawn apart, so he can look around;
   his eyes and mouth go on last. */
const GOAT = {
  fur: "#f2ead9",
  tuft: "#fffaf0",
  pink: "#e6b8a4",
  brow: "#b9a892",
  mouth: "#8d4a4a",
  hoof: "#4c4048",
  horn: "#b08a5e",
  hornRing: "#8d6a47",
  shirt: "#2fb5a8",
  apron: "#7a4bc4",
  badge: "#ffcf4d",
  eye: "#f4c542",
  pupil: "#2a1a30",
  tongue: "#d96a7c",
};
const BILLY_NECK = [0, 1.225, 0.04]; // the middle of his head, on the body
// For each arm (his right, his left): which way the upper and lower half point.
const BILLY_ARMS = {
  lean: [
    [-0.5, -1, 0.3, 0.45, -0.5, 0.8],
    [0.5, -1, 0.3, -0.45, -0.5, 0.8],
  ],
  present: [
    [-0.45, -1, 0.2, 0.1, -0.75, 0.8],
    [0.8, -0.9, 0.3, 0.75, 0.75, 0.5],
  ],
  cheer: [
    [-0.9, 0.1, 0.15, -0.3, 1, 0.15],
    [0.9, 0.1, 0.15, 0.3, 1, 0.15],
  ],
};
const billyBody = (pose) => {
  const { fur, shirt, apron, badge, hoof } = GOAT;
  const along = (p, [x, y, z], len) => p.map((v, i) => v + normalize([x, y, z])[i] * len);
  const arms = BILLY_ARMS[pose].flatMap((arm, i) => {
    const shoulder = [i ? 0.2 : -0.2, 0.91, 0];
    const elbow = along(shoulder, arm.slice(0, 3), 0.215);
    const wrist = along(elbow, arm.slice(3), 0.21);
    const hand = along(wrist, arm.slice(3), 0.045);
    return [
      {
        blend: 0.02,
        parts: [
          [bone(shoulder, mix3(shoulder, elbow, 0.85), 0.083, 0.087), shirt],
          [bone(elbow, wrist, 0.061, 0.053), fur],
        ],
      },
      { parts: [[egg(hand, [0.064, 0.08, 0.06]), hoof]] },
    ];
  });
  // The apron is a sheet wrapped around his front, narrower at the chest.
  const sheet = {
    c: [0, 0.68, 0.1],
    r: 0.3,
    d: (x, y, z) => {
      const flare = 1 + Math.max(0, 0.55 - y) * 0.32;
      const [u, v] = [x / flare, (z * 1.12) / flare];
      const half = y > 0.7 ? 0.11 : 0.18;
      const off = Math.abs(Math.hypot(u, v) - 0.2) - 0.013;
      return Math.max(off, Math.abs(y - 0.65) - 0.2, Math.abs(u) - half, -v) * 0.7;
    },
  };
  const strap = (x, y) => (y > 0.8 && Math.abs(Math.abs(x) - 0.089) < 0.024 ? apron : shirt);
  return [
    {
      blend: 0.09,
      parts: [
        [bone([0, 0.58, 0], [0, 0.76, 0.012], 0.17, 0.174), shirt],
        [bone([-0.084, 0.855, 0], [0.084, 0.855, 0], 0.125), strap],
      ],
    },
    { parts: [[sheet, (x, y) => (Math.hypot(x, y - 0.74) < 0.056 ? badge : apron)]] },
    ...arms,
    { parts: [[bone([0, 0.89, -0.01], [0, 1.12, 0], 0.105, 0.094), fur]] },
  ];
};
/* His head, around its own middle. */
const billyHead = () => {
  const { fur, tuft, pink, horn, hornRing } = GOAT;
  const S = 0.25; // the shapes below are in head sizes
  const at = (x, y, z) => [x * S, y * S, z * S];
  const ball = (c, r, turn) => egg(at(...c), at(...r), turn);
  const stick = (a, b, ra, rb) => bone(at(...a), at(...b), ra * S, rb * S);
  const sides = [-1, 1].flatMap((s) => {
    const curl = [];
    let p = [s * 0.32, 0.66, -0.05];
    let angle = 1.25;
    for (let i = 0; i < 9; i++) {
      const next = [p[0] + s * (0.1 + 0.012 * i), p[1] + 0.235 * Math.sin(angle), p[2] - 0.235 * Math.cos(angle)];
      curl.push([stick(p, next, 0.2 - 0.018 * i, 0.182 - 0.018 * i), i % 2 ? hornRing : horn]);
      p = next;
      angle -= 0.36;
    }
    return [
      { parts: [[ball([s * 1.02, 0, -0.05], [0.46, 0.17, 0.2], s * 0.45), (x, y, z) => (z > -0.005 ? pink : fur)]] },
      { blend: 0.0075, parts: curl },
    ];
  });
  return [
    {
      blend: 0.055,
      parts: [
        [ball([0, 0.12, -0.05], [0.72, 0.72, 0.76]), fur],
        [stick([0, -0.12, 0.3], [0, -0.5, 0.86], 0.46, 0.36), fur],
        [ball([0, -0.5, 0.98], [0.36, 0.3, 0.26]), pink],
      ],
    },
    {
      blend: 0.025,
      parts: [
        [ball([0, 0.74, 0.22], [0.4, 0.24, 0.34]), tuft],
        [ball([0.18, 0.6, 0.45], [0.2, 0.22, 0.18]), tuft],
        [ball([-0.16, 0.58, 0.47], [0.18, 0.24, 0.18]), tuft],
      ],
    },
    {
      blend: 0.025,
      parts: [
        [stick([0, -0.86, 0.72], [0.03, -1.5, 0.62], 0.21, 0.05), tuft],
        [stick([-0.1, -0.84, 0.66], [-0.1, -1.25, 0.6], 0.16, 0.05), tuft],
      ],
    },
    ...sides,
  ];
};
// His face: where each mark goes on the head, and how it's drawn, by state.
const BILLY_MARKS = [
  ...[-1, 1].flatMap((s) => [
    { p: [s * 0.125, 0.09, 0.13], stamp: () => ["####"], colors: { "#": GOAT.brow } },
    {
      p: [s * 0.125, 0.035, 0.14],
      stamp: ({ blink }) => (blink ? [".ff.", "ffff", "bbbb", ".ff."] : [".yyy.", "y###y", "y###y", ".yyy."]),
      colors: { y: GOAT.eye, "#": GOAT.pupil, f: GOAT.fur, b: GOAT.brow },
    },
    { p: [s * 0.035, -0.105, 0.3], stamp: () => ["#"], colors: { "#": GOAT.mouth } },
  ]),
  {
    p: [0, -0.155, 0.295],
    stamp: ({ talk }) => (talk ? ["####", "#oo#", ".##."] : ["#..#", ".##."]),
    colors: { "#": GOAT.mouth, o: GOAT.tongue },
  },
];
// Where he can look, as [turn, nod].
const BILLY_LOOKS = { ahead: [0.2, 0.13], board: [0.72, 0.02], down: [0.42, -0.35], side: [-0.3, 0.13] };
const BILLY_TURN = 0.2;

/* Billy at `scale` pixels per metre, on a w x h canvas with his waist at the
   bottom. Pieces are drawn when first needed, then kept. */
const createBilly = ({ w, h, scale, waist, light }) => {
  const kept = {};
  const keep = (key, make) => (kept[key] = kept[key] || make());
  const origin = [w / 2, h + waist * scale];
  const neck = [
    Math.round(origin[0] + BILLY_NECK[2] * Math.sin(BILLY_TURN) * scale),
    Math.round(origin[1] - BILLY_NECK[1] * scale),
  ];
  const body = (pose) =>
    keep(pose, () =>
      drawFigure(billyBody(pose), {
        ...{ w, h, scale, origin, light },
        turn: BILLY_TURN,
        casters: [egg(BILLY_NECK, [0.19, 0.2, 0.2])],
      })
    );
  const head = (look, [turn, nod] = BILLY_LOOKS[look]) =>
    keep(look, () => {
      const drawn = drawFigure(billyHead(), { w, h, scale, origin: neck, light, turn, nod });
      return { ...drawn, marks: BILLY_MARKS.map((m) => ({ ...m, at: drawn.spot(m.p, 0.04) })) };
    });
  return {
    w,
    h,
    /* Everything he may need later, one piece per call. */
    warmUp: () => {
      const pose = Object.keys(BILLY_ARMS).find((k) => !kept[k]);
      const look = !pose && Object.keys(BILLY_LOOKS).find((k) => !kept[k]);
      if (pose) body(pose);
      if (look) head(look);
    },
    /* Calls put(x, y, color) for each of his pixels. `lift` raises his head. */
    draw: ({ pose = "lean", look = "ahead", lift = 0, ...face }, put) => {
      const paint = ({ pixels }, up) => pixels.forEach((c, o) => c && put(o % w, Math.floor(o / w) - up, c));
      paint(body(pose), 0);
      const top = head(look);
      paint(top, lift);
      for (const { at, stamp, colors } of top.marks) {
        if (!at) continue;
        const rows = stamp(face);
        rows.forEach((row, j) =>
          [...row].forEach((ch, i) => {
            const x = at[0] + i - (row.length >> 1);
            const y = at[1] + j - (rows.length >> 1);
            if (ch !== "." && top.pixels[y * w + x]) put(x, y - lift, hexColor(colors[ch]));
          })
        );
      }
    },
  };
};

/* ------------------------------- GEAR ------------------------------- */
/* Shoes, chalk bags and harnesses as 3D shapes. Each piece is built around
   its own middle, then placed on whoever wears it. */

/* A shape from its bounding sphere and distance function. */
const solid = (c, r, d) => ({ c, r, d });
/* Moves groups to `at`, turned around the upright axis. Colors that depend
   on the point keep getting it in the piece's own coordinates. */
const placeGroups = (groups, at, turn = 0) => {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const inside = (x, y, z) => {
    const [dx, dz] = [x - at[0], z - at[2]];
    return [dx * cos - dz * sin, y - at[1], dx * sin + dz * cos];
  };
  return groups.map(({ blend, parts }) => ({
    blend,
    parts: parts.map(([s, color]) => [
      solid(
        [at[0] + s.c[0] * cos + s.c[2] * sin, at[1] + s.c[1], at[2] - s.c[0] * sin + s.c[2] * cos],
        s.r,
        (x, y, z) => s.d(...inside(x, y, z))
      ),
      typeof color === "function" ? (x, y, z) => color(...inside(x, y, z)) : color,
    ]),
  }));
};

const RUBBER = "#24222c";
/* upper, rand (the rubber around it), sole, heel, loop (the pull tab), patch
   (side panel), and `tie`: how it closes, in color `strap`. */
const SHOE_STYLES = {
  rental: { upper: "#46536a", rand: "#efe6d8", heel: "#d9d0d9", patch: "#d3cad3", tie: "velcro", strap: "#efe8ef", loop: "#efe6d8" },
  bd_focus: { upper: "#cf4d43", rand: "#35323f", patch: "#a83a38", tie: "velcro", strap: "#ee7a6c", loop: "#cf4d43" },
  la_sportiva_stick_kit: { upper: "#2f9a4e", rand: "#f0b429", heel: "#24803f", tie: "laces", strap: "#ffd95c", loop: "#2f9a4e" },
  wild_climb_pantera_v2: { upper: "#2a9bea", rand: "#1d2130", heel: "#d23a3a", tie: "laces", strap: "#ffe58a", loop: "#d23a3a" },
  drago: { upper: "#ffc830", rand: "#24212c", patch: "#24212c", tie: "strap", strap: "#dc3a2a", loop: "#2f6f78" },
  scarpa_drago_lv: { upper: "#23222b", rand: "#17161e", heel: "#f2efe6", patch: "#f2efe6", tie: "strap", strap: "#f2efe6", loop: "#2fa39a" },
  ocun_sigma: { upper: "#1e4766", rand: "#2c2b33", heel: "#ff7a1c", tie: "laces", strap: "#ff8f3a", loop: "#d42b46" },
  la_sportiva_miura: { upper: "#3b3942", rand: "#24232b", patch: "#f0a531", tie: "velcro", strap: "#f0a531", loop: "#8d8a99" },
  la_sportiva_tarantula: { upper: "#2467b4", rand: "#2b2b34", heel: "#2467b4", patch: "#f08a2c", tie: "velcro", strap: "#3b3a44", loop: "#f08a2c" },
  scarpa_zenit: { upper: "#23788d", rand: "#16202c", heel: "#e6eef0", tie: "velcro", strap: "#163345", loop: "#39d0ea" },
  boreal_mutant: { upper: "#c9dc2e", rand: "#3a3d3c", patch: "#3a3d3c", tie: "laces", strap: "#eaf58a", loop: "#c9dc2e" },
  la_sportiva_instinct_vsr: { upper: "#1c2030", rand: "#12141c", heel: "#2f86e0", patch: "#2f86e0", tie: "strap", strap: "#69b4ff", loop: "#2f86e0" },
};
/* A shoe with its toes toward +z and the ground at y = 0: low and pointed in
   front, arched underneath, with an opening for the foot. */
const shoeShape = ({ upper, rand, sole, heel, patch, tie, strap, loop }) => {
  // The ground, and the arch that lifts off it.
  const under = (z) => 0.022 * Math.max(0, 1 - ((z - 0.045) / 0.075) ** 2);
  const cut = (s) => solid(s.c, s.r, (x, y, z) => Math.max(s.d(x, y, z), (under(z) - y) * 0.9));
  const paint = (x, y, z) => {
    const up = y - under(z);
    if (up < 0.012) return sole || rand;
    if (up < 0.03 + 0.55 * Math.max(0, z - 0.14)) return rand;
    if (z < -0.045 && y < 0.12) return heel || rand;
    // Bands across the top slant back as they come down the sides.
    const t = z + (0.1 - y) * 0.5;
    if (tie === "velcro" && y > 0.05 && ((t > 0.035 && t < 0.064) || (t > 0.094 && t < 0.122))) return strap;
    if (tie === "strap" && y > 0.05 && t > 0.04 && t < 0.09) return strap;
    if (tie === "laces" && Math.abs(x) < 0.04 && z > 0.03 && z < 0.17 && y > 0.05) return ((z + 1) / 0.016) % 2 < 1.1 ? strap : rand;
    if (patch && Math.abs(x) > 0.025 && z > 0.085 - (y - 0.05) * 1.4 && z < 0.17 - (y - 0.05) * 1.4) return patch;
    return upper;
  };
  const collar = solid([0, 0.145, -0.02], 0.09, (x, y, z) => {
    const r = Math.hypot(x / 0.05, (z + 0.02) / 0.066);
    return Math.max((r - 1) * 0.05, Math.abs(y - 0.14 + z * 0.12) - 0.036) * 0.85;
  });
  const lining = (x, y, z) => (Math.hypot(x / 0.05, (z + 0.02) / 0.066) < 0.78 ? "#1b1826" : upper);
  return [
    {
      blend: 0.03,
      parts: [
        [cut(egg([0, 0.076, -0.035], [0.062, 0.082, 0.072])), paint],
        [cut(egg([0, 0.07, 0.055], [0.071, 0.068, 0.105])), paint],
        [cut(egg([0, 0.038, 0.155], [0.07, 0.044, 0.1])), paint],
        [collar, lining],
      ],
    },
    { parts: [[bone([0, 0.155, -0.088], [0, 0.205, -0.105], 0.012), loop]] },
  ];
};

/* A foot without one. `s` is 1 for the left foot, -1 for the right. */
const bareFoot = (s, skin) => [
  {
    blend: 0.03,
    parts: [
      [bone([0, 0.17, -0.005], [0, 0.07, -0.02], 0.055, 0.06), skin],
      [egg([0, 0.045, -0.04], [0.054, 0.045, 0.055]), skin],
      [egg([0, 0.042, 0.06], [0.064, 0.042, 0.1]), skin],
    ],
  },
  {
    blend: 0.004,
    parts: [-0.045, -0.018, 0.005, 0.026, 0.045].map((x, i) => [egg([x * s, 0.026, 0.158 - i * 0.012], [0.02 - i * 0.002, 0.021, 0.024]), skin]),
  },
];

const CHALK = "#fbf8f2";
const darker = (hex, k) => `#${hexColor(hex).map((v) => Math.round(v * k * 255).toString(16).padStart(2, "0")).join("")}`;
const label = (x, y, cy, w, h) => Math.abs(x) < w && Math.abs(y - cy) < h;
const BAG_HALF = 0.082; // half its height
const FUR_BUMPS = (x, y, z) => Math.sin(x * 95 + Math.sin(y * 40) * 1.5) * Math.sin(y * 70 + z * 50);
/* The bags with a face, simplified so it can still be made out when worn. */
const ANIMAL_BAGS = {
  sloth_chalk_bag: () => {
    const [fur, dark, face, claw] = ["#7d4724", "#4a2814", "#dcb27c", "#f2e0b8"];
    const look = (x, y, z) => {
      if (z < 0.03) return fur;
      const eye = Math.hypot(Math.abs(x) - 0.03, (y - 0.032) * 1.2);
      if (eye < 0.01) return "#fffaf0";
      if (eye < 0.023) return dark;
      if (Math.hypot(x, (y - 0.01) * 1.4) < 0.012) return "#2a1a18";
      if (Math.abs(y + 0.012 - x * x * 9) < 0.005 && Math.abs(x) < 0.026) return "#2a1a18";
      return Math.hypot(x, (y - 0.022) * 1.25) < 0.062 ? face : fur;
    };
    const shag = egg([0, 0, 0], [0.105, 0.098, 0.09]);
    const arm = (s) => [
      [bone([s * 0.085, 0.01, 0.01], [s * 0.11, -0.08, 0.05], 0.036, 0.03), fur],
      [bone([s * 0.105, -0.092, 0.07], [s * 0.1, -0.11, 0.085], 0.014, 0.008), claw],
    ];
    return [
      {
        blend: 0.012,
        parts: [[solid(shag.c, 0.115, (x, y, z) => (shag.d(x, y, z) - 0.006 * FUR_BUMPS(x, y, z)) * 0.8), look], ...arm(-1), ...arm(1)],
      },
      { parts: [[egg([0, 0.1, -0.01], [0.055, 0.02, 0.05]), darker("#5a2e17", 0.5)]] },
    ];
  },
  moritz_chalk_bag: () => {
    const [fluff, orange] = ["#28304a", "#ff8a4a"];
    const paint = (x, y, z) => {
      if (z > 0.02) {
        const eye = Math.hypot(Math.abs(x) - 0.036, y - 0.012);
        if (eye < 0.009) return "#23202c";
        if (eye < 0.025) return "#ffffff";
        if (Math.abs(y + 0.036 - x * x * 12) < 0.006 && Math.abs(x) < 0.026) return "#ffffff";
      }
      return y > 0.066 ? orange : fluff;
    };
    const body = solid([0, 0, 0], 0.14, (x, y, z) => {
      const [u, w] = [Math.hypot(x, z) - 0.075, Math.abs(y) - 0.062];
      const d = Math.hypot(Math.max(u, 0), Math.max(w, 0)) + Math.min(Math.max(u, w), 0) - 0.02;
      return (d - (y < 0.06 ? 0.005 * FUR_BUMPS(x, y, z) : 0)) * 0.8;
    });
    const ear = (s) => [bone([s * 0.09, 0.005, 0], [s * 0.13, -0.06, 0.015], 0.02, 0.028), orange];
    return [{ blend: 0.01, parts: [[body, paint], ear(-1), ear(1)] }, { parts: [[egg([0, 0.085, 0], [0.066, 0.026, 0.066]), darker(orange, 0.5)]] }];
  },
};
/* A chalk bag the user drew, around its own middle, its front toward +z: main
   color, rim, and a label on it. */
const bagShape = ({ main, rim, patch }) => {
  const body = solid([0, 0, 0], 0.15, (x, y, z) => {
    const taper = 0.078 - 0.06 * (y < 0 ? -y * 0.4 : 0);
    const [u, w] = [Math.hypot(x, z) - taper + 0.018, Math.abs(y) - BAG_HALF + 0.018];
    return (Math.hypot(Math.max(u, 0), Math.max(w, 0)) + Math.min(Math.max(u, w), 0) - 0.018) * 0.9;
  });
  const paint = (x, y, z) => (y > BAG_HALF - 0.022 ? rim : z > -0.03 && label(x, y, -0.01, 0.026, 0.02) ? patch : main);
  return [{ parts: [[body, paint]] }, { parts: [[egg([0, BAG_HALF, 0], [0.062, 0.026, 0.058]), darker(rim, 0.5)]] }];
};
/* The bag from an item's picture, shrunk to hang on a climber. Logos are just
   pixels on the picture (`marks`), so here they turn into patches of color. */
const wornBag = (id) => {
  const k = 0.8;
  // The shark turns round, or his head would be behind the climber's hand, and
  // hangs with his mouth up and toward us.
  const shark = id === "shark_chalk_bag";
  const kx = shark ? -k : k;
  const [cos, sin, cosY, sinY] = (shark ? [0.4, 0.75] : [0, 0]).flatMap((a) => [Math.cos(a), Math.sin(a)]);
  /* From where he hangs back to where the model was made, and the other way. */
  const toBag = (x, y, z) => {
    const out = x * cosY + z * sinY;
    return [(out * cos + y * sin) / kx, (y * cos - out * sin) / k, (z * cosY - x * sinY) / k];
  };
  const toHip = ([x, y, z]) => {
    const out = x * kx * cos - y * k * sin;
    return [out * cosY - z * k * sinY, x * kx * sin + y * k * cos, z * k * cosY + out * sinY];
  };
  const { groups, marks = [] } = ITEM_MODELS[id]();
  const patches = marks
    .filter(([, print]) => Array.isArray(print) && print.length > 3)
    .map(([at, print, colors]) => ({ at, w: print[0].length * 0.0016, h: print.length * 0.0016, color: Object.values(colors)[0] }));
  const patchAt = (x, y, z) => patches.find(({ at, w, h }) => z > at[2] - 0.04 && label(x - at[0], y, at[1], w, h))?.color;
  return groups.map(({ blend, parts }) => ({
    blend: blend && blend * k,
    parts: parts.map(([s, color]) => [
      solid(toHip(s.c), s.r * k, (x, y, z) => s.d(...toBag(x, y, z)) * k),
      (x, y, z) => patchAt(...toBag(x, y, z)) || (typeof color === "function" ? color(...toBag(x, y, z)) : color),
    ]),
  }));
};

/* belt and legs with their trim, `belay` the loop in front, `gear` the loops
   at the sides. `wide` leg loops, `chest` for one with shoulder straps. */
const HARNESS_STYLES = {
  ct_wall: { belt: "#24407a", trim: "#f0b429", legs: "#24407a", legTrim: "#f0b429", belay: "#f0b429", gear: "#f0b429" },
  bd_momentum: { belt: "#b5dcb4", trim: "#8fc0a0", legs: "#b5dcb4", legTrim: "#5b9a9a", belay: "#2f7f95", gear: "#2f7f95" },
  igazu_epic: { belt: "#33343a", trim: "#c9dc3c", legs: "#ee6a30", legTrim: "#33343a", belay: "#c9dc3c", gear: "#c9dc3c", wide: true },
  rental_harness: { belt: "#5a5876", trim: "#8f8da8", legs: "#5a5876", legTrim: "#403f58", belay: "#f2efe6", gear: "#8f8da8" },
  via_ferrata_harness: { belt: "#2c2d38", trim: "#e0393f", legs: "#22a08c", legTrim: "#17705f", belay: "#2c2d38", gear: "#e0393f", wide: true },
  petzl_astro_bod: { belt: "#43454f", trim: "#f08a1c", legs: "#43454f", legTrim: "#f08a1c", belay: "#f08a1c", gear: "#8d8a99", chest: true },
};

/* The three main colors of a picture, for gear the user drew: it's worn in
   the colors it has. */
const pictureColors = (sprite) => {
  const count = new Map();
  for (let o = 0; o < sprite.data.length; o += 4) {
    if (sprite.data[o + 3] < 128) continue;
    const key = [0, 1, 2].map((i) => sprite.data[o + i] >> 5).join();
    const seen = count.get(key) || { n: 0, sum: [0, 0, 0] };
    seen.n++;
    for (let i = 0; i < 3; i++) seen.sum[i] += sprite.data[o + i];
    count.set(key, seen);
  }
  const top = [...count.values()].sort((a, b) => b.n - a.n).slice(0, 3);
  const colors = top.map(({ n, sum }) => "#" + sum.map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join(""));
  return [0, 1, 2].map((i) => colors[i] || colors[0] || "#8d8a99");
};
/* What to wear for an inventory item: { shoes, chalk, harness } styles. */
const gearStyle = (item, sprite) => {
  if (!item) return null;
  if (item.slot === "chalk" && ITEM_MODELS[item.itemId]) return ANIMAL_BAGS[item.itemId] || (() => wornBag(item.itemId));
  const known = { shoes: SHOE_STYLES, harness: HARNESS_STYLES }[item.slot]?.[item.itemId];
  if (known) return known;
  const [a, b, c] = sprite ? pictureColors(sprite) : ["#8d8a99", RUBBER, "#ede6d6"];
  return {
    shoes: { upper: a, rand: b, tie: "velcro", strap: c, loop: c },
    chalk: { main: a, rim: b, patch: c },
    harness: { belt: a, trim: b, legs: a, legTrim: b, belay: c, gear: c },
  }[item.slot];
};

/* ------------------------------- ITEMS ------------------------------ */
/* The personal items as 3D models, for their pictures. Each is a function in
   ITEM_MODELS that gives { groups, view, marks }: shapes for drawFigure, in
   metres, the angles to see them from, and marks to print on top. */
const ITEM_W = 96;
const ITEM_H = 88;
const ITEM_LIGHT = [-0.5, 0.75, 0.62];

/* How far (x, y) is from a line of points, or from a closed outline, where it's
   negative inside. These drawings ask millions of times, so this makes no
   arrays and stays away from Math.hypot, which is slow. */
const lineDistance = (line, closed) => {
  const segments = (closed ? [...line, line[0]] : line).slice(1).map(([bx, by], i) => {
    const [ax, ay] = line[i];
    const [dx, dy] = [bx - ax, by - ay];
    return { ax, ay, by, dx, dy, long: dx * dx + dy * dy || 1 };
  });
  return (x, y) => {
    let best = Infinity;
    let inside = false;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      const u = x - s.ax;
      const v = y - s.ay;
      const t = Math.max(0, Math.min(1, (u * s.dx + v * s.dy) / s.long));
      const d = (u - s.dx * t) * (u - s.dx * t) + (v - s.dy * t) * (v - s.dy * t);
      if (d < best) best = d;
      if (closed && s.ay > y !== s.by > y && u < (v / s.dy) * s.dx) inside = !inside;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  };
};
/* How far two distances leave a point from where both shapes overlap. */
const overlap = (u, v) => (u > 0 && v > 0 ? Math.sqrt(u * u + v * v) : Math.max(u, v));
/* A ribbon along a line of [y, z] points: `thick` through, `wide` either side of x. */
const ribbon = (line, thick, wide, x0 = 0) => {
  const c = [0, 1].map((i) => line.reduce((sum, p) => sum + p[i], 0) / line.length);
  const r = Math.max(...line.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
  const away = lineDistance(line);
  return solid([x0, c[0], c[1]], Math.hypot(r + thick, wide), (x, y, z) => overlap(away(y, z) - thick, Math.abs(x - x0) - wide));
};
/* A cord through some points, in one color or two that take turns. */
const cord = (points, r, a, b = a) => {
  const line = smoothLine(points);
  return { parts: line.slice(1).map((p, i) => [bone(line[i], p, r), i % 2 ? a : b]) };
};

/* Drawings on things are in centimetres, on a sheet 28 wide and 26 high. */
const SKIN_CELL = 0.18;
const [SKIN_COLS, SKIN_ROWS] = [156, 145];
const SEAM = 0.27;
const SEAM_INK = "#1a1722";
/* A curve through "x,y ..." points, looked up in steps. */
const curve = (text) => {
  const line = smoothLine(numbers(text));
  const steps = Array.from({ length: SKIN_COLS + 1 }, (_, i) => {
    const x = i * SKIN_CELL;
    const n = Math.max(1, line.findIndex((p) => p[0] >= x));
    const [a, b] = x > line[line.length - 1][0] ? [line[line.length - 1], line[line.length - 1]] : [line[n - 1], line[n]];
    return b[0] > a[0] ? lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]))) : a[1];
  });
  return (x) => {
    const at = clamp(x / SKIN_CELL, 0, SKIN_COLS - 1);
    const i = Math.floor(at);
    return steps[i] + (steps[i + 1] - steps[i]) * (at - i);
  };
};
/* What is drawn on a thing, as a map of colors and heights. `layers` go on in order:
   [color, how far it sticks out, "x,y ..."], a filled outline with a dark seam
   around it, or a line if a thickness follows, dashed if a dash length does. A
   thickness of 0 is a filled outline without the seam. */
const skinMap = (layers) => {
  const colors = new Array(SKIN_COLS * SKIN_ROWS).fill(null);
  const lift = new Float32Array(SKIN_COLS * SKIN_ROWS);
  for (const [color, high, points, thick, dash] of layers) {
    const line = numbers(points);
    const near = lineDistance(line, !thick);
    const reach = thick || SEAM;
    const range = (k, cells) => [
      Math.max(0, Math.floor((Math.min(...line.map((p) => p[k])) - reach) / SKIN_CELL)),
      Math.min(cells - 1, Math.ceil((Math.max(...line.map((p) => p[k])) + reach) / SKIN_CELL)),
    ];
    const [i0, i1] = range(0, SKIN_COLS);
    const [j0, j1] = range(1, SKIN_ROWS);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * SKIN_CELL;
        const d = near(x, (j + 0.5) * SKIN_CELL);
        const o = j * SKIN_COLS + i;
        if (thick) {
          if (d > thick || (dash && (x / dash) % 1 > 0.5)) continue;
          colors[o] = color;
          lift[o] = Math.max(lift[o], high);
        } else if (d < 0) {
          colors[o] = color;
          lift[o] = high;
        } else if (d < SEAM && thick !== 0) colors[o] = SEAM_INK;
      }
  }
  const at = (x, y) => clamp(Math.floor(y / SKIN_CELL), 0, SKIN_ROWS - 1) * SKIN_COLS + clamp(Math.floor(x / SKIN_CELL), 0, SKIN_COLS - 1);
  return { color: (x, y) => colors[at(x, y)], lift: (x, y) => lift[at(x, y)] };
};
/* -------- shoes -------- */
/* Shoes are measured in centimetres and described from the side: x runs from
   the heel (0) to the toes (27), y up. */
const SHOE_LONG = 27;
/* The parts all shoes share: a body between the lines `sole` and `top`, `wide`
   as seen from above, hollow from `hole` (its middle, and half its length) up. */
const shoeBody = ({ sole, top, wide = 1, hole = [5.4, 4], bend = 0, upper, under = "#1d1b26", lining = "#1f1b2c", layers }) => {
  const [low, high] = [curve(sole), curve(top)];
  const half = curve("0,0.6 0.5,1.7 1.5,2.7 3.5,3.3 7,3.4 11,3.7 15,4.4 19,4.8 22,4.5 24.5,3.6 26,2.4 26.7,1.3 27,0.4");
  const map = skinMap(layers);
  const d = (X, Y, Z) => {
    const x = X * 100;
    const y = Y * 100;
    const z = Z * 100;
    const b = low(z);
    const t = high(z);
    const tall = Math.max(0.3, (t - b) / 2);
    const v = (y - b) / tall - 1;
    const w = half(z) * wide * (1 - 0.1 * clamp(v + 0.6, 0, 2));
    const u = Math.abs(x - bend * Math.max(0, z - 14) ** 2 * 0.012) / w;
    const k = Math.cbrt(u * u * u + Math.abs(v * v * v));
    const steep = Math.sqrt(((u * u) / w) ** 2 + ((v * v) / tall) ** 2);
    let near = steep > 0 ? ((k - 1) * k * k) / steep : -1;
    if (near < 1) near -= map.lift(z, y);
    near = Math.max(near, -z, z - SHOE_LONG);
    if (hole) near = Math.max(near, -Math.max((Math.sqrt((x / 2.35) ** 2 + ((z - hole[0]) / hole[1]) ** 2) - 1) * 2.3, t - 5 - y));
    return near * 0.008;
  };
  const paint = (X, Y, Z) => {
    const [x, y, z] = [X * 100, Y * 100, Z * 100];
    if (hole && Math.hypot(x / 2.5, (z - hole[0]) / (hole[1] + 0.15)) < 1) return lining;
    return y - low(z) < 0.9 ? under : map.color(z, y) || upper;
  };
  return [solid([0, 0.06, 0.135], 0.165, d), paint];
};
/* A shoe out of a style: its body, plus tabs, tongue and bows as ribbons:
   [color, "x,y ...", thickness, half its width, how far off the middle]. */
const shoeModel = ({ turn, nod = -0.2, roll = 0, tabs = [], marks = [], ...style }) => {
  const side = turn > 0 ? -1 : 1;
  const cm = (v) => v / 100;
  return {
    view: { turn, nod, roll },
    groups: [
      { parts: [shoeBody(style)] },
      ...tabs.map(([color, points, thick, wide, off = 0]) => ({
        parts: [[ribbon(smoothLine(numbers(points)).map(([x, y]) => [cm(y), cm(x)]), cm(thick), cm(wide), cm(off) * side), color]],
      })),
    ],
    marks: marks.map(([x, y, ...mark]) => [[side * 0.035, cm(y), cm(x)], ...mark]),
  };
};
const [INK, GREY] = ["#262530", "#3b3a46"];

/* -------- chalk bags -------- */
/* Bags are in centimetres too, standing on y = 0. `outline` is half the width
   at each height ("height,width ..."), `deep` the depth next to that. What's
   drawn on a bag wraps around it: its front's middle is x = 14 on the sheet.
   `pinch` is how much of the depth is gone at the top. */
const BAG_TALL = 24;
const bagBody = ({ outline, deep = 0.85, pinch = 0, square, tall = BAG_TALL, round = 1.2, color, layers = [], ripple }) => {
  const wide = curve(outline);
  const map = skinMap(layers);
  // Around a box, x goes on along its sides. Around a tube, it's the way there.
  const across = (x, z, w) => {
    if (!square) return 14 + Math.atan2(x, z / deep) * w;
    return 14 + (Math.abs(x) * deep < z || z > w * deep - 0.4 ? x : Math.sign(x) * (w + w * deep - z));
  };
  const d = (X, Y, Z) => {
    const x = X * 100;
    const y = Y * 100 + tall / 2;
    const z = Z * 100;
    const up = clamp(y, 0, tall);
    const w = wide(up);
    const thick = deep * (1 - pinch * (up / tall) ** 2);
    const [u, v] = [Math.abs(x) / w, Math.abs(z) / (w * thick)];
    const k = square ? Math.sqrt(Math.sqrt(u ** 4 + v ** 4)) : Math.sqrt(u * u + v * v);
    let side = (k - 1) * w * thick;
    if (side < 1.5) side -= (z > 0 || square ? map.lift(across(x, z, w), y) : 0) + (ripple ? ripple(x, y, z) : 0);
    return (overlap(side + round, Math.abs(y - tall / 2) - tall / 2 + round) - round) * 0.0088;
  };
  const paint = (X, Y, Z) => {
    const [x, y, z] = [X * 100, Y * 100 + tall / 2, Z * 100];
    return ((z > 0 || square) && map.color(across(x, z, wide(clamp(y, 0, tall))), y)) || (typeof color === "function" ? color(x, y, z) : color);
  };
  return { parts: [[solid([0, 0, 0], 0.01 * Math.hypot(tall / 2, 12), d), paint]] };
};
/* The pieces around a bag, in centimetres on the same scale. */
const bagPoint = ([x, y, z]) => [x / 100, (y - BAG_TALL / 2) / 100, z / 100];
const bagCord = (points, r, color) => cord(numbers(points).map(bagPoint), r / 100, color);
const bagBall = (at, r, color, turn) => ({ parts: [[egg(bagPoint(at), r.map((v) => v / 100), turn), color]] });
/* A strap: a cord pressed flat, `flat` times as thin front to back. */
const bagStrap = (points, r, color, flat = 2.6) => {
  const line = smoothLine(numbers(points).map(bagPoint));
  const z0 = line[0][2];
  const away = lineDistance(line);
  const c = [0, 1].map((k) => line.reduce((sum, p) => sum + p[k], 0) / line.length);
  const reach = Math.max(...line.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
  return { parts: [[solid([...c, z0], reach + r / 50, (x, y, z) => overlap(away(x, y) - r / 100, Math.abs(z - z0) - r / 100 / flat)), color]] };
};
/* An open top: the rim, and inside it a lining of the same color, in the
   shade. */
const bagMouth = (w, deep, rim, y = BAG_TALL) => {
  const ring = (R, r, at) =>
    solid(bagPoint([0, at, 0]), (R + r) / 100, (x, Y, z) => {
      const k = Math.sqrt(x * x + (z / deep) ** 2) - R / 100;
      return (Math.sqrt(k * k + (Y - (at - BAG_TALL / 2) / 100) ** 2) - r / 100) * 0.8;
    });
  return [
    { parts: [[ring(w - 0.4, 0.85, y + 0.2), rim]] },
    { parts: [[solid(bagPoint([0, y, 0]), w / 100, (x, Y, z) => overlap(Math.sqrt(x * x + (z / deep) ** 2) - (w - 0.5) / 100, Math.abs(Y - (y - 0.2 - BAG_TALL / 2) / 100) - 0.004) * 0.8), darker(rim, 0.5)]] },
  ];
};
/* A top pulled shut by its cord: folds that run to the middle. */
const bagPulledShut = (w, deep, color, high = 3.4) => {
  const shape = egg(bagPoint([0, BAG_TALL, 0]), [w / 100, high / 100, (w * deep) / 100]);
  const fold = (x, z) => Math.sin(Math.atan2(x, z / deep) * 11 + Math.sin(x * 60)) * 0.0035;
  return {
    parts: [
      [solid(shape.c, shape.r + 0.004, (x, y, z) => (shape.d(x, y, z) - fold(x, z) * Math.min(1, Math.hypot(x, z) * 30)) * 0.7), color],
      [bone(bagPoint([0, BAG_TALL + high - 0.6, 0]), bagPoint([0.6, BAG_TALL + high + 1.2, 0]), 0.013, 0.017), color],
    ],
  };
};
/* A top that's rolled down, with a clip at each end and a loop behind. */
const rolledTop = (color, clip) => [
  { parts: [[bone(bagPoint([-7, 24.4, 0]), bagPoint([7, 24.4, 0]), 0.017), color]] },
  ...[-1, 1].map((s) => ({ parts: [[bone(bagPoint([s * 5.6, 24.4, 0]), bagPoint([s * 8.2, 24, 0]), 0.022), clip]] })),
  bagStrap("-1.6,25,-1 -1.2,28,-1 1.2,28,-1 1.6,25,-1", 0.6, clip),
];
const bagLock = ([x, y, z], color = GREY) => bagBall([x, y, z], [0.9, 1.3, 0.9], color);
const BAG_VIEW = { turn: -0.32, nod: -0.26 };
/* Woven cloth: specks of a second shade. */
const cloth = (color, speck, rate = 0.25) => (x, y, z) => (hash(Math.round(x * 2.2), Math.round(y * 2.2), Math.round(z * 2.2)) < rate ? speck : color);

/* Shaggy hair: `d` with locks as long as `long` hanging off it, and their color. */
const shaggy = (d, long) => (x, y, z) => {
  const near = d(x, y, z);
  if (near > long * 3) return near * 0.8;
  return (near - long * (0.5 + 0.5 * Math.sin(x * 190 + Math.sin(y * 70 + z * 40) * 2) * Math.sin(y * 105 + z * 130 + Math.sin(x * 60) * 2))) * 0.7;
};
const locks = (base, light, dark) => (x, y, z) => {
  const v = noise(x * 210 + z * 120, y * 70 + z * 30);
  return v > 0.66 ? light : v < 0.3 ? dark : base;
};

/* -------- harnesses -------- */
/* In centimetres around the middle of the belt's front. A hoop of cloth, by
   its middle, radius, half its height, which may depend on the angle (0 is the
   front), and how far it leans over; `paint(angle, height -1 to 1, inside)`. */
const HARNESS_DEEP = 0.8;
const cmPoint = (p) => p.map((v) => v / 100);
const hoop = ([cx, cy, cz], r, high, thick, paint, lean = 0) => {
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  const tall = typeof high === "function" ? high : () => high;
  const across = (X, Y) => (X * 100 - cx) * cos + (Y * 100 - cy) * sin;
  const along = (X, Y) => (Y * 100 - cy) * cos - (X * 100 - cx) * sin;
  const d = (X, Y, Z) => {
    const x = across(X, Y);
    const z = (Z * 100 - cz) / HARNESS_DEEP;
    const off = Math.abs(Math.sqrt(x * x + z * z) - r) - thick;
    if (off > 3) return (off - 0.5) * 0.008;
    return (overlap(off, Math.abs(along(X, Y)) - tall(Math.atan2(x, z)) + 0.5) - 0.5) * 0.009;
  };
  const color = (X, Y, Z) => {
    const [x, y, z] = [across(X, Y), along(X, Y), (Z * 100 - cz) / HARNESS_DEEP];
    const a = Math.atan2(x, z);
    return paint(a, y / tall(a), Math.sqrt(x * x + z * z) < r);
  };
  return { parts: [[solid(cmPoint([cx, cy, cz]), (r + 5) / 100, d), color]] };
};
/* Webbing from point to point, and a ring of it. */
const webbing = (points, r, color) => ({ parts: points.slice(1).map((p, i) => [bone(cmPoint(points[i]), cmPoint(p), r / 100), color]) });
const buckle = ([x, y, z], w, h, color = "#c9ccd8") =>
  webbing([[x - w, y - h, z], [x + w, y - h, z], [x + w, y + h, z], [x - w, y + h, z], [x - w, y - h, z]], 0.42, color);
/* The webbing loop in the middle, seen from the front. */
const belayLoop = (color, top = 1.6, bottom = -9, z = 11.6) => ({
  parts: [
    [ribbon(smoothLine([[top, z], [top + 0.8, z + 1.6], [bottom + 1, z + 3], [bottom, z + 1.6], [bottom + 1, z], [top, z]]).map(cmPoint), 0.004, 0.0105), color],
  ],
});
const LEGS_AT = [9.6, -21, 1];
const BELT_R = 14;
/* A point on the belt, `out` in front of it. */
const onBelt = (a, y, out = 1) => [Math.sin(a) * (BELT_R + out), y, Math.cos(a) * (BELT_R + out) * HARNESS_DEEP];
/* A coarse weave of two shades, for a band painted by angle and height. */
const weave = (a, b) => (angle, v) => ((Math.floor(angle * 16 + 90) + Math.floor(v * 3 + 9)) % 2 ? a : b);
const within = (v, from, to) => v > from && v < to;
const harness = ({ belt, trim, legs, legTrim, belay, gear, beltPaint, legPaint, lining = trim, legLining = legTrim, high = 3, legHigh = 2.7, thick = 0.5, riser = belt, nod = -0.36 }, extras = [], marks = []) => {
  const edge = (v) => Math.abs(v) > 0.62;
  const [lx, ly, lz] = LEGS_AT;
  return {
    view: { turn: -0.16, nod },
    marks: marks.map(([p, ...mark]) => [cmPoint(p), ...mark]),
    groups: [
      hoop([0, 0, 0], BELT_R, (a) => high * (0.84 + 0.22 * Math.min(1, Math.abs(a) / 1.6)), thick, (a, v, inside) =>
        inside ? (edge(v) ? trim : lining) : (beltPaint && beltPaint(a, v)) || (edge(v) ? trim : belt)
      ),
      ...[-1, 1].map((s) =>
        hoop([s * lx, ly, lz], 8.6, (a) => legHigh * (1 - 0.3 * Math.cos(a)), thick, (a, v, inside) =>
          inside ? (edge(v) ? legTrim : legLining) : (legPaint && legPaint(a * s, v)) || (edge(v) ? legTrim : legs), s * 0.3)
      ),
      // up from the legs: to the belay loop in front, thin elastics behind
      ...[-1, 1].flatMap((s) => [
        webbing([[s * 1.2, -7.4, 12.4], [s * 6.6, -19.6, 8.4]], 0.85, riser),
        webbing([[s * 7, -2, -10], [s * 10, -18, -6.4]], 0.45, riser),
      ]),
      ...(belay ? [belayLoop(belay)] : []),
      ...[-1, 1].flatMap((s) =>
        [[0.85, 1.5], [1.75, 2.4]].map(([from, to]) =>
          webbing(
            Array.from({ length: 7 }, (_, i) => onBelt(lerp(from, to, i / 6) * s, -1.4 - 5 * Math.sin((i / 6) * Math.PI) ** 0.7)),
            0.55,
            gear
          )
        )
      ),
      ...extras,
    ],
  };
};

/* -------- training tools -------- */
/* In metres, facing us. */
const block = (x, y, z, w, h, d, r) => {
  const a = Math.abs(x) - w + r;
  const b = Math.abs(y) - h + r;
  const c = Math.abs(z) - d + r;
  const out = Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2 + Math.max(c, 0) ** 2);
  return out + Math.min(Math.max(a, b, c), 0) - r;
};
/* Wood: long streaks of a darker shade along x. */
const wood = (base, streak, size = 1) => (x, y, z = 0) =>
  noise(x * 14 * size + 40, (y + z * 0.6) * 260 * size + Math.sin(x * 22 * size) * 1.6) > 0.74 ? streak : base;
/* A board with the same pockets left and right: [x, y, half its width, half
   its height, how deep]. `carve` changes the block's shape. */
const hangboard = ({ w, h, d, r = 0.02, pockets, carve = (v) => v, face, side, deep, edge }) => {
  const shape = (X, y, z) => {
    const x = Math.abs(X);
    let v = carve(block(x, y, z, w, h, d, r), x, y, z);
    if (v > 0.03 || z < -d) return v * 0.8;
    for (let i = 0; i < pockets.length; i++) {
      const [px, py, pw, ph, pd] = pockets[i];
      if (Math.abs(y - py) > ph + 0.004) continue;
      const hole = Math.max(Math.sqrt(Math.max(Math.abs(x - px) - pw + ph, 0) ** 2 + (y - py) ** 2) - ph, d - pd * clamp(0.65 + (y - py) / ph / 2, 0.15) - z);
      if (-hole > v) v = -hole;
    }
    return v * 0.8;
  };
  // Pockets slope from a dark back to the lit lower edge, which one hangs on.
  const paint = (x, y, z) => {
    const hole = z > -d + 0.004 && pockets.find(([px, py, pw, ph]) => Math.abs(Math.abs(x) - px) < pw + 0.002 && Math.abs(y - py) < ph + 0.002);
    if (z > d - 0.002) return face(x, y, z);
    if (!hole) return z > d - 0.03 && y < h - 0.03 ? face(x, y, z) : side(x, y, z);
    return y < hole[1] - hole[3] * 0.1 ? edge : deep;
  };
  return { parts: [[solid([0, 0, 0], Math.hypot(w, h, d), shape), paint]] };
};
/* An outline given flat thickness: `flat(x, y)` is the distance to its edge. */
const slab = (flat, z0, thick, reach) => solid([0, 0, z0], reach, (x, y, z) => (overlap(flat(x, y) + 0.004, Math.abs(z - z0) - thick + 0.004) - 0.004) * 0.85);

const ITEM_MODELS = {
  rental: () =>
    shoeModel({
      ...{ turn: 1.15, nod: -0.2, roll: 0.06 },
      sole: "0,0.8 1,0 8,0 16,0 22,0 25,0.6 27,2",
      top: "0,12 1.2,12.8 4,11.4 7,11.4 9.5,13 11,12.6 15,9.8 19,7.6 23,6.2 26,4.8 27,3.6",
      wide: 1.06,
      upper: "#cdbcc6",
      under: "#b9a98f",
      layers: [
        ["#2f3950", 0, "12.6,3 13.6,9.4 17,9.6 24.6,7 25.6,4"],
        ["#2f3950", 0, "4.8,4 4.6,8.4 8,8.8 9,4"],
        ["#f4ead8", 0.35, "-1,-1 -1,4.8 2.6,4.8 5,4.2 14,3.9 21,4.8 28,5 28,-1"],
        ["#f4ead8", 0.2, "-1,4 -1,14 1.4,14 1.9,9 2.8,4.4"],
        ["#c9b99f", 0.35, "3.4,3.2 14,2.9 26,3.4", 0.17, 0.9],
        ["#e4d8df", 0.55, "8.6,5.6 9.6,14 13,12.6 12,5.4"],
        ["#e4d8df", 0.55, "13.8,5.8 14.6,11 17.4,9.6 16.6,5.6"],
        ["#8d7d8a", 0.55, "11.2,6 12.2,12", 0.17, 0.4],
      ],
      tabs: [
        ["#2f3950", "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
        ["#f4ead8", "0.6,11 0,14.4 0.8,15.6 1.6,14.4 1.7,11.4", 0.25, 0.8],
      ],
      marks: [[4.6, 9.9, "42", "#2f3950", 0.1]],
    }),
  bd_focus: () =>
    shoeModel({
      ...{ turn: 1.15, nod: -0.22, roll: 0.3 },
      sole: "0,3 1.5,2 4,1.8 7,2.6 11,3.4 15,1.8 19,0.4 23,0 26,0.8 27,2",
      top: "0,9.6 1,11.6 3,11.2 6,10 8.4,11.6 10.4,11.8 14,9.6 18,7.4 22,5.8 25,4.6 27,3.2",
      upper: "#e2604e",
      layers: [
        [GREY, 0.3, "-1,-1 -1,13 2,12.8 2.9,9 4,6.4 8,4.8 11,5.4 15,5.6 21,5.8 23.6,7.4 28,6.6 28,-1"],
        [INK, 0, "11.6,6.2 12.4,12 18,9 16.6,6.2"],
        ["#e2604e", 0.55, "6.8,8.2 8.6,13.4 13.2,11.8 12,7.2 9.6,6.6"],
        ["#ff8f78", 0.55, "8.4,8.2 11,8.4 12,11.4", 0.18],
        ["#e2604e", 0.35, "15.6,6.4 16.4,9.6 21.8,7.4 21,6"],
        [INK, 0.3, "17.4,6.2 18,9", 0.25],
        [INK, 0.3, "19.4,6 20,8.2", 0.25],
        ["#e2604e", 0.35, "1,7 2.1,7.1 2.3,4.6 1.3,4.4"],
      ],
      tabs: [
        [INK, "0.5,9 -0.9,12.4 -1.4,15 -0.2,15.6 0.9,13 1.2,10", 0.28, 0.6],
        ["#e2604e", "2.2,9.6 2.4,15.4 4,15.4 3.8,10", 0.3, 1],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [[17.8, 2.8, ["..#..", ".##..", "##.##", "..##.", "..#.."], { "#": "#d9d6e4" }]],
    }),
  la_sportiva_stick_kit: () =>
    shoeModel({
      ...{ turn: 1.2, nod: -0.2, roll: 0.26 },
      sole: "0,3.6 1.4,2.4 4,2 7,2.6 10,3 14,1.6 18,0.4 22,0 25.6,0.5 27,1.8",
      top: "0,9.4 1.2,11.2 3,11 6,10.2 9,11.8 11,12 14,10 18,7.6 22,6 25,4.8 27,3.2",
      upper: "#34333f",
      layers: [
        ["#35a854", 0.1, "13.4,5 15.6,10 19,8.6 28,5.4 28,3.6 20,5"],
        ["#35a854", 0, "5.4,4 5.8,8.4 8,8 9.6,6.4 14.6,6.4 13,4"],
        [INK, 0.1, "8.6,7 9,13.4 14.6,11.2 14.4,7.2"],
        ["#ffc32b", 0.35, "7,3.4 11,5.4 16,5.6 22,5 28,4 28,-1 9,-1"],
        ["#35a854", 0.1, "2,11.6 0.7,9 0.8,5.6 2,3.8 7,4", 0.32],
        ["#35a854", 0.1, "3,11 5.4,8.8 5.2,4.4", 0.26],
        ["#ffd95c", 0.3, "5.8,8.8 7,6.6", 0.3],
        ...[0, 1, 2, 3].map((i) => ["#ffd95c", 0.35, `${8.7 + i * 1.4},${8 - i * 0.2} ${10.1 + i * 1.3},${11.6 - i * 0.7}`, 0.26]),
        ["#ffd95c", 0.35, "9,8 11.6,10.4 11.4,7.8 14,9.6", 0.2],
      ],
      tabs: [
        ["#35a854", "0.9,10 1.4,13.4 2.6,16.4 3.4,16 2.4,13 1.8,10.4", 0.3, 0.7],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
        ["#ffd95c", "12,10.4 14.6,13.4 16,12 13.4,10.2", 0.2, 0.3, 2.4],
        ["#ffd95c", "12.6,10 15.6,10.4 16.6,8.6", 0.2, 0.3, 3.2],
      ],
      marks: [[18, 3.4, "SPORTIVA", "#2a2320", 0.2]],
    }),
  wild_climb_pantera_v2: () =>
    shoeModel({
      ...{ turn: 1.2, nod: -0.2, roll: 0.4 },
      sole: "0,4.6 1.4,3.2 4,3 7,3.6 11,4 15,2.6 19,1 23,0 26,0 27,0.9",
      top: "0,9.6 1.2,11.4 3,11 6,10.2 9,11.8 11,12.2 14,10.6 18,8 22,5.8 25,4 27,2.4",
      upper: GREY,
      layers: [
        ["#25a2f4", 0, "6.4,8.4 7.4,10.6 9.4,14 12,13 18,9.6 28,4 28,1.8 22,4.4 16,6.6 11,8"],
        ["#25a2f4", 0.1, "0,10.4 1.8,10.6 3.2,8 2,6.8 0,7"],
        ["#54525f", 0.2, "2,5.2 8,6 13,5.2 19,3.4 26,1.6", 0.2],
        ["#54525f", 0.2, "8,7.2 12,6.6 18,4.8 24,3", 0.2],
        ["#e02e35", 0.2, "2.8,11 4.2,9 5.6,6.6", 0.34],
        ["#1c6fc0", 0, "8.6,8.6 9.4,14 13.6,12.6 18.6,9 17,7"],
        ...[0, 1, 2, 3].map((i) => ["#fbf3a0", 0.4, `${8.8 + i * 2.2},${9.8 - i * 0.7} ${10.6 + i * 2.1},${12.2 - i * 1.1}`, 0.28]),
        ["#fbf3a0", 0.4, "9.6,11 11.6,9.3 13,9.6 15.6,7.7", 0.18],
      ],
      tabs: [
        [INK, "0.6,9.6 0.4,13 1.2,16 2.6,16 2.8,13 2.6,11", 0.3, 0.9],
        ["#e02e35", "2,10.6 1.9,14.6", 0.35, 0.5, 0.9],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
    }),
  ocun_sigma: () =>
    shoeModel({
      ...{ turn: -1.15, nod: -0.22, roll: -0.3 },
      sole: "0,3 1.5,2 4,1.8 7,2.8 10,3.6 14,2.2 18,0.6 22,0 25.6,0.4 27,1.8",
      top: "0,9 1,11 3,11 6,10.8 9,12.4 11,12.2 15,10 19,8.2 23,6.6 25.6,5 27,3.4",
      upper: "#23608f",
      layers: [
        [INK, 0.1, "8,7.4 8.4,13.8 13,12.8 20,9.4 18,7 12.6,7"],
        ["#ff7a1c", 0.3, "-1,1 -1,11 2,11.6 3.4,8.6 6,5.8 10,3 7,1"],
        [GREY, 0.35, "9.4,-1 11,5 14,6.8 18,8 21,9.4 28,8 28,-1"],
        [INK, 0.4, "0.8,8.6 3,6.6 6.6,3.4", 0.26],
        [INK, 0.4, "0,5.4 2.4,4.4 4.6,2.4", 0.26],
        ...[0, 1, 2, 3, 4].map((i) => ["#ff8a2e", 0.45, `${9 + i * 2},${8.6 - i * 0.25} ${10.3 + i * 1.9},${11.6 - i * 0.7}`, 0.4]),
        ["#23608f", 0.3, "7.4,7 9.4,6.4 13,6.4", 0.4],
      ],
      tabs: [
        ["#e5304f", "1.2,10 1,13 0,15 0.8,16.4 2.2,15.6 1.9,13.4 1.6,10.6", 0.3, 0.6],
        [INK, "2.6,9 3,13 4.6,12.6", 0.4, 1.8],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [[17, 4.4, "OCUN", "#a9a6ba", -0.2]],
    }),
  la_sportiva_miura: () =>
    shoeModel({
      ...{ turn: 1.2, nod: -0.2, roll: 0.3 },
      sole: "0,3.6 1.4,2.4 4,2.2 7,3 10.6,3.6 14.6,2 18.6,0.6 22.6,0 25.6,0.2 27,1.2",
      top: "0,9.4 1.2,11.2 3,10.8 6,10 8.6,11.6 11,11.8 14,10 18,7.4 22,5.6 25,4.2 27,2.8",
      upper: "#4b4e60",
      layers: [
        [INK, 0, "7.4,9.4 7.8,14 20,9 19,6 12,8.6"],
        [GREY, 0.25, "-1,-1 -1,4.4 3,4.4 8,5 12,4.8 17,3.4 22,2.2 28,1.6 28,-1"],
        ["#ffb52e", 0.2, "4.6,9.6 8,9 12.4,7.8 17,6 21,4.4 23,3.8", 0.42],
        ["#ffb52e", 0.1, "7.4,6.4 10,6.9 12.6,5.8 15.4,4.6", 0.32],
        ["#ffb52e", 0.1, "1.3,8.6 1.7,6.8 3,5.6", 0.42],
        ["#ffb52e", 0.1, "2.8,9.8 4.8,5.8", 0.24],
        ["#ffb52e", 0.2, "21.6,4 22.6,6.8 28,4.4 28,1.8"],
        ["#777b90", 0.6, "8,9.4 8.8,14 11.6,13 10.8,8.8"],
        ["#ffb52e", 0.6, "12,8.6 12.8,12.4 15.6,10.8 14.6,7.6"],
        ["#777b90", 0.6, "16,7 16.7,10 19,8.8 18.2,6.2"],
      ],
      tabs: [
        [INK, "0.6,9.6 0.3,13 0.6,15.4 2,15.4 2.2,13 2,11", 0.3, 0.9],
        ["#c9c6d8", "1.2,12 1.2,14.6", 0.2, 0.25, 0.9],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [
        [10, 10.8, ["#.#", ".#.", "#.#"], { "#": "#ffb52e" }],
        [18, 7.9, ["##", "##"], { "#": "#ffb52e" }],
      ],
    }),
  la_sportiva_tarantula: () =>
    shoeModel({
      ...{ turn: 1.2, nod: -0.2, roll: 0.32 },
      sole: "0,3 1.4,2 4,1.8 7,2.4 10.6,2.8 14.6,1.6 18.6,0.4 22.6,0 25.6,0.4 27,1.6",
      top: "0,9.6 1.2,11.4 3,11 6,10 8.6,11.6 11,11.8 14,10 18,7.6 22,5.8 25,4.6 27,3.2",
      upper: "#33323e",
      layers: [
        ["#2a74cc", 0, "15.6,6 16.4,10 22,7.4 26,5.4 24,4.4"],
        [GREY, 0.3, "-1,-1 -1,4.8 5,5.2 9,4.6 15,5.2 20,4.8 23,5.6 28,5 28,-1"],
        ["#2a74cc", 0.2, "0.6,9.4 2.6,9.6 4,6.6 3.4,4.8 0.6,5"],
        ["#2a74cc", 0.3, "8.2,4.8 10.6,6 13.4,4.8 15.6,2.6 11.6,3.6"],
        ["#2a74cc", 0.1, "2.6,11.2 5,9 7.6,8.6", 0.34],
        ["#ff8a2c", 0.2, "2.4,10.6 4,8.2 5.8,5.4", 0.3],
        [GREY, 0.6, "7.4,7.2 8.8,13.8 12.6,12.4 11.4,6.6"],
        [GREY, 0.6, "13,6.4 14.2,11.4 16.8,10 15.8,5.8"],
        ["#ff8a2c", 0.6, "8.4,8.2 11.2,7.8", 0.22],
        ["#2a74cc", 0.6, "9.6,12.4 12.2,11.4", 0.3],
        ["#2a74cc", 0.6, "14.4,10.2 16.4,9", 0.3],
      ],
      tabs: [
        [INK, "0.7,9.6 1.2,13 2.4,16 4,15.6 3.2,12.8 2.6,10.8", 0.3, 0.9],
        ["#ff8a2c", "1,11 1.6,13.4 2.6,15.8", 0.36, 0.3],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [
        [10, 10, ["#.#", ".#.", "#.#"], { "#": "#ff8a2c" }],
        [20.4, 6.5, ["#..#.", ".##.#", "..#.."], { "#": "#ff8a2c" }, 0.2],
      ],
    }),
  scarpa_zenit: () =>
    shoeModel({
      ...{ turn: 0.95, nod: -0.34, roll: 0.34 },
      sole: "0,2.8 1.4,1.8 4,1.6 7,2.2 10.6,2.8 14.6,1.6 18.6,0.4 22.6,0 25.6,0.4 27,1.6",
      top: "0,9.6 1.2,11.4 3,11 6,10 8.6,11.6 11,11.8 14,10.2 18,8 22,6.4 25,5 27,3.4",
      upper: "#3795ad",
      layers: [
        ["#35465a", 0.3, "-1,-1 -1,13 2.4,13 3.4,8.4 6,5.8 12,5.2 18,5.2 23,6.2 25,7 28,7 28,-1"],
        ["#38dcf2", 0.3, "7,5.6 12,5.4 18,5.4 23,6.4", 0.24],
        ["#ffffff", 0.35, "2,11 2.6,8.4 4,5.6", 0.36],
        ["#2c3b4e", 0.6, "6.8,6 8.4,14 12.6,12.8 11.4,5.6"],
        ["#38dcf2", 0.6, "8.4,7.4 9.2,11.4", 0.2],
        ["#38dcf2", 0.6, "10.2,7 11,11", 0.2],
        ["#2c3b4e", 0.6, "14,5.6 15.4,11.6 19,10 18,5.6"],
        ["#38dcf2", 0.6, "15.6,6.8 16.6,9.6", 0.2],
      ],
      tabs: [
        [INK, "0.6,9.6 -0.2,13 0.6,15.6 1.8,15 1.8,12 1.8,10.6", 0.3, 0.6],
        ["#3795ad", "2.6,10 3.2,14.6 4.6,14.4 4.4,10", 0.3, 0.9],
        ["#38dcf2", "3.2,14 4,15.4", 0.4, 0.95],
        ["#2c3b4e", "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [[21, 2.6, "SCARPA", "#e8f6f8", 0.3]],
    }),
  boreal_mutant: () =>
    shoeModel({
      ...{ turn: 1.15, nod: -0.22, roll: 0.3 },
      sole: "0,3.4 1.4,2 4,1.8 7,3 10.6,4 14.6,2.2 18.6,0.6 22.6,0 25.6,0.2 27,1.2",
      top: "0,9 1.2,11 3,11 6,10.4 8.6,12 11,12 14,10.2 18,8.2 22,6.4 25,4.8 27,3",
      upper: "#454745",
      layers: [
        ["#cfe03a", 0, "13.4,6.4 15,11.4 20,9 25,6 22.4,5 15.4,5.4"],
        ["#cfe03a", 0, "6.6,8 10,8.4 11.6,6.4 13.4,2 9.4,2 8,5"],
        ["#55585a", 0.35, "-1,-1 -1,10 2.6,10.4 5,8 6.6,5 8.4,3 6,-1"],
        ["#55585a", 0.35, "12.4,-1 13.6,4.6 16.6,5.8 22,6 25.4,7.4 28,6 28,-1"],
        ["#cfe03a", 0.1, "3,11.6 5,9.4 9,9.4", 0.5],
        ["#cfe03a", 0.2, "2,11.2 3.4,9.4 4.6,8.6", 0.26],
        ["#34363a", 0.2, "8.8,8.4 9.4,13.8 15,11.4 13.6,7.4"],
        ...[0, 1, 2].map((i) => ["#e6f26a", 0.45, `${9.6 + i * 1.5},${9 - i * 0.2} ${11 + i * 1.5},${11.8 - i * 0.7}`, 0.25]),
        ...[0, 1].map((i) => ["#e6f26a", 0.45, `${10 + i * 1.5},${11.6 - i * 0.6} ${12.4 + i * 1.4},${8.6 - i * 0.2}`, 0.25]),
        ["#8b8f90", 0.35, "19,7 25.4,4.6", 0.2, 0.8],
        ["#8b8f90", 0.35, "19,6 25.6,3.7", 0.2, 0.8],
        ["#a5b52c", 0, "9,6.6 12,5", 0.2, 0.8],
      ],
      tabs: [
        ["#3f4142", "0.8,9.4 1.6,13 3,16 4.6,15.4 3.6,12.6 2.8,10.6", 0.3, 0.9],
        ["#cfe03a", "1.4,11.4 2.2,13.6 3.2,15.6", 0.36, 0.35],
        ["#3f4142", "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [[19.6, 2.9, "BOREAL", "#d5d8d0", 0.2]],
    }),
  la_sportiva_instinct_vsr: () =>
    shoeModel({
      ...{ turn: 0.98, nod: -0.32, roll: 0.34 },
      sole: "0,3.8 1.4,2.6 4,2.4 7,3 10.6,3.6 14.6,2 18.6,0.6 22.6,0 25.6,0.2 27,1.2",
      top: "0,9.4 1.2,11.2 3,10.8 6,10 8.6,11.6 11,11.8 14,10.2 18,8 22,6.2 25,4.8 27,3",
      upper: "#3d3b48",
      layers: [
        ["#2f8df0", 0, "12.4,5.4 13.6,11 18,9.4 17,5.4"],
        [INK, 0.3, "17,3 18.4,9.4 28,7 28,-1 15,-1"],
        ["#2f8df0", 0.3, "-1,3.4 -1,11.6 2.6,11.8 3.8,8 3.4,3"],
        ["#e8f2ff", 0.35, "1.4,9.8 2,7.8 2,5.8", 0.34],
        ["#3d3b48", 0.6, "7.4,5.8 9,13.8 13.2,12.4 12,5.4"],
        ["#58abff", 0.6, "8.2,6.8 9.8,12.8", 0.22],
        ["#58abff", 0.6, "11,6.4 12.2,11.6", 0.22],
        [INK, 0.1, "13.8,6.6 14.8,10.2", 0.25],
        [INK, 0.1, "15.4,6.4 16.4,9.6", 0.25],
        ...[0, 1, 2].map((i) => ["#5a5768", 0.3, `${18.6 + i * 1.8},${8 - i * 0.6} ${18 + i * 1.8},3`, 0.22, 0.12]),
      ],
      tabs: [
        [INK, "0.6,9.6 -0.4,13 0.4,15.8 1.6,15.2 1.8,12 1.8,10.6", 0.3, 0.6],
        ["#2f8df0", "2.6,9.8 3.2,14.8 4.6,14.6 4.4,10", 0.3, 1],
        ["#2f8df0", "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [[7.2, 4.5, "VSR", "#c9c6d8", 0.2]],
    }),
  drago: () =>
    shoeModel({
      ...{ turn: -1.2, nod: -0.22, roll: -0.14 },
      sole: "0,2.6 1.5,1.6 4,1.3 6.5,2 10,3.2 13,2.4 17,0.8 21,0 25,0.2 27,1.6",
      top: "0,9.5 1.2,11.4 3,11 6,10.4 8.6,11.8 10.5,12 14,9.8 18,7.2 22,5.6 25,4.4 27,2.8",
      upper: "#ffc42e",
      layers: [
        [GREY, 0.3, "-1,-1 -1,12.6 1.8,12.4 3.6,9.4 5.6,6 9.4,4.6 11.6,4 14,5.2 18,6 21,8.6 28,8 28,-1"],
        [GREY, 0.1, "12.4,13 11.4,10 12.4,7.8 14.6,6.9 21,6.8 22,10 16,13"],
        ["#ffc42e", 0.1, "14.2,11 13.4,9.4 15,8.4 19.4,7.6", 0.36],
        ["#dc3a2a", 0.4, "3.8,8.6 6.8,5.8 9.6,8.2 13,12.6 9.6,14 6.6,10.8"],
        ["#8f1f22", 0.4, "4.8,8.4 7.2,10 10,13", 0.2],
        ["#8f1f22", 0.4, "6.8,6.8 9,8.8 12,12.2", 0.2],
      ],
      tabs: [
        [INK, "0.6,9 -0.4,13 0,15.6 1.1,15.8 1.4,13.4 1.5,10.4", 0.32, 0.9],
        ["#2f8f9c", "1.9,10 2,13.6 1.9,15.8 3.2,15.6 3.2,12 3.3,10", 0.3, 0.9],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [
        [7.8, 9.4, "DRAGO", "#ffe05c", 0.75],
        [3.4, 5.4, ["....##.##", ".##.#..#.", "#..##....", "##......."], { "#": "#d9d6e4" }],
        ...[15.4, 17.6, 19.8, 22, 24.2].map((x) => [x, 3.6 - (x - 15) * 0.02, ["#"], { "#": "#ffd23c" }]),
      ],
    }),
  scarpa_drago_lv: () =>
    shoeModel({
      ...{ turn: 1, nod: -0.3, roll: 0.34 },
      sole: "0,2.6 1.5,1.6 4,1.3 6.5,2 10,3.2 13,2.4 17,0.8 21,0 25,0.2 27,1.6",
      top: "0,9.5 1.2,11.4 3,11 6,10.4 8.6,11.8 10.5,12 14,9.8 18,7.2 22,5.6 25,4.4 27,2.8",
      upper: "#33323e",
      layers: [
        ["#f6f1e4", 0, "7.4,7.6 10.4,8.6 12.6,7.4 14.6,5.4 21,5 19.4,3.4 13,3.6 11.6,4.4"],
        ["#f6f1e4", 0, "13.6,10.6 12.8,8.6 15.4,7 21.6,6.4", 0.3],
        [GREY, 0.3, "21,-1 20,4.6 22.6,7.6 28,7 28,-1"],
        [GREY, 0.3, "-1,-1 -1,12 2.6,12 4.4,7 7.4,5 9,3 8,-1"],
        ["#f6f1e4", 0.1, "3.2,11.4 4.4,9 6.4,8 8,8.2", 0.28],
        ["#f6f1e4", 0.35, "1,8.4 1.4,6.6", 0.5],
        ["#f6f1e4", 0.35, "2.8,9 3.4,6.4 4.6,4.6", 0.24],
        ["#3d3b48", 0.6, "7.6,8 9.2,13.8 13,12.2 11.8,7.4"],
        ["#f6f1e4", 0.6, "8,8.4 9.4,13", 0.22],
        ["#f6f1e4", 0.6, "11.4,7.8 12.6,11.8", 0.22],
      ],
      tabs: [
        [INK, "0.6,9 -0.4,13 0,15.6 1.1,15.8 1.4,13.4 1.5,10.4", 0.28, 0.6],
        ["#1f8b98", "2.2,10 2.4,15.4 3.8,15.4 3.6,10", 0.3, 1],
        [INK, "9.4,8.6 9,11.4 8.2,13.2", 0.6, 2.2],
      ],
      marks: [
        ...[13.6, 15.4, 17.2, 19, 20.8, 22.6, 24.2].map((x) => [x, 2.8 - (x - 13) * 0.05, ["#", "#"], { "#": "#f6f1e4" }]),
        [10.8, 10.2, "LV", "#f6f1e4", -0.2],
      ],
    }),
  temu_chalk_bag: () => ({
    view: { ...BAG_VIEW, turn: -0.2 },
    groups: [
      bagBody({
        outline: "0,6 1.5,8.4 5,10 9,10.4 14,9.6 18,8.4 21,8 24,8.2",
        round: 2.6,
        color: cloth("#514e66", "#5d5a74"),
        layers: [
          ["#454258", 0.45, "0,18.4 0,26 28,26 28,18.4"],
          ["#8b87a3", 0.45, "0,19.4 28,19.4", 0.16, 0.8],
          ["#454258", 0.1, "18.8,18 20.8,13 20.6,6 17.6,0", 0.24],
          ["#454258", 0.1, "9.2,18 7.2,13 7.4,6 10.4,0", 0.24],
        ],
      }),
      ...bagMouth(8.4, 0.85, "#454258"),
      bagStrap("9,20,-2 11.4,14,-2 13.4,8,-2 17,6,-2 19.4,2.6,-2 17,-0.4,-2 13.4,2,-2 11.6,7,-2", 0.75, "#3b384c"),
      bagStrap("11.8,9.4,-1 14.6,3.4,-1 18.6,1.4,-1", 0.75, "#4b475f"),
      bagBall([12.4, 8.6, -1], [1.7, 1.2, 0.9], "#77738d", 0.6),
      bagStrap("-1.6,23,7.4 -1.6,26.4,7.4 1.6,26.4,7.4 1.6,23,7.4", 0.6, "#3b384c"),
    ],
    marks: [[bagPoint([-3.4, 14, 8.4]), ["wwwwwwwwwwwwww", "wwwwwwwwwwwwww", "ww#w##w#w#w#ww", "ww#w##w#w#w#ww", "ww#w##w#w#w#ww", "wwwwwwwwwwwwww", "wwwwwwwwwwwwww"], { w: "#c4c1d2", "#": "#3a3750" }]],
  }),
  black_diamond_mojo: () => ({
    view: BAG_VIEW,
    groups: [
      bagBody({
        outline: "0,7.6 1.5,8.6 7,9 24,9.4",
        color: "#a9dccb",
        layers: [
          ["#78b3a2", 0.12, "-1,-1 -1,6.4 29,6.4 29,-1"],
          ["#5c9686", 0.12, "0,5.6 28,5.6", 0.16, 0.8],
          ["#8ac4b3", 0, "23.2,6 23.6,24", 0.2],
          [INK, 0.3, "-1,22.6 -1,26 29,26 29,22.6"],
        ],
      }),
      ...bagMouth(9.4, 0.85, INK),
      bagStrap("-5.4,22,7 -5.4,26.6,7 -2,26.6,7 -2,22,7", 0.7, GREY),
      bagStrap("2,22,7.4 2,26.6,7.4 5.4,26.6,7.4 5.4,22,7.4", 0.7, GREY),
      bagStrap("8.6,19,0 13.6,17.6,0 14.8,12,0 12,7,0 8.6,6.6,0", 0.6, GREY),
      bagCord("-9.2,18.6,2 -12.4,15.4,2 -13.4,11,2 -12.8,8,2", 0.42, GREY),
      bagLock([-9.8, 18.2, 2]),
      bagBall([-12.8, 7.6, 2], [0.7, 1.1, 0.7], "#6b6880"),
      bagBall([-10.4, 3.4, 2], [3.2, 1.3, 1.2], GREY, -0.4),
    ],
    marks: [
      [
        bagPoint([0.4, 14.4, 7.6]),
        ["....##...", "...###...", "..####...", ".####.##.", "####..###", ".###..##.", "..##.###.", "...####..", "...###...", "....#...."],
        { "#": "#1d5b66" },
      ],
    ],
  }),
  mammut_basic_chalk_bag: () => ({
    view: { ...BAG_VIEW, nod: -0.22 },
    groups: [
      bagBody({
        outline: "0,7.6 1.5,8.6 7,8.8 24,8.8",
        color: "#ffcf1f",
        layers: [
          ["#e8a90c", 0, "5.6,0 5.6,22", 0.22],
          ["#e8a90c", 0, "0,2 28,2", 0.17, 0.8],
          [GREY, 0.5, "-1,20.6 -1,26 29,26 29,20.6"],
          ["#5d5b6e", 0.5, "0,22 28,22", 0.18, 1.2],
        ],
      }),
      ...bagMouth(9.2, 0.85, GREY),
      bagCord("-9,17.6,2 -10.8,14,2 -11.2,10,2 -10.6,5.6,2", 0.4, GREY),
      bagLock([-9.6, 18, 2]),
      bagBall([-10.6, 5.2, 2], [0.7, 1.1, 0.7], "#6b6880"),
      bagStrap("8.4,19.6,0 11.4,19,0 11.4,14.6,0 8.4,14,0", 0.7, GREY),
    ],
    marks: [
      [
        bagPoint([0.4, 8.4, 8]),
        ["....#####....", "..##.....##..", ".#.........#.", ".#..####...#.", "#..#######..#", "#.#########.#", "#.#.#######.#", "#.#.######..#", "#.#..##.##..#", ".#...##.##.#.", ".#.........#.", "..##.....##..", "....#####...."],
        { "#": "#fffaf0" },
      ],
    ],
  }),
  ocun_push: () => ({
    view: { ...BAG_VIEW, turn: -0.4, nod: -0.32 },
    groups: [
      bagBody({
        outline: "0,7.2 1.5,8.6 8,9.2 24,9.4",
        color: "#1f72ee",
        layers: [
          ["#1650b4", 0, "8.4,0 8.4,24", 0.24],
          ["#1650b4", 0, "20.6,0 20.6,24", 0.24],
          ["#2f86ff", 0.35, "-1,20.4 -1,26 29,26 29,20.4"],
          ["#9cc6ff", 0.35, "0,21.2 28,21.2", 0.16, 0.8],
        ],
      }),
      bagPulledShut(9.4, 0.85, "#33313f"),
      bagStrap("-9.6,17.6,3 -10.8,12,3 -10.4,5,3 -7.4,-0.8,3 -2,-3,3 3.4,-2.8,3", 0.7, GREY),
      bagLock([-9.2, 18, 3.4]),
      bagStrap("9,21,0 11.2,20.4,0 11.2,16.4,0 9,15.6,0", 0.7, GREY),
    ],
    marks: [
      [bagPoint([1.6, 16.6, 8]), ["rrrrrr", "rrwwwr", "rrwrwr", "rrwwrr", "rwrrrr", "rrrrrr"], { r: "#e5343a", w: "#fffaf0" }],
      [bagPoint([1.6, 8.4, 8]), ["######", "#....#", "######", "......", "######", "#....#", "#....#", "......", "######", "#.....", "######", "......", "######", ".....#", "######"], { "#": "#fffaf0" }],
    ],
  }),
  evolv_corduroy_chalk_bag: () => ({
    view: BAG_VIEW,
    groups: [
      bagBody({
        outline: "0,8.2 1.5,9 6,8.8 11,8.4 15,8.5 20,9.4 24,9.8",
        color: (x, y, z) => (((Math.atan2(x, z / 0.85) + 9) / 0.115) % 1 < 0.42 ? "#c04c16" : "#e8672a"),
        ripple: (x, y, z) => Math.sin(Math.atan2(x, z) * 3 + y * 0.8) * 0.22,
        layers: [
          ["#8f3410", 0.3, "0,21.6 28,21.6", 0.18, 0.8],
          ["#8f3410", 0, "0,1.6 28,1.6", 0.18, 0.8],
          ["#fbeed3", 0.3, "9.4,4.6 9.4,10.4 18.6,10.4 18.6,4.6"],
        ],
      }),
      ...bagMouth(9.8, 0.85, "#3c3541"),
      bagCord("-8.8,16.6,2 -11,16,2 -13,13.4,2 -14.6,11.4,2", 0.42, GREY),
      bagLock([-9.6, 17.4, 2]),
      bagBall([-14.6, 11, 2], [0.9, 1.3, 0.8], "#6b6880", 0.5),
    ],
    marks: [
      [bagPoint([0, 8.4, 8.2]), "EVOLV", "#2a2026"],
      [bagPoint([0, 5.8, 8.2]), ["#######.######.##"], { "#": "#a88f78" }],
    ],
  }),
  sierra_climbing_tube: () => {
    const [cream, sky, deep, sun] = ["#fbeac0", "#63b7bd", "#2c6f8f", "#ff7a2a"];
    /* The woven band: a zigzag with diamonds, and stars below. */
    const weave = (x, y, z) => {
      const s = Math.atan2(x, z / 0.8) * 9;
      const at = (size) => Math.abs((((s + 90) / size) % 1) - 0.5) * size;
      if (y > 21.4) return cream;
      if (y > 16.4) {
        const [a, b] = [at(4.2), Math.abs(y - 18.8)];
        if (a + b < 1.1) return sun;
        return Math.abs(a + b - 2) < 0.42 ? sky : y > 20.8 || y < 16.8 ? sky : cream;
      }
      if (y > 14.9) return sun;
      if (y > 11.4) {
        const [a, b] = [at(2.8), Math.abs(y - 13.1)];
        return Math.abs(a - b) < 0.3 || a + b < 0.6 ? cream : deep;
      }
      return y > 10.9 ? cream : "#ea3626";
    };
    return {
      view: { ...BAG_VIEW, turn: -0.28 },
      groups: [
        bagBody({
          outline: "0,8 1.5,9 24,9.2",
          deep: 0.8,
          color: weave,
          layers: [
            [GREY, 0.4, "-1,22.4 -1,26 29,26 29,22.4"],
            ["#b52418", 0, "0,0.8 28,0.8", 0.17, 0.8],
          ],
        }),
        ...bagMouth(9.2, 0.8, "#33313f"),
        // the hanging loop, sewn to the side of the rim
        bagCord("4.4,21.6,-6.4 4.4,25.6,-6.2 5.6,28.6,-5.6 7.8,28.4,-4 9.3,25.4,-1.8 9.4,21.6,-1.2", 0.68, "#33313f"),
        bagCord("7.6,19,5.4 10.8,17.6,3.4 11.8,12,3 12.8,6,3 12.8,2,3", 0.5, "#ff8a2c"),
        bagBall([12.8, 1.6, 3], [0.8, 1.3, 0.8], "#c93a18"),
      ],
      marks: [
        [
          bagPoint([-0.4, 5.6, 7.8]),
          [
            "wwwwwwwwwwwwwwww", "w##############w", "w#wwwwwwwww##w#w", "w#wwwww#www##w#w", "w#wwww###wwwww#w", "w#www##w##w#ww#w", "w#ww##www###ww#w",
            "w#w##wwwww###w#w", "w##############w", "w#wwwwwwwwwwww#w", "w#w##w#w##w#ww#w", "w#wwwwwwwwwwww#w", "w#ww########ww#w", "w#wwwwwwwwwwww#w", "w##############w", "wwwwwwwwwwwwwwww",
          ],
          { w: "#fbeac0", "#": "#d5331f" },
        ],
      ],
    };
  },
  fancy_chalk_bag: () => ({
    view: { ...BAG_VIEW, turn: -0.3, nod: -0.24 },
    groups: [
      bagBody({
        outline: "0,7.6 1.2,8.2 24,8.2",
        color: cloth("#6d4425", "#5b371d", 0.3),
        layers: [
          ["#7f5230", 0.2, "-1,-1 -1,6.6 29,7.6 29,-1"],
          ["#c08a5a", 0.2, "0,5.8 28,6.6", 0.17, 0.8],
          ["#e0982a", 0.4, "-1,14 -1,22 29,22 29,14"],
          ["#ffd27a", 0.4, "0,14.8 28,14.8", 0.17, 0.8],
          [INK, 0.5, "-1,21.6 -1,26 29,26 29,21.6"],
          ["#e9c493", 0.5, "7.6,1.6 7.6,5.2 13.6,5.2 13.6,1.6"],
        ],
      }),
      ...bagMouth(8.4, 0.85, INK),
      // a flat tab of cloth, sewn to the back of the rim
      {
        parts: [
          [
            solid(bagPoint([-0.6, 26, -6.4]), 0.085, (x, y, z) => {
              const [a, b] = [Math.abs(x + 0.006) - 0.05, Math.abs(y - (26.2 - BAG_TALL / 2) / 100) - 0.034];
              const flat = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 0.008;
              return overlap(flat, Math.abs(z + 0.064 - 0.004 * Math.sin(x * 40)) - 0.005) * 0.8;
            }),
            (x, y) => (Math.abs(y - (29 - BAG_TALL / 2) / 100) < 0.0022 ? "#ffd27a" : cloth("#eaa233", "#f5b94e", 0.2)(x, y, 0)),
          ],
        ],
      },
      bagCord("1.4,18.4,8.4 1.6,14.4,8.2 1.4,10.4,8 -0.4,6.4,8", 0.42, INK),
      bagBall([1.4, 18.6, 8], [1.5, 1.4, 1], GREY),
      bagBall([1.7, 14, 8], [1.5, 1.4, 1], "#4d4b5c"),
      bagBall([1.4, 10.2, 8], [1.5, 1.4, 1], GREY),
    ],
    marks: [[bagPoint([-3.4, 3.4, 7.2]), ["##.#.##.###", "...........", ".#########."], { "#": "#7a4a28" }]],
  }),
  rugne_chalk_bucket: () => ({
    view: { turn: -0.5, nod: -0.2 },
    groups: [
      bagBody({
        outline: "0,8.8 1.5,9.6 12,9.4 21,8.4 24,7.8",
        square: true,
        deep: 0.75,
        pinch: 0.8,
        color: "#e3b982",
        layers: [
          ["#d9ac72", 0.25, "5,-1 5,12.8 18.6,12 22.6,-1", 0],
          ["#a97c48", 0.2, "18.6,12 22.6,-1", 0.22],
          ["#b98a52", 0.2, "5.4,12 18,11.2", 0.17, 0.8],
          ["#b98a52", 0, "-1,14 28,13.6", 0.24],
          ["#b98a52", 0, "6,14 6.6,22", 0.22],
          ["#b98a52", 0, "23.6,2 21.8,14 20.8,22", 0.22],
          ["#b98a52", 0, "0,21.4 28,21.4", 0.17, 0.8],
        ],
      }),
      ...rolledTop("#efcb98", GREY),
    ],
    marks: [[bagPoint([3.4, 4.6, 7]), "RUGNE", "#3a2c22"]],
  }),
  rugne_prism_bucket: () => ({
    view: { turn: -0.5, nod: -0.2 },
    groups: [
      bagBody({
        outline: "0,8.8 1.5,9.6 12,9.4 21,8.4 24,7.8",
        square: true,
        deep: 0.75,
        pinch: 0.8,
        color: "#98a6d8",
        layers: [
          ["#ffc933", 0, "5,-1 5,20.4 19,20.4 21.4,12 23.4,-1", 0],
          ["#ff5577", 0, "5,3.4 5,18.6 9.6,18.6 9.2,13 10.6,7.4 15,6.6 15.4,3", 0],
          ["#ff5577", 0, "15,3 15.4,7 23,7.2 23.4,-1 18.4,-1", 0],
          ["#22b9e6", 0, "5,20.4 14.4,20.4 13.4,15.4 18,10.4 16,8 12.4,12.4 10.4,15 9.8,19 5,19", 0],
          ["#22b9e6", 0, "7,10 12.4,9 14.6,4.6 14.4,-1 10.4,-1 10.6,4 6,4.4", 0],
          ["#fbf6e8", 0, "14.6,20.4 13.8,16 18.4,11 17.6,8.6 14.4,5.8 12,9.8 7.4,11.2 7.4,15 11,12.4 14,14 12.6,16.6 13,20.4", 0],
          ["#22b9e6", 0, "16.6,20.4 21.4,10 21.4,6 18.8,11 16,16", 0],
          ["#ff5577", 0, "17,20.4 19.4,20.4 21,14 20,14", 0],
          ["#6c7ab2", 0, "-2,14 5,13.6", 0.24],
          ["#6c7ab2", 0, "0,21.4 28,21.4", 0.17, 0.8],
          ["#fbf6e8", 0.3, "17.4,1.2 17.4,3.6 21.4,3.6 21.4,1.2"],
        ],
      }),
      ...rolledTop("#aab6e4", "#2fd0ee"),
    ],
    marks: [[bagPoint([5.4, 2.6, 7]), ["#.##.##"], { "#": "#5a6590" }]],
  }),
  sloth_chalk_bag: () => {
    const fur = locks("#9c5527", "#b96a31", "#6d3718");
    const chest = locks("#874821", "#a05a2a", "#5b2d14");
    const [mask, claw] = ["#fbd6a0", "#ffe9bf"];
    const at = (x, y, z) => [x / 100, y / 100, z / 100];
    const body = egg(at(0, -0.4, 0), at(11.6, 11.4, 9));
    const hairy = (s, long) => solid(s.c, s.r + long * 1.5, shaggy(s.d, long));
    const arm = (s) => ({
      blend: 0.02,
      parts: [
        [hairy(bone(at(s * 9.4, 4.4, 1.4), at(s * 13.4, -4.5, 3.4), 0.036, 0.042), 0.006), fur],
        [hairy(bone(at(s * 13.2, -4.6, 3.6), at(s * 9.6, -9.4, 9), 0.04, 0.034), 0.006), fur],
      ],
    });
    const claws = (s) => ({ parts: [-2.4, 0, 2.4].map((k) => [bone(at(s * 9 + k, -9.6, 11.4), at(s * 8.6 + k * 1.25, -12, 13), 0.0105, 0.006), claw]) });
    const face = egg(at(0, 2.6, 6.2), at(8, 6.6, 4.4));
    const look = (x, y) => {
      const patch = Math.hypot((Math.abs(x) - 0.043 - (0.05 - y) * 0.3) / 0.031, (y - 0.05) / 0.022);
      return patch < 1 ? "#3a1f14" : mask;
    };
    return {
      view: { turn: -0.12, nod: -0.16 },
      groups: [
        { parts: [[hairy(body, 0.007), (x, y, z) => (y > 0.045 ? fur : chest)(x, y, z)]] },
        { parts: [[face, look]] },
        { parts: [[egg(at(0, 3.2, 10.4), at(1.8, 1.3, 0.9)), "#2a1713"]] },
        arm(-1),
        arm(1),
        claws(-1),
        claws(1),
        ...bagMouth(6, 0.8, "#5a2e17"),
      ],
      marks: [
        ...[-1, 1].map((s) => [at(s * 4.2, 5.4, 9.8), ["..####..", ".#wwww#.", "#ww##ww#", "#w#w##w#", "#w####w#", "#ww##ww#", ".#wwww#.", "..####.."], { "#": "#1d0f0c", w: "#fff3cf" }]),
        [at(0, 0, 10.4), ["#...........#", ".#.........#.", "..#########.."], { "#": "#2a1713" }],
        [at(-0.5, 3.9, 11), ["##"], { "#": "#8a6a5c" }],
      ],
    };
  },
  shark_chalk_bag: () => {
    const [skin, back, belly, gum] = ["#8f95aa", "#747a92", "#f3f2f6", "#e0566c"];
    const at = (x, y, z) => [x / 100, y / 100, z / 100];
    // He faces -x, with his mouth wide open: that's where the chalk goes.
    const jaws = egg(at(-13.2, -0.6, 0), at(8.6, 5, 6.2), 0.12);
    const head = egg(at(-3.6, 0.4, 0), at(10.4, 7.6, 7.4));
    const tailEnd = bone(at(2, 0.6, 0), at(13, 1.6, 0), 0.055, 0.016);
    const body = solid(at(1, 0.6, 0), 0.17, (x, y, z) => {
      const [a, b] = [head.d(x, y, z), tailEnd.d(x, y, z)];
      const t = clamp(0.5 + (0.5 * (b - a)) / 0.03);
      return Math.max(b + (a - b) * t - 0.03 * t * (1 - t), -jaws.d(x, y, z)) * 0.9;
    });
    const paint = (X, Y, Z) => {
      const [x, y] = [X * 100, Y * 100];
      const lip = jaws.d(X, Y, Z);
      if (lip < 0.004) return lip < -0.002 || x > -9 ? darker(gum, 0.45) : gum;
      if (lip < 0.011) return "#d9dbe6";
      if (x > 0.6 && x < 4.4 && Math.abs(y - 0.4) < 2.4 && (x + 90) % 1.5 < 0.5) return "#5b6078";
      if (y < -2.8 + Math.max(0, x) * 0.12) return belly;
      return y > 4.6 - Math.max(0, x) * 0.2 ? back : skin;
    };
    // Teeth stand round the lip, pointing in.
    const teeth = Array.from({ length: 11 }, (_, i) => {
      const a = ((i + 0.25) / 11) * 2 * Math.PI;
      const [y, z] = [Math.sin(a), Math.cos(a)];
      const x = -10.1 + 1.1 * Math.abs(z) + (y < 0 ? 0.7 : 0);
      return [bone(at(x + 0.3, -0.9 + y * 4.5, z * 5.6), at(x - 0.3, -0.9 + y * 3.5, z * 4.5), 0.0085, 0.003), "#ffffff"];
    });
    const fin = (points, thick, z, tilt = 0) => {
      const line = numbers(points).map((p) => p.map((v) => v / 100));
      const c = [0, 1].map((k) => line.reduce((sum, p) => sum + p[k], 0) / line.length);
      const r = Math.max(...line.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
      const flat = lineDistance(line, true);
      return solid([...c, z / 100], r + 0.01, (x, y, Z) => overlap(flat(x, y) - 0.004, Math.abs(Z - z / 100 - (c[1] - y) * tilt) - thick / 100) * 0.8);
    };
    return {
      view: { turn: 0.86, nod: -0.4, roll: 0.62 },
      groups: [
        { parts: [[body, paint]] },
        { parts: [[egg(at(-5.6, -3.4, 0), at(2.4, 2.2, 3.6)), CHALK]] },
        { parts: teeth },
        { parts: [[fin("-3,5.6 1.4,12.4 3.6,12.6 3.2,5", 0.7, 0), back]] },
        { parts: [[fin("12,1.4 16.6,10.6 19,11 16,2 18.6,-4 16.4,-4.6", 0.6, 0), back]] },
        { parts: [[fin("-2,-3 3.4,-8.6 5.6,-8.4 3.4,-2.4", 0.6, 5.6, 0.7), back]] },
        { parts: [[fin("-2,-3 3.4,-8.6 5.6,-8.4 3.4,-2.4", 0.6, -5.6, -0.7), back]] },
        { parts: [[egg(at(-7.6, 3.6, 4.7), at(2.3, 2.4, 1.6)), "#ffffff"]] },
        { parts: [[egg(at(-9.4, 3.6, -4.2), at(2.1, 2.3, 1.6)), "#ffffff"]] },
      ],
      marks: [
        [at(-7.9, 3.4, 6.2), [".####.", "##ww##", "##ww##", "######", ".####."], { "#": "#23202c", w: "#ffffff" }],
        [at(-11.4, 3.4, -4), ["###", "#w#", "###", "###"], { "#": "#23202c", w: "#ffffff" }],
        [at(-6.6, 7, 4.4), ["###...", "..####"], { "#": "#5b6078" }],
      ],
    };
  },
  moritz_chalk_bag: () => {
    const [orange, fur] = ["#ff8646", locks("#27365f", "#3a4d82", "#1a2444")];
    const at = (x, y, z) => [x / 100, y / 100, z / 100];
    const hide = shaggy((x, y, z) => overlap(Math.sqrt(x * x + (z / 0.85) ** 2) - 0.082 + y * 0.06, Math.abs(y) - 0.062) - 0.038, 0.008);
    const ear = (s) => ({
      blend: 0.012,
      parts: [
        [bone(at(s * 10.6, 2.6, 1), at(s * 14.6, -2.8, 2.4), 0.012, 0.016), orange],
        [bone(at(s * 14.6, -2.8, 2.4), at(s * 17.2, -6.6, 3), 0.018, 0.022), orange],
      ],
    });
    return {
      view: { turn: -0.12, nod: -0.24 },
      groups: [
        { parts: [[solid([0, 0, 0], 0.18, hide), fur]] },
        ...placeGroups(bagMouth(9.2, 0.85, orange), [0, -0.012, 0]),
        ear(-1),
        ear(1),
        ...[-1, 1].map((s) => ({ parts: [[egg(at(s * 5, 0.8, 9.6), at(3.5, 3.6, 1.8)), "#ffffff"]] })),
      ],
      marks: [
        ...[-1, 1].map((s) => [at(s * 4.8, 0.8, 11.4), ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"], { "#": "#1c1a2b" }]),
        [at(0, -4.6, 11), ["#...........#", "##.........##", ".##.......##.", "..#########.."], { "#": "#ffffff" }],
      ],
    };
  },
  sierra_chalk_bucket: () => {
    const [red, sun, cream] = ["#d9242a", "#ffa51f", "#fbeac0"];
    const band = (x, y) => {
      if (y > 18.6 && y < 19.2) return (x + 90) % 1 < 0.55 ? sun : null;
      if (y > 13 && y < 17.6) {
        const v = Math.abs(y - 15.3);
        if (v > 1.5) return red;
        if (v > 1.1) return cream;
        return Math.abs((((x + 90) / 1.6) % 1) - 0.5) * 1.6 + v * 0.8 < 0.75 ? "#241d22" : sun;
      }
      return null;
    };
    return {
      view: { turn: -0.24, nod: -0.24 },
      groups: [
        bagBody({
          outline: "0,8 1.6,9.6 8,11.2 16,12 22,12",
          tall: 22,
          deep: 0.62,
          round: 1.6,
          color: (x, y, z) => (z > 0 && band(x, y)) || "#3a3848",
          layers: [
            ["#32303f", 0.35, "15.6,-1 15.6,12.4 26,12.4 26,-1"],
            ["#5d5b70", 0.35, "15.6,11.6 26,11.6", 0.17, 0.8],
            [INK, 0, "20,0 20,12", 0.24],
          ],
        }),
        // a lid on top, and the straps that hold it
        { parts: [[solid(bagPoint([0, 23.4, 0]), 0.13, (x, y, z) => overlap(Math.sqrt(x * x + (z / 0.62) ** 2) - 0.119, Math.abs(y - 0.107) - 0.006) * 0.7 - 0.005), "#4a485a"]] },
        bagStrap("-12,17,0 -13.8,20,0 -12.6,24.8,0 -9.6,25,0", 1, GREY),
        bagStrap("12,17,0 13.8,20,0 12.6,24.8,0 9.6,25,0", 1, GREY),
      ],
      marks: [
        [
          bagPoint([-3.4, 8.2, 7]),
          [
            "wwwwwwwwwwwwwwww", "w##############w", "w#wwwwwwwww##w#w", "w#wwwww#www##w#w", "w#wwww###wwwww#w", "w#www##w##w#ww#w", "w#ww##www###ww#w",
            "w#w##wwwww###w#w", "w##############w", "w#wwwwwwwwwwww#w", "w#w##w#w##w#ww#w", "w#wwwwwwwwwwww#w", "w#ww########ww#w", "w#wwwwwwwwwwww#w", "w##############w", "wwwwwwwwwwwwwwww",
          ],
          { w: "#fbeac0", "#": "#d5331f" },
        ],
      ],
    };
  },
  rental_harness: () => {
    const { belt, trim, legs, legTrim, belay } = HARNESS_STYLES.rental_harness;
    return harness(
      { belt, trim: "#b5b2cc", legs, legTrim, lining: "#454259", legLining: "#353247", gear: trim, thick: 0.8, legHigh: 3.4, legPaint: (a, v) => within(a, -0.7, 0.5) && v > -0.5 && "#6f6c8b" },
      [
        webbing([[-3.2, -7, 13], [-1.6, 0.6, 13.6], [0, 2.2, 13.8], [1.6, 0.6, 13.6], [3.2, -7, 13]], 0.85, belay),
        ...[-1, 1].map((s) => webbing([[s * 3.2, -6.6, 13], [s * 7.4, -20.6, 9.6]], 1.05, "#7a7796")),
        buckle(onBelt(0.62, 0.2), 1.7, 2.1, "#d6d8e2"),
        webbing([onBelt(0.72, 0.4), onBelt(1, -0.6), onBelt(1.2, -2.6, 2)], 0.9, "#8f8da8"),
      ],
      [[onBelt(-0.6, 0.2), ["wwwwwww", "w#www#w", "w##w##w", "w#w#w#w", "w#www#w", "w#www#w", "wwwwwww"], { w: "#f2efe6", "#": "#403f58" }]]
    );
  },
  via_ferrata_harness: () => {
    const { gear, legs, legTrim } = HARNESS_STYLES.via_ferrata_harness;
    const [belt, red] = ["#444657", "#ff3b45"];
    return harness(
      {
        ...{ belt, trim: "#565a70", legs: "#27b8a0", legTrim, lining: "#2f303e", belay: "#5a5e75", gear, riser: "#50546a", legHigh: 3.5 },
        beltPaint: (a, v) => (within(Math.abs(a), 0.3, 0.52) && Math.abs(Math.abs(v) - 0.42) < 0.15 && red) || (within(Math.abs(a), 1.02, 1.12) && "#2f303e"),
        legPaint: (a, v) => {
          if (!within(a, 0.55, 1.6)) return a < -0.9 && a > -1.1 ? legTrim : null;
          return Math.abs(v) < 0.62 && (a * 5.2 - v * 0.5 + 9) % 1 < 0.5 ? (a < 0.85 ? red : legs) : "#3a3c4c";
        },
      },
      [
        webbing([[-4.6, 2.4, 12], [-4.4, 7.4, 12.6], [-2.2, 9.6, 12.8], [0, 7.4, 12.6], [0.6, 2.4, 12.4]], 1, "#565a70"),
        ...[-1, 1].map((s) => webbing([onBelt(s * 0.86, -2.4, 1.4), onBelt(s * 0.88, -7.6, 1.8), onBelt(s * 1.02, -7.6, 1.8), onBelt(s * 1.06, -2.4, 1.4)], 0.5, red)),
      ]
    );
  },
  ct_wall: () => {
    const { belay, gear } = HARNESS_STYLES.ct_wall;
    const [navy, dark] = ["#2c57ab", "#1e3e80"];
    const cloth = weave(navy, "#254a95");
    return harness(
      {
        ...{ belt: navy, trim: dark, legs: navy, legTrim: dark, lining: "#1f3d78", legLining: "#ffc23c", belay, gear, riser: "#2a529f", legHigh: 2.3, thick: 0.8, nod: -0.44 },
        beltPaint: (a, v) => Math.abs(v) < 0.62 && (within(Math.abs(a), 0.24, 0.29) || within(Math.abs(a), 0.36, 0.41) ? gear : cloth(a, v)),
        legPaint: (a, v) => (within(a, 1.05, 1.25) ? gear : Math.abs(v) < 0.62 && cloth(a, v)),
      },
      [
        ...[-1, 1].map((s) => webbing([onBelt(s * 0.55, -2, 1.2), onBelt(s * 0.55, 2, 1.2), onBelt(s * 0.74, 1.8, 1.6), onBelt(s * 0.82, 0, 1.8), onBelt(s * 0.74, -1.8, 1.6), onBelt(s * 0.55, -2, 1.2)], 0.55, "#ffd257")),
        ...[-1, 1].map((s) => buckle([s * 3.9, -13.4, 11.4], 1.1, 1, "#ffc23c")),
      ],
      [[[0, -2.4, 14.6], ["###", "...", "###", "...", "###"], { "#": "#b97f14" }]]
    );
  },
  bd_momentum: () => {
    const { belt, trim, belay, gear } = HARNESS_STYLES.bd_momentum;
    return harness(
      {
        ...{ belt, trim, legs: belt, legTrim: "#9ccba2", lining: "#94c4a0", legLining: "#86b795", belay, gear, riser: "#a5d3a8", high: 3.2, legHigh: 2.5 },
        beltPaint: (a, v) => {
          if (Math.abs(v) > 0.55) return null;
          return (within(a, 0.5, 0.95) || within(a, -0.75, -0.35)) && (a * 11 + 90) % 1 < 0.4 ? "#5f8f74" : within(a, 0.3, 1) ? "#cbeac6" : null;
        },
        legPaint: (a, v) => a > 0.3 && a < 1.3 && Math.abs(v) < 0.3 && "#cbeac6",
      },
      [
        buckle(onBelt(0.36, 0), 1.5, 1.9, "#dfe3ea"),
        webbing([[-4.4, -13, 11], [4.4, -13, 11]], 0.6, "#8dbf97"),
        webbing([[-1, -8, 12.4], [-1, -14.6, 12.6]], 0.5, "#a5d3a8"),
        ...[-1, 1].map((s) => buckle([s * 14.4, -19.2, 6], 0.9, 1.1, "#dfe3ea")),
      ],
      [[onBelt(-1.02, 0.2), ["..##.", ".##..", "##.##", "..##.", ".##.."], { "#": "#2f7f95" }]]
    );
  },
  igazu_epic: () => {
    const { legs, belay } = HARNESS_STYLES.igazu_epic;
    const [black, lime] = ["#41434f", "#cfe23c"];
    return harness(
      {
        ...{ belt: black, trim: "#2f313b", legs, legTrim: "#c9501c", lining: "#565969", legLining: "#ff8a50", belay, gear: lime, riser: "#4b4e5c", high: 3.6, legHigh: 4.6, thick: 0.8, nod: -0.32 },
        beltPaint: (a, v) => (within(Math.abs(a), 0.55, 0.85) && Math.abs(v) < 0.6 ? lime : within(Math.abs(a), 0.5, 0.9) ? "#2a2c35" : null),
        legPaint: (a, v) => (within(a, -0.55, -0.2) || Math.abs(v - 0.55) < 0.26 ? "#454857" : (a * 9 + v * 2 + 90) % 1 < 0.14 && "#f58350"),
      },
      [
        webbing([[-3, 1.4, 13], [-3, 5.4, 13.4], [-1.6, 7.4, 13.6], [1.6, 7.4, 13.6], [3, 5.4, 13.4], [3, 1.4, 13], [-3, 1.4, 13]], 0.75, lime),
        ...[-1, 1].map((s) => buckle([s * 12.6, -16.4, 8.8], 1.6, 1.7, "#e3e6ee")),
        ...[-1, 1].map((s) => webbing([onBelt(s * 0.3, -3, 1), [s * 4.4, -13, 11.4], [s * 6.4, -24, 9.6]], 1, "#4b4e5c")),
        webbing([[-15.4, -17.4, 8], [-17.6, -22, 8], [-17.2, -26, 8]], 0.7, "#4b4e5c"),
      ]
    );
  },
  petzl_astro_bod: () => {
    const { trim: orange } = HARNESS_STYLES.petzl_astro_bod;
    const [grey, dark] = ["#626676", "#454855"];
    return harness(
      {
        ...{ belt: grey, trim: dark, legs: grey, legTrim: dark, lining: "#363844", legLining: "#3d404c", belay: "#d6d8e2", gear: "#8b8fa0", riser: "#565a69", high: 3.8, legHigh: 3.4, thick: 1, nod: -0.3 },
        beltPaint: (a, v) => Math.abs(v) < 0.5 && within(Math.abs(a), 0.45, 1.05) && (a * 7 + 90) % 1 < 0.4 && "#8b8fa0",
        legPaint: (a, v) => (within(a, 0.5, 0.75) && Math.abs(v) < 0.7 ? orange : null),
      },
      [
        // the chest part: over the shoulders, together at the breastbone
        ...[-1, 1].flatMap((s) => [
          webbing([[s * 1, 13, 12], [s * 6.2, 22.4, 10.4]], 1.7, grey),
          webbing([[s * 6.2, 22.4, 10.4], [s * 8, 28.4, 6]], 1.75, orange),
          webbing([[s * 8, 28.4, 6], [s * 7.4, 30.6, 0], [s * 4, 24, -8], [0, 14, -10.6], [0, 2, -11.2]], 1.6, dark),
        ]),
        webbing([[-5.4, 19.6, 11.4], [5.4, 19.6, 11.4]], 0.9, "#8b8fa0"),
        buckle([0, 19.6, 11.8], 1.4, 1.3, "#e3e6ee"),
        buckle([0, 12, 12.6], 1.7, 1.7, "#d6d8e2"),
        webbing([[-1, 10, 12.8], [2.6, 7, 13.2], [-2.6, 3.6, 13.4], [2.4, 0, 13.4]], 0.6, orange),
        webbing([[1, 10, 12.8], [-2.6, 7, 13.2], [2.6, 3.6, 13.2], [-2.4, 0, 13.4]], 0.6, "#ffb257"),
        ...[-1, 1].map((s) => buckle([s * 5.8, -16.6, 10.6], 1.3, 1.2, orange)),
      ]
    );
  },
  resistance_band: () => {
    const [blue, edge, inside] = ["#1f6fd6", "#45b4f2", "#174fa3"];
    const loop = [[-0.018, 0.034], [0.01, -0.052], [0.1, -0.056], [0.152, -0.03], [0.156, 0.018], [0.12, 0.05], [0.06, 0.03], [0, -0.012], [-0.018, 0.004]];
    const rolled = solid([-0.075, 0, 0], 0.08, (x, y, z) => overlap(Math.abs(Math.sqrt((x + 0.075) ** 2 + z * z) - 0.0435) - 0.0225, Math.abs(y) - 0.036) * 0.9);
    const band = (line) => {
      const away = lineDistance(line);
      return solid([0.07, 0, 0], 0.12, (x, y, z) => overlap(away(x, z) - 0.0042, Math.abs(y) - 0.036) * 0.9);
    };
    // the turns of the roll, seen from above
    const turn = (x, z) => (Math.hypot(x + 0.075, z) - 0.022) / 0.0105 - Math.atan2(z, x + 0.075) / 6.283 + 9;
    const roll = (x, y, z) => (y > 0.031 && turn(x, z) % 1 > 0.62 ? "#1a5fbb" : paint(x, y, z));
    const paint = (x, y, z) => (y > 0.031 ? edge : y < -0.031 ? inside : Math.abs(y) < 0.004 && z > 0 ? "#2f86ea" : blue);
    return { view: { turn: 0.06, nod: -0.62 }, groups: [{ parts: [[rolled, roll]] }, { parts: [[band(smoothLine(loop)), paint]] }], marks: [[[-0.075, 0, 0.066], "M", "#bfe6ff"]] };
  },
  resistance_rings: () => {
    const ring = (at, color, tip, turn) => {
      const [cos, sin, ct, st] = [Math.cos(tip), Math.sin(tip), Math.cos(turn), Math.sin(turn)];
      return {
        parts: [
          [
            solid(at, 0.09, (X, Y, Z) => {
              const [a, y, c] = [X - at[0], Y - at[1], Z - at[2]];
              const x = a * ct - c * st;
              const z = a * st + c * ct;
              const u = y * cos - z * sin;
              const k = Math.sqrt(x * x + u * u) - 0.056;
              return Math.sqrt(k * k + (y * sin + z * cos) ** 2) - 0.0265;
            }),
            color,
          ],
        ],
      };
    };
    return {
      view: { nod: -0.1 },
      groups: [ring([-0.088, -0.014, -0.05], "#ff8a4c", 0.5, 0.3), ring([-0.012, 0.018, 0], "#cfe326", 0.35, 0.35), ring([0.082, -0.004, 0.05], "#36baf0", 0.25, 0.3)],
      marks: [
        [[-0.13, -0.054, 0], "30", "#a8431c", 0.4],
        [[-0.05, 0.062, 0.03], "40", "#6f7f0c", -0.5],
        [[0.078, -0.064, 0.08], "50", "#0c5f94", 0.1],
      ],
    };
  },
  grip_trainer: () => {
    const [foam, steel] = ["#474654", "#c6cbd8"];
    // Foam handles with grooves for the fingers, bending in toward the spring.
    const handle = (s) => {
      const line = lineDistance([[s * 0.03, 0.02], [s * 0.052, -0.03], [s * 0.062, -0.09], [s * 0.06, -0.125]]);
      const grooves = (y) => 0.0016 * Math.sin(y * 260);
      return solid([s * 0.05, -0.05, 0], 0.11, (x, y, z) => (Math.sqrt(line(x, y) ** 2 + z * z) - 0.0165 - (s > 0 ? grooves(y) : 0)) * 0.85);
    };
    const coil = (z) => {
      const c = [0, 0.085, z];
      return solid(c, 0.04, (x, y, Z) => {
        const k = Math.sqrt(x * x + (y - 0.085) ** 2) - 0.026;
        return Math.sqrt(k * k + (Z - z) ** 2) - 0.0055;
      });
    };
    const paint = (x, y) => (y > 0.012 || y < -0.128 ? "#2c2b37" : Math.abs(((y * 40 + 9) % 1) - 0.5) < 0.12 ? "#3b3a48" : foam);
    return {
      view: { turn: -0.5, nod: -0.16 },
      groups: [
        { parts: [[handle(-1), paint]] },
        { parts: [[handle(1), paint]] },
        ...[-0.024, -0.012, 0, 0.012, 0.024].map((z) => ({ parts: [[coil(z), steel]] })),
        { parts: [[bone([-0.024, 0.09, 0.024], [-0.03, 0.02, 0], 0.0062), steel]] },
        { parts: [[bone([0.024, 0.09, -0.024], [0.03, 0.02, 0], 0.0062), steel]] },
      ],
    };
  },
  beastmaker_1000: () => {
    const [front, slope] = [wood("#f8dfac", "#ecca90"), wood("#f0c585", "#dfae69")];
    return {
      view: { nod: -0.24, soft: 0.0015 },
      groups: [
        hangboard({
          ...{ w: 0.29, h: 0.09, d: 0.029, r: 0.012 },
          face: (x, y, z) => (y < -0.036 ? slope : front)(x, y, z),
          side: wood("#f3d39c", "#dfb878"),
          ...{ deep: "#7d4c2a", edge: "#dba462" },
          // ears with a jug behind them, rounded lower corners, a slope at the bottom
          carve: (v, x, y, z) =>
            Math.max(
              v,
              Math.hypot(Math.max(x - 0.23, 0), Math.max(-y - 0.03, 0) + Math.max(y - 0.03, 0)) - 0.06,
              -Math.max(x - 0.2, 0.068 - y),
              (z - 0.029 + Math.max(0, -0.034 - y) * 0.28) * 0.9
            ),
          pockets: [
            ...[[0.24, 0.05, 0.027, 0.0135, 0.03], [0.034, 0.044, 0.025, 0.013, 0.034]],
            ...[[0.244, 0, 0.034, 0.0145, 0.034], [0.176, 0, 0.021, 0.0145, 0.04], [0.108, 0, 0.03, 0.0145, 0.03], [0, 0, 0.052, 0.0145, 0.045]],
            ...[[0.19, -0.056, 0.042, 0.0135, 0.03], [0.108, -0.056, 0.021, 0.0135, 0.036], [0.038, -0.056, 0.028, 0.0135, 0.032]],
          ],
        }),
      ],
      marks: [[[-0.136, 0.045, 0.03], "BEAST", "#a4713c"], [[0.13, 0.045, 0.03], "MAKER", "#a4713c"]],
    };
  },
  hex_finger_board: () => {
    const [light, dark] = ["#f3cb8f", "#e0b274"];
    // Five sides, each with a slot along it: some go right through.
    const plate = (cx, cy, cz) => {
      const side = (X, Y) => {
        const [x, y] = [X - cx, Y - cy];
        const n = Math.round(Math.atan2(x, y) / (Math.PI / 2.5) - 0.5);
        const a = (n + 0.5) * (Math.PI / 2.5);
        return [n, x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
      };
      const slot = (u, v, wide) => Math.sqrt(Math.max(Math.abs(u) - wide, 0) ** 2 + (v - 0.07) ** 2) - 0.0095;
      const wide = (n) => (n === 2 || n === -3 ? 0.026 : 0.034);
      const shape = solid([cx, cy, cz], 0.13, (X, Y, z) => {
        const [n, u, v] = side(X, Y);
        const outside = (v - 0.09) * 0.95 + Math.max(0, Math.abs(u) - 0.056) * 0.4;
        const hole = 0.047 - Math.hypot(X - cx, (Y - cy) * 1.05);
        const through = n === 1 || n === 2 || n === -3;
        const cut = Math.min(slot(u, v, wide(n)), 9);
        const front = Math.max(outside, Math.abs(z - cz) - 0.017, hole);
        return (through ? Math.max(front, -cut) : Math.max(front, -Math.max(cut, cz + 0.004 - z))) * 0.8;
      });
      const grain = wood(light, dark, 1.4);
      return {
        parts: [
          [
            shape,
            (X, Y, z) => {
              const [n, u, v] = side(X, Y);
              if (z > cz + 0.013) return grain(X, Y);
              return slot(u, v, wide(n)) < 0.002 ? "#8a5527" : "#d3a261";
            },
          ],
        ],
      };
    };
    const string = (x, y, z, top) => cord([[x, y, z], [x + 0.001, (y + top) / 2, z], [x, top, z - 0.01]], 0.0052, "#b06a30", "#7c451d");
    return {
      view: { turn: -0.3, nod: -0.12 },
      groups: [plate(-0.05, 0.03, -0.03), plate(0.045, -0.015, 0.03), string(-0.05, 0.112, -0.012, 0.21), string(0.045, 0.068, 0.05, 0.21)],
    };
  },
  beastmaker_2000: () => {
    const [front, pale] = [wood("#f7cd9c", "#eab983"), wood("#ffe6c4", "#f7d2a4")];
    return {
      view: { nod: -0.24, soft: 0.0015 },
      groups: [
        hangboard({
          ...{ w: 0.29, h: 0.09, d: 0.029, r: 0.006 },
          face: (x, y, z) => (Math.abs(y + 0.031) < 0.0034 ? "#cf925f" : y > 0.066 ? pale(x, y) : front(x, y)),
          side: wood("#f4c896", "#e3ae76"),
          ...{ deep: "#5f2818", edge: "#d98f5c" },
          // slopers of three angles along the top, and a groove between the rows
          carve: (v, x, y, z) => {
            const [top, falls] = x < 0.1 ? [0.09, 0.15] : x < 0.195 ? [0.079, 0.35] : [0.068, 0.5];
            return Math.max(v, (y - top + (z + 0.01) * falls) * 0.85, Math.abs(y + 0.031) < 0.0034 ? z - 0.022 : -1);
          },
          pockets: [
            [0.038, 0.046, 0.028, 0.0135, 0.045],
            ...[-0.003, -0.06].flatMap((y) => [
              [0.244, y, 0.034, 0.0145, 0.028],
              [0.186, y, 0.0146, 0.0145, 0.055],
              [0.141, y, 0.021, 0.0145, 0.036],
              [0.091, y, 0.018, 0.0145, 0.03],
              [0, y, 0.05, 0.0145, 0.042],
            ]),
          ],
        }),
      ],
      marks: [[[-0.14, 0.043, 0.03], "BEAST", "#a35a34"], [[0.135, 0.043, 0.03], "MAKER", "#a35a34"]],
    };
  },
  crimp_battle: () => {
    const [oak, pale] = [wood("#9a4f28", "#854323", 0.7), (x, y) => ((y * 95 + 9) % 1 < 0.22 ? "#d99a60" : "#f2bb82")];
    // Lies on the table, leaning back: a dark frame around the pale battlefield.
    const lean = (y, z) => [y * Math.cos(0.5) - z * Math.sin(0.5), y * Math.sin(0.5) + z * Math.cos(0.5)];
    const frame = solid([0, 0, 0], 0.3, (X, Y, Z) => {
      const x = Math.abs(X);
      const [y, z] = lean(Y, Z);
      const w = 0.235 - (y + 0.085) * 0.32;
      const outer = Math.max((x - w) * 0.95, Math.abs(y) - 0.085, Math.abs(z) - 0.022);
      const well = Math.max((x - w + 0.03) * 0.95, Math.abs(y - 0.008) - 0.056, 0.002 - z);
      const step = Math.max(Math.abs(x - w + 0.052) - 0.017, Math.abs(y - 0.02) - 0.046, Math.abs(z - 0.008) - 0.01);
      const field = Math.max(Math.max(x - w + 0.034, y > -0.034 ? x - w + 0.074 : -1), Math.abs(y - 0.008) - 0.05, Math.abs(z - 0.002) - 0.009);
      return Math.min(Math.max(outer, -well), step, field) * 0.8;
    });
    const paint = (X, Y, Z) => {
      const x = Math.abs(X);
      const [y, z] = lean(Y, Z);
      const w = 0.235 - (y + 0.085) * 0.32;
      if (X > 0 && X < 0.005 && z > 0) return "#5a2c1a";
      if (x < w - 0.032 && Math.abs(y - 0.008) < 0.054 && z < 0.0125 && (y < -0.034 || x < w - 0.072)) return z > 0.008 ? pale(X, y) : "#c88950";
      return Math.abs(x - w + 0.052) < 0.018 && z < 0.02 && Math.abs(y - 0.02) < 0.05 ? "#7d4226" : oak(X, y, z);
    };
    return {
      view: { nod: -0.3 },
      groups: [{ parts: [[frame, paint]] }],
      marks: [[[0.08, 0.032, 0.02], ["..####..", ".#....#.", "#..##.##", "#.#..#.#", "#.####.#", "##.....#", ".#....#.", "..####.."], { "#": "#7a3f22" }]],
    };
  },
  quad_block: () => {
    const [blue, dark, light] = ["#1f93dc", "#12508f", "#6fd0ff"];
    // Four edges of different depth around one core, seen from the end.
    const lobes = [[0.036, 0.026, 0.024, 0.02], [0.036, -0.03, 0.02, 0.016], [-0.034, 0.03, 0.016, 0.02], [-0.034, -0.028, 0.022, 0.017]];
    const profile = (y, z) =>
      lobes.reduce((v, [cy, cz, h, w]) => Math.min(v, overlap(Math.abs(y - cy) - h + 0.007, Math.abs(z - cz) - w + 0.007) - 0.007), overlap(Math.abs(y) - 0.03, Math.abs(z) - 0.024));
    const body = solid([0, 0, 0], 0.13, (x, y, z) => (overlap(profile(y, z) + 0.004, Math.abs(x) - 0.066) - 0.004) * 0.85);
    const paint = (x, y, z) => {
      if (Math.abs(x) > 0.066) return profile(y, z) > -0.007 ? blue : dark;
      return Math.abs(y - 0.053) < 0.003 && z > 0 ? light : blue;
    };
    const line = (x, z) => cord([[x, -0.05, z], [x * 0.55, -0.12, z * 0.6], [0, -0.185, 0]], 0.0042, "#e6b45e", "#a86d2c");
    return {
      view: { turn: 0.6, nod: -0.2 },
      groups: [
        { parts: [[body, paint]] },
        ...[-0.056, 0.056].flatMap((x) => [line(x, 0.03), line(x, -0.03)]),
        cord([[-0.006, -0.176, 0.006], [0.008, -0.184, 0.008], [-0.008, -0.192, 0.006], [0.006, -0.2, 0.004]], 0.0075, "#c9853a", "#f0c070"),
        cord([[0.002, -0.2, 0], [0.006, -0.222, 0], [0.002, -0.24, 0]], 0.0045, "#e6b45e", "#a86d2c"),
      ],
      marks: [[[0.01, 0.036, 0.05], "QUAD", "#eaf8ff", -0.12]],
    };
  },
  woodclimb_v2: () => {
    const [grain, deepGrain] = [wood("#f2c67c", "#dfab5e", 0.8), wood("#a9702f", "#935e25", 0.8)];
    const rect = (x, y, x0, x1, y0, y1) => overlap(Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2, Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2);
    const mirrored = (flat, z0, thick) => slab((x, y) => flat(Math.abs(x), y), z0, thick, 0.4);
    // Parts have a line cut in along their edge.
    const cut = (flat, front, rim) => (x, y, z) => {
      const d = flat(Math.abs(x), y);
      return z < front ? rim : d < -0.007 && d > -0.0115 ? "#c08848" : grain(x, y);
    };
    // The beam on top: a hump in the middle, horns at the ends, two arched jugs.
    const beam = (x, y) => {
      const horn = overlap(x - 0.348 + Math.abs(y - 0.092) * 0.7, Math.abs(y - 0.088) - 0.04);
      const jug = Math.max(Math.sqrt((x - 0.15) ** 2 + ((y - 0.086) * 1.3) ** 2) - 0.034, 0.086 - y);
      return Math.max(Math.min(rect(x, y, -0.01, 0.3, 0.052, 0.128), rect(x, y, -0.01, 0.2, 0.1, 0.15), horn), -jug);
    };
    // Pinches at the sides that get wider to the bottom, with a groove to grip.
    const pinch = (x, y) => {
      const outer = overlap(Math.abs(x - 0.272) - 0.03 - Math.max(0, 0.05 - y) * 0.27, Math.abs(y + 0.035) - 0.1);
      const groove = Math.max(Math.abs(x - 0.283 + y * 0.16) - 0.0095, Math.abs(y + 0.045) - 0.062);
      return Math.max(outer, -groove);
    };
    const back = mirrored((x, y) => rect(x, y, -0.01, 0.31, -0.122, 0.13), -0.026, 0.01);
    const rung = (y, high, z, w = 0.24) => solid([0, y, z], w + 0.03, (X, Y, Z) => block(X, Y - y, Z - z, w, high, 0.014, 0.003));
    const post = (s) => solid([s * 0.165, 0.005, 0.01], 0.09, (X, Y, Z) => block(X - s * 0.165, Y - 0.005, Z - 0.01, 0.007, 0.06, 0.02, 0.003));
    return {
      view: { nod: -0.2, soft: 0.002 },
      groups: [
        { parts: [[back, deepGrain]] },
        { parts: [[mirrored(beam, 0.02, 0.03), cut(beam, 0.044, "#b57a38")]] },
        { parts: [[mirrored(pinch, 0.004, 0.024), cut(pinch, 0.02, "#7d4c1e")]] },
        ...[[-0.012, 0.011, 0.006], [0.028, 0.007, 0, 0.16], [-0.058, 0.007, -0.002], [-0.098, 0.014, 0.004]].map((at) => ({ parts: [[rung(...at), grain]] })),
        ...[-1, 1].map((s) => ({ parts: [[post(s), "#ffdb98"]] })),
      ],
      marks: [
        [[0, 0.092, 0.05], ["###################", "#w#w#w#w#w#w#w#w#w#", "#w#w#w#w#w#w#w#w#w#", "#w#w#w#w#w#w#w#w#w#", "###################"], { "#": "#8c5a26", w: "#ffe6b0" }],
        ...[-1, 1].map((s) => [[s * 0.29, 0.09, 0.05], [".##.", "#..#", "#.##", ".#.."], { "#": "#8c5a26" }]),
        ...[-1, 0, 1].map((k) => [[k * 0.2, -0.097, 0.02], ["###", "#w#", "###"], { "#": "#8c5a26", w: "#fff6dc" }]),
      ],
    };
  },
  granite_finger_board: () => {
    const [grain, end] = [wood("#e9a04e", "#d48636", 1.4), wood("#b4622f", "#9a4f24", 1.4)];
    const shape = solid([0, 0, 0], 0.15, (x, y, z) => {
      let v = block(x, y, z, 0.075, 0.095, 0.036, 0.006);
      if (v > 0.03) return v * 0.85;
      const [cy, high] = y > -0.004 ? [0.036, 0.02] : [-0.044, 0.024];
      v = Math.max(v, -Math.max(Math.sqrt(Math.max(Math.abs(x) - 0.055 + high, 0) ** 2 + (y - cy) ** 2) - high, 0.004 - z));
      return Math.max(v, -Math.max(Math.abs(Math.abs(y + 0.004) - 0.036) - 0.0016, 0.0735 - Math.abs(x))) * 0.85;
    });
    const stone = (x, y) => (hash(Math.round(x * 420), Math.round(y * 420)) > 0.72 ? "#a9a6b4" : hash(Math.round(y * 420), Math.round(x * 420)) < 0.2 ? "#4e4b59" : "#777483");
    return {
      view: { turn: -0.5, nod: -0.16 },
      groups: [
        { parts: [[shape, (x, y, z) => (z > 0.033 ? grain(x, y) : Math.abs(x) > 0.07 ? end(z, y) : "#a65c2a")]] },
        // the granite edge, in the lower slot
        { parts: [[solid([0, -0.054, 0.02], 0.07, (x, y, z) => block(x, y + 0.054, z - 0.018, 0.052, 0.013, 0.02, 0.004)), stone]] },
        cord([[-0.07, 0.092, 0], [-0.035, 0.145, 0], [0.004, 0.172, 0.002], [0.036, 0.145, 0], [0.074, 0.092, 0], [0.081, 0.06, 0], [0.081, -0.02, 0]], 0.0048, "#c9c4cf", "#8f8a99"),
        cord([[-0.012, 0.166, 0.004], [0.012, 0.176, 0.006], [0.02, 0.166, 0.004], [-0.006, 0.162, 0.004], [-0.02, 0.182, 0.002]], 0.0062, "#dcd7e2", "#a39eae"),
      ],
      marks: [
        [[0, 0.074, 0.038], "20", "#7a4318"],
        [[0, -0.004, 0.038], "GRANITE", "#7a4318"],
        [[0, -0.08, 0.036], "10", "#7a4318"],
      ],
    };
  },
};

/* Prints pixel rows, or a word, around a pixel: `colors` for the rows'
   characters, or the one color of a word. `lean` is how many pixels it drops
   per pixel to the right. */
const printMark = (pixels, width, [x0, y0], print, colors, lean) => {
  const put = (i, j, color) => {
    const o = (y0 + j) * width + x0 + i;
    if (pixels[o]) pixels[o] = hexColor(color);
  };
  if (Array.isArray(print)) {
    const [w, h] = [print[0].length >> 1, print.length >> 1];
    print.forEach((row, j) => [...row].forEach((ch, i) => colors[ch] && put(i - w, j - h + Math.round((i - w) * lean), colors[ch])));
  } else {
    // Leaning words step down between letters, so the letters stay whole.
    [...print].forEach((ch, n) => {
      const i = (n - (print.length - 1) / 2) * 4;
      tinyText(ch, (a, b) => put(Math.round(i) - 1 + a, Math.round(i * lean) - 2 + b, colors));
    });
  }
};

/* An item's picture, as big as fits in width x height pixels, as { w, h, data }.
   The first, tiny drawing is to see how much room it takes. */
const drawItem = (id, width = ITEM_W, height = ITEM_H) => {
  const { groups, view, marks = [] } = ITEM_MODELS[id]();
  const draw = (w, h, scale, origin, light) => drawFigure(groups, { vivid: true, ledge: 0.012, ...view, w, h, scale, origin, light });
  const [w, h] = [40, 40];
  const small = 60; // pixels per metre
  const seen = draw(w, h, small, [w / 2, h / 2]).pixels.flatMap((c, o) => (c ? [[o % w, Math.floor(o / w)]] : []));
  const [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => Math[k < 2 ? "min" : "max"](...seen.map((p) => p[k % 2])));
  const zoom = Math.min((width - 4) / (x1 - x0 + 1), (height - 4) / (y1 - y0 + 1));
  const middle = [width / 2 + (w / 2 - (x0 + x1 + 1) / 2) * zoom, height / 2 + (h / 2 - (y0 + y1 + 1) / 2) * zoom];
  const { pixels, spot } = draw(width, height, small * zoom, middle, ITEM_LIGHT);
  for (const [point, print, colors, lean = 0] of marks) {
    if (width < ITEM_W && typeof print === "string" && print.length > 4) continue; // no room for long words
    const at = spot(point, 9);
    if (at) printMark(pixels, width, at, print, colors, lean);
  }
  const data = new Uint8ClampedArray(width * height * 4);
  pixels.forEach((c, o) => c && data.set([...c.map((v) => v * 255), 255], o * 4));
  return trimRender({ left: 0, top: 0, w: width, h: height, data });
};

/* ------------------------------ CLIMBER ----------------------------- */
/* The user's own character, on the same figure engine as Billy. Body and
   head are drawn apart, so the head can turn; face marks go on last. */
const SKINS = ["#f6d3b3", "#edb991", "#d99f70", "#c98a5c", "#a96f47", "#8d5a3c", "#6f4635", "#573628"];
const HAIR_COLORS = ["#2e2230", "#4a2f28", "#7a4a2c", "#c9632b", "#e0a840", "#f0dca0", "#c9c6d2", "#ff4d8d", "#8a5cd6", "#2fa39a"];
const CLOTH_COLORS = ["#ff4d8d", "#e5484d", "#ff8a3c", "#ffc53d", "#5fae52", "#2fb5a8", "#3a8fe0", "#4d5f8f", "#7a4bc4", "#8d3f6a", "#a9805a", "#3a3850", "#8d8a99", "#f0e6d8"];
const LOOK_CHOICES = {
  skin: SKINS,
  hair: ["short", "curly", "long", "bun", "buzz", "bald", "beanie", "hijab"],
  hairColor: HAIR_COLORS,
  coverColor: CLOTH_COLORS, // of the beanie or hijab
  beard: ["none", "stache", "beard"],
  top: ["tee", "tank", "long", "hoodie"],
  topColor: CLOTH_COLORS,
  bottom: ["pants", "shorts"],
  bottomColor: CLOTH_COLORS,
};
const DEFAULT_LOOK = {
  skin: SKINS[3],
  hair: "short",
  hairColor: HAIR_COLORS[0],
  coverColor: "#2fb5a8",
  beard: "none",
  top: "tee",
  topColor: "#ff4d8d",
  bottom: "pants",
  bottomColor: "#4d5f8f",
};
/* A saved look, with anything missing or unknown filled in. */
const climberLook = (profile) =>
  Object.fromEntries(
    Object.entries(LOOK_CHOICES).map(([key, choices]) => {
      const v = profile?.look?.[key];
      return [key, choices.includes(v) ? v : DEFAULT_LOOK[key]];
    })
  );

const HIP = 0.55;
const SHOULDER = 0.97;
const LIMB = 0.078;
const BELLY = 0.178;
const CLIMBER_HEAD = [0, 1.205, 0.02];
const HEAD = 0.25; // head shapes are measured in this
// For each arm (right, left): which way the upper and lower half point.
const CLIMBER_ARMS = {
  stand: [
    [-0.45, -1, 0.05, -0.1, -1, 0.35],
    [0.9, -0.75, 0, -0.55, -0.75, 0.6],
  ],
  wave: [
    [-1, -0.05, 0.1, -0.3, 1, 0.2],
    [0.9, -0.75, 0, -0.55, -0.75, 0.6],
  ],
  flex: [
    [-1, -0.1, 0.1, 0.02, 1, 0.12],
    [1, -0.1, 0.1, -0.02, 1, 0.12],
  ],
  reach: [
    [-0.45, 1, 0.12, -0.05, 1, 0.1],
    [1, 0.1, 0.12, 0.35, 0.8, 0.2],
  ],
  hang: [
    [-0.42, 1, 0.12, 0.06, 1, 0.02],
    [0.42, 1, 0.12, -0.06, 1, 0.02],
  ],
  cheer: [
    [-0.7, 0.75, 0.1, -0.25, 1, 0.1],
    [0.7, 0.75, 0.1, 0.25, 1, 0.1],
  ],
};
const goAlong = (p, v, len) => {
  const n = normalize(v);
  return p.map((q, i) => q + n[i] * len);
};

const climberBody = (look, gear, pose) => {
  const { skin, top, topColor, bottomColor, hair, coverColor } = look;
  const shorts = look.bottom === "shorts";
  const groups = [];
  const legs = [-1, 1].map((s) => {
    const hip = [s * 0.087, HIP, 0];
    const ankle = [s * 0.145, 0.15, 0];
    return { s, hip, ankle, knee: goAlong(mix3(hip, ankle, 0.5), [s, 0, 2.5], 0.032) };
  });
  legs.forEach(({ s, hip, ankle, knee }) => {
    const cloth = (x, y) => (shorts && y < 0.31 ? skin : bottomColor);
    groups.push({
      blend: 0.02,
      parts: [
        [bone(hip, knee, LIMB * 1.32, LIMB * 1.12), cloth],
        [bone(knee, [ankle[0], ankle[1] + 0.015, ankle[2]], LIMB * (shorts ? 0.86 : 1.12), LIMB * (shorts ? 0.7 : 0.98)), cloth],
      ],
    });
    if (shorts) {
      // an open hem
      const at = mix3(hip, knee, 0.86);
      groups.push({ parts: [[bone(at, goAlong(at, sub(knee, hip), 0.03), 0.098), bottomColor]] });
    }
    groups.push(...placeGroups(gear.shoes ? shoeShape(gear.shoes) : bareFoot(s, skin), [ankle[0], 0, -0.01], s * 0.42));
    if (gear.harness) {
      const c = mix3(hip, knee, 0.68);
      const d = normalize(sub(knee, hip));
      const half = gear.harness.wide ? 0.052 : 0.033;
      const along = (x, y, z) => (x - c[0]) * d[0] + (y - c[1]) * d[1] + (z - c[2]) * d[2];
      const loop = solid(c, 0.15, (x, y, z) => {
        const t = along(x, y, z);
        const r = Math.hypot(x - c[0] - d[0] * t, y - c[1] - d[1] * t, z - c[2] - d[2] * t);
        return Math.max(Math.abs(t + 0.25 * (z - c[2])) - half, r - LIMB * 1.42) * 0.85;
      });
      const { legs: color, legTrim } = gear.harness;
      groups.push({ parts: [[loop, (x, y, z) => (Math.abs(along(x, y, z) + 0.25 * (z - c[2])) > half - 0.012 ? legTrim : color)]] });
    }
  });

  // torso
  const flat = (s, k) => solid(s.c, s.r, (x, y, z) => s.d(x, y, z * k) / k);
  // Shirts hang loose, unless there's a harness over them.
  const hem = gear.harness ? HIP + 0.02 : HIP - 0.03;
  const straps = gear.harness?.chest && gear.harness;
  const strapAt = (x, y, z) => {
    if (!straps || z < 0) return null;
    const across = 0.045 + (y - 0.6) * 0.17;
    if (Math.abs(Math.abs(x) - across) < 0.02) return y > 0.86 ? straps.trim : straps.belt;
    return Math.abs(y - 0.79) < 0.014 && Math.abs(x) < across ? straps.belt : null;
  };
  const belly = (x, y, z) => strapAt(x, y, z) || (y < hem ? bottomColor : topColor);
  const chest = (x, y, z) => {
    const over = strapAt(x, y, z);
    if (over) return over;
    if (top === "tank" && (y > 0.945 || (y > 0.84 && Math.abs(x) > 0.105 + (0.945 - y) * 0.6))) return Math.abs(Math.abs(x) - 0.08) < 0.026 ? topColor : skin;
    if (top === "tank" && z > 0 && y > 0.9 && Math.abs(x) < 0.05) return skin;
    if (top === "hoodie" && z > 0.05 && y > 0.8 && Math.abs(Math.abs(x) - 0.035) < 0.011) return "#fffaf0";
    return topColor;
  };
  groups.push({
    blend: 0.09,
    parts: [
      [flat(bone([0, HIP + 0.035, 0], [0, HIP + 0.21, 0.012], BELLY, BELLY * 1.02), 1.15), belly],
      [flat(bone([-0.084, 0.855, 0], [0.084, 0.855, 0], 0.128), 1.15), chest],
    ],
  });
  groups.push({ parts: [[bone([-0.07, HIP - 0.005, 0], [0.07, HIP - 0.005, 0], gear.harness ? 0.142 : 0.15), belly]] });
  if (top === "hoodie") {
    const hood = bone([-0.075, 1.0, -0.07], [0.075, 1.0, -0.07], 0.07);
    groups.push({ blend: 0.05, parts: [[hood, topColor], [bone([-0.1, 0.99, 0.0], [-0.03, 0.965, 0.1], 0.036), topColor], [bone([0.1, 0.99, 0.0], [0.03, 0.965, 0.1], 0.036), topColor]] });
  }
  groups.push({ parts: [[bone([0, 0.91, 0], [0, 1.09, 0.01], 0.067), hair === "hijab" ? coverColor : skin]] });

  if (gear.harness) {
    const { belt, trim, belay, gear: racks } = gear.harness;
    const y0 = HIP + 0.05;
    const R = 0.196;
    const band = solid([0, y0, 0], 0.21, (x, y, z) => Math.max(Math.hypot(x, z * 1.1) - R, Math.abs(y - y0) - 0.042) * 0.85);
    groups.push({ parts: [[band, (x, y) => (Math.abs(y - y0) > 0.027 ? trim : belt)]] });
    groups.push({ parts: [[bone([0, y0 - 0.01, 0.178], [0, y0 - 0.14, 0.168], 0.019), belay], [bone([0.045, y0, 0.176], [0.066, y0, 0.172], 0.02), "#d8dbe6"]] });
    for (const s of [-1, 1]) {
      const c = [s * 0.19, y0 - 0.055, 0.03];
      const loop = solid(c, 0.07, (x, y, z) => Math.hypot(Math.hypot(y - c[1], z - c[2]) - 0.045, x - c[0]) - 0.012);
      groups.push({ parts: [[loop, racks]] });
    }
    if (straps) groups.push({ parts: [[egg([0, 0.79, 0.168], [0.024, 0.024, 0.016]), "#d8dbe6"]] });
  }
  if (gear.chalk) {
    const shape = typeof gear.chalk === "function" ? gear.chalk() : bagShape(gear.chalk);
    const at = [0.243, HIP - 0.085, -0.035];
    groups.push(...placeGroups(shape, at, 0.5));
    groups.push({ parts: [[bone([0.19, HIP + 0.05, -0.02], [0.225, HIP + 0.02, -0.03], 0.012), "#d8dbe6"]] });
  }

  CLIMBER_ARMS[pose].forEach((arm, i) => {
    const s = i ? 1 : -1;
    const shoulder = [s * 0.2, SHOULDER - 0.06, 0];
    const elbow = goAlong(shoulder, arm.slice(0, 3), 0.215);
    const wrist = goAlong(elbow, arm.slice(3), 0.21);
    const hand = goAlong(wrist, arm.slice(3), 0.045);
    const long = top === "long" || top === "hoodie";
    const parts = [
      [bone(shoulder, elbow, 0.076, 0.061), long ? topColor : skin],
      [bone(elbow, wrist, 0.062, 0.053), long ? topColor : skin],
    ];
    if (top !== "tank") parts.push([bone(shoulder, mix3(shoulder, elbow, long ? 0.7 : 0.5), 0.083, long ? 0.076 : 0.088), topColor]);
    groups.push({ blend: 0.02, parts });
    const thumb = goAlong(hand, [-s * 0.75, 0, 0.45], 0.07);
    groups.push({ blend: 0.018, parts: [[egg(hand, [0.064, 0.08, 0.06]), skin], [bone(hand, thumb, 0.029), skin]] });
  });
  return groups;
};

/* The head, around its own middle. */
const climberHead = ({ skin, hair, hairColor, coverColor, beard }) => {
  const at = (x, y, z) => [x * HEAD, y * HEAD, z * HEAD];
  const ball = (c, r, turn) => egg(at(...c), at(...r), turn);
  const stick = (a, b, ra, rb = ra) => bone(at(...a), at(...b), ra * HEAD, rb * HEAD);
  /* What a ball of size `r` leaves above a slanted hairline at height `y0`. */
  const cap = (r, y0, slant = 0.55, bump = 0) => {
    const s = ball([0, 0.12, -0.05], [r, r, r]);
    return solid(s.c, s.r + bump, (x, y, z) => {
      const curls = bump ? bump * Math.sin(x * 62) * Math.sin(y * 62 + 1) * Math.sin(z * 62) : 0;
      return Math.max(s.d(x, y, z) - curls, (y0 * HEAD - y + (z - 0.1 * HEAD) * slant) * 0.87) * (bump ? 0.7 : 0.95);
    });
  };
  const groups = [
    { blend: 0.035, parts: [[ball([0, 0.08, 0], [0.86, 0.86, 0.84]), skin], [ball([0, -0.42, 0.12], [0.6, 0.46, 0.6]), skin]] },
    { parts: [[ball([0, -0.16, 0.87], [0.11, 0.1, 0.11]), skin]] },
  ];
  if (hair !== "hijab") for (const s of [-1, 1]) groups.push({ parts: [[ball([s * 0.88, -0.1, -0.05], [0.14, 0.22, 0.18]), skin]] });
  const grown = (blend, ...shapes) => groups.push({ blend: blend * HEAD, parts: shapes.map((s) => [s, hairColor]) });
  const sideburns = (y, r = 0.14) => [-1, 1].map((s) => stick([s * 0.82, 0.3, -0.05], [s * 0.86, y, 0.1], r, 0.05));
  if (hair === "short")
    grown(
      0.1,
      cap(0.98, 0.3),
      stick([0, 0.9, 0.1], [-0.62, 0.72, 0.72], 0.32, 0.12),
      stick([0.2, 0.92, 0.1], [-0.1, 0.66, 0.92], 0.3, 0.1),
      stick([0.35, 0.86, 0.05], [0.42, 0.64, 0.82], 0.28, 0.1),
      stick([0.5, 0.7, 0], [0.82, 0.4, 0.5], 0.26, 0.1),
      stick([0, 0.95, -0.3], [0.35, 1.28, -0.3], 0.28, 0.06),
      stick([-0.2, 0.95, -0.2], [-0.1, 1.26, -0.15], 0.26, 0.06),
      ...sideburns(-0.12)
    );
  if (hair === "curly") {
    grown(0.06, cap(1.16, 0.3, 0.5, 0.022), ...[-1, 1].map((s) => ball([s * 0.86, 0.18, -0.2], [0.3, 0.42, 0.42])));
  }
  if (hair === "long")
    grown(
      0.1,
      cap(1, 0.36, 0.5),
      stick([0.1, 0.92, 0.25], [-0.72, 0.42, 0.55], 0.26, 0.14),
      stick([0.1, 0.92, 0.25], [0.76, 0.34, 0.55], 0.26, 0.14),
      stick([0, 0.1, -0.4], [0, -0.85, -0.3], 0.72, 0.62),
      ...[-1, 1].map((s) => stick([s * 0.8, 0.3, 0], [s * 0.74, -1.0, 0.15], 0.3, 0.2))
    );
  // The neck and chest hide what hangs behind them. No color: nothing is drawn.
  if (hair === "long") groups.push({ parts: [[bone(at(0, -0.6, 0.05), at(0, -1.6, 0.1), 0.075, 0.12), null]] });
  if (hair === "bun") {
    grown(0.08, cap(0.98, 0.3), stick([0.1, 0.85, 0.3], [-0.7, 0.5, 0.62], 0.24, 0.08), stick([0.1, 0.85, 0.3], [0.72, 0.42, 0.6], 0.26, 0.08), ...sideburns(-0.45, 0.13));
    grown(0, ball([0.05, 1.16, -0.3], [0.42, 0.4, 0.42]));
    groups.push({ parts: [[ball([0.03, 0.9, -0.25], [0.3, 0.1, 0.3]), "#ff4d8d"]] });
  }
  if (hair === "buzz") grown(0, cap(0.9, 0.34, 0.5));
  if (hair === "beanie") {
    const rib = figureTint(coverColor);
    const band = solid(at(0, 0.36, -0.03), 0.27, (x, y, z) => {
      const [u, v] = [Math.hypot(x, z + 0.008) - 0.226, y - 0.09 - z * 0.16];
      return (Math.hypot(u, Math.max(0, Math.abs(v) - 0.022)) - 0.016) * 0.9;
    });
    groups.push({ parts: [[cap(1.02, 0.4, 0.25), coverColor]] }, { parts: [[band, rib]] });
    groups.push({ parts: [[ball([0, 1.2, -0.08], [0.2, 0.2, 0.2]), rib]] });
    grown(0.05, ...sideburns(-0.2, 0.15));
  }
  if (hair === "hijab") {
    const veil = ball([0, 0.04, -0.08], [1.02, 1.06, 0.98]);
    const face = ball([0, -0.08, 0.95], [0.68, 0.78, 0.7]);
    groups.push({
      blend: 0.03,
      parts: [
        [solid(veil.c, veil.r, (x, y, z) => Math.max(veil.d(x, y, z), -face.d(x, y, z)) * 0.85), coverColor],
        [ball([0, -0.86, 0.05], [0.66, 0.36, 0.62]), coverColor],
      ],
    });
  }
  if (beard !== "none") {
    const stache = [-1, 1].map((s) => ball([s * 0.22, -0.4, 0.74], [0.25, 0.1, 0.13], -s * 0.3));
    grown(0.08, ...stache);
  }
  if (beard === "beard")
    grown(0.12, ball([0, -0.66, 0.3], [0.6, 0.4, 0.5]), ...[-1, 1].map((s) => ball([s * 0.58, -0.36, 0.18], [0.22, 0.4, 0.38])));
  return groups;
};
/* A lighter shade of a color, for trims. */
const figureTint = (hex) =>
  "#" + mix3(hexColor(hex), [1, 0.96, 0.84], 0.35).map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");

const EYE = "#1d1226";
const climberMarks = ({ skin, hair, hairColor, beard }) => {
  const [deep] = figureRamp(skin).map((c) => "#" + c.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join(""));
  const lips = SKINS.indexOf(skin) > 5 ? "#c4666a" : "#8a3b3f";
  const bald = hair === "hijab" || hair === "bald";
  return [
    ...[-1, 1].flatMap((s) => [
      {
        p: [s * 0.4, 0.02, 0.76],
        stamp: ({ blink, joy }) => (blink ? ["....", "....", "####"] : joy ? [".##.", "#..#", "#..#"] : [".##.", "#ww#", "####", "####", ".##."]),
        colors: { "#": EYE, w: "#ffffff" },
      },
      { p: [s * 0.42, 0.38, 0.72], stamp: () => ["####"], colors: { "#": bald ? deep : hairColor } },
      { p: [s * 0.62, -0.24, 0.6], stamp: () => ["##"], colors: { "#": "#e0705f" }, soft: 0.5 },
    ]),
    beard === "beard"
      ? { p: [0, -0.56, 0.75], stamp: () => ["####"], colors: { "#": lips } }
      : { p: [0, -0.52, 0.7], stamp: ({ joy }) => (joy ? ["######", "#wwww#", ".####."] : ["#....#", ".####."]), colors: { "#": lips, w: "#ffffff" } },
  ].map((m) => ({ ...m, p: m.p.map((v) => v * HEAD) }));
};
// Where the head can point, as [turn, nod].
const CLIMBER_LOOKS = { ahead: [-0.34, 0], front: [0.05, 0], right: [0.5, 0], down: [-0.2, -0.42] };
const CLIMBER_TURN = -0.42;

/* The climber at `scale` pixels per metre, standing with their feet at pixel
   `feet` of a w x h canvas. Pieces are drawn when first needed, then kept,
   and dress() only throws out what the change touches. */
const createClimber = ({ w, h, scale, feet, light }) => {
  const origin = [w / 2, feet];
  const neck = [
    Math.round(origin[0] + CLIMBER_HEAD[2] * Math.sin(CLIMBER_TURN) * scale),
    Math.round(origin[1] - CLIMBER_HEAD[1] * scale),
  ];
  let outfit = null; // { look, gear }
  let bodies = {};
  let heads = {};
  let keys = [];
  let shown = null; // the body and head last drawn
  const body = (pose) =>
    (bodies[pose] =
      bodies[pose] ||
      drawFigure(climberBody(outfit.look, outfit.gear, pose), {
        ...{ w, h, scale, origin, light },
        turn: CLIMBER_TURN,
        nod: -0.2,
        casters: [egg(CLIMBER_HEAD, [0.2, 0.2, 0.2])],
      }));
  const head = (look) => {
    if (!heads[look]) {
      const [turn, nod] = CLIMBER_LOOKS[look];
      const drawn = drawFigure(climberHead(outfit.look), { w, h, scale, origin: neck, light, turn, nod });
      heads[look] = { ...drawn, marks: climberMarks(outfit.look).map((m) => ({ ...m, at: drawn.spot(m.p, 0.05) })) };
    }
    return heads[look];
  };
  return {
    w,
    h,
    dress: (look, gear) => {
      const { hair, coverColor, skin, hairColor, beard, ...clothes } = look;
      const next = [
        JSON.stringify([clothes, skin, hair === "hijab" && coverColor, gear.ids]),
        JSON.stringify([hair, coverColor, skin, hairColor, beard]),
      ];
      if (next[0] !== keys[0]) bodies = {};
      if (next[1] !== keys[1]) heads = {};
      keys = next;
      outfit = { look, gear };
    },
    /* Calls put(x, y, color, alpha) for each pixel. `lift` raises the head.
       Draws at most one missing piece per call, and shows the last whole
       climber until the rest is there. */
    draw: ({ pose = "stand", look = "ahead", lift = 0, ...face }, put) => {
      const whole = bodies[pose] || heads[look];
      const next = bodies[pose] ? { top: head(look), bottom: bodies[pose] } : { top: heads[look], bottom: body(pose) };
      if (whole) shown = next;
      if (!shown) return;
      const { top, bottom } = shown;
      const paint = ({ pixels }, up) => pixels.forEach((c, o) => c && put(o % w, Math.floor(o / w) - up, c));
      paint(bottom, 0);
      paint(top, lift);
      for (const { at, stamp, colors, soft = 1 } of top.marks) {
        if (!at) continue;
        const rows = stamp(face);
        rows.forEach((row, j) =>
          [...row].forEach((ch, i) => {
            const x = at[0] + i - (row.length >> 1);
            const y = at[1] + j - (rows.length >> 1);
            if (ch !== "." && top.pixels[y * w + x]) put(x, y - lift, hexColor(colors[ch]), soft);
          })
        );
      }
    },
  };
};

/* What the rest of the app needs to know about a wall. `meters` is how wide
   the climbable face is, `grid` the scene's size in pixels, and `face` its
   climbable area as 0-1 fractions: the left/right edges at the top and
   bottom. All walls are drawn at the same number of pixels per metre. */
const livingWall = (key, view, create) => {
  const { width, height, camera, board } = view;
  const edge = (v) => {
    const k = camera.f / (camera.z - Math.sin(board.lean) * v);
    const row = camera.horizon - (board.y + Math.cos(board.lean) * v - camera.y) * k;
    const half = ((board.w / 2) * k) / width;
    return [row / height, [0.5 - half, 0.5 + half]];
  };
  const [top, topX] = edge(board.len);
  const [bottom, bottomX] = edge(0);
  return {
    ...WALL_DEFS[key],
    create,
    grid: [width, height],
    aspect: `${width} / ${height}`,
    meters: board.w,
    face: { top, bottom, topX, bottomX },
  };
};
const LIVING_WALLS = {
  backyard: livingWall("backyard", BACKYARD_VIEW, createBackyard),
  basement: livingWall("basement", BASEMENT_VIEW, createBasement),
  beachside: livingWall("beachside", BEACHSIDE_VIEW, createBeachside),
  mountaintop: livingWall("mountaintop", MOUNTAINTOP_VIEW, createMountaintop),
  space: livingWall("space", SPACE_VIEW, createSpace),
};

/* Scenes are built when first shown. Each takes a good few megabytes, so
   only the latest couple are kept. */
const SCENES_KEPT = 3;
const scenes = new Map();
const getScene = (def, unfinished = false) => {
  const scene = scenes.get(def.key) || def.create();
  if (!unfinished) for (const _ of scene.prepare);
  scenes.delete(def.key);
  scenes.set(def.key, scene);
  if (scenes.size > SCENES_KEPT) scenes.delete(scenes.keys().next().value);
  return scene;
};

/* ------------------------------ CHESTS ------------------------------ */
/* The four chests as 3D shapes, half a metre or so wide, standing on the
   ground with their front toward +z. `open` is how far the lid is up, 0-1. */
const roundBox = (c, [w, h, d], r) =>
  solid(c, Math.hypot(w, h, d), (x, y, z) => {
    const [a, b, e] = [Math.abs(x - c[0]) - w + r, Math.abs(y - c[1]) - h + r, Math.abs(z - c[2]) - d + r];
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(e, 0)) + Math.min(Math.max(a, b, e), 0) - r;
  });
/* A shape turned by `angle` around a line along x or z: a lid on its hinge. */
const hinged = (shape, [hx, hy, hz], angle, along = "x") => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const inside =
    along === "x"
      ? (x, y, z) => [x, hy + (y - hy) * cos + (z - hz) * sin, hz + (z - hz) * cos - (y - hy) * sin]
      : (x, y, z) => [hx + (x - hx) * cos - (y - hy) * sin, hy + (y - hy) * cos + (x - hx) * sin, z];
  const [, cy, cz] = shape.c;
  const c =
    along === "x"
      ? [shape.c[0], hy + (cy - hy) * cos - (cz - hz) * sin, hz + (cz - hz) * cos + (cy - hy) * sin]
      : [hx + (shape.c[0] - hx) * cos + (cy - hy) * sin, hy + (cy - hy) * cos - (shape.c[0] - hx) * sin, cz];
  return { shape: solid(c, shape.r, (x, y, z) => shape.d(...inside(x, y, z))), inside };
};

const CHEST = { half: 0.27, deep: 0.225, tall: 0.25, lid: 0.205 };
/* Panels between thick metal bars. `cloth` is padded, the others are planks. */
const CHEST_STYLES = {
  daily: { panel: ["#9a5a30", "#83482a", "#b06c3c"], seam: "#4a2618", metal: "#9db4cc", shine: "#f4faff", inlay: "#647c9a", lock: "#d5e2f0" },
  standard: { panel: ["#5a2f1c", "#48241a", "#6c3b22"], seam: "#28130f", metal: "#f0ae16", shine: "#fff3a6", inlay: "#b5720c", lock: "#ffd23f" },
  rankup: { panel: ["#5a1fbe", "#451399", "#7230dc"], cloth: true, metal: "#b86c1a", shine: "#ffcb62", inlay: "#64330f", lock: "#f7ae2a" },
};
const boxDistance = (x, y, z, w, h, d, r) => {
  const [a, b, e] = [Math.abs(x) - w + r, Math.abs(y) - h + r, Math.abs(z) - d + r];
  const [i, j, k] = [Math.max(a, 0), Math.max(b, 0), Math.max(e, 0)];
  return Math.sqrt(i * i + j * j + k * k) + Math.min(Math.max(a, b, e), 0) - r;
};
const chestShape = ({ panel, seam, cloth, metal, shine, inlay, lock }, open, inner) => {
  const { half, deep, tall, lid } = CHEST;
  const SINK = 0.014; // how far the panels sit back
  const BAR = 0.034; // half as wide as the bars are
  const strap = (x) => Math.abs(x) < 0.013; // a groove down the middle one
  /* A shape between two heights. From further off, the distance to the box
     around it will do. */
  const bulk = (from, to, d) => {
    const [mid, tallest] = [(from + to) / 2, (to - from) / 2 + 0.02];
    return solid([0, mid, 0], Math.hypot(half + 0.03, tallest, deep + 0.03), (x, y, z) => {
      const far = boxDistance(x, y - mid, z, half + 0.03, tallest, deep + 0.03, 0);
      return far > 0.03 ? far : d(x, y, z);
    });
  };

  // Short threads or grain running along `v`, planks across it.
  const covering = (u, v) => {
    if (cloth) {
      const thread = noise(u * 60 + 7, v * 17);
      const sheen = noise(u * 9 + 3, v * 5 + 1);
      return thread + sheen * 0.7 > 1.02 ? panel[2] : thread + sheen * 0.5 < 0.55 ? panel[1] : panel[0];
    }
    const plank = (v + 9) / 0.062;
    if (plank % 1 < 0.14) return seam;
    const grain = noise(u * 11 + Math.floor(plank) * 5, v * 75);
    return grain > 0.63 ? panel[2] : grain < 0.36 ? panel[1] : panel[0];
  };
  // Cloth is stuffed: it swells between the bars, and wrinkles.
  const swell = (across, along) =>
    cloth ? 0.02 * Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp(across)) * Math.sin(Math.PI * clamp(along)))) + 0.003 * Math.sin(across * 21 + 2 * Math.sin(along * 5)) : 0;

  /* ---- the box ---- */
  const hollow = (x, y, z) => boxDistance(x, y - tall / 2 - 0.07, z, half - 0.045, tall / 2 + 0.035, deep - 0.045, 0.01);
  const sides = bulk(0, tall, (x, y, z) => {
    const ax = Math.abs(x);
    const puff = z > ax * 0.8 ? swell((ax - 0.04) / (half - 0.07), y / tall) : swell((z + deep) / (2 * deep), y / tall);
    return Math.max(boxDistance(x, y - tall / 2 + 0.012, z, half - SINK, tall / 2 - 0.014, deep - SINK, 0.008) - puff, -hollow(x, y, z)) * 0.85;
  });
  const sidePaint = (x, y, z) => (hollow(x, y, z) < 0.006 ? inner : Math.abs(x) > half - SINK - 0.004 && Math.abs(z) < deep - SINK - 0.002 ? covering(z, y) : covering(x, y));
  const bars = bulk(0, tall, (x, y, z) => {
    const [ax, az] = [Math.abs(x), Math.abs(z)];
    const rail = (at, h) => Math.min(boxDistance(x, y - at, az - deep + 0.006, half, h, 0.027, 0.013), boxDistance(ax - half + 0.006, y - at, z, 0.027, h, deep, 0.013));
    const d = Math.min(
      boxDistance(ax - half + 0.012, y - tall / 2, az - deep + 0.012, BAR + 0.004, tall / 2 - 0.004, BAR + 0.004, 0.015),
      boxDistance(ax - half + 0.012, y - 0.036, az - deep + 0.012, BAR + 0.018, 0.04, BAR + 0.018, 0.018),
      boxDistance(x, y - tall / 2, az - deep + 0.004, BAR + 0.006, tall / 2 - 0.004, 0.026, 0.012),
      rail(0.036, 0.028),
      rail(tall - 0.031, 0.027)
    );
    return Math.max(d, -hollow(x, y, z)) * 0.9;
  });
  // Where the light catches the metal: a stripe down each post, and on feet and rails.
  const barPaint = (x, y, z) => {
    if (hollow(x, y, z) < 0.006) return inner;
    if (strap(x) && y < tall - 0.06 && y > 0.066) return inlay;
    if (z > deep + 0.01) {
      const post = Math.abs(Math.abs(x) - half + 0.002) < 0.009 && y > 0.09 && y < tall - 0.075;
      const rail = Math.abs(y - tall + 0.022) < 0.007 && ((x + 9) / 0.27) % 1 < 0.55;
      const foot = Math.abs(y - 0.056) < 0.008 && Math.abs(Math.abs(x) - half + 0.012) < 0.024;
      if (post || rail || foot) return shine;
    }
    return metal;
  };

  /* ---- the lid: half a barrel, hinged at the back ---- */
  const barrel = (y, z, k) => {
    const [a, b] = [deep + k, lid + k];
    return (Math.sqrt((z / a) ** 2 + ((y - tall) / b) ** 2) - 1) * Math.min(a, b);
  };
  const cover = bulk(tall, tall + lid + 0.02, (x, y, z) => {
    const ax = Math.abs(x);
    const round = Math.atan2(y - tall, z) / Math.PI;
    const skin = Math.max(barrel(y, z, -SINK - 0.002) - swell((ax - 0.04) / (half - 0.07), round), -barrel(y, z, -0.05), ax - half + 0.02);
    const end = Math.max(barrel(y, z, -SINK - 0.01), ax - half + SINK - (cloth ? 0.016 * Math.max(0, -barrel(y, z, -0.04) * 9) : 0), half - 0.05 - ax);
    return Math.max(Math.min(skin, end), tall + 0.032 - y) * 0.8;
  });
  const coverPaint = (x, y, z) => {
    const ax = Math.abs(x);
    if (barrel(y, z, -0.05) < 0.007 && ax < half - 0.045) return inner;
    if (ax > half - SINK - 0.006) return covering(z, y);
    return covering(x, Math.atan2(z, y - tall) * 0.2);
  };
  const hoops = bulk(tall, tall + lid + 0.02, (x, y, z) => {
    const ax = Math.abs(x);
    const hoop = (at, w) => {
      const [a, b] = [Math.max(barrel(y, z, 0.022), -barrel(y, z, -0.034)) + 0.012, Math.abs(ax - at) - w + 0.012];
      return Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2) + Math.min(Math.max(a, b), 0) - 0.012;
    };
    const rail = Math.min(boxDistance(x, y - tall - 0.034, Math.abs(z) - deep + 0.006, half, 0.028, 0.027, 0.013), boxDistance(ax - half + 0.006, y - tall - 0.034, z, 0.027, 0.028, deep, 0.013));
    const corner = boxDistance(ax - half + 0.012, y - tall - 0.036, Math.abs(z) - deep + 0.012, BAR + 0.008, 0.032, BAR + 0.008, 0.016);
    return Math.max(Math.min(hoop(half - 0.012, BAR + 0.004), hoop(0, BAR + 0.006), rail, corner), tall + 0.006 - y) * 0.8;
  });
  const hoopPaint = (x, y, z) => {
    if (y < tall + 0.066) return z > deep + 0.01 && Math.abs(y - tall - 0.046) < 0.006 && ((x + 9.1) / 0.27) % 1 < 0.4 ? shine : metal;
    if (strap(x)) return barrel(y, z, -0.034) < 0.004 ? inner : inlay;
    const round = Math.atan2(z / deep, (y - tall) / lid);
    if (barrel(y, z, 0.022) < -0.012) return metal;
    return (round > 0.42 && round < 0.78) || (round > 0.9 && round < 0.98) ? shine : metal;
  };
  const plateAt = [0, tall + 0.002, deep + 0.044];
  const plate = solid(plateAt, 0.12, (x, y, z) => boxDistance(x, y - plateAt[1], z - plateAt[2], 0.056, 0.072, 0.02, 0.016));
  const platePaint = (x, y) => {
    const v = y - plateAt[1];
    if (Math.hypot(x, v - 0.004) < 0.017 || (Math.abs(x) < 0.0085 && v < 0.004 && v > -0.04)) return "#1b1220";
    return v > 0.05 || (x < -0.04 && v > -0.03) ? shine : lock;
  };
  const swing = (shape, paint) => {
    const turned = hinged(shape, [0, tall, -deep], -open * 1.75);
    return { parts: [[turned.shape, (x, y, z) => paint(...turned.inside(x, y, z))]] };
  };
  return [
    { parts: [[sides, sidePaint]] },
    { parts: [[bars, barPaint]] },
    swing(cover, coverPaint),
    swing(hoops, hoopPaint),
    swing(plate, platePaint),
  ];
};
/* A cardboard box with four flaps, and holds in it. */
const HOLD_BOX = { half: 0.27, deep: 0.21, tall: 0.27 };
const holdBoxShape = (open, inner) => {
  const { half, deep, tall } = HOLD_BOX;
  const [card, cardB, edge, tape] = ["#c98f55", "#bd824a", "#e6b57c", "#eadfc4"];
  const paper = (x, y, z) => {
    if (z > deep - 0.004) {
      // a jug and an up arrow, printed on the front
      const [u, v] = [x - 0.12, y - 0.12];
      if (Math.hypot(u, v) < 0.05 && Math.hypot(u, v) > 0.02 && !(v > 0.012 && Math.abs(u) < 0.03)) return "#7a4a2c";
      if (Math.abs(x + 0.15) < 0.01 && Math.abs(y - 0.105) < 0.045) return "#7a4a2c";
      if (y > 0.13 && y < 0.17 && Math.abs(x + 0.15) < (0.17 - y) * 0.8) return "#7a4a2c";
    }
    return noise(x * 8 + z * 7, y * 3) > 0.52 ? card : cardB;
  };
  const base = roundBox([0, tall / 2, 0], [half, tall / 2, deep], 0.006);
  const hollow = roundBox([0, tall / 2 + 0.06, 0], [half - 0.014, tall / 2 + 0.03, deep - 0.014], 0.004);
  const box = solid(base.c, base.r, (x, y, z) => Math.max(base.d(x, y, z), -hollow.d(x, y, z)));
  const groups = [{ parts: [[box, (x, y, z) => (hollow.d(x, y, z) < 0.004 ? inner : y > tall - 0.008 ? edge : paper(x, y, z))]] }];
  const flap = (s, along) => {
    const [w, d] = along === "x" ? [half, deep / 2] : [half / 2, deep];
    const c = along === "x" ? [0, tall + 0.004, s * (deep - d)] : [s * (half - w), tall + 0.004, 0];
    const lift = open * (along === "x" ? 2.5 : 2.25);
    const hinge = along === "x" ? [0, tall, s * deep] : [s * half, tall, 0];
    const { shape, inside } = hinged(roundBox(c, [w, 0.006, d], 0.003), hinge, s * lift, along);
    const paint = (px, py, pz) => {
      const [x, y, z] = inside(px, py, pz);
      if (open < 0.05 && Math.abs(z) < 0.028) return tape;
      return y < tall + 0.001 ? edge : paper(x, 0.2 + z, 0);
    };
    groups.push({ parts: [[shape, paint]] });
  };
  if (open >= 0.05) for (const s of [-1, 1]) flap(s, "z");
  for (const s of [-1, 1]) flap(s, "x");
  if (open > 0.3)
    [
      [-0.14, 0.03, "#e5343a", 0.075], [0.02, 0.07, "#3a8fe0", 0.08], [0.16, 0.02, "#5fae52", 0.07], [-0.06, -0.09, "#ffc53d", 0.075],
      [0.1, -0.1, "#ff7a2a", 0.075], [-0.18, -0.1, "#8a5cd6", 0.06], [0.2, -0.12, "#e5343a", 0.05], [-0.03, 0.14, "#2fb5a8", 0.06],
    ].forEach(([x, z, color, r], i) => {
      const y = tall + 0.02 * (i % 3);
      groups.push({ parts: [[egg([x, y, z], [r, r * 0.62, r * 0.8], i), (px, py, pz) => (Math.hypot(px - x, pz - z - 0.01) < 0.012 ? "#1b1730" : color)]] });
    });
  return groups;
};

const CHEST_LOOK = { turn: -0.62, nod: -0.42, light: [-0.5, 0.75, 0.62], vivid: true, ledge: 0.012 };
const BOX_LOOK = { turn: -0.55, nod: -0.42, light: [-0.5, 0.75, 0.62] };
/* A chest drawn at `scale` pixels per metre, its foot at the bottom middle.
   `glow` colors the inside. */
const drawChestModel = (key, { w, h, scale, open = 0, glow = "#2a1a2e" }) => {
  const groups = key === "holdbox" ? holdBoxShape(open, glow) : chestShape(CHEST_STYLES[key], open, glow);
  return drawFigure(groups, { w, h, scale, origin: [w / 2, h - Math.round(0.16 * scale)], ...(key === "holdbox" ? BOX_LOOK : CHEST_LOOK) });
};
/* The picture used all over the app, cropped to the chest. */
const chestPictures = {};
const chestPicture = (key) => {
  if (!chestPictures[key]) {
    const { w, h, pixels } = drawChestModel(key, { w: 72, h: 64, scale: 82, open: key === "holdbox" ? 1 : 0 });
    const data = new Uint8ClampedArray(w * h * 4);
    pixels.forEach((c, o) => c && data.set([...c.map((v) => v * 255), 255], o * 4));
    chestPictures[key] = renderToUrl(trimRender({ left: 0, top: 0, w, h, data }));
  }
  return chestPictures[key];
};

/* ------------------------------- ROOMS ------------------------------ */
/* What rooms share: a window onto the mountains, given as
   { x0, x1, y0, y1, z }, where z is the wall it's in. */
const windowFrame = ({ box }, { x0, x1, y0, y1, z = 0 }) => {
  const [across, up] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const bar = (a, b, c, d) => box(a, b, c, d, z - 0.02, z + 0.05, "wood");
  bar(x0 - 0.05, x1 + 0.05, y0 - 0.06, y0);
  bar(x0 - 0.05, x1 + 0.05, y1, y1 + 0.05);
  bar(x0 - 0.05, x0, y0, y1);
  bar(x1, x1 + 0.05, y0, y1);
  bar(across - 0.015, across + 0.015, y0, y1);
  bar(x0, x1, up - 0.01, up + 0.02);
  box(x0 - 0.09, x1 + 0.09, y0 - 0.1, y0 - 0.06, z, z + 0.16, "wood");
};
// hour, sky at the top and bottom of the window, light in the room
const ROOM_DAY = [
  [0, "#0b1236", "#2b2f6b", [0.36, 0.33, 0.5]],
  [5.5, "#2a2f6b", "#c96f7c", [0.38, 0.35, 0.5]],
  [7, "#6fa2da", "#ffd59a", [0.52, 0.48, 0.54]],
  [12, "#5fb0ea", "#cdeaf5", [0.6, 0.57, 0.6]],
  [16.5, "#6ba6df", "#ffdf9e", [0.56, 0.52, 0.56]],
  [18.2, "#5a4a9a", "#ff8a5c", [0.45, 0.4, 0.52]],
  [19.5, "#141a4a", "#4a3f86", [0.37, 0.34, 0.5]],
  [24, "#0b1236", "#2b2f6b", [0.36, 0.33, 0.5]],
].map(([h, top, low, amb]) => [h, hexColor(top), hexColor(low), amb]);
const roomTime = (h) => {
  const [top, low, amb] = atHour(ROOM_DAY, h);
  return { ...daylight(h), col: [0, 0, 0], top, low, amb };
};
const FAR_HILL = hexColor("#3b3a7a");
const NEAR_HILL = hexColor("#1d2450");
const drawWindowView = (f, project, window, T, t) => {
  const [x0, y0] = project([window.x0, window.y1, window.z || 0]);
  const [x1, y1] = project([window.x1, window.y0, window.z || 0]);
  for (let y = Math.floor(y0); y <= y1; y++) {
    for (let x = Math.floor(x0); x <= x1; x++) {
      if (!f.isSky(y * f.W + x)) continue;
      const v = (y - y0) / (y1 - y0);
      const peaks = 0.62 - 0.3 * noise(x * 0.13 + 3, 1) - 0.12 * noise(x * 0.4, 2);
      const hills = 0.86 - 0.25 * noise(x * 0.09 + 8, 5);
      let c = mix3(T.top, T.low, Math.round(v * 7) / 7);
      if (v > hills) c = mix3(T.low, NEAR_HILL, 0.85);
      else if (v > peaks + 0.07) c = mix3(T.low, FAR_HILL, 0.62);
      else if (v > peaks) c = mix3(mix3(T.low, FAR_HILL, 0.62), [1, 1, 1], 0.35); // snow
      else if (T.night > 0.3 && hash(x, y) > 0.965)
        c = mix3(c, [1, 0.95, 0.85], T.night * (0.7 + 0.3 * Math.sin(t * 2 + x * 7 + y)));
      else if (T.day && noise((x + t * 0.4) * 0.12, y * 0.3) > 0.66) c = mix3(c, [1, 1, 1], 0.45);
      f.pixel(x, y, c);
    }
  }
};

/* World to pixels, for a view. */
const viewPixel = ({ width, camera }, [x, y, z]) => {
  const k = camera.f / (camera.z - z);
  return [width / 2 + x * k, camera.horizon - (y - camera.y) * k];
};

/* ---------------------------- LIVING SHOP --------------------------- */
/* Billy's shop: the featured set hangs on the pegboard, the day's holds sit
   in the counter, and Billy stands in between. Runs on the same engine as the
   walls, with the pegboard as its board. */
const SHOP_VIEW = {
  width: 240,
  height: 356,
  camera: { y: 1.5, z: 6.4, f: 500, horizon: 198 },
  board: { w: 1.72, len: 1.62, y: 1.18, lean: 0 },
  holdCells: 52, // holds hang larger here than on a wall
};
const SHOP = {
  boardX: 0.5, // the middle of the pegboard
  counter: { x: 1.11, top: 1, back: 1.1, front: 1.62 }, // x: half its width
  shelves: [0.585, 0.17], // where the goods stand, top shelf first
  tags: [0.515, 0.083], // the price tags below them
  perShelf: 5,
  billy: [-0.7, 0.62], // x, z
};
const shopPixel = (p) => viewPixel(SHOP_VIEW, p);
/* Where the nth hold stands in the counter, and how much room it has. */
const shopSlot = (n) => {
  const { counter, shelves, tags, perShelf } = SHOP;
  const row = Math.floor(n / perShelf);
  const wide = (counter.x * 2 - 0.12) / perShelf;
  const x = -counter.x + 0.06 + wide * ((n % perShelf) + 0.5);
  return {
    foot: shopPixel([x, shelves[row], 1.42]).map(Math.round),
    tag: shopPixel([x, tags[row], counter.front]).map(Math.round),
    room: [30, 25],
  };
};

/* "BILLY'S", as lit tubes. */
const NEON_SIGN = [
  "######...######..##......##......##..##...##.....#####..",
  "##...##....##....##......##......##..##...##....##...##.",
  "##...##....##....##......##......##..##...##....##......",
  "######.....##....##......##.......####...........#####..",
  "##...##....##....##......##........##................##.",
  "##...##....##....##......##........##...........##...##.",
  "######...######..######..######....##............#####..",
];
/* 3x5 characters for price tags, notes and the names on gear. */
const TINY = {
  0: "111101101101111",
  1: "010110010010111",
  2: "111001111100111",
  3: "111001111001111",
  4: "101101111001001",
  5: "111100111001111",
  6: "111100111101111",
  7: "111001001001001",
  8: "111101111101111",
  9: "111101111001111",
  S: "111100111001111",
  O: "111101101101111",
  L: "100100100100111",
  D: "110101101101110",
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  K: "101101110101101",
  M: "101111111101101",
  Q: "010101101110011",
  N: "110101101101101",
  P: "110101110100100",
  R: "110101110101101",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  "!": "010010010000010",
  "?": "110001010000010",
  " ": "000000000000000",
};
const tinyText = (text, put) =>
  [...text].forEach((ch, n) =>
    [...TINY[ch]].forEach((bit, i) => bit === "1" && put(n * 4 + (i % 3), Math.floor(i / 3)))
  );

const createShop = () =>
  createScene(SHOP_VIEW, (kit) => {
    const { W, H, CAM, BOARD, part, quad, box, beam, project } = kit;
    const P = hexColors({
      plank: "#6a4260",
      plankB: "#5f3a58",
      gap: "#3c2440",
      wood: "#b5764a",
      woodB: "#a4683f",
      woodD: "#7c4a34",
      top: "#d79a5c",
      topB: "#c98b50",
      peg: "#e2c79a",
      hole: "#b39468",
      floor: "#5b4a6a",
      floorB: "#524262",
      inside: "#4a3560",
      black: "#1b1730",
      rope: "#ff8a3c",
      ropeB: "#ffd05a",
      cream: "#f2e6cf",
      teal: "#2fb5a8",
      pink: "#ff4d8d",
      gold: "#ffcf4d",
      plant: "#5fae52",
      plantB: "#3f8a4c",
      pot: "#d4663c",
      shade: "#2fa39a",
      purple: "#6a45b8",
      red: "#e5484d",
    });
    const PLAIN = "woodD black rope ropeB cream teal pink gold plant plantB pot shade purple inside".split(" ");
    const materials = {
      wall: (x) => {
        const plank = (x + 9) / 0.2;
        if (plank % 1 < 0.07) return P.gap;
        return hash(Math.floor(plank)) > 0.5 ? P.plank : P.plankB;
      },
      wood: (x, y, z) => (noise(x * 2 + z * 3, y * 14) > 0.55 ? P.woodB : P.wood),
      top: (x, y, z) => (noise(x * 2.5, z * 22) > 0.55 ? P.topB : P.top),
      peg: (x, y) => (((x + 9) / 0.1) % 1 < 0.24 && ((y + 9) / 0.1) % 1 < 0.24 ? P.hole : P.peg),
      floor: (x, y, z) => ((Math.floor(x / 0.4) + Math.floor(z / 0.4)) % 2 ? P.floor : P.floorB),
      ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
    };

    const { boardX, counter, perShelf } = SHOP;
    const WINDOW = { x0: -1.24, x1: -0.6, y0: 1.86, y1: 2.5 };
    const LAMP = { x: -0.72, y: 2.72, z: 1 };
    const SIGN = [boardX, 2.95, 0.12];
    const MUG = [-0.02, counter.top, 1.38];

    const build = () => {
      part();
      quad([-3, 0, 3], [3, 0, 3], [3, 0, 0], [-3, 0, 0], "floor");
      // back wall, around the window
      const { x0, x1, y0, y1 } = WINDOW;
      const wall = (a, b, c, d) => quad([a, c, 0], [b, c, 0], [b, d, 0], [a, d, 0], "wall");
      part();
      wall(-3, x0, 0, 4);
      wall(x1, 3, 0, 4);
      wall(x0, x1, 0, y0);
      wall(x0, x1, y1, 4);
      windowFrame(kit, WINDOW);
      // a plant on the sill
      const pot = [-1.13, 1.8, 0.09];
      beam(pot, [pot[0], 1.92, 0.09], 0.05, "pot", 0.065);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const tip = [pot[0] + Math.cos(a) * 0.1, 1.99 + 0.045 * (i % 3), 0.1 + Math.sin(a) * 0.05];
        beam([pot[0], 1.92, 0.09], tip, 0.018, i % 2 ? "plant" : "plantB", 0.008);
      }
      // the pegboard and its frame
      const [left, right] = [boardX - BOARD.w / 2, boardX + BOARD.w / 2];
      const [low, high] = [BOARD.y, BOARD.y + BOARD.len];
      part();
      const above = high + 0.03; // tucked behind the frame
      quad([left, low, 0.05], [right, low, 0.05], [right, above, 0.05], [left, above, 0.05], "peg", { board: true });
      box(left - 0.06, right + 0.06, low - 0.06, low, 0, 0.1, "wood");
      box(left - 0.06, right + 0.06, high, high + 0.06, 0, 0.1, "wood");
      box(left - 0.06, left, low, high, 0, 0.1, "wood");
      box(right, right + 0.06, low, high, 0, 0.1, "wood");
      // roof beams
      box(-3, 3, 3.1, 3.24, 0, 0.3, "woodD");
      // ropes on pegs
      const coil = (x, y, main, fleck) => {
        const at = (n, ring) => {
          const a = (n / 14) * 2 * Math.PI;
          const r = 0.1 + ring * 0.017;
          return [x + Math.cos(a) * r * 0.72, y - 0.16 + Math.sin(a) * r * 1.6, 0.07 + ring * 0.022];
        };
        for (let ring = 0; ring < 3; ring++)
          for (let n = 0; n < 14; n++) beam(at(n, ring), at(n + 1, ring), 0.014, (n + ring) % 4 ? main : fleck);
        beam([x - 0.07, y - 0.05, 0.13], [x + 0.07, y - 0.05, 0.13], 0.025, fleck);
      };
      coil(-1.22, 1.62, "rope", "ropeB");
      coil(-0.98, 1.62, "teal", "cream");
      // the counter, with shelves you can see into
      const { x, top, back, front } = counter;
      box(-x - 0.06, x + 0.06, top - 0.07, top, back - 0.04, front + 0.05, "top");
      box(-x - 0.04, x + 0.04, top - 0.11, top - 0.07, back, front + 0.03, "woodD");
      part();
      const rear = back + 0.12;
      quad([-x, 0, rear], [x, 0, rear], [x, top - 0.1, rear], [-x, top - 0.1, rear], "inside");
      box(-x, x, 0.03, 0.135, back, front, "wood");
      box(-x, x, 0.48, 0.55, back, front, "wood");
      for (const side of [-x, x - 0.04]) box(side, side + 0.04, 0.1, top - 0.1, back, front, "wood");
      // the till
      box(0.7, 1.04, top, top + 0.04, 1.2, 1.5, "purple");
      box(0.73, 1.01, top + 0.04, top + 0.15, 1.22, 1.42, "pink");
      for (let i = 0; i < 8; i++) {
        const [kx, ky] = [0.765 + (i % 4) * 0.06, top + 0.06 + (i >> 2) * 0.045];
        box(kx, kx + 0.035, ky, ky + 0.025, 1.42, 1.435, i % 4 === 3 ? "gold" : "cream");
      }
      box(0.78, 0.96, top + 0.15, top + 0.26, 1.24, 1.3, "purple");
      box(0.8, 0.94, top + 0.175, top + 0.235, 1.3, 1.305, "teal", { glow: "till" });
      // a bucket of chalk with a brush in it, and Billy's mug
      beam([0.44, top, 1.35], [0.44, top + 0.17, 1.35], 0.075, "teal", 0.088);
      box(0.36, 0.52, top + 0.165, top + 0.185, 1.27, 1.43, "cream");
      beam([0.46, top + 0.17, 1.35], [0.53, top + 0.33, 1.33], 0.012, "woodD");
      box(MUG[0] - 0.05, MUG[0] + 0.05, top, top + 0.12, 1.33, 1.43, "cream");
      box(MUG[0] - 0.052, MUG[0] + 0.052, top + 0.04, top + 0.075, 1.33, 1.435, "pink");
      box(MUG[0] + 0.05, MUG[0] + 0.085, top + 0.03, top + 0.09, 1.37, 1.39, "cream");
      // the lamp over Billy
      beam([LAMP.x, 2.86, LAMP.z], [LAMP.x, LAMP.y, LAMP.z], 0.04, "shade", 0.13);
      beam([LAMP.x, 4.2, LAMP.z], [LAMP.x, 2.86, LAMP.z], 0.008, "black");
    };

    const lamps = [
      { p: [0.5, 2.7, 1.35], aim: [0.5, 1.75, 0], power: 1.02, inner: 0.8, outer: 1.35, falloff: 0.1 },
      { p: [LAMP.x, 2.7, 1], aim: [-0.62, 1, 1], power: 1.6, inner: 0.6, outer: 1.2, falloff: 0.12 },
    ];
    const NEON = [1, 0.24, 0.52];
    const extraLight = (p, n, T, out) => {
      // pink from the sign
      const [dx, dy, dz] = sub(SIGN, p);
      const g = 0.13 / (0.1 + dx * dx * 0.35 + dy * dy + dz * dz);
      for (let i = 0; i < 3; i++) out[i] += NEON[i] * g;
      // a light strip above each shelf
      const { x, top, back, front } = counter;
      if (p[1] < top - 0.08 && p[2] > back && p[2] < front - 0.01 && Math.abs(p[0]) < x - 0.03) {
        const k = 0.95 - 1.3 * ((p[1] > 0.52 ? 0.9 : 0.49) - p[1]);
        for (let i = 0; i < 3; i++) out[i] += k * [1, 0.8, 0.6][i];
      }
      // and a little from our side, so fronts aren't black
      if (p[2] > 1) for (let i = 0; i < 3; i++) out[i] += 0.34 * Math.max(0, n[2]);
    };

    /* ---- movement ---- */
    const drawSign = (f, t, wind) => {
      // It buzzes and dips for a moment now and then.
      const a = t % 23;
      const on = wind && a < 0.9 && Math.sin(a * 40) > 0.2 ? 0.35 : 1;
      const [cx, cy] = project(SIGN);
      const [left, top] = [Math.round(cx) - NEON_SIGN[0].length, Math.round(cy) - NEON_SIGN.length];
      const lit = (x, y) => NEON_SIGN[y >> 1]?.[x >> 1] === "#";
      f.halo(SIGN, 58, NEON, 0.14 * on);
      for (let y = -1; y <= NEON_SIGN.length * 2; y++) {
        for (let x = -1; x <= NEON_SIGN[0].length * 2; x++) {
          if (lit(x, y)) f.pixel(left + x, top + y, mix3(NEON, [1, 0.86, 0.92], on));
          else if (lit(x - 1, y) || lit(x + 1, y) || lit(x, y - 1) || lit(x, y + 1))
            f.pixel(left + x, top + y, NEON, 0.75 * on);
        }
      }
    };
    /* Corner marks around what's picked. */
    const drawCorners = (f, x0, y0, x1, y1, long) => {
      for (const [x, y, dx, dy] of [
        [x0, y0, 1, 1],
        [x1, y0, -1, 1],
        [x0, y1, 1, -1],
        [x1, y1, -1, -1],
      ])
        for (let k = 0; k < long; k++) {
          f.pixel(x + dx * k, y, P.gold);
          f.pixel(x, y + dy * k, P.gold);
        }
    };
    const drawTag = (f, [cx, cy], text, edge, paper = P.cream) => {
      const w = text.length * 4 + 3;
      const [left, top] = [cx - (w >> 1), cy - 3];
      for (let y = 0; y < 7; y++)
        for (let x = 0; x < w; x++) f.pixel(left + x, top + y, x === 0 || x === w - 1 ? edge : paper);
      tinyText(text, (x, y) => f.pixel(left + 2 + x, top + 1 + y, P.black));
    };
    const drawGoods = (f, { goods, picked }, t) => {
      goods.forEach(({ id, render, price, color, sold }, n) => {
        const { foot, tag } = shopSlot(n);
        if (sold) drawTag(f, tag, "SOLD", P.red, P.red);
        else drawTag(f, tag, String(price), color);
        if (sold || !render) return;
        const { w, h, data } = render;
        const [left, top] = [foot[0] - (w >> 1), foot[1] - h];
        for (let x = 2; x < w - 2; x++) f.pixel(left + x, foot[1], P.woodD);
        for (let o = 0; o < w * h; o++) {
          const i = o * 4;
          if (data[i + 3]) f.pixel(left + (o % w), top + Math.floor(o / w), [data[i], data[i + 1], data[i + 2]].map((v) => v / 255));
        }
        if (picked === id) drawCorners(f, left - 3, top - 3, left + w + 2, foot[1] + 1, 5 - (t % 1 < 0.5 ? 0 : 1));
      });
    };
    /* What hangs on the board once the set is gone. */
    const drawNote = (f) => {
      const [cx, cy] = project([boardX, BOARD.y + BOARD.len * 0.55, 0.05]).map(Math.round);
      for (let y = -11; y <= 11; y++)
        for (let x = -26; x <= 26; x++)
          f.pixel(cx + x, cy + y, Math.abs(y) === 11 || Math.abs(x) === 26 ? mix3(P.cream, P.woodD, 0.4) : P.cream);
      f.pixel(cx, cy - 9, P.red);
      tinyText("SOLD", (x, y) => {
        for (let i = 0; i < 9; i++) f.pixel(cx - 22 + x * 3 + (i % 3), cy - 6 + y * 3 + Math.floor(i / 3), P.red);
      });
    };

    const scale = CAM.f / (CAM.z - SHOP.billy[1]);
    const billy = createBilly({ w: 104, h: 104, scale: scale * 1.075, waist: 0.52, light: [0.35, 0.85, 0.6] });
    const [billyX] = project([SHOP.billy[0], 0, SHOP.billy[1]]);
    const [, counterY] = project([0, counter.top, counter.back - 0.04]);
    const behindCounter = (x, y) => [
      (x + 0.5 - W / 2) / scale,
      CAM.y - (y + 0.5 - CAM.horizon) / scale,
      SHOP.billy[1],
    ];
    const drawBilly = (f, { mood, look, since, talking }, t, wind) => {
      // On his own he blinks, breathes, and glances about.
      const glance = t % 19;
      const idle = wind && glance > 15 ? (glance > 17 ? "side" : "board") : "ahead";
      const pose = mood === "cheer" && since < 1.8 ? "cheer" : mood === "present" ? "present" : "lean";
      const left = Math.round(billyX - billy.w / 2);
      const floor = Math.ceil(counterY);
      const hop = pose === "cheer" && wind ? Math.round(2 * Math.abs(Math.sin(since * 9))) : 0;
      billy.draw(
        {
          pose,
          look: look && since < 5 ? look : idle,
          lift: wind && Math.sin(t * 1.9) > 0.2 ? 1 : 0,
          blink: wind > 0 && (t % 4.3 < 0.15 || (t + 2) % 11.7 < 0.15),
          talk: talking && wind > 0 && Math.floor(t * 7) % 2 === 0,
        },
        // The counter and what's on it hide the rest of him.
        (x, y, c) => f.point(behindCounter(left + x, floor + 9 - billy.h + y - hop), c)
      );
      billy.warmUp();
    };
    const drawSteam = (f, t) => {
      for (let i = 0; i < 5; i++) {
        const a = (t * 0.35 + i / 5) % 1;
        const p = [MUG[0] + 0.018 * Math.sin(a * 9 + i), counter.top + 0.14 + a * 0.2, MUG[2]];
        f.point(p, [1, 0.95, 0.9], 0.45 * (1 - a));
      }
    };

    const animate = (f, T, t, wind, show) => {
      drawWindowView(f, project, WINDOW, T, t);
      drawSign(f, t, wind);
      f.halo([LAMP.x, 2.68, LAMP.z], 26, [1, 0.85, 0.5], 0.3);
      for (let i = -3; i <= 3; i++) f.point([LAMP.x + i * 0.012, 2.705, 1.14], [1, 0.95, 0.75]);
      if (!show) return;
      if (show.setSold) drawNote(f);
      drawBilly(f, show, t, wind);
      if (wind) drawSteam(f, t);
      drawGoods(f, show, t);
      if (show.picked === "set") {
        const [x0, y0] = project([boardX - BOARD.w / 2, BOARD.y + BOARD.len, 0.1]).map(Math.round);
        const [x1, y1] = project([boardX + BOARD.w / 2, BOARD.y, 0.1]).map(Math.round);
        drawCorners(f, x0 + 2, y0 + 2, x1 - 3, y1 - 3, 9 - (t % 1 < 0.5 ? 0 : 1));
      }
    };

    return {
      ...{ materials, build, animate, lamps, extraLight },
      timeOfDay: roomTime,
      glow: () => [0.45, 1, 0.85, 0.9],
      skyFill: 0.18,
      bounce: 0,
      shades: 60,
      lampSkips: ["shade", "black", "woodD"],
    };
  });
const SHOP_DEF = {
  key: "shop",
  floor: "#4a3560",
  create: createShop,
  grid: [SHOP_VIEW.width, SHOP_VIEW.height],
};

/* ------------------------------- STAGE ------------------------------ */
/* What any scene with the user's climber in it can draw. */
const SHADE = hexColor("#1b1730");
const drawPicture = (f, { w, h, data }, x0, y0) => {
  for (let o = 0; o < w * h; o++) {
    const i = o * 4;
    if (data[i + 3] > 127) f.pixel(x0 + (o % w), y0 + Math.floor(o / w), [data[i], data[i + 1], data[i + 2]].map((v) => v / 255));
  }
};

/* A row of cups, one per title, standing at a pixel. */
const TROPHY = ["h#####h", "h#####h", "h#####h", ".#####.", "..###..", "...#...", "...#...", "..###..", ".bbbbb.", ".bbbbb."];
const CUP_BASE = hexColor("#7c4a34");
const CUPS_SHOWN = 7;
const drawCups = (f, cups, at) => {
  const [x0, y0] = at.map(Math.round);
  cups.slice(0, CUPS_SHOWN).forEach((color, n) =>
    TROPHY.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch === ".") return;
        const c = ch === "b" ? CUP_BASE : mix3(color, i < 3 ? [1, 1, 1] : [0.1, 0.05, 0.2], ch === "h" ? 0.2 : i < 3 ? 0.4 : i > 4 ? 0.3 : 0);
        f.pixel(x0 + n * 8 + i, y0 - TROPHY.length + j, c);
      })
    )
  );
};

/* Unopened chests: a picture that hops now and then, and how many wait. */
const drawChest = (f, { picture, count, color }, at, t, wind) => {
  const [cx, floor] = f.project(at).map(Math.round);
  const { w, h } = picture;
  const beat = wind ? 0.5 + 0.5 * Math.sin(t * 2.4) : 0.5;
  f.halo([at[0], at[1] + 0.16, at[2]], 30, color, 0.16 + 0.12 * beat);
  for (let x = -w / 2; x < w / 2; x++) f.pixel(Math.round(cx + x), floor, SHADE, 0.5);
  const hop = wind && t % 5 < 0.5 ? Math.round(3 * Math.sin((t % 5) * 2 * Math.PI)) : 0;
  drawPicture(f, picture, cx - (w >> 1), floor - h - Math.max(0, hop));
  const text = String(Math.min(99, count));
  const [bx, by] = [cx + (w >> 1) - 9, floor - h - 4];
  for (let y = 0; y < 9; y++) for (let x = 0; x < text.length * 4 + 3; x++) f.pixel(bx + x, by + y, color);
  tinyText(text, (x, y) => f.pixel(bx + 2 + x, by + 2 + y, SHADE));
};

// What the climber does for a moment when something happens.
const CLIMBER_MOODS = {
  wave: { pose: "wave", look: "front", joy: true, seconds: 1.8 },
  flex: { pose: "flex", look: "front", joy: true, seconds: 1.8 },
  cheer: { pose: "cheer", look: "front", joy: true, hop: true, chalk: true, seconds: 1.6 },
  admire: { look: "down", seconds: 1.6 },
};
/* The climber standing at pixel `at`, `scale` pixels per metre. Returns what
   draws them: `tint` is the light on them, white if left out. They can hang
   by their hands, or stand `shift` pixels from their place. */
const HANG_LIFT = 0.16; // metres between their feet and the floor
const stageClimber = ({ at, scale }) => {
  const [homeX, homeY] = at.map(Math.round);
  const u = scale / 95;
  const size = { w: 2 * Math.round(62 * u), h: Math.round(170 * u) };
  const climber = createClimber({ ...size, scale, feet: size.h - 8, light: [-0.45, 0.8, 0.62] });
  return (f, { look, gear, mood, since, hanging, shift = [0, 0] }, t, wind, tint) => {
    climber.dress(look, gear);
    const [standX, ground] = [homeX + shift[0], homeY];
    const standY = homeY + shift[1] - (hanging ? Math.round(HANG_LIFT * scale) : 0);
    for (let y = Math.floor(-4 * u); y <= 5 * u; y++)
      for (let x = Math.floor(-30 * u); x <= 34 * u; x++)
        if (Math.hypot((x / u - 2) / 31, y / u / 4.6) < 1) f.pixel(standX + x, ground + y, SHADE, hanging ? 0.25 : 0.38);
    const busy = mood && since < CLIMBER_MOODS[mood].seconds;
    const doing = busy ? CLIMBER_MOODS[mood] : {};
    const glance = t % 17;
    const idle = !wind || glance < 9 ? "ahead" : glance < 13 ? "front" : glance < 15 ? "right" : "ahead";
    const hop = wind && doing.hop ? Math.round(4 * u * Math.abs(Math.sin(since * 8))) : 0;
    climber.draw(
      {
        pose: hanging ? "hang" : doing.pose,
        look: doing.look || idle,
        joy: doing.joy,
        lift: wind && Math.sin(t * 1.8) > 0.2 ? 1 : 0,
        blink: wind > 0 && !doing.joy && (t % 4.1 < 0.15 || (t + 2) % 12.3 < 0.15),
      },
      (x, y, c, a) =>
        f.pixel(standX - (size.w >> 1) + x, standY - size.h + 8 + y - hop, tint ? [c[0] * tint[0], c[1] * tint[1], c[2] * tint[2]] : c, a)
    );
    // a puff of chalk
    if (doing.chalk && wind)
      for (let i = 0; i < 26; i++) {
        const a = clamp(since / doing.seconds);
        const angle = hash(i, 3) * 6.28;
        const r = (8 + 30 * hash(i, 5)) * Math.sqrt(a) * u;
        const [hx, hy] = [standX + (i % 2 ? 40 : -44) * u, standY - 138 * u];
        f.pixel(Math.round(hx + Math.cos(angle) * r), Math.round(hy + Math.sin(angle) * r + a * 9), [1, 1, 1], 0.75 * (1 - a));
      }
  };
};

/* --------------------------- CLIMBER'S DEN -------------------------- */
/* The user's own room, at the top of Profile: their climber on a crash pad,
   the training tool they've picked on the wall, a cup for each title, their
   name in neon, and a chest when there's one to open. */
const DEN_VIEW = {
  width: 240,
  height: 294,
  camera: { y: 1.3, z: 6, f: 500, horizon: 158 },
  board: { w: 1.02, len: 0.78, y: 1.13, lean: 0 },
};
const DEN = {
  climber: [0, 0.1, 0.9], // where they stand
  toolX: 0.87, // the middle of the training board
  shelf: { x0: -1.38, x1: -0.62, y: 0.86 },
  chest: [1.02, 0, 0.75],
  signY: 2.17,
};
const denPixel = (p) => viewPixel(DEN_VIEW, p);

/* Text as rows of true/false, in the app's own font. Anything it lacks
   letters for is drawn finer, so it stays readable. */
const signTexts = {};
const SIGN_FONT = "'Press Start 2P', monospace";
const textPixels = (text, widest = 212) => {
  const plain = /^[ -~]*$/.test(text);
  const ready = !document.fonts || document.fonts.check(`8px ${SIGN_FONT}`);
  const key = `${text}|${widest}|${ready}`;
  if (!signTexts[key]) {
    const size = plain ? 8 : 16;
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `${size}px ${SIGN_FONT}`;
    const w = Math.max(1, Math.min(224, Math.ceil(ctx.measureText(text).width)));
    const h = size + (plain ? 0 : 8);
    ctx.canvas.width = w;
    ctx.canvas.height = h;
    ctx.font = `${size}px ${SIGN_FONT}`;
    ctx.textBaseline = plain ? "top" : "middle";
    ctx.fillText(text, 0, plain ? 0 : h / 2);
    const { data } = ctx.getImageData(0, 0, w, h);
    const zoom = plain && w * 2 <= widest ? 2 : 1;
    signTexts[key] = { w: w * zoom, h: h * zoom, lit: (x, y) => x >= 0 && y >= 0 && x < w * zoom && y < h * zoom && data[(Math.floor(y / zoom) * w + Math.floor(x / zoom)) * 4 + 3] > 110 };
  }
  return signTexts[key];
};

const createDen = () =>
  createScene(DEN_VIEW, (kit) => {
    const { W, CAM, BOARD, part, quad, box, beam, project } = kit;
    const P = hexColors({
      brick: "#434a8c",
      brickB: "#3d4381",
      brickC: "#4b5398",
      mortar: "#2d3166",
      board: "#b98552",
      boardB: "#a97646",
      gap: "#6b4430",
      wood: "#b5764a",
      woodB: "#a4683f",
      woodD: "#7c4a34",
      panel: "#6d4668",
      hole: "#4a2c4a",
      pad: "#2fb5a8",
      padSide: "#1f7f7c",
      stripe: "#ffcf4d",
      black: "#1b1730",
      metal: "#8d93b4",
      cream: "#f2e6cf",
      gold: "#ffcf4d",
      plant: "#5fae52",
      plantB: "#3f8a4c",
      pot: "#d4663c",
      rope: "#ff8a3c",
      ropeB: "#ffe0a8",
      rug: "#7a4bc4",
      rugB: "#5f38a4",
      base: "#4a3a62",
    });
    const PLAIN = "woodD black metal cream gold plant plantB pot rope ropeB padSide stripe".split(" ");
    const materials = {
      wall: (x, y) => {
        const row = Math.floor(y / 0.095);
        const across = (x + 9) / 0.24 + (row % 2) / 2;
        if ((y / 0.095) % 1 < 0.14 || across % 1 < 0.055) return P.mortar;
        const shade = hash(Math.floor(across), row);
        return shade > 0.72 ? P.brickC : shade > 0.3 ? P.brick : P.brickB;
      },
      floor: (x, y, z) => {
        const plank = (z + 9) / 0.24;
        if (plank % 1 < 0.06) return P.gap;
        const cut = (x + 9 + hash(Math.floor(plank)) * 2) / 1.3;
        return cut % 1 < 0.012 ? P.gap : hash(Math.floor(plank), Math.floor(cut)) > 0.5 ? P.board : P.boardB;
      },
      rug: (x, y, z) => {
        const r = Math.hypot(x / 1.24, (z - 0.95) / 0.72);
        return r > 0.93 ? P.gold : Math.floor(r * 9) % 3 === 1 ? P.rugB : P.rug;
      },
      wood: (x, y, z) => (noise(x * 2 + z * 3, y * 14) > 0.55 ? P.woodB : P.wood),
      panel: (x, y) => (((x + 9) / 0.12) % 1 < 0.2 && ((y + 9) / 0.12) % 1 < 0.2 ? P.hole : P.panel),
      pad: (x) => (Math.abs(Math.abs(x) - 0.42) < 0.045 ? P.stripe : P.pad),
      skirting: () => P.base,
      ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
    };

    const WINDOW = { x0: -1.3, x1: -0.7, y0: 1.32, y1: 1.92 };
    const SIGN = [0, DEN.signY, 0.1];
    const [left, right] = [DEN.toolX - BOARD.w / 2, DEN.toolX + BOARD.w / 2];
    const [low, high] = [BOARD.y, BOARD.y + BOARD.len];
    const PAD = { x: 0.74, z0: 0.5, z1: 1.32, top: DEN.climber[1] };

    const build = () => {
      part();
      quad([-3, 0, 3], [3, 0, 3], [3, 0, 0], [-3, 0, 0], "floor");
      const { x0, x1, y0, y1 } = WINDOW;
      const wall = (a, b, c, d) => quad([a, c, 0], [b, c, 0], [b, d, 0], [a, d, 0], "wall");
      part();
      wall(-3, x0, 0, 4);
      wall(x1, 3, 0, 4);
      wall(x0, x1, 0, y0);
      wall(x0, x1, y1, 4);
      windowFrame(kit, WINDOW);
      box(-3, 3, 0, 0.11, 0, 0.03, "skirting");
      // the board the training tool is screwed to
      box(left, right, low, high, 0.02, 0.07, "panel");
      box(left - 0.03, right + 0.03, high, high + 0.05, 0, 0.12, "wood");
      box(left - 0.03, right + 0.03, low - 0.05, low, 0, 0.1, "wood");
      // the cup shelf, with a plant at its end
      const { shelf } = DEN;
      box(shelf.x0, shelf.x1, shelf.y - 0.045, shelf.y, 0, 0.2, "wood");
      for (const x of [shelf.x0 + 0.08, shelf.x1 - 0.12]) box(x, x + 0.035, shelf.y - 0.17, shelf.y - 0.045, 0, 0.12, "woodD");
      // a rope on its hook
      const coil = (x, y) => {
        const at = (n, ring) => {
          const a = (n / 14) * 2 * Math.PI;
          const r = 0.09 + ring * 0.016;
          return [x + Math.cos(a) * r * 0.75, y - 0.15 + Math.sin(a) * r * 1.6, 0.06 + ring * 0.02];
        };
        for (let ring = 0; ring < 3; ring++)
          for (let n = 0; n < 14; n++) beam(at(n, ring), at(n + 1, ring), 0.013, (n + ring) % 4 ? "rope" : "ropeB");
        beam([x - 0.06, y - 0.04, 0.12], [x + 0.06, y - 0.04, 0.12], 0.022, "ropeB");
      };
      coil(0.62, 0.98);
      // a leafy plant in the corner
      const pot = [-1.04, 0, 0.35];
      beam(pot, [pot[0], 0.24, pot[2]], 0.09, "pot", 0.12);
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4;
        const r = 0.1 + 0.05 * (i % 3);
        const mid = [pot[0] + Math.cos(a) * r * 0.6, 0.4 + 0.05 * (i % 4), pot[2] + Math.sin(a) * r * 0.4];
        const tip = [pot[0] + Math.cos(a) * r * 1.5, 0.5 + 0.045 * (i % 4), pot[2] + Math.sin(a) * r * 0.8];
        beam([pot[0], 0.22, pot[2]], mid, 0.014, "plantB", 0.022);
        beam(mid, tip, 0.03, i % 2 ? "plant" : "plantB", 0.006);
      }
      // the rug, and the crash pad on it
      part();
      const N = 28;
      for (let i = 0; i < N; i++) {
        const at = (n) => [Math.cos((n / N) * 2 * Math.PI) * 1.24, 0.006, 0.95 + Math.sin((n / N) * 2 * Math.PI) * 0.72];
        kit.tri([0, 0.006, 0.95], at(i), at(i + 1), "rug");
      }
      box(-PAD.x, PAD.x, 0.01, PAD.top - 0.015, PAD.z0, PAD.z1, "padSide");
      box(-PAD.x, PAD.x, PAD.top - 0.015, PAD.top, PAD.z0, PAD.z1, "pad");
    };

    const lamps = [
      { p: [-0.7, 3.1, 3.2], aim: [0, 0.7, 0.8], power: 1.45, inner: 0.5, outer: 1.05, falloff: 0.05 },
      { p: [DEN.toolX, 2.5, 1.2], aim: [DEN.toolX, 1.45, 0], power: 0.9, inner: 0.5, outer: 1.1, falloff: 0.1 },
    ];
    const NEON = [0.25, 0.92, 1];
    const extraLight = (p, n, T, out) => {
      const [dx, dy, dz] = sub(SIGN, p);
      const g = 0.085 / (0.1 + dx * dx * 0.22 + dy * dy + dz * dz);
      for (let i = 0; i < 3; i++) out[i] += NEON[i] * g;
      // what comes in through the window
      const [wx, wy, wz] = sub([(WINDOW.x0 + WINDOW.x1) / 2, 1.6, 0], p);
      const d = (T.day ? 0.16 : 0.05) * (Math.max(0, wz * -1) / (0.5 + wx * wx + wy * wy + wz * wz));
      for (let i = 0; i < 3; i++) out[i] += T.low[i] * d;
    };

    /* ---- movement ---- */
    const drawName = (f, name, t, wind) => {
      const text = textPixels(name);
      const a = (t + 9) % 29;
      const on = wind && a < 0.7 && Math.sin(a * 40) > 0.2 ? 0.4 : 1;
      const [cx, cy] = project(SIGN).map(Math.round);
      const [x0, y0] = [cx - (text.w >> 1), cy - (text.h >> 1)];
      f.halo(SIGN, 44 + text.w / 4, NEON, 0.1 * on);
      for (let y = -1; y <= text.h; y++)
        for (let x = -1; x <= text.w; x++) {
          if (text.lit(x, y)) f.pixel(x0 + x, y0 + y, mix3(NEON, [0.92, 1, 1], 0.7 * on));
          else if (text.lit(x - 1, y) || text.lit(x + 1, y) || text.lit(x, y - 1) || text.lit(x, y + 1))
            f.pixel(x0 + x, y0 + y, mix3(NEON, [0, 0.35, 0.75], 0.55), 0.85 * on);
        }
    };
    const drawTool = (f, tool) => {
      const [cx, cy] = project([DEN.toolX, BOARD.y + BOARD.len / 2, 0.07]).map(Math.round);
      const [x0, y0] = [cx - (tool.w >> 1), cy - (tool.h >> 1)];
      // its shadow on the wood
      for (let o = 0; o < tool.w * tool.h; o++)
        if (tool.data[o * 4 + 3] > 127) f.pixel(x0 + 2 + (o % tool.w), y0 + 2 + Math.floor(o / tool.w), P.woodD, 0.55);
      drawPicture(f, tool, x0, y0);
    };
    const climber = stageClimber({ at: project(DEN.climber), scale: (0.97 * CAM.f) / (CAM.z - DEN.climber[2]) });
    let roomShown = false;

    const animate = (f, T, t, wind, show) => {
      drawWindowView(f, project, WINDOW, T, t);
      if (!show) return;
      drawName(f, show.name, t, wind);
      if (show.tool) drawTool(f, show.tool);
      drawCups(f, show.cups, project([DEN.shelf.x0 + 0.05, DEN.shelf.y, 0.1]));
      if (show.chest) drawChest(f, show.chest, DEN.chest, t, wind);
      // The room shows first; the climber takes a moment to draw.
      if (roomShown) climber(f, show, t, wind);
      roomShown = true;
    };

    return {
      ...{ materials, build, animate, lamps, extraLight },
      timeOfDay: roomTime,
      skyFill: 0.2,
      bounce: 0,
      shades: 60,
      lampSkips: ["black"],
    };
  });
const DEN_DEF = {
  key: "den",
  floor: "#6b4430",
  create: createDen,
  grid: [DEN_VIEW.width, DEN_VIEW.height],
};

/* ---------------------------- HOME SCENES --------------------------- */
/* Where the climber stands on the main menu. Every scene is as tall as a
   phone and has them in the same spot, so the menu fits over all of them. */
const HOME_VIEW = {
  width: 240,
  height: 520,
  camera: { y: 1.2, z: 4.2, f: 504, horizon: 196 },
  board: { w: 1, len: 0.5, y: 1, lean: 0 }, // no board here, but the engine wants one
};
const HOME_CHEST = [0.76, 0, 0.12];
const HOME_SCALE = HOME_VIEW.camera.f / HOME_VIEW.camera.z; // pixels per metre where they stand
const HOME_FEET = [HOME_VIEW.width / 2, HOME_VIEW.camera.horizon + HOME_VIEW.camera.y * HOME_SCALE];
const homePixel = (p) => viewPixel(HOME_VIEW, p);
const homeClimber = () => stageClimber({ at: HOME_FEET, scale: HOME_SCALE });
/* The light on the climber outdoors: that of the scene, but never too dark
   to see them. */
const outdoorTint = (T) => {
  const l = [0, 1, 2].map((i) => T.amb[i] * 0.75 + T.col[i] * 0.55);
  const most = Math.max(...l);
  const level = clamp(0.5 + most * 0.55, 0.62, 1);
  return l.map((v) => clamp((v / most) * 0.55 + 0.45) * level);
};

/* The sky over an outdoor scene, repainted a few rows at a time: it's most
   of the screen, and clouds are slow. `far(x, y, T, color)` can put distant land
   in front of it. */
const SKY_PARTS = 16; // frames to repaint it all
const SKY_CELL = 2; // clouds come in squares of this many pixels
const createSky = ({ W, H, CAM }, far) => {
  const sky = new Float32Array(W * H * 3);
  const cloud = new Float32Array(Math.ceil(W / SKY_CELL));
  let frame = 0;
  let lit = null;
  return (f, T, t, orb) => {
    const all = T !== lit;
    lit = T;
    frame++;
    const base = CAM.horizon;
    const cloudLit = mix3(T.low, [1, 1, 1], 0.6 * (1 - T.night));
    const cloudDim = mix3(T.top, T.low, 0.6);
    for (let y = 0; y < H; y++) {
      if (!all && (Math.floor(y / SKY_CELL) + frame) % SKY_PARTS) continue;
      const cloudY = y - (y % SKY_CELL);
      const up = clamp(y / base);
      const band = mix3(T.top, T.low, Math.round(Math.pow(up, 1.35) * 16) / 16);
      if (y === cloudY)
        for (let i = 0; i < cloud.length; i++) {
          const drift = i * SKY_CELL + t * 0.7;
          cloud[i] = noise(drift * 0.016, y * 0.045 + 3) * 0.62 + noise(drift * 0.05, y * 0.12 + 9) * 0.28 + noise(drift * 0.16, y * 0.3) * 0.1;
        }
      for (let x = 0; x < W; x++) {
        const o = y * W + x;
        if (!f.isSky(o)) continue;
        let c = far && far(x, y, T, band, t);
        if (!c) {
          c = band;
          const r = Math.hypot(x - orb[0], y - orb[1]);
          if (T.day) {
            if (r < 46) c = mix3(c, [1, 0.92, 0.66], r < 24 ? 0.4 : 0.18);
            if (r < 12) c = [1, 0.98, 0.84];
          } else {
            if (T.night > 0.3 && hash(x, y) > 0.988) c = mix3(c, [1, 1, 1], T.night * (0.5 + 0.4 * Math.sin(t * 2 + x * 7 + y)));
            if (r < 26) c = mix3(c, [0.8, 0.85, 1], 0.12);
            if (r < 10) c = Math.hypot(x - orb[0] + 4, y - orb[1] - 2) < 8 ? c : [0.97, 0.96, 0.86];
          }
          const n = cloud[Math.floor(x / SKY_CELL)];
          const edge = 0.58 + 0.1 * up;
          if (n > edge) c = mix3(c, n > edge + 0.07 ? cloudLit : cloudDim, 0.85 - 0.6 * T.night);
        }
        sky.set(c, o * 3);
      }
    }
    for (let o = 0; o < W * H; o++) {
      if (!f.isSky(o)) continue;
      const i = o * 3;
      f.frame[i] = sky[i];
      f.frame[i + 1] = sky[i + 1];
      f.frame[i + 2] = sky[i + 2];
    }
  };
};
/* Where the sun or moon stands in the picture. */
const homeOrb = (T) => [120 - Math.cos(Math.PI * T.m) * 118, 190 - Math.sin(Math.PI * T.m) * 118];

/* A lumpy ball of rock. `r` is its half-size each way. */
const rock = ({ tri, part }, [cx, cy, cz], [rx, ry, rz], seed, mat, rough = 0.2) => {
  part();
  const [rows, cols] = [18, 30];
  const at = (i, j) => {
    const a = (i / rows) * Math.PI;
    const b = ((j % cols) / cols) * 2 * Math.PI;
    const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
    // squarer than a ball, with a few flat faces
    const square = 1 / Math.pow(Math.abs(d[0]) ** 3.2 + Math.abs(d[1]) ** 3.2 + Math.abs(d[2]) ** 3.2, 1 / 3.2);
    const bump = 1 - rough / 2 + rough * noise(d[0] * 2.2 + seed, d[1] * 2.2 + d[2] * 1.7 + seed * 3) - 0.05 * noise(d[0] * 7 + seed, d[1] * 6 + d[2] * 5);
    return [cx + d[0] * rx * square * bump, cy + d[1] * ry * square * bump, cz + d[2] * rz * square * bump];
  };
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      tri(at(i, j), at(i + 1, j), at(i + 1, j + 1), mat);
      tri(at(i, j), at(i + 1, j + 1), at(i, j + 1), mat);
    }
};
/* Land from a height function: finer up close, wide enough to fill the view. */
const landscape = ({ W, CAM, tri, part }, height, rows, mat, cols = 40) => {
  part();
  const reach = (W / 2 / CAM.f) * 1.134;
  const at = (row, col) => {
    const z = rows[row];
    const x = ((col / cols) * 2 - 1) * (CAM.z - z) * reach;
    return [x, height(x, z), z];
  };
  for (let i = 0; i + 1 < rows.length; i++)
    for (let j = 0; j < cols; j++) {
      tri(at(i, j), at(i, j + 1), at(i + 1, j + 1), mat);
      tri(at(i, j), at(i + 1, j + 1), at(i + 1, j), mat);
    }
};
/* Loose leaves in a ball. */
const leafBall = (rnd, [cx, cy, cz], [rx, ry, rz], count, size, sway, colors) =>
  Array.from({ length: count }, () => {
    const a = rnd() * 6.283;
    const b = Math.acos(2 * rnd() - 1);
    const r = Math.pow(rnd(), 0.4);
    const d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
    return {
      p: [cx + d[0] * rx * r, cy + d[1] * ry * r, cz + d[2] * rz * r],
      n: normalize([d[0] + rnd() - 0.5, d[1] + 0.5, d[2] + 0.5]),
      s: size * (0.6 + rnd() * 0.8),
      a: rnd() * 6.283,
      sway,
      c: colors[Math.floor(rnd() * colors.length)],
    };
  });
const breeze = (t, wind) => {
  const gust = wind * (0.55 + 0.45 * Math.sin(t * 0.6) * Math.sin(t * 0.23 + 1));
  return (l) => {
    const phase = t * 2.1 - l.p[0] * 0.9 + l.p[1] * 0.4;
    const k = l.sway * gust;
    return [k * (0.1 * Math.sin(phase) + 0.035 * Math.sin(t * 6 + l.a * 3)), k * 0.035 * Math.sin(phase * 1.7 + l.a), 0];
  };
};
/* A small fire: flames, sparks, and the light it throws on what's near. */
const FLAMES = ["#c93a22", "#ff7a2a", "#ffc23f", "#fff0a8"].map(hexColor);
const drawFire = (f, [x, y, z], t, on) => {
  const reach = 3.2;
  const strength = on * (0.9 + 0.1 * Math.sin(t * 9) * Math.sin(t * 6.1));
  f.addLight((px, py, pz, nx, ny, nz) => {
    const [dx, dy, dz] = [x - px, y + 0.25 - py, z - pz];
    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > reach * reach) return null;
    const facing = Math.max(0, dx * nx + dy * ny + dz * nz) / Math.sqrt(r2 + 0.01);
    const k = Math.round(((facing * 0.8 + 0.2) / (0.4 + r2 * 0.9)) * (1 - Math.sqrt(r2) / reach) * strength * 8) / 8;
    return k > 0 ? [1.35 * k, 0.7 * k, 0.26 * k] : null;
  });
  const [cx, floor, near] = f.project([x, y, z]);
  const m = f.CAM.f * near; // pixels per metre
  const [half, tall] = [0.15 * m, 0.4 * m];
  for (let j = 0; j < tall * 1.3; j++)
    for (let i = -Math.ceil(half * 1.3); i <= half * 1.3; i++) {
      const up = j / tall;
      const across = (i + 2 * Math.sin(t * 5 + j * 0.25) * up) / half;
      const heat = 1.05 - up * 1.05 - across * across * (0.5 + up * 1.6) + 0.75 * (noise(i * 0.32 + 5, j * 0.2 - t * 6) - 0.45);
      if (heat > 0.12) f.pixel(Math.round(cx) + i, Math.round(floor) - j, FLAMES[heat > 0.85 ? 3 : heat > 0.58 ? 2 : heat > 0.32 ? 1 : 0], on);
    }
  f.halo([x, y + 0.15, z], 52, [1, 0.5, 0.16], 0.2 * strength);
  for (let i = 0; i < 9; i++) {
    const a = (t * 0.45 + i * 0.37) % 1;
    f.point([x + 0.14 * Math.sin(i * 5 + t * 1.6) * (0.3 + a), y + 0.3 + a * 1.1, z], [1, 0.7, 0.3], (1 - a) * on);
  }
};

/* ---- the bedroom, up under the roof ---- */
const BEDROOM = {
  back: -2.3,
  half: 1.46, // half its width
  knee: 1.72, // height of the side walls
  ridge: 3.1,
  shelf: { x0: -1.34, x1: -0.62, y: 1.3 },
  tool: [0.98, 1.36],
};
const createBedroom = () =>
  createScene(HOME_VIEW, (kit) => {
    const { part, quad, box, beam, project } = kit;
    const { back, half, knee, ridge, shelf } = BEDROOM;
    const P = hexColors({
      wall: "#3f6f86",
      wallB: "#386479",
      groove: "#284a5e",
      plank: "#c08a58",
      plankB: "#ae7a4b",
      plankC: "#cd9966",
      gap: "#5f3d2f",
      roof: "#96603f",
      roofB: "#875438",
      roofGap: "#4a2c28",
      beam: "#6d4030",
      wood: "#b5764a",
      woodB: "#a4683f",
      woodD: "#7c4a34",
      sheet: "#f0e6d8",
      duvet: "#d8486f",
      duvetB: "#ffcf4d",
      pillow: "#fbf4ea",
      rug: "#2f9c94",
      rugB: "#f2e6cf",
      rugC: "#ff8a3c",
      cork: "#b98a5c",
      black: "#1b1730",
      shade: "#ffd98a",
      red: "#d2483f",
      blue: "#3a7fc0",
      green: "#4d9a5a",
      cream: "#f2e6cf",
      orange: "#ff8a3c",
      ropeB: "#ffe0a8",
      pot: "#d4663c",
      plant: "#5fae52",
      plantB: "#3f8a4c",
      sky: "#ffb25c",
      peak: "#4b3f7d",
      peakB: "#2d2853",
    });
    const PLAIN = "woodD beam sheet pillow black red blue green cream orange ropeB pot plant plantB".split(" ");
    const POSTER = { x0: -1.2, x1: -0.74, y0: 1.55, y1: 2.04 };
    const materials = {
      wall: (x, y, z) => {
        const u = ((Math.abs(x) > half - 0.01 ? z : x) + 9) / 0.19;
        return u % 1 < 0.07 ? P.groove : hash(Math.floor(u)) > 0.5 ? P.wall : P.wallB;
      },
      floor: (x, y, z) => {
        const plank = (x + 9) / 0.2;
        if (plank % 1 < 0.05) return P.gap;
        const cut = (z + 9 + hash(Math.floor(plank)) * 2) / 1.5;
        if (cut % 1 < 0.012) return P.gap;
        const tone = hash(Math.floor(plank), Math.floor(cut)) + 0.35 * (noise(x * 30, z * 3) - 0.5);
        return tone > 0.66 ? P.plankC : tone > 0.33 ? P.plank : P.plankB;
      },
      roof: (x, y, z) => {
        const plank = (Math.abs(x) * 1.4 + 9) / 0.21;
        return plank % 1 < 0.07 ? P.roofGap : hash(Math.floor(plank), Math.floor((z + 20) / 1.3 + hash(Math.floor(plank)))) > 0.5 ? P.roof : P.roofB;
      },
      wood: (x, y, z) => (noise(x * 2 + z * 3, y * 14) > 0.55 ? P.woodB : P.wood),
      duvet: (x, y, z) => ((z + 9) / 0.42) % 1 < 0.2 ? P.duvetB : P.duvet,
      rug: (x, y, z) => {
        const r = Math.hypot(x / 0.95, (z - 0.05) / 0.85);
        return r > 0.92 ? P.rugC : r > 0.8 ? P.rugB : Math.floor(r * 10) % 4 === 1 ? P.rugB : P.rug;
      },
      cork: (x, y) => (hash(Math.floor(x * 60), Math.floor(y * 60)) > 0.8 ? P.woodB : P.cork),
      lampshade: () => P.shade,
      bulb: () => P.shade,
      poster: (x, y) => {
        const u = (x - POSTER.x0) / (POSTER.x1 - POSTER.x0);
        const v = (y - POSTER.y0) / (POSTER.y1 - POSTER.y0);
        if (u < 0.07 || u > 0.93 || v < 0.06 || v > 0.94) return P.cream;
        if (v < 0.2) return Math.abs(v - 0.13) < 0.03 && u > 0.2 && u < 0.8 ? P.cream : P.peakB;
        if (v < 0.78 - Math.abs(u - 0.58) * 1.5) return u > 0.58 ? P.peakB : v > 0.62 - Math.abs(u - 0.58) ? P.cream : P.peak;
        return Math.hypot(u - 0.26, v - 0.74) < 0.1 ? P.cream : P.sky;
      },
      ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
    };

    const WINDOW = { x0: -0.46, x1: 0.46, y0: 1.72, y1: 2.42, z: back };
    const roofAt = (x) => ridge - (Math.abs(x) / half) * (ridge - knee);
    const LAMP = [1.24, 0.98, -1.95];

    const build = () => {
      part();
      quad([-half, 0, 3.4], [half, 0, 3.4], [half, 0, back], [-half, 0, back], "floor");
      // the gable wall, around its window
      const wall = (x0, x1, low, high0, high1) => quad([x0, low, back], [x1, low, back], [x1, high1, back], [x0, high0, back], "wall");
      const { x0, x1, y0, y1 } = WINDOW;
      part();
      wall(-half, x0, 0, roofAt(-half), roofAt(x0));
      wall(x1, half, 0, roofAt(x1), roofAt(half));
      wall(x0, x1, 0, y0, y0);
      wall(x0, 0, y1, roofAt(x0), ridge);
      wall(0, x1, y1, ridge, roofAt(x1));
      windowFrame(kit, WINDOW);
      for (const s of [-1, 1]) {
        part();
        quad([s * half, 0, 3.4], [s * half, 0, back], [s * half, knee, back], [s * half, knee, 3.4], "wall");
        part();
        quad([s * half, knee, 3.4], [s * half, knee, back], [0, ridge, back], [0, ridge, 3.4], "roof");
        for (const z of [-2.24, -1.35, -0.45, 0.45]) beam([s * half, knee - 0.03, z], [0, ridge - 0.05, z], 0.05, "beam");
        box(s > 0 ? half - 0.02 : -half, s > 0 ? half : -half + 0.02, 0, 0.1, back, 3.4, "woodD");
      }
      beam([0, ridge - 0.07, back], [0, ridge - 0.07, 3], 0.06, "beam");
      for (const z of [-1.35, -0.45]) box(-0.55, 0.55, roofAt(0.55) - 0.05, roofAt(0.55) + 0.05, z - 0.04, z + 0.04, "beam");
      box(-half, half, 0, 0.1, back, back + 0.02, "woodD");

      // the bed along the left wall
      const bed = { x0: -half + 0.03, x1: -0.58, z0: back + 0.06, z1: -0.72 };
      box(bed.x0, bed.x1, 0.12, 0.32, bed.z0, bed.z1, "wood");
      box(bed.x0, bed.x1, 0.1, 0.78, bed.z0 - 0.03, bed.z0 + 0.03, "wood");
      box(bed.x0, bed.x1, 0.1, 0.5, bed.z1, bed.z1 + 0.06, "wood");
      box(bed.x0 + 0.03, bed.x1 - 0.02, 0.32, 0.46, bed.z0 + 0.03, bed.z1 - 0.01, "sheet");
      box(bed.x0 + 0.01, bed.x1 + 0.02, 0.4, 0.51, bed.z0 + 0.52, bed.z1 - 0.02, "duvet");
      box(bed.x0 + 0.14, bed.x1 - 0.14, 0.46, 0.58, bed.z0 + 0.08, bed.z0 + 0.42, "pillow");
      // cup shelf and poster over it
      box(shelf.x0, shelf.x1, shelf.y - 0.045, shelf.y, back, back + 0.2, "wood");
      for (const x of [shelf.x0 + 0.08, shelf.x1 - 0.12]) box(x, x + 0.035, shelf.y - 0.15, shelf.y - 0.045, back, back + 0.12, "woodD");
      box(POSTER.x0, POSTER.x1, POSTER.y0, POSTER.y1, back, back + 0.012, "poster");

      // the training corner: a cork board, and a desk under it
      const [tx, ty] = BEDROOM.tool;
      box(tx - 0.43, tx + 0.43, ty - 0.27, ty + 0.27, back, back + 0.04, "cork");
      box(tx - 0.46, tx + 0.46, ty + 0.27, ty + 0.31, back, back + 0.07, "wood");
      box(tx - 0.46, tx + 0.46, ty - 0.31, ty - 0.27, back, back + 0.07, "wood");
      box(0.56, half - 0.02, 0.68, 0.73, back + 0.02, back + 0.55, "wood");
      box(0.6, 0.64, 0, 0.68, back + 0.45, back + 0.5, "woodD");
      box(1.02, half - 0.04, 0.12, 0.68, back + 0.05, back + 0.5, "wood");
      for (const y of [0.3, 0.49]) box(1.05, half - 0.07, y, y + 0.012, back + 0.5, back + 0.505, "woodD");
      for (const y of [0.21, 0.4, 0.58]) box(1.2, 1.25, y, y + 0.02, back + 0.5, back + 0.52, "cream");
      // books and a lamp on it
      [["red", 0.05, 0.2], ["blue", 0.04, 0.24], ["green", 0.06, 0.18], ["cream", 0.035, 0.22]].reduce((x, [mat, w, h]) => {
        box(x, x + w, 0.73, 0.73 + h, back + 0.1, back + 0.26, mat);
        return x + w + 0.004;
      }, 0.64);
      beam([LAMP[0], 0.73, LAMP[2]], [LAMP[0], 0.75, LAMP[2]], 0.05, "black");
      beam([LAMP[0], 0.75, LAMP[2]], [LAMP[0], 0.96, LAMP[2]], 0.01, "black");
      beam([LAMP[0], 0.93, LAMP[2]], [LAMP[0], 1.05, LAMP[2]], 0.085, "lampshade", 0.05, { glow: "lamp" });
      // a rope on the right wall
      const coil = (y, z) => {
        const at = (n, ring) => {
          const a = (n / 14) * 2 * Math.PI;
          const r = 0.1 + ring * 0.018;
          return [half - 0.05 - ring * 0.02, y - 0.16 + Math.sin(a) * r * 1.6, z + Math.cos(a) * r * 0.8];
        };
        for (let ring = 0; ring < 3; ring++) for (let n = 0; n < 14; n++) beam(at(n, ring), at(n + 1, ring), 0.015, (n + ring) % 4 ? "orange" : "ropeB");
      };
      coil(1.4, -1.25);
      // a plant by the bed
      const pot = [-0.86, 0, -0.42];
      beam(pot, [pot[0], 0.22, pot[2]], 0.08, "pot", 0.11);
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4;
        const r = 0.1 + 0.05 * (i % 3);
        const mid = [pot[0] + Math.cos(a) * r * 0.6, 0.38 + 0.05 * (i % 4), pot[2] + Math.sin(a) * r * 0.5];
        const tip = [pot[0] + Math.cos(a) * r * 1.5, 0.47 + 0.045 * (i % 4), pot[2] + Math.sin(a) * r];
        beam([pot[0], 0.2, pot[2]], mid, 0.012, "plantB", 0.02);
        beam(mid, tip, 0.027, i % 2 ? "plant" : "plantB", 0.006);
      }
      // the rug
      part();
      const at = (n) => [Math.cos((n / 32) * 2 * Math.PI) * 0.95, 0.006, 0.05 + Math.sin((n / 32) * 2 * Math.PI) * 0.85];
      for (let n = 0; n < 32; n++) kit.tri([0, 0.006, 0.05], at(n), at(n + 1), "rug");
    };

    // little lights strung under the roof
    const BULBS = [-1, 1].flatMap((s) =>
      Array.from({ length: 9 }, (_, i) => {
        const a = (i + 0.5) / 9;
        const x = s * (half - 0.05) * (1 - a);
        return [x, roofAt(x) - 0.13 - 0.05 * Math.abs(Math.sin(a * Math.PI * 3)), -1.28];
      })
    );
    const lamps = [
      { p: [-0.5, 2.6, 2.4], aim: [0.05, 0.5, -0.5], power: 1.25, inner: 0.55, outer: 1.1, falloff: 0.05, color: [1, 0.88, 0.7] },
      { p: [LAMP[0] - 0.05, 1.15, LAMP[2] + 0.12], aim: [0.95, 0.5, -1.4], power: 1.1, inner: 0.7, outer: 1.5, falloff: 0.5, on: (T) => 0.35 + 0.65 * T.lamps },
    ];
    const extraLight = (p, n, T, out) => {
      // from the window
      const [x, y, z] = sub([0, 2.05, back + 0.05], p);
      const d2 = 0.25 + x * x + y * y + z * z;
      const facing = Math.max(0, (n[0] * x + n[1] * y + n[2] * z) / Math.sqrt(d2)) * 0.75 + 0.25;
      const w = ((T.day ? 1.15 : 0.35) * facing) / d2;
      for (let i = 0; i < 3; i++) out[i] += mix3(T.low, [1, 1, 1], T.day ? 0.4 : 0)[i] * w;
      // and the string lights, once it's dark
      const g = (0.05 + 0.1 * T.lamps) / (0.25 + Math.max(0, roofAt(p[0]) - p[1]) ** 2 + (p[2] + 1.28) ** 2 * 0.5);
      out[0] += g;
      out[1] += g * 0.72;
      out[2] += g * 0.36;
    };

    const climber = homeClimber();
    let shown = false;
    const animate = (f, T, t, wind, show) => {
      drawWindowView(f, project, WINDOW, T, t);
      BULBS.forEach((b, i) => {
        const on = 0.75 + 0.25 * Math.sin(t * 1.4 + i * 2.1) * (wind ? 1 : 0);
        f.point(b, [1, 0.93, 0.7]);
        f.halo(b, 5, [1, 0.6, 0.25], (0.12 + 0.2 * T.lamps) * on);
      });
      if (T.lamps) f.halo(LAMP, 26, [1, 0.7, 0.35], 0.16 * T.lamps);
      // dust in the daylight
      if (T.day && wind)
        for (let i = 0; i < 14; i++) {
          const p = [-0.7 + 1.4 * hash(i, 1) + 0.1 * Math.sin(t * 0.3 + i), (2.3 * hash(i, 2) + 9 - t * 0.03) % 2.3, -1.6 + hash(i, 3)];
          f.point(p, [1, 0.95, 0.8], 0.3 + 0.2 * Math.sin(t + i));
        }
      if (!show) return;
      drawCups(f, show.cups, project([shelf.x0 + 0.03, shelf.y, back + 0.1]));
      if (show.tool) {
        const { w, h, data } = show.tool;
        const [cx, cy] = project([...BEDROOM.tool, back + 0.05]).map(Math.round);
        for (let o = 0; o < w * h; o++) if (data[o * 4 + 3] > 127) f.pixel(cx - (w >> 1) + 1 + (o % w), cy - (h >> 1) + 2 + Math.floor(o / w), P.woodD, 0.55);
        drawPicture(f, show.tool, cx - (w >> 1), cy - (h >> 1));
      }
      if (show.chest) drawChest(f, show.chest, HOME_CHEST, t, wind);
      if (shown) climber(f, show, t, wind);
      shown = true;
    };
    return {
      ...{ materials, build, animate, lamps, extraLight },
      timeOfDay: (h) => {
        const T = roomTime(h);
        return { ...T, amb: T.amb.map((v) => v * 0.8) };
      },
      glow: (tag, T) => [1, 0.86, 0.52, 0.35 + 0.6 * T.lamps],
      skyFill: 0.2,
      bounce: 0,
      shades: 60,
      lampSkips: ["roof", "beam", "lampshade"],
    };
  });

/* Hour, sky at the top and the horizon, light. */
const HOME_DAY = [
  [0, "#0a1030", "#24356b", [0.24, 0.29, 0.47]],
  [4.8, "#0c1336", "#33407a", [0.25, 0.3, 0.47]],
  [5.8, "#3b4a90", "#f0937a", [0.42, 0.38, 0.5]],
  [6.7, "#5c8fd6", "#ffcf8a", [0.52, 0.46, 0.48]],
  [8, "#4f9fe6", "#ffeec0", [0.56, 0.55, 0.55]],
  [10, "#3f96e8", "#c4e8f7", [0.56, 0.6, 0.66]],
  [15.5, "#4298e4", "#cdeaf5", [0.56, 0.59, 0.64]],
  [16.8, "#5a8fd8", "#ffd99a", [0.54, 0.5, 0.5]],
  [17.9, "#5a55a8", "#ff9455", [0.47, 0.38, 0.46]],
  [18.8, "#2c2b6b", "#d0607a", [0.35, 0.3, 0.46]],
  [20, "#0f1640", "#35407c", [0.26, 0.3, 0.48]],
  [24, "#0a1030", "#24356b", [0.24, 0.29, 0.47]],
].map(([h, top, low, light]) => [h, hexColor(top), hexColor(low), light]);
const homeTime = (h) => {
  const [top, low, amb] = atHour(HOME_DAY, h);
  const T = { ...daylight(h), top, low, amb };
  T.col = T.col.map((v) => v * 0.72);
  // The sun is behind the camera's left shoulder at noon, so the climber is
  // lit the way they're drawn.
  T.dir = normalize([-0.75 + 0.6 * T.m, 0.35 + 0.75 * Math.sin(Math.PI * T.m), 0.75]);
  T.orb = homeOrb(T);
  return T;
};

/* ---- green hills ---- */
const createHills = () =>
  createScene(HOME_VIEW, (kit) => {
    const { W, H, CAM, part, box, beam, project, tri } = kit;
    const HZ = CAM.horizon;
    const rnd = seededRandom(23);
    const P = hexColors({
      grass: "#62a544",
      grassB: "#54963f",
      grassC: "#76b64b",
      grassD: "#47853a",
      far: "#7fb98a",
      farB: "#8cc3a8",
      path: "#d8b27a",
      pathB: "#c89f68",
      rock: "#a9a5b0",
      rockB: "#928e9e",
      rockC: "#bdb9c1",
      moss: "#7a9a4e",
      chalk: "#f4f1ee",
      bark: "#7d5740",
      barkB: "#6a4736",
      tent: "#ff8a3c",
      tentB: "#ffb347",
      tentIn: "#5a2f3f",
      pole: "#d9d4e4",
      stone: "#8d8a99",
      log: "#7d5740",
      mtn: "#7d8fc4",
      mtnB: "#6678b0",
      snow: "#eef3fa",
      white: "#fdfbf4",
    });
    /* We stand on a hilltop; it drops away behind, and more hills follow. */
    const height = (x, z) => {
      if (z > -1.2) return 0;
      const away = -1.2 - z;
      const top = -0.9 * smoothstep(0, 7, away) - 0.055 * away;
      const roll = 0.24 * away * (noise(x * 0.085 + 4, z * 0.1 + 2) - 0.36) + 0.05 * away * (noise(x * 0.25, z * 0.25 + 7) - 0.5);
      return top + roll * smoothstep(1, 10, away);
    };
    const pathX = (z) => 0.1 + 0.55 * Math.sin((z + 1) * 0.42) - 0.03 * z;
    const materials = {
      grass: (x, y, z) => {
        const away = Math.max(0, -z);
        const trail = Math.abs(x - pathX(z)) - (0.3 + 0.012 * away);
        if (z < -0.9 && away < 26 && trail < 0.09 * noise(x * 7, z * 4)) return noise(x * 6, z * 5) > 0.55 ? P.pathB : P.path;
        const patch = noise(x * 0.7 + 3, z * 0.55) * 0.6 + noise(x * 3, z * 2.4) * 0.4;
        const blade = hash(Math.floor(x * 74), Math.floor(z * 34));
        const tone = patch + (blade - 0.5) * 0.24 * clamp(1.4 - away / 12);
        const c = tone > 0.66 ? P.grassC : tone > 0.46 ? P.grass : tone > 0.3 ? P.grassB : P.grassD;
        return mix3(c, away > 30 ? P.farB : P.far, smoothstep(6, 42, away) * 0.85);
      },
      rock: (x, y, z) => {
        const n = noise(x * 5 + z * 3, y * 6) * 0.6 + noise(x * 17, y * 15 + z * 9) * 0.4;
        const holds = [[-1.42, 1.02], [-1.08, 1.22], [-1.24, 0.72], [-0.86, 0.86], [-1.0, 0.46], [-1.5, 0.5]];
        if (z > -2.6 && holds.some(([a, b]) => Math.hypot(x - a, (y - b) * 1.5) < 0.05 + 0.05 * noise(x * 20, y * 20))) return P.chalk;
        if (y > 1.35 && n > 0.42) return P.moss;
        if (Math.abs(noise(x * 2.2 + 5, y * 1.6 + z) - 0.5) < 0.018) return P.stone;
        return n > 0.6 ? P.rockC : n > 0.36 ? P.rock : P.rockB;
      },
      stone: (x, y) => (noise(x * 14, y * 14) > 0.5 ? P.stone : P.rockB),
      bark: (x, y) => (noise(x * 22, y * 4) > 0.5 ? P.bark : P.barkB),
      tent: (x, y, z) => (((x + 9) / 0.34) % 1 < 0.12 ? P.tentB : P.tent),
      tentIn: () => P.tentIn,
      pole: () => P.pole,
      log: () => P.log,
      sheep: () => P.white,
    };
    const FIRE = [0.98, 0.03, -1.5];
    const TENT = { x: 1.05, z: -4.4 };
    const build = () => {
      landscape(kit, height, [3.4, 2.6, 2, 1.5, 1, 0.5, 0, -0.5, -1, -1.4, -1.8, -2.2, -2.7, -3.2, -3.8, -4.5, -5.3, -6.2, -7.2, -8.4, -9.8, -11.4, -13.2, -15.3, -17.7, -20.4, -23.5, -27, -29, -31, -33.5, -36, -39, -42, -46, -50, -55, -60, -66, -72], "grass", 72);
      // a fine boulder, well chalked, and small ones round it
      rock(kit, [-1.2, 0.6, -3.05], [0.72, 0.95, 0.62], 4, "rock", 0.26);
      rock(kit, [-0.44, -0.02, -2.5], [0.2, 0.16, 0.18], 8, "stone");
      rock(kit, [-1.05, -0.02, -1.7], [0.15, 0.11, 0.13], 2, "stone");
      // the tent
      const g = height(TENT.x, TENT.z) - 0.05;
      const [l, r, b, f0] = [TENT.x - 0.75, TENT.x + 0.75, TENT.z - 1, TENT.z + 0.55];
      const top = g + 1.12;
      part();
      tri([l, g, f0], [TENT.x, top, f0], [TENT.x, top, b], "tent");
      tri([l, g, f0], [TENT.x, top, b], [l, g, b], "tent");
      part();
      tri([r, g, f0], [TENT.x, top, f0], [TENT.x, top, b], "tent");
      tri([r, g, f0], [TENT.x, top, b], [r, g, b], "tent");
      part();
      tri([l, g, f0 - 0.02], [TENT.x, top, f0 - 0.02], [TENT.x - 0.2, g, f0 - 0.02], "tent");
      tri([r, g, f0 - 0.02], [TENT.x, top, f0 - 0.02], [TENT.x + 0.2, g, f0 - 0.02], "tent");
      part();
      tri([TENT.x - 0.2, g, f0 - 0.06], [TENT.x, top, f0 - 0.06], [TENT.x + 0.2, g, f0 - 0.06], "tentIn", { glow: "tent" });
      // the campfire: a ring of stones round crossed logs
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 2 * Math.PI;
        rock(kit, [FIRE[0] + Math.cos(a) * 0.2, 0.02, FIRE[2] + Math.sin(a) * 0.17], [0.055, 0.045, 0.05], i, "stone");
      }
      for (const a of [0.3, 1.4, 2.5]) beam([FIRE[0] - Math.cos(a) * 0.14, 0.02, FIRE[2] - Math.sin(a) * 0.12], [FIRE[0] + Math.cos(a) * 0.14, 0.09, FIRE[2] + Math.sin(a) * 0.12], 0.022, "log");
      // a tree that frames the view
      [
        [[1.62, -0.2, -3.2], [1.5, 1.4, -3.15], 0.16, 0.12],
        [[1.5, 1.4, -3.15], [1.05, 2.5, -3], 0.11, 0.06],
        [[1.5, 1.4, -3.15], [1.75, 2.6, -3.1], 0.1, 0.06],
        [[1.42, 1.65, -3.1], [0.75, 2.05, -2.9], 0.05, 0.025],
      ].forEach(([p, q, a, c]) => beam(p, q, a, "bark", c));
      // sheep on the far slope
      for (const [x, z] of [[-1.55, -9], [-0.95, -10.2], [-2.3, -11.5], [0.75, -10.5]]) {
        const y = height(x, z);
        box(x - 0.2, x + 0.2, y + 0.12, y + 0.42, z - 0.1, z + 0.1, "sheep");
        box(x + 0.18, x + 0.32, y + 0.28, y + 0.46, z, z + 0.1, "log");
        for (const d of [-0.13, 0.1]) box(x + d, x + d + 0.05, y - 0.05, y + 0.14, z, z + 0.05, "log");
      }
    };
    const GREENS = ["#4f8f38", "#5fa440", "#7dbd4e", "#3d7a34"].map(hexColor);
    const leaves = [
      ...leafBall(rnd, [1.55, 2.95, -3.1], [0.95, 0.6, 0.7], 420, 0.15, 1, GREENS),
      ...leafBall(rnd, [0.85, 2.5, -2.9], [0.6, 0.38, 0.5], 230, 0.14, 1, GREENS),
      ...leafBall(rnd, [1.75, 2.35, -2.9], [0.5, 0.35, 0.4], 150, 0.13, 1, GREENS),
      ...leafBall(rnd, [-1.72, 0.12, -2.4], [0.35, 0.25, 0.25], 120, 0.09, 0.35, GREENS),
      ...leafBall(rnd, [1.75, 0.15, -2.7], [0.4, 0.28, 0.25], 130, 0.09, 0.35, GREENS),
    ];
    /* Mountains past the last hill, and birds are all that's in the sky. */
    const ridge = (x, seed, low, tall) => HZ + 16 - low - tall * (0.6 * noise(x * 0.021 + seed, seed) + 0.28 * noise(x * 0.06, seed + 4) + 0.12 * noise(x * 0.2, seed + 8));
    const far = (x, y, T, sky) => {
      const light = T.amb.map((v, i) => clamp(v + T.col[i] * 0.45));
      const shade = (c, haze) => mix3([c[0] * light[0], c[1] * light[1], c[2] * light[2]], sky, haze);
      const front = ridge(x, 11, 12, 34);
      if (y > front) return shade(P.mtnB, 0.32);
      const back = ridge(x, 3, 22, 92);
      if (y < back) return null;
      const lit = noise(x * 0.07 + 2, y * 0.04) > 0.48;
      const snowline = back + 13 + 9 * noise(x * 0.3, 2);
      return shade(y < snowline ? P.snow : lit ? P.mtn : P.mtnB, y < snowline ? 0.3 : 0.5);
    };
    const sky = createSky(kit, far);

    /* Grass and flowers near the camera, each blade its own triangle. */
    const FLOWERS = ["#ffffff", "#ffd23c", "#ff7aa8", "#b08cff"].map(hexColor);
    const TUFTS = Array.from({ length: 150 }, () => {
      const z = 1.9 - Math.pow(rnd(), 0.8) * 4.4;
      const reach = (CAM.z - z) * 0.25;
      return { x: (rnd() * 2 - 1) * reach, z, tall: 0.07 + rnd() * 0.09, s: rnd(), flower: rnd() > 0.68 ? FLOWERS[Math.floor(rnd() * 4)] : null };
    }).filter(({ x, z }) => Math.hypot(x / 0.5, (z - 0.05) / 0.45) > 1 && Math.hypot(x - FIRE[0], z - FIRE[2]) > 0.34);

    const climber = homeClimber();
    let shown = false;
    const animate = (f, T, t, wind, show) => {
      sky(f, T, t, T.orb);
      const light = T.amb.map((v, i) => clamp(v + T.col[i] * 0.6));
      // the wind running over the meadow
      if (wind && T.day)
        f.addLight((x, y, z, nx, ny) => {
          if (ny < 0.6 || z > 1.5 || z < -24) return null;
          const n = Math.sin(x * 1.3 - t * 1.5 + 1.6 * Math.sin(z * 0.9 + t * 0.3));
          return n > 0.86 ? [0.1 * light[0], 0.12 * light[1], 0.05 * light[2]] : null;
        });
      const sway = breeze(t, wind);
      f.drawLeaves(sway);
      for (const g of TUFTS) {
        const lean = wind * (0.045 * Math.sin(t * 2 - g.x * 1.6 + g.s * 2) + 0.02);
        const y = height(g.x, g.z);
        const c = [0, 1, 2].map((i) => GREENS[1 + (g.s > 0.5 ? 1 : 0)][i] * light[i]);
        for (const d of [-0.03, 0.005, 0.035]) f.tri([g.x + d - 0.008, y, g.z], [g.x + d + 0.012, y, g.z], [g.x + d * 1.8 + lean, y + g.tall, g.z], c);
        if (g.flower) {
          const tip = [g.x + lean, y + g.tall + 0.015, g.z];
          const petal = g.flower.map((v, i) => v * light[i]);
          for (const [dx, dy] of [[0, 0], [0.012, 0], [-0.012, 0], [0, 0.012], [0, -0.012]]) f.point([tip[0] + dx, tip[1] + dy, tip[2]], petal);
        }
      }
      // butterflies by day, fireflies by night
      for (let i = 0; i < 4; i++) {
        const a = t * (0.35 + 0.1 * i) + i * 2;
        const p = [1.0 * Math.sin(a) * (i % 2 ? 1 : 0.8), 0.45 + 0.22 * Math.sin(a * 2.3 + i) + 0.12 * i, 0.2 - 1.2 * hash(i)];
        if (T.day) {
          const open = Math.sin(t * 12 + i * 2) > 0 ? 0.022 : 0.01;
          for (const d of [-open, open]) f.point([p[0] + d, p[1] + open * 0.5, p[2]], FLOWERS[(i + 1) % 4]);
          f.point(p, SHADE);
        } else if (Math.sin(t * 1.7 + i * 1.9) > -0.2) {
          f.point(p, [0.95, 1, 0.5]);
          f.halo(p, 6, [0.7, 1, 0.3], 0.25);
        }
      }
      if (T.lamps > 0) drawFire(f, FIRE, t, T.lamps);
      if (!show) return;
      if (show.chest) drawChest(f, show.chest, HOME_CHEST, t, wind);
      const tint = outdoorTint(T);
      if (shown) climber(f, show, t, wind, tint.map((v, i) => Math.min(1, v + T.lamps * [0.3, 0.12, 0][i])));
      shown = true;
    };
    return {
      ...{ materials, build, animate, leaves },
      timeOfDay: homeTime,
      sunArea: { center: [0, 0.8, -2.4], radius: 6 },
      glow: (tag, T) => [1, 0.75, 0.36, 0.85 * T.lamps],
      shades: 60,
    };
  });

/* ---- the beach, under a sea arch ---- */
const createBeach = () =>
  createScene(HOME_VIEW, (kit) => {
    const { W, H, CAM, part, box, beam, tri, project } = kit;
    const HZ = CAM.horizon;
    const rnd = seededRandom(41);
    const P = hexColors({
      sand: "#e3c48c",
      sandB: "#d7b37a",
      sandC: "#ecd2a0",
      wet: "#c79f6c",
      rock: "#dcb184",
      rockB: "#c4936a",
      rockC: "#eac79c",
      crack: "#8f6250",
      moss: "#6f9650",
      chalk: "#fdf8ee",
      trunk: "#a0795a",
      trunkB: "#86624a",
      frond: "#4f9c46",
      frondB: "#377f3e",
      frondC: "#79bd54",
      coco: "#6b4636",
      deep: "#1f6f9e",
      sea: "#2f97b8",
      shallow: "#6fd0c8",
      foam: "#f6fbf8",
      pad: "#ff5f86",
      padB: "#ffcf4d",
      padSide: "#a83a62",
      board: "#fdf3dc",
      boardB: "#ff8a3c",
      wood: "#a9764a",
      shell: "#ffb9a0",
    });
    const SHORE = -4.4;
    const SEA = -0.17; // the water's level
    const height = (x, z) => {
      const dune = 0.1 * noise(x * 0.8 + 3, z * 0.9 + 1) * smoothstep(-0.7, -1.8, z);
      return dune * smoothstep(-3.4, -2.4, z) - 0.24 * smoothstep(-2.6, SHORE, z);
    };
    const materials = {
      sand: (x, y, z) => {
        if (z < -3.3 + 0.35 * noise(x * 1.1, 4)) return P.wet;
        const ripple = Math.sin(z * 24 + 5 * noise(x * 1.6, z * 1.5)) * 0.5 + 0.5;
        const n = noise(x * 4, z * 3) * 0.55 + ripple * 0.3 + hash(Math.floor(x * 60), Math.floor(z * 30)) * 0.15;
        return n > 0.64 ? P.sandC : n > 0.32 ? P.sand : P.sandB;
      },
      cliff: (x, y, z) => {
        const layer = noise(x * 0.35 + z * 0.4, y * 2.6) * 0.65 + noise(x * 2.4 + z, y * 5) * 0.35;
        if (y > 4.1 + 0.5 * noise(x * 2, 3)) return noise(x * 5, y * 5) > 0.45 ? P.moss : P.frondB;
        if (Math.abs(noise(x * 0.9 + 7, y * 0.8) - 0.5) < 0.014) return P.crack;
        if (y < 0.12) return P.crack;
        return layer > 0.62 ? P.rockC : layer > 0.4 ? P.rock : P.rockB;
      },
      trunk: (x, y) => ((y + 9) / 0.09) % 1 < 0.25 ? P.trunkB : P.trunk,
      coco: () => P.coco,
      stone: (x, y, z) => (noise(x * 9 + z * 5, y * 9) > 0.5 ? P.rockC : P.rock),
      pad: (x) => (Math.abs(((x + 9) % 0.62) - 0.31) < 0.05 ? P.padB : P.pad),
      padSide: () => P.padSide,
      board: (x, y) => (Math.abs(y - 0.75) < 0.05 || Math.abs(y - 0.92) < 0.025 ? P.boardB : P.board),
      wood: (x, y) => (noise(x * 20, y * 5) > 0.5 ? P.wood : P.trunkB),
      shell: () => P.shell,
    };
    const FIRE = [0.95, 0.02, -1.35];
    const PALM = { foot: [-1.3, 0, -2.2], top: [-0.72, 2.62, -2] };
    const trunkAt = (a) => {
      const p = mix3(PALM.foot, PALM.top, a);
      p[0] -= 0.28 * Math.sin(a * Math.PI) * (1 - a * 0.3);
      return p;
    };
    /* The arch: a thick bent tube of limestone standing in the sea. */
    const archPoint = (a) => {
      const angle = Math.PI * a;
      return [1.75 + Math.cos(angle) * -1.95, 0.1 + 3.3 * Math.pow(Math.sin(angle), 0.75), -13 - 1.2 * a];
    };
    const build = () => {
      landscape(kit, height, [3.4, 2.6, 2, 1.6, 1.2, 0.8, 0.4, 0, -0.4, -0.8, -1.2, -1.6, -2, -2.4, -2.8, -3.2, -3.6, -4, SHORE], "sand", 40);
      part();
      const [rings, sides] = [26, 16];
      const at = (i, j) => {
        const a = i / rings;
        const c = archPoint(a);
        const ahead = normalize(sub(archPoint(Math.min(1, a + 0.02)), archPoint(Math.max(0, a - 0.02))));
        const side = normalize(cross(ahead, [0, 0, 1]));
        const b = ((j % sides) / sides) * 2 * Math.PI;
        const thick = (a < 0.5 ? 0.72 : 1.35) + 0.45 * Math.abs(a - 0.5) + 0.5 * (noise(a * 9 + 2, Math.cos(b) * 1.6 + 4) - 0.5) + 0.35 * (noise(a * 23, Math.sin(b) * 3 + 9) - 0.5);
        return c.map((v, k) => v + side[k] * Math.cos(b) * thick + (k === 2 ? Math.sin(b) * thick * 0.9 : 0));
      };
      for (let i = 0; i < rings; i++)
        for (let j = 0; j < sides; j++) {
          tri(at(i, j), at(i + 1, j), at(i + 1, j + 1), "cliff");
          tri(at(i, j), at(i + 1, j + 1), at(i, j + 1), "cliff");
        }
      rock(kit, [-3.3, 0.15, -17], [0.7, 0.85, 0.6], 5, "cliff", 0.3);
      // the palm
      for (let i = 0; i < 12; i++) beam(trunkAt(i / 12), trunkAt((i + 1) / 12 + 0.01), 0.085 - 0.003 * i, "trunk", 0.08 - 0.003 * i);
      for (const [dx, dz] of [[-0.09, 0.08], [0.07, 0.1], [0, -0.05]]) rock(kit, [PALM.top[0] + dx, PALM.top[1] - 0.09, PALM.top[2] + dz], [0.065, 0.07, 0.065], 3, "coco", 0.05);
      // a surfboard stuck in the sand
      part();
      const N = 14;
      const edge = (n, s) => {
        const v = n / N;
        const wide = 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.09 + v * 0.93)), 0.55);
        return [1.2 + s * wide + v * 0.12, -0.05 + v * 1.55, -2.35 - v * 0.18];
      };
      for (let n = 0; n < N; n++) {
        tri(edge(n, -1), edge(n, 1), edge(n + 1, 1), "board");
        tri(edge(n, -1), edge(n + 1, 1), edge(n + 1, -1), "board");
      }
      // crash pad leaning on a boulder
      rock(kit, [-1.12, 0.18, -1.35], [0.34, 0.3, 0.28], 9, "stone", 0.2);
      box(-1.02, -0.52, 0.02, 0.1, -1.05, -0.62, "padSide");
      box(-1.02, -0.52, 0.1, 0.112, -1.05, -0.62, "pad");
      // driftwood for the fire, a starfish's worth of shells
      for (const a of [0.2, 1.3, 2.4]) beam([FIRE[0] - Math.cos(a) * 0.17, 0.02, FIRE[2] - Math.sin(a) * 0.13], [FIRE[0] + Math.cos(a) * 0.17, 0.1, FIRE[2] + Math.sin(a) * 0.13], 0.024, "wood");
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 2 * Math.PI;
        rock(kit, [FIRE[0] + Math.cos(a) * 0.23, 0.02, FIRE[2] + Math.sin(a) * 0.18], [0.055, 0.045, 0.05], i, "stone");
      }
      for (const [x, z] of [[0.62, 0.75], [-0.55, 0.98], [0.35, 1.35]]) rock(kit, [x, 0.03, z], [0.024, 0.014, 0.02], 1, "shell", 0.1);
    };
    const sky = createSky(kit, (x, y, T, band) => (y < HZ ? null : band)); // the sea covers the rest

    /* The sea, from the horizon to the waterline. A third of its rows are
       worked out each frame, the rest are as they were. */
    const SEA_ROWS = 78;
    const SEA_PARTS = 3;
    const water = new Float32Array(SEA_ROWS * W * 3);
    const wet = new Uint8Array(SEA_ROWS * W);
    let seaFrame = 0;
    let seaLit = null;
    const drawSea = (f, T, t) => {
      const all = T !== seaLit;
      seaLit = T;
      seaFrame++;
      const light = T.amb.map((v, i) => clamp(v * 1.05 + T.col[i] * 0.5));
      const glare = T.day ? mix3([1, 0.96, 0.8], T.low, 0.35) : [0.75, 0.82, 1];
      for (let y = HZ; y < HZ + SEA_ROWS; y++) {
        if (!all && (y + seaFrame) % SEA_PARTS) continue;
        const d = (CAM.f * (CAM.y - SEA)) / (y + 0.5 - HZ); // metres off
        const z = CAM.z - d;
        const near = smoothstep(26, 8, d);
        for (let x = 0; x < W; x++) {
          const o = (y - HZ) * W + x;
          wet[o] = 0;
          const wx = ((x + 0.5 - W / 2) * d) / CAM.f;
          // the waterline comes and goes
          const edge = SHORE + 0.62 + 0.3 * Math.sin(t * 0.55) + 0.22 * Math.sin(wx * 1.7 + t * 0.4) + 0.12 * noise(wx * 4, t * 0.3);
          if (z > edge || !f.visible([wx, SEA, z])) continue;
          let c = mix3(P.deep, P.sea, near);
          c = mix3(c, P.shallow, Math.round(smoothstep(SHORE - 5.5, SHORE + 0.4, z) * 5) / 5);
          const swell = noise(wx * 0.9 + t * 0.25, z * 1.5 + t * 0.55);
          if (swell > 0.62) c = mix3(c, P.shallow, 0.35);
          else if (swell < 0.3) c = mix3(c, P.deep, 0.3);
          c = [c[0] * light[0], c[1] * light[1], c[2] * light[2]];
          c = mix3(c, T.low, 0.34 * (1 - near) + 0.1);
          // light on the water under the sun or moon
          const spread = 9 + (y - HZ) * 0.45;
          if (Math.abs(x - T.orb[0]) < spread && noise(x * 0.5 + 3, y * 1.4 - t * 2.4) > 0.6) c = mix3(c, glare, 0.75);
          const foam = edge - z;
          const waves = z / 2.6 - t * 0.12 + 0.08 * Math.sin(wx * 0.9);
          const wave = Math.floor(waves);
          if (foam < 0.12 + 0.1 * noise(wx * 6, t)) c = mix3(P.foam.map((v, i) => v * light[i]), P.foam, 0.35);
          else if (z > SHORE - 9 && waves - wave < 0.1 && noise(wx * 1.1, wave * 5) > 0.45) c = P.foam.map((v, i) => v * light[i]);
          wet[o] = 1;
          water.set(c, o * 3);
        }
      }
      for (let o = 0; o < wet.length; o++) if (wet[o]) for (let i = 0; i < 3; i++) f.frame[(HZ * W + o) * 3 + i] = water[o * 3 + i];
    };
    const FRONDS = Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * 2 * Math.PI + 0.3;
      return { a, len: 0.95 + 0.25 * hash(i, 2), rise: 0.34 + 0.22 * hash(i, 5), c: [P.frond, P.frondB, P.frondC][i % 3] };
    });
    const drawPalm = (f, light, t, wind) => {
      for (const { a, len, rise, c } of FRONDS) {
        const sway = wind * 0.07 * Math.sin(t * 1.3 + a * 2);
        const spine = (u) => [
          PALM.top[0] + Math.cos(a) * len * u + sway * u,
          PALM.top[1] + rise * Math.sin(u * 2.1) * 1.05 - 0.75 * u * u + sway * 0.5 * u,
          PALM.top[2] + Math.sin(a) * len * u * 0.7,
        ];
        for (let n = 1; n < 15; n++) {
          const u = n / 15;
          const [p, q] = [spine(u - 0.06), spine(u + 0.05)];
          const long = 0.3 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12));
          const flutter = wind * 0.02 * Math.sin(t * 4 + n + a * 5);
          for (const s of [-1, 1]) {
            const tip = [(p[0] + q[0]) / 2 + Math.cos(a) * 0.1 - Math.sin(a) * s * long * 0.55, (p[1] + q[1]) / 2 - long * 0.62 + flutter, p[2] + Math.cos(a) * s * long * 0.5];
            const k = s > 0 ? 1 : 0.8;
            f.tri(p, q, tip, [c[0] * light[0] * k, c[1] * light[1] * k, c[2] * light[2] * k]);
          }
        }
      }
    };

    const climber = homeClimber();
    let shown = false;
    const animate = (f, T, t, wind, show) => {
      sky(f, T, t, T.orb);
      drawSea(f, T, t);
      const light = T.amb.map((v, i) => clamp(v + T.col[i] * 0.6));
      drawPalm(f, light, t, wind);
      // a sail far out, gulls nearer
      const boat = 26 + ((t * 0.35) % 60);
      const sail = mix3([light[0], light[1], light[2]], T.low, 0.3);
      for (let j = 0; j < 9; j++) for (let i = 0; i <= j * 0.55; i++) f.pixel(Math.floor(boat) + i, HZ - 8 + j, sail);
      for (let i = -2; i < 6; i++) f.pixel(Math.floor(boat) + i, HZ + 1, P.crack);
      if (T.day)
        for (let i = 0; i < 3; i++) {
          const x = Math.floor(((t * 7 + i * 47) % 320) - 40);
          const y = Math.floor(112 + i * 13 + Math.sin(t * 0.8 + i) * 5);
          const up = Math.sin(t * 5 + i * 2) > 0 ? 1 : 0;
          for (const [dx, dy] of [[0, 0], [1, 0], [-1, -up], [2, -up], [-2, -up * 2], [3, -up * 2]]) if (f.isClear((y + dy) * W + x + dx)) f.pixel(x + dx, y + dy, [0.96, 0.96, 0.98]);
        }
      if (T.lamps > 0) drawFire(f, FIRE, t, T.lamps);
      if (!show) return;
      if (show.chest) drawChest(f, show.chest, HOME_CHEST, t, wind);
      const tint = outdoorTint(T);
      if (shown) climber(f, show, t, wind, tint.map((v, i) => Math.min(1, v + T.lamps * [0.3, 0.12, 0][i])));
      shown = true;
    };
    return {
      ...{ materials, build, animate },
      timeOfDay: homeTime,
      sunArea: { center: [0, 0.8, -2.4], radius: 6 },
      shades: 60,
    };
  });

/* ---- a climbing gym ---- */
/* A flat piece of climbing wall between four corners (bottom left, bottom
   right, top right, top left). `at(u, v, off)` is a point on it, in metres
   from its bottom left corner, and `uv` goes the other way. */
const wallFacet = (corners) => {
  const [a, b, , d] = corners;
  const right = normalize(sub(b, a));
  const lean = sub(d, a);
  const up = normalize(lean.map((v, i) => v - dot(lean, right) * right[i]));
  const out = cross(right, up);
  return {
    corners,
    axes: [right, up, out],
    at: (u, v, off = 0) => a.map((p, i) => p + right[i] * u + up[i] * v + out[i] * off),
    uv: (x, y, z) => {
      const p = sub([x, y, z], a);
      return [dot(p, right), dot(p, up)];
    },
  };
};
const GYM_MESHES = {};
/* Bolts one of HOLD_SHAPES onto a facet. */
const boltOn = ({ tri, part }, facet, [shape, u, v, cm, mat, turn = 0]) => {
  const { points, triangles, width, height } = (GYM_MESHES[shape] = GYM_MESHES[shape] || meshFromHeight(HOLD_SHAPES[shape], 15));
  const k = cm / 100 / Math.max(width, height);
  const [cos, sin] = [Math.cos(turn) * k, Math.sin(turn) * k];
  const at = (i) => {
    const [x, y, z] = points.subarray(i * 3, i * 3 + 3);
    return facet.at(u + x * cos - y * sin, v + x * sin + y * cos, z * k + 0.004);
  };
  part();
  for (let i = 0; i < triangles.length; i += 3) tri(at(triangles[i]), at(triangles[i + 1]), at(triangles[i + 2]), mat);
};

const createGym = () =>
  createScene(HOME_VIEW, (kit) => {
    const { part, quad, box, beam } = kit;
    const back = -4.2;
    const P = hexColors({
      cream: "#e6dcc8", creamB: "#dccfb8", navy: "#33427e", navyB: "#2c3a70", coral: "#f0694f", mint: "#3fb3a2", sun: "#f5b83a",
      kick: "#2a2540", brick: "#7d4a48", brickB: "#6f4042", mortar: "#4d3038", mat: "#3d5aa8", matB: "#36509a", seam: "#22305f",
      strip: "#f5b83a", steel: "#4b5068", black: "#1b1730", board: "#2b2838", boardB: "#26232f", wood: "#b5764a", woodD: "#7c4a34",
      white: "#f2ede2", red: "#e5343a", blue: "#2f86dc", green: "#46b058", yellow: "#ffc53d", pink: "#ff4d8d", orange: "#ff8330", purple: "#9a5fe0",
      grip: "#d8cfc0", bottle: "#3de0e0", chalk: "#fbf8f0", lampOn: "#fff0c4",
    });
    const PLAIN = "kick steel black wood woodD white red blue green yellow pink orange purple grip bottle chalk lampOn coral navy strip".split(" ");

    // The walls, from the left round to the right, on a dark kickboard.
    const low = 0.32;
    const foot = [[-1.72, -0.9], [-1.42, -3.1], [0.1, -3.55], [1.05, -3.1], [2.1, -3.3]];
    const head = [[-1.02, 3.2, -0.75], [-0.86, 3.35, -2.75], [0.2, 3.35, -3.25], [1.1, 3.0, -2.75], [2.1, 3.0, -2.95]];
    const facets = [0, 1, 2, 3].map((i) => wallFacet([[foot[i][0], low, foot[i][1]], [foot[i + 1][0], low, foot[i + 1][1]], head[i + 1], head[i]]));
    // Bolt holes, sheet joints, and what's painted on: `paint(u, v)` may
    // give another color.
    const plywood = (facet, tone, toneB, paint) => (x, y, z) => {
      const [u, v] = facet.uv(x, y, z);
      if ((u + 9) % 1.22 < 0.014 || (v + 9.4) % 1.22 < 0.014) return mix3(tone, P.black, 0.35);
      const own = paint(u, v) || (noise(u * 2, v * 5) > 0.55 ? toneB : tone);
      const [bu, bv] = [((u + 9) % 0.2) - 0.1, ((v + 9) % 0.2) - 0.1];
      return Math.hypot(bu, bv) < 0.013 ? mix3(own, P.black, 0.45) : own;
    };
    // The light board, tilted out over the mats on the right. Its corners
    // make a true rectangle, or its holds would stray off it.
    const led = wallFacet([[0.82, 0.34, -2.35], [1.78, 0.34, -1.8], [1.457, 2.56, -1.236], [0.497, 2.56, -1.786]]);
    const [ledW, ledH] = [1.1, 2.3];
    const GRID = [];
    for (let row = 0; row < 11; row++)
      for (let col = 0; col < 6; col++)
        GRID.push([0.1 + col * 0.18 + (row % 2) * 0.045 - 0.02, 0.18 + row * 0.195]);

    const materials = {
      mat: (x, y, z) => {
        if (Math.abs(((x + 9.65) % 1.3) - 0.65) > 0.642 || (z + 9) % 1.6 < 0.022) return P.seam;
        return noise(x * 1.7 + 4, z * 2.3 + 7) > 0.55 ? P.matB : P.mat;
      },
      brick: (x, y) => {
        const row = Math.floor(y / 0.09);
        if ((y / 0.09) % 1 < 0.14 || ((x + 9 + (row % 2) * 0.12) / 0.24) % 1 < 0.06) return P.mortar;
        return hash(row, Math.floor((x + 9 + (row % 2) * 0.12) / 0.24)) > 0.5 ? P.brick : P.brickB;
      },
      wall0: plywood(facets[0], P.navy, P.navyB, (u, v) => (Math.abs(v - 0.5 - u * 0.75) < 0.17 ? P.coral : Math.abs(v - 0.98 - u * 0.75) < 0.07 ? P.sun : null)),
      wall1: plywood(facets[1], P.cream, P.creamB, (u, v) => (Math.hypot(u - 0.1, v - 2.55) < 0.62 ? P.coral : v < 0.5 - u * 0.3 ? P.mint : null)),
      wall2: plywood(facets[2], P.mint, P.mint, (u, v) => (v > 1.5 + u * 0.9 ? P.navy : null)),
      wall3: plywood(facets[3], P.cream, P.creamB, (u, v) => (v > 2.1 - u * 0.4 ? P.sun : null)),
      led: (x, y, z) => {
        const [u, v] = led.uv(x, y, z);
        return Math.abs(u - 0.55) < 0.008 || Math.abs(v - 1.15) < 0.008 ? P.black : noise(u * 4, v * 4) > 0.5 ? P.board : P.boardB;
      },
      ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
    };

    const WINDOW = { x0: -1.5, x1: 1.5, y0: 3.5, y1: 4.2, z: back };
    const LAMPS = [[-0.7, 2.86, -1.5], [0.12, 2.86, -1.5], [0.94, 2.86, -1.5]];
    // Routes, one color each: [shape, across, up, cm, color, turn]
    const ROUTES = [
      [ // left, up the overhang
        ["jug", 0.35, 0.62, 26, "yellow"], ["crescent", 0.72, 1.05, 30, "yellow", 0.4], ["sloper", 0.42, 1.52, 30, "yellow"], ["pinch", 0.86, 1.86, 24, "yellow", 0.3], ["bucket", 0.6, 2.3, 26, "yellow"], ["jug", 0.95, 2.72, 28, "yellow"],
        ["wedge", 1.3, 0.45, 34, "pink"], ["crimp", 1.18, 0.92, 24, "pink", 0.2], ["twin", 1.5, 1.38, 32, "pink"], ["pocket", 1.25, 1.88, 26, "pink"], ["sloper", 1.62, 2.28, 34, "pink"], ["jug", 1.36, 2.72, 26, "pink"],
        ["chip", 0.95, 0.3, 15, "white"], ["chip", 1.72, 0.85, 14, "white", 1], ["crimp", 1.8, 1.75, 20, "white"],
      ],
      [
        ["jug", 0.2, 0.75, 24, "blue"], ["wedge", 0.42, 1.2, 32, "blue", 0.5], ["pinch", 0.18, 1.72, 24, "blue"], ["crescent", 0.5, 2.15, 30, "blue"], ["bucket", 0.24, 2.62, 24, "blue"],
        ["sloper", 0.8, 0.5, 34, "red"], ["crimp", 0.72, 2.5, 22, "red"], ["twin", 1.02, 2.72, 28, "red"], ["jug", 1.35, 2.5, 24, "red"],
      ],
      [
        ["sloper", 0.3, 2.3, 32, "orange"], ["jug", 0.7, 2.62, 26, "orange"], ["wedge", 0.55, 1.4, 34, "yellow"], ["pocket", 0.3, 0.8, 24, "orange"],
      ],
      [
        ["crescent", 0.32, 2.35, 30, "purple"], ["jug", 0.62, 1.9, 24, "purple"], ["sloper", 0.28, 1.4, 32, "green"], ["bucket", 0.6, 2.62, 24, "green"], ["twin", 0.55, 0.9, 30, "purple"],
      ],
    ];

    const build = () => {
      part();
      quad([-2.6, 0, 3.4], [2.6, 0, 3.4], [2.6, 0, back], [-2.6, 0, back], "mat");
      part();
      quad([-2.6, 0, back], [2.6, 0, back], [2.6, WINDOW.y0, back], [-2.6, WINDOW.y0, back], "brick");
      for (const s of [-1, 1]) quad([s * 2.6, WINDOW.y0, back], [s * WINDOW.x1, WINDOW.y0, back], [s * WINDOW.x1, 5, back], [s * 2.6, 5, back], "brick");
      quad([WINDOW.x0, WINDOW.y1, back], [WINDOW.x1, WINDOW.y1, back], [WINDOW.x1, 5, back], [WINDOW.x0, 5, back], "brick");
      windowFrame(kit, { ...WINDOW, x1: 0 });
      windowFrame(kit, { ...WINDOW, x0: 0 });

      facets.forEach((facet, i) => {
        part();
        quad(...facet.corners, `wall${i}`);
        part();
        const [a, b] = facet.corners;
        quad([a[0], 0, a[2]], [b[0], 0, b[2]], b, a, "kick");
        beam(facet.corners[3], facet.corners[2], 0.035, "steel");
        ROUTES[i].forEach((hold) => boltOn(kit, facet, hold));
      });

      // the light board, its frame and its holds
      part();
      quad(...led.corners, "led");
      for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 0]]) beam(led.corners[p], led.corners[q], 0.035, "steel");
      const [, , tr, tl] = led.corners;
      for (const c of [tl, tr]) beam(c, [c[0], c[1] - 0.05, c[2] - 1.5], 0.025, "steel");
      GRID.forEach(([u, v], i) => {
        if (u < ledW - 0.05) boltOn(kit, led, [["crimp", "jug", "chip", "pinch", "sloper", "wedge"][Math.floor(hash(i, 4) * 6)], u, v, 9 + 5 * hash(i, 5), i % 3 ? "grip" : "wood", hash(i, 6) * 1.6 - 0.8]);
      });

      // the lights on their rail
      for (const dy of [0, 0.16]) beam([-2.4, 3.1 + dy, -1.55], [2.4, 3.1 + dy, -1.55], 0.018, "steel");
      for (let i = 0; i < 16; i++) beam([-2.4 + i * 0.3, 3.1 + (i % 2) * 0.16, -1.55], [-2.1 + i * 0.3, 3.1 + ((i + 1) % 2) * 0.16, -1.55], 0.01, "steel");
      for (const [x, y, z] of LAMPS) {
        beam([x, y + 0.24, z - 0.05], [x, y + 0.12, z], 0.014, "black");
        beam([x, y + 0.15, z], [x, y, z + 0.03], 0.05, "black", 0.085);
        beam([x, y, z + 0.03], [x, y - 0.015, z + 0.032], 0.07, "lampOn", 0.07, { glow: "lamp" });
      }

      // weights, a chalk bucket and a brush by the left wall
      const bell = (x, z, r, mat) => {
        rock(kit, [x, r, z], [r, r, r * 0.95], 3, mat, 0.02);
        beam([x - r * 0.62, r * 1.5, z], [x - r * 0.5, r * 2.35, z], 0.014, "steel");
        beam([x + r * 0.62, r * 1.5, z], [x + r * 0.5, r * 2.35, z], 0.014, "steel");
        beam([x - r * 0.55, r * 2.35, z], [x + r * 0.55, r * 2.35, z], 0.017, "steel");
      };
      bell(-0.98, -1.0, 0.11, "red");
      bell(-1.16, -1.5, 0.09, "yellow");
      const bucket = [-0.72, 0, -0.52];
      beam(bucket, [bucket[0], 0.21, bucket[2]], 0.08, "navy", 0.1);
      beam([bucket[0], 0.13, bucket[2]], [bucket[0], 0.17, bucket[2]], 0.095, "strip", 0.098);
      rock(kit, [bucket[0], 0.205, bucket[2]], [0.09, 0.05, 0.09], 8, "chalk", 0.4);
      beam([bucket[0] + 0.03, 0.2, bucket[2]], [bucket[0] + 0.13, 0.42, bucket[2]], 0.011, "wood");
      box(bucket[0] + 0.1, bucket[0] + 0.17, 0.4, 0.45, bucket[2] - 0.02, bucket[2] + 0.02, "white");
      // a bench under the light board, with a bottle on it
      box(0.72, 1.6, 0.32, 0.37, -1.05, -0.72, "wood");
      for (const x of [0.78, 1.45]) box(x, x + 0.05, 0, 0.32, -1.02, -0.75, "steel");
      beam([0.84, 0.37, -0.9], [0.84, 0.55, -0.9], 0.032, "bottle");
      beam([0.84, 0.55, -0.9], [0.84, 0.59, -0.9], 0.018, "black");
    };

    const lamps = [
      { p: [-0.7, 3.5, 2.2], aim: [0.15, 0.5, -1.6], power: 1.05, inner: 0.6, outer: 1.2, falloff: 0.03, color: [1, 0.94, 0.84] },
      { p: [0.1, 3.75, -0.6], aim: [-0.35, 1.1, -3.2], power: 0.72, inner: 0.8, outer: 1.5, falloff: 0.12, color: [1, 0.86, 0.66] },
    ];
    const extraLight = (p, n, T, out) => {
      const [x, y, z] = sub([0, 3.8, back + 0.1], p);
      const d2 = 1 + x * x + y * y + z * z;
      const facing = Math.max(0, (n[0] * x + n[1] * y + n[2] * z) / Math.sqrt(d2)) * 0.6 + 0.4;
      const w = ((T.day ? 1.7 : 0.3) * facing) / d2;
      for (let i = 0; i < 3; i++) out[i] += T.low[i] * w;
    };

    /* What the light board shows: a new problem every few seconds, one hold
       at a time from the bottom. */
    const LED_COLORS = [hexColor("#46f07a"), hexColor("#4aa8ff"), hexColor("#ff5cc8")];
    const problem = (n) => {
      const rows = [0, 2, 3, 5, 6, 8, 10];
      let col = 1 + Math.floor(hash(n, 1) * 4);
      return rows.map((row, i) => {
        col = Math.max(0, Math.min(5, col + Math.round((hash(n, i, 2) - 0.5) * 4)));
        return [row * 6 + col, LED_COLORS[i < 2 ? 0 : i === rows.length - 1 ? 2 : 1]];
      });
    };
    const climber = homeClimber();
    let shown = false;
    const animate = (f, T, t, wind, show) => {
      drawWindowView(f, kit.project, WINDOW, T, t);
      for (const p of LAMPS) f.halo([p[0], p[1], p[2] + 0.03], 17, [1, 0.8, 0.5], 0.2);
      const turn = wind ? t / 7 : 3.9;
      const lit = (turn % 1) * 9;
      problem(Math.floor(turn)).forEach(([i, color], k) => {
        if (lit < k * 0.5) return;
        const [u, v] = GRID[i];
        for (let a = 0; a < 22; a++) f.point(led.at(u + 0.085 * Math.cos(a * 0.286), v + 0.085 * Math.sin(a * 0.286), 0.05), color);
        f.halo(led.at(u, v), 13, color, 0.45);
      });
      // chalk hanging in the light
      for (let i = 0; i < 22; i++) {
        const p = [-1.1 + 2.2 * hash(i, 1) + 0.12 * Math.sin(t * 0.3 + i), (2.9 * hash(i, 2) + 90 - t * 0.04) % 2.9, -2 + 2 * hash(i, 3)];
        f.point(p, [1, 0.96, 0.88], 0.28 + 0.2 * Math.sin(t + i));
      }
      if (!show) return;
      if (show.chest) drawChest(f, show.chest, HOME_CHEST, t, wind);
      if (shown) climber(f, show, t, wind);
      shown = true;
    };
    return {
      ...{ materials, build, animate, lamps, extraLight },
      timeOfDay: (h) => {
        const T = roomTime(h);
        return { ...T, amb: T.amb.map((v) => v * 0.62 + 0.03) };
      },
      glow: () => [1, 0.94, 0.76, 0.95],
      skyFill: 0.2,
      bounce: 0,
      shades: 60,
      lampSkips: ["lampOn", "steel", "black"],
    };
  });

/* ---- the final ---- */
/* The people watching: the climber's own figure in other clothes, seen from
   behind. A few are drawn, and the ones further off are shrunk from those. */
const FAN_SIZES = [[64, 4], [44, 7]]; // pixels per metre, and how many people
const FAN_POSES = ["stand", "cheer", "wave"];
const FAN_FROM = 0.6; // metres above their feet where the picture starts
const FAN_HAIR = ["short", "long", "bun", "curly", "beanie", "short", "buzz", "hijab", "long", "short", "curly", "bun", "hijab", "short", "beanie", "long"];
const fanLook = (n) => {
  const pick = (list, salt) => list[Math.floor(hash(n, salt, 5) * list.length)];
  const cloth = CLOTH_COLORS.filter((_, i) => i !== 11);
  return {
    ...DEFAULT_LOOK,
    ...{ skin: pick(SKINS, 1), hair: FAN_HAIR[n % 16], hairColor: HAIR_COLORS[[1, 4, 2, 0, 3, 3, 1, 0, 5, 0, 7, 2, 0, 4, 1, 3][n % 16]], bottomColor: pick(cloth, 6) },
    ...{ coverColor: pick(cloth, 3), topColor: cloth[(n * 5 + 2) % cloth.length], top: ["tee", "hoodie", "tank", "long", "tee"][n % 5] },
  };
};
/* Someone from behind, from `from` metres above their feet up. Yields between
   pieces, and returns one picture per pose. In the crowd heads are drawn a bit
   smaller (`big`), or they'd hide everybody behind them. */
const drawFromBehind = function* (look, poses, scale, { from = 0, turn = 0, roll = 0, big = 1 }) {
  const tall = 1.95 - from;
  const [w, h] = [Math.round(scale * 1.5), Math.round(scale * tall)];
  const feet = h + from * scale;
  const view = { w, h, scale, light: [-0.45, 0.8, 0.5], turn: Math.PI + turn, roll };
  const neck = [Math.round(w / 2 + CLIMBER_HEAD[1] * Math.sin(roll) * scale), Math.round(feet - CLIMBER_HEAD[1] * Math.cos(roll) * scale)];
  const head = drawFigure(climberHead(look), { ...view, scale: scale * big, origin: [neck[0], neck[1] + Math.round((1 - big) * 0.2 * scale)], nod: 0.06 }).pixels;
  yield;
  const drawn = [];
  for (const pose of poses) {
    const { pixels } = drawFigure(climberBody(look, { ids: "" }, pose), { ...view, origin: [w / 2, feet], nod: -0.06, casters: [egg(CLIMBER_HEAD, [0.2, 0.2, 0.2])] });
    // arms held up go in front of the head, seen from here
    head.forEach((c, o) => c && (pixels[o] = c));
    drawn.push({ w, h, from: Math.round(from * scale), pixels });
    yield;
  }
  return drawn;
};
/* The crowd is kept to nearly one shade, so it stays behind the climber and
   the wall. `own` is how much of someone's own color is left. */
const CROWD_SHADE = [0.66, 0.68, 0.9];
const muted = (c, own) => {
  const light = 0.12 + 0.8 * (0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]);
  return CROWD_SHADE.map((v, i) => lerp(v * light, c[i], own));
};
/* A picture as a flat list, [x, y, r, g, b] for each pixel, measured from
   between the feet, and shrunk `by` times. */
const pixelList = ({ w, h, from, pixels }, by = 1, own = 1) => {
  const list = [];
  for (let y = 0; y < Math.floor(h / by); y++)
    for (let x = 0; x < Math.floor(w / by); x++) {
      const seen = [];
      for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) seen.push(pixels[(h - 1 - (y * by + j)) * w + x * by + i]);
      const solid = seen.filter(Boolean);
      if (solid.length * 2 >= by * by) list.push(x - Math.floor(w / by / 2), -Math.round(from / by) - y, ...muted([0, 1, 2].map((i) => solid.reduce((sum, c) => sum + c[i], 0) / solid.length), own));
    }
  return Float32Array.from(list);
};
/* Everyone, made in steps and then kept: `sizes` for the crowd, biggest
   first, each { k, people: [[a list per pose], ...] }; the two who stand
   next to the climber; and the ones on the wall. */
const CAST = {};
const castFinal = function* () {
  if (CAST.sizes) return;
  const drawn = [];
  for (const [i, [scale, count]] of FAN_SIZES.entries()) {
    drawn.push([]);
    for (let n = 0; n < count; n++) drawn[i].push(yield* drawFromBehind(fanLook(i * 4 + n), FAN_POSES, scale, { from: FAN_FROM, big: 0.84, turn: hash(n, i, 8) * 0.9 - 0.45 }));
  }
  const sizes = [];
  for (const by of [1, 2, 3])
    for (const [i, [scale]] of FAN_SIZES.entries()) {
      sizes.push({ k: scale / by, people: drawn[i].map((poses) => poses.map((p) => pixelList(p, by, 0.14))) });
      yield;
    }
  const friend = yield* drawFromBehind({ ...DEFAULT_LOOK, skin: SKINS[1], hair: "bun", hairColor: HAIR_COLORS[3], topColor: "#2fb5a8", top: "tank", bottomColor: "#3a3850" }, ["stand", "cheer"], 112, { turn: 0.35 });
  const kid = yield* drawFromBehind({ ...DEFAULT_LOOK, skin: SKINS[5], hair: "beanie", coverColor: "#ffc53d", topColor: "#3a8fe0", top: "hoodie", bottom: "shorts", bottomColor: "#8d3f6a" }, ["stand", "cheer"], 78, { turn: -0.3 });
  const climbers = [];
  for (const [n, topColor] of ["#ffc53d", "#ff4d8d", "#f0e6d8", "#2fb5a8"].entries()) {
    const look = { ...fanLook(n * 3 + 1), hair: ["bun", "short", "long", "curly"][n], topColor, top: "tank", bottom: n % 2 ? "shorts" : "pants", bottomColor: "#3a3850" };
    const [reach] = yield* drawFromBehind(look, ["reach"], 40, { roll: 0.2 });
    const [joy] = yield* drawFromBehind(look, ["cheer"], 40, {});
    climbers.push([reach, joy].map((p) => pixelList(p, 2)));
  }
  Object.assign(CAST, { sizes, friend: friend.map((p) => pixelList(p, 1, 0.45)), kid: kid.map((p) => pixelList(p, 1, 0.45)), climbers });
};

const FINAL = {
  edge: -0.5, // where the bank we stand on drops away
  stage: -0.4, // height of the mats under the wall
  top: 5.05, // of the wall
  front: -20.6, // of the stage
  roof: -19.6, // of the roof over it
};
const LAWN = -1.95; // the ground the crowd stands on
/* Their rows, furthest first, by how many pixels a metre is there. */
const FINAL_ROWS = [20, 21, 22.2, 23.4, 24.8, 26.4, 28.4, 31, 34.5, 39, 45, 53, 64];
const createFinal = () =>
  createScene(HOME_VIEW, (kit) => {
    const { W, H, CAM, part, quad, tri, box, beam, project } = kit;
    const { edge, stage, top, front } = FINAL;
    const P = hexColors({
      grass: "#62a544", grassB: "#54963f", grassC: "#76b64b", paving: "#7d7688", pavingB: "#726b7e", stone: "#a9a5b0", stoneB: "#928e9e", grout: "#6f6a80",
      sheet: "#dfe2e2", sheetB: "#d3d8d9", sheetC: "#e9ebea", wash: "#a5d0d0", washB: "#c3dedd", ink: "#22203a", black: "#1f1d2c", coal: "#3f3e4e", steel: "#5a607a", awning: "#eceae6", under: "#2c2b40",
      sun: "#f5b531", red: "#e8443c", blue: "#2b7fd0", plum: "#b52a68", white: "#f4efe6", mint: "#3de0a0", pink: "#ff4d8d", coral: "#f2694c", violet: "#8a5cf0", lampOn: "#fff4d2",
      mat: "#d9dadd", seam: "#a7a9b4", pad: "#e8743c", padB: "#2a2747", mtn: "#7d8fc4", mtnB: "#6678b0", snow: "#eef3fa", trees: "#3f7a52",
    });

    /* The wall is one smooth sheet, after the one in Innsbruck: it swells and
       hollows gently from left to right, and leans out further here, less
       there. */
    const tall = top - stage;
    const wallZ = (x, y) => {
      const v = clamp((y - stage) / tall);
      const lean = 1.05 + 0.6 * Math.sin(x * 0.55 + 0.5) + 0.2 * Math.sin(x * 1.2 + 2);
      return -23.4 + 0.35 * Math.cos(x * 0.45 + 0.4) + lean * (0.4 * v + 0.6 * v * v);
    };
    /* The flat bit of wall that touches it at a point, for bolting things on. */
    const facetAt = (x, y) => {
      const p = (dx, dy) => [x + dx, y + dy, wallZ(x + dx, y + dy)];
      return wallFacet([p(0, 0), p(0.1, 0), p(0.1, 0.1), p(0, 0.1)]);
    };
    // The problems, one color each, from the bottom: [shape, x, y, cm, turn]
    // or, for a volume, [half as wide, half as tall, x, y, turn].
    const PROBLEMS = [
      ["sun", [["sloper", -4.8, 0.5, 80], ["wedge", -4.2, 1.35, 75, 0.5], ["jug", -4.75, 2.25, 60], ["sloper", -4.1, 3.05, 85], ["bucket", -4.5, 3.95, 70]]],
      ["coal", [[0.22, 0.5, -2.75, 0.6, 0.3], [0.2, 0.42, -2.2, 1.45, -0.2], [0.24, 0.55, -2.75, 2.35, 0.15], [0.2, 0.42, -2.1, 3.1, 0.5], [0.3, 0.32, -2.5, 3.95, 0]]],
      ["blue", [["wedge", 2.15, 0.5, 80], ["sloper", 2.75, 1.35, 75], ["jug", 2.1, 2.25, 60], ["wedge", 2.75, 3.05, 80, 0.6], ["bucket", 2.3, 3.95, 70]]],
      ["plum", [[0.2, 0.42, 4.15, 0.6, -0.4], [0.24, 0.4, 4.75, 1.45, 0.2], [0.2, 0.5, 4.15, 2.35, 0.3], [0.22, 0.4, 4.75, 3.1, -0.3], [0.28, 0.3, 4.4, 3.95, 0]]],
    ];
    // The way up each of them, [x, y].
    const HOLDS = PROBLEMS.map(([, holds]) => holds.map((h) => (typeof h[0] === "string" ? [h[1], h[2]] : [h[2], h[3]])));
    const SCREWED_ON = [["crimp", -3.45, 2.1, 30, "red"], ["chip", -1.3, 3.6, 26, "sun"], ["jug", -0.5, 4.0, 45, "sun"], ["sloper", 0.7, 3.75, 60, "blue"], ["pinch", 1.35, 2.9, 40, "red"], ["chip", 3.45, 3.7, 26, "sun"], ["crimp", 3.4, 1.5, 30, "red"], ["sloper", 5.6, 3.4, 60, "sun"], ["jug", -5.7, 2.9, 50, "blue"], ["chip", -3.4, 4.0, 24, "blue"]];
    const PLAIN = "ink steel black coal awning under lampOn sun red blue plum pad padB".split(" ");
    const materials = {
      ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
      grass: (x, y, z) => {
        const patch = noise(x * 0.9 + 3, z * 0.8) * 0.6 + noise(x * 4, z * 3) * 0.4;
        const tone = patch + (hash(Math.floor(x * 74), Math.floor(z * 34)) - 0.5) * 0.24;
        return tone > 0.6 ? P.grassC : tone > 0.4 ? P.grass : P.grassB;
      },
      kerb: (x, y, z) => ((x + 9 + (y < -0.12 ? 0.2 : 0)) % 0.62 < 0.02 ? P.grout : noise(x * 6, y * 8 + z * 9) > 0.55 ? P.stone : P.stoneB),
      ground: (x, y, z) => (noise(x * 2, z * 2) > 0.5 ? P.paving : P.pavingB),
      mats: (x) => ((x + 9.4) % 2.4 < 0.07 ? P.seam : P.mat),
      // a long pale wedge runs across it, and small signs line the top and foot
      wall: (x, y) => {
        if (y > top - 0.36 || y < stage + 0.3) {
          const at = (x + 20) / 0.62;
          const lit = hash(Math.floor(at), y > 2 ? 1 : 2);
          const line = Math.abs(y - (y > 2 ? top - 0.18 : stage + 0.14)) < 0.075;
          return line && at % 1 < 0.35 + 0.4 * hash(Math.floor(at), 3) && lit > 0.3 ? (lit > 0.86 ? P.red : lit > 0.74 ? P.blue : P.ink) : P.sheetC;
        }
        const rise = 0.35 + (x + 7.5) * 0.31;
        if (y > rise && y < rise + 0.95 - 0.055 * (x + 7.5)) return P.wash;
        if (y < 2.6 - (x + 7.5) * 0.36 || y < (x - 3.4) * 0.8) return P.washB;
        return (x + 10) % 2.5 < 0.05 ? P.sheetB : P.sheet;
      },
    };

    const build = () => {
      part();
      quad([-3, 0, 3.4], [3, 0, 3.4], [3, 0, edge], [-3, 0, edge], "grass");
      box(-3, 3, -0.1, 0.035, edge - 0.22, edge, "kerb");
      part();
      quad([-3, -2.4, edge - 0.2], [3, -2.4, edge - 0.2], [3, -0.1, edge - 0.2], [-3, -0.1, edge - 0.2], "kerb");
      part();
      quad([-12, LAWN, -0.6], [12, LAWN, -0.6], [12, LAWN, -24], [-12, LAWN, -24], "ground");
      // the stage and its mats
      box(-10, 10, -3, stage - 0.35, -24, front, "ink");
      box(-10, 10, stage - 0.35, stage, -24, front + 0.02, "mats");
      part();
      const [across, up] = [96, 42]; // fine enough not to show its facets
      const at = (i, j) => {
        const [x, y] = [-9.6 + i * 0.2, stage + (tall * j) / up];
        return [x, y, wallZ(x, y)];
      };
      for (let i = 0; i < across; i++) for (let j = 0; j < up; j++) quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), "wall");
      const volume = (x, y, w, h, turn, mat) => {
        const facet = facetAt(x, y);
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const spot = (u, v, out) => facet.at(u * cos - v * sin, u * sin + v * cos, out);
        const corner = [[-1, -0.7], [0.3, -1], [1, 0.5], [-0.4, 1]].map(([u, v]) => spot(u * w * 1.3, v * h * 1.15, 0.02));
        const tip = spot(w * 0.2, h * 0.2, 0.34);
        part();
        corner.forEach((c, i) => tri(c, corner[(i + 1) % 4], tip, mat));
      };
      PROBLEMS.forEach(([mat, holds]) =>
        holds.forEach((hold) => {
          if (typeof hold[0] !== "string") return volume(hold[2], hold[3], hold[0], hold[1], hold[4], mat);
          const [shape, x, y, cm, turn = 0] = hold;
          boltOn(kit, facetAt(x, y), [shape, 0, 0, cm, mat, turn]);
        })
      );
      SCREWED_ON.forEach(([shape, x, y, cm, mat], i) => boltOn(kit, facetAt(x, y), [shape, 0, 0, cm, mat, i]));
      // black cloth behind it, and the roof with its lights
      box(-12, 12, stage - 1, 6, -24.4, -24.3, "ink");
      part();
      quad([-12, 5.42, -24], [12, 5.42, -24], [12, 5.42, FINAL.roof], [-12, 5.42, FINAL.roof], "under");
      box(-12, 12, 5.42, 6.3, FINAL.roof, FINAL.roof + 0.1, "awning");
      for (let i = 0; i < 15; i++) {
        const x = -8.4 + i * 1.2;
        beam([x, 5.4, -21], [x + 0.03, 5.18, -21.15], 0.09, "black", 0.12);
      }
      beam([-12, 5.34, -20.9], [12, 5.34, -20.9], 0.03, "steel");
      // a crash pad to sit on
      box(-1.0, -0.5, 0.01, 0.08, -0.34, 0.02, "pad");
      box(-1.0, -0.5, 0.08, 0.15, -0.34, 0.01, "padB");
      for (const x of [-0.9, -0.65]) box(x, x + 0.05, 0.01, 0.16, 0.01, 0.03, "sun");
    };
    // Two dim floods under the roof, so the holds throw shadows after dark.
    const lamps = [-1, 1].map((side) => ({ p: [side * 5.2, 4.9, -18.6], aim: [side * 1.2, 1.6, -23.2], power: 0.2, inner: 0.9, outer: 1.4, falloff: 0.012, color: [0.62, 0.72, 1], on: (T) => T.lamps }));
    // By day the mats and the square throw light up at the wall. After dark
    // the wall is what lights the bank.
    const extraLight = (p, n, T, out) => {
      if (p[2] < -19 && n[2] > 0.3 && T.day) {
        const k = (T.col[0] + T.col[1] + T.col[2]) * (0.1 + 0.46 * Math.max(0, 0.83 * n[2] - 0.6 * n[0] - 0.35 * n[1] - 0.5));
        for (let i = 0; i < 3; i++) out[i] += k;
      }
      const k = T.lamps * (p[2] > -2 ? 0.3 : 0.03);
      out[0] += k;
      out[1] += k * 0.86;
      out[2] += k * 0.72;
    };

    /* ---- mountains ---- */
    const ridge = (x, seed, y, height) => y - height * (0.6 * noise(x * 0.021 + seed, seed) + 0.28 * noise(x * 0.06, seed + 4) + 0.12 * noise(x * 0.2, seed + 8));
    // Per column: the tree line, the peaks behind, and how deep their snow is.
    const land = Array.from({ length: W }, (_, x) => [
      ridge(x, 6, 124, 34) + (x % 5 < 2 ? 2 : 0) + (x % 3 ? 0 : 1),
      ridge(x, 9, 121 - 62 * Math.max(0, 1 - Math.abs(x - 176) / 92) - 34 * Math.max(0, 1 - Math.abs(x - 52) / 70), 34),
      16 + 10 * noise(x * 0.3, 2),
    ]);
    const far = (x, y, T, sky) => {
      const [trees, back, deep] = land[x];
      if (y < back && y <= trees) return null;
      const shade = (c, haze) => mix3(c.map((v, i) => v * clamp(T.amb[i] + T.col[i] * 0.45)), sky, haze);
      if (y > trees) return shade(P.trees, 0.25);
      if (y < back + deep) return shade(P.snow, 0.25);
      return shade(noise(x * 0.07 + 2, y * 0.04) > 0.48 ? P.mtn : P.mtnB, 0.42);
    };
    const sky = createSky(kit, far);

    /* ---- the crowd ---- */
    // Everyone's place, the furthest first.
    let people = null;
    const seat = () => {
      const list = [];
      FINAL_ROWS.forEach((k, n) => {
        const size = CAST.sizes.reduce((best, s) => (Math.abs(Math.log(s.k / k)) < Math.abs(Math.log(best.k / k)) ? s : best));
        const step = lerp(0.48, 0.68, n / 12) * k;
        const first = (hash(n, 9) * 0.3 + (n % 2) * 0.5) * step;
        for (let i = -1; i * step + first < W + step; i++) {
          const x = Math.round(i * step + first + (hash(n, i, 1) - 0.5) * step * 0.3);
          const own = hash(n, i, 4);
          const extra = hash(n, i, 6);
          list.push({
            ...{ n, i, x, k: size.k, own, y: Math.round(CAM.horizon - (LAWN + (own - 0.5) * 0.2 - CAM.y) * k) },
            who: size.people[Math.floor(hash(n, i, 3) * size.people.length)],
            flip: hash(n, i, 5) > 0.5 ? 1 : -1,
            near: n / 12,
            prop: n < 3 ? null : extra < 0.08 ? "phone" : extra > 0.98 ? "flag" : null,
          });
        }
      });
      return list;
    };
    const FLAG_COLORS = [["pink", "white"], ["red", "white"], ["mint", "white"], ["blue", "white"], ["coral", "sun"], ["violet", "mint"]].map((pair) => pair.map((name) => P[name]));

    // Where the crowd can be seen: anywhere past the edge of the bank.
    let open = null;
    const put = (f, x, y, c) => x >= 0 && x < W && y >= 0 && y < H && open[y * W + x] && f.pixel(x, y, c);
    const drawPerson = ({ frame }, list, x0, y0, flip, tint, everywhere) => {
      for (let i = 0; i < list.length; i += 5) {
        const x = x0 + list[i] * flip;
        const y = y0 + list[i + 1];
        if (x < 0 || y < 0 || x >= W || y >= H || !(everywhere || open[y * W + x])) continue;
        const o = (y * W + x) * 3;
        frame[o] = list[i + 2] * tint[0];
        frame[o + 1] = list[i + 3] * tint[1];
        frame[o + 2] = list[i + 4] * tint[2];
      }
    };
    /* `loud` is how many of them have their arms up, 0-1. */
    const drawCrowd = (f, T, t, wind, loud, tint) => {
      const glow = [0.42, 0.38, 0.4].map((v) => v * T.lamps);
      for (const p of people) {
        const mood = hash(p.i, p.n, Math.floor(t * 0.5 + p.own * 7));
        const up = mood < loud;
        const pose = p.prop ? 2 : up ? 1 : mood > 0.94 ? 2 : 0;
        const hop = !wind ? 0 : up ? Math.round(p.k * 0.07 * Math.abs(Math.sin(t * 5.5 + p.own * 9))) : Math.sin(t * 1.6 + p.own * 9) > 0.5 ? 1 : 0;
        // After dark the ones near the wall catch its light, the rest stay dim.
        const light = tint.map((v, i) => v * (0.88 + 0.12 * p.near - T.lamps * 0.2) + glow[i] * (1 - p.near) ** 1.5);
        const y = p.y - hop;
        const hand = [Math.round(p.x + 0.45 * p.k * p.flip), Math.round(y - 1.33 * p.k)];
        if (p.prop === "flag") {
          const [a, b] = FLAG_COLORS[Math.floor(p.own * 6)].map((c) => muted(c, 0.45));
          const [long, high] = [Math.round(p.k * 0.55), Math.round(p.k * 0.34)];
          const lean = wind ? Math.sin(t * 1.8 + p.own * 9) * 0.25 : 0.1;
          const pole = Math.round(p.k * 0.8);
          for (let i = 0; i < pole; i++) put(f, Math.round(hand[0] + lean * i), hand[1] - i, P.white.map((v, j) => v * light[j]));
          for (let u = 0; u < long; u++) {
            const wave = wind ? Math.sin(u * 0.28 - t * 6 + p.own * 9) * Math.min(1, u / 6) * 1.6 : 0;
            for (let v = 0; v < high; v++) {
              const c = (v * 3) / high >= 1 && (v * 3) / high < 2 ? b : a;
              put(f, Math.round(hand[0] + lean * pole) + 1 + u, hand[1] - pole + v + Math.round(wave), c.map((s, j) => s * light[j] * (1 + 0.12 * Math.sin(u * 0.28 - t * 6 + p.own * 9 + 1.2))));
            }
          }
        }
        drawPerson(f, p.who[pose], p.x, y, p.flip, light);
        if (p.prop === "phone") {
          // it shows the wall, as seen from there
          const [pw, ph] = [Math.max(3, Math.round(p.k * 0.23)), Math.max(2, Math.round(p.k * 0.14))];
          const [x0, y0] = [hand[0] - (pw >> 1), hand[1] - ph];
          for (let y = -1; y <= ph; y++)
            for (let x = -1; x <= pw; x++) {
              if (x < 0 || y < 0 || x === pw || y === ph) {
                put(f, x0 + x, y0 + y, P.black);
                continue;
              }
              const from = (Math.round(126 + ((y + 0.5) / ph) * 92) * W + Math.round(clamp(p.x + (x + 0.5 - pw / 2) * 9, 0, W - 1))) * 3;
              put(f, x0 + x, y0 + y, [0, 1, 2].map((i) => clamp(f.frame[from + i] * 0.7 + 0.14)));
            }
        }
      }
    };

    /* ---- on the wall ---- */
    const ROUTES = HOLDS.map((holds) => holds.map(([x, y]) => project([x, y - 1.35, wallZ(x, y) + 0.3])));
    const FLOORS = HOLDS.map(([hold]) => project([hold[0], stage, -22])[1]);
    const TOP = 5; // holds to climb
    const ROUND = 12; // steps in one go: walk on, climb, celebrate, drop
    /* What each of them is doing at `t`: where, in which pose, and whether
       they've just topped. */
    const onStage = (t) =>
      ROUTES.map((route, b) => {
        const now = t * 0.62 + b * 3.4 + 1;
        const step = now % ROUND;
        const slip = [9, 9, 3, 2][Math.floor(hash(Math.floor(now / ROUND), b, 2) * 4)]; // the hold they come off at, if they do
        const floor = FLOORS[b];
        if (step < 1.2) return { x: route[0][0], y: floor, pose: 1, flip: 1 };
        const i = Math.min(Math.floor(step - 1.2), TOP);
        const rest = step - 1.2 - i;
        if (i < Math.min(slip, TOP)) {
          const from = i ? route[i - 1] : [route[0][0], floor];
          const go = smoothstep(0.25, 0.75, rest);
          return { x: lerp(from[0], route[i][0], go), y: Math.min(floor, lerp(from[1], route[i][1], go)), pose: 0, flip: i % 2 ? 1 : -1 };
        }
        const last = route[Math.min(slip, TOP) - 1];
        const since = step - 1.2 - Math.min(slip, TOP);
        if (slip > TOP && since < 2.6) return { x: last[0], y: Math.min(floor, last[1]), pose: since > 0.5 ? 1 : 0, flip: since > 1.5 ? 1 : -1, topped: since > 0.4 };
        const down = since - (slip > TOP ? 2.6 : 0);
        return { x: last[0], y: Math.min(floor, last[1] + 90 * down * down), pose: down < 1 ? 1 : 0, flip: 1, gone: down > 2.2 };
      });

    // The sign on the edge of the roof. Now and then a glint runs over it.
    const drawSign = (f, T, t) => {
      const words = textPixels("BOULDER FINAL", 1);
      const [cx, cy] = project([0, 5.86, FINAL.roof + 0.1]).map(Math.round);
      for (let y = 0; y < words.h; y++)
        for (let x = 0; x < words.w; x++) {
          if (!words.lit(x, y)) continue;
          const flash = (t * 40) % (words.w * 4) > x && (t * 40) % (words.w * 4) < x + 12;
          f.pixel(cx - (words.w >> 1) + x, cy - (words.h >> 1) + y, mix3(mix3(P.ink, P.lampOn, T.lamps), P.blue, flash ? 1 : 0));
        }
    };
    /* ---- spotlights ---- */
    // One for each problem, on whoever is on it, and two that roam. Where
    // each is aimed, in pixels.
    const spots = [0, 1, 2, 3].map((b) => ({ from: [[66, 118], [92, 118], [148, 118], [174, 118]][b], at: null, r: 25, color: [1, 0.95, 0.84] }));
    const roamers = [[30, 0.23, 0], [210, 0.19, 2.4]].map(([x, speed, phase]) => ({ from: [x, 118], speed, phase, r: 19, color: phase ? [1, 0.45, 0.75] : [0.4, 0.75, 1] }));
    const aimSpots = (stageNow, t, wind) => {
      spots.forEach((s, b) => {
        const { x, y, gone } = stageNow[b];
        const to = [x, (gone ? 176 : y) - 17];
        s.at = s.at && wind ? s.at.map((v, i) => v + (to[i] - v) * 0.09) : to;
      });
      roamers.forEach((s) => (s.at = [120 + 96 * Math.sin(t * s.speed + s.phase), 168 + 26 * Math.sin(t * s.speed * 1.7 + s.phase)]));
      return [...spots, ...roamers];
    };
    const lightWall = (f, lit, level) => {
      const pools = lit.map(({ at, r, color }) => [at[0], at[1], r, color.map((v) => v * level * (r > 20 ? 1 : 0.4))]);
      f.addLight((x, y, z) => {
        if (z > -20.4) return null;
        const k = CAM.f / (CAM.z - z);
        const [px, py] = [W / 2 + x * k, CAM.horizon - (y - CAM.y) * k];
        let out = null;
        for (const [ax, ay, r, color] of pools) {
          const d = ((px - ax) ** 2 + ((py - ay) * 0.8) ** 2) / (r * r);
          if (d >= 1) continue;
          const a = d < 0.55 ? 1 : d < 0.8 ? 0.62 : 0.28;
          out = out || [0, 0, 0];
          for (let i = 0; i < 3; i++) out[i] = Math.max(out[i], color[i] * a);
        }
        return out;
      }, 112, 236);
    };
    // The light on its way there, in the haze.
    const drawBeams = ({ frame }, lit, level) => {
      for (const { from, at, r, color } of lit) {
        for (let i = -1; i < 2; i++) for (let j = -2; j < 0; j++) frame.set(P.lampOn, ((from[1] + j) * W + from[0] + i) * 3);
        const long = at[1] - from[1];
        for (let y = from[1]; y < at[1]; y++) {
          const s = (y - from[1]) / long;
          const [mid, half] = [lerp(from[0], at[0], s), lerp(2, r * 0.92, s)];
          for (let x = Math.max(0, Math.ceil(mid - half)); x <= Math.min(W - 1, mid + half); x++) {
            const k = level * (Math.abs(x - mid) < half * 0.5 ? 1 : 0.55) * (0.3 - 0.24 * s);
            const o = (y * W + x) * 3;
            for (let i = 0; i < 3; i++) frame[o + i] += color[i] * k;
          }
        }
      }
    };
    const burst = (f, x, y, age, color) => {
      const r = 26 * (1 - (1 - Math.min(1, age)) ** 3);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * 2 * Math.PI;
        for (const s of [1, 0.93, 0.86, 0.6, 0.54]) {
          const [px, py] = [Math.round(x + Math.cos(a) * r * s), Math.round(y + Math.sin(a) * r * s + 7 * age * age)];
          if (px >= 0 && py >= 0 && px < W && f.isSky(py * W + px)) f.pixel(px, py, mix3(color, [1, 1, 1], s === 1 ? 0.45 : 0), clamp(1.7 - age));
        }
      }
    };

    const climber = homeClimber();
    let shown = false;
    const animate = (f, T, t, wind, show) => {
      if (!open) {
        const z = edge - 0.35;
        const k = CAM.f / (CAM.z - z);
        open = Uint8Array.from({ length: W * H }, (_, o) => (f.visible([((o % W) + 0.5 - W / 2) / k, CAM.y - (Math.floor(o / W) + 0.5 - CAM.horizon) / k, z]) ? 1 : 0));
        people = seat();
      }
      sky(f, T, t, T.orb);
      const tint = outdoorTint(T);
      const cheering = !!show?.mood && show.since < 3;
      const stageNow = onStage(t);
      if ((cheering || stageNow.some((s) => s.topped)) && T.night > 0.5 && wind)
        for (let i = 0; i < 3; i++) {
          const go = t * 0.9 + i / 3;
          const n = Math.floor(go);
          burst(f, 24 + 192 * hash(n, i, 1), 30 + 62 * hash(n, i, 2), (go % 1) * 1.5, [P.pink, P.sun, P.mint, P.blue][(n + i) % 4]);
        }
      drawSign(f, T, t);
      const wallLight = tint.map((v, i) => Math.max(v, T.lamps * [1, 0.96, 0.88][i]));
      if (T.lamps > 0) {
        const lit = aimSpots(stageNow, t, wind);
        lightWall(f, lit, 0.6 * T.lamps);
        drawBeams(f, lit, T.lamps);
      }
      stageNow.forEach((s, b) => !s.gone && drawPerson(f, CAST.climbers[b][s.pose], Math.round(s.x), Math.round(s.y), s.flip, wallLight));
      const loud = cheering ? 0.92 : stageNow.some((s) => s.topped) ? 0.6 : 0.22 + 0.1 * Math.sin(t * 0.4);
      drawCrowd(f, T, t, wind, loud, tint);
      // the two next to us
      const near = tint.map((v, i) => v * (1 - 0.12 * T.lamps) + [0.1, 0.05, 0][i] * T.lamps);
      for (const [cast, x, z, phase] of [[CAST.friend, -1.17, -0.3, 0], [CAST.kid, 0.99, -0.3, 1.3]]) {
        const [px, py] = project([x, 0, z]).map(Math.round);
        for (let y = -4; y <= 4; y++) for (let a = -30; a <= 30; a++) if (Math.hypot(a / 27, y / 4.4) < 1 && px + a >= 0 && px + a < W) f.pixel(px + a, py + y, SHADE, 0.35);
        const joy = loud > 0.5;
        const hop = joy && wind ? Math.round(6 * Math.abs(Math.sin(t * 5 + phase))) : 0;
        drawPerson(f, cast[joy ? 1 : 0], px, py - hop, 1, near, true);
      }
      if (!show) return;
      if (show.chest) drawChest(f, show.chest, HOME_CHEST, t, wind);
      if (shown) climber(f, show, t, wind, tint.map((v, i) => Math.min(1, v + T.lamps * [0.24, 0.14, 0.04][i])));
      shown = true;
      // confetti when somebody tops, or when the climber joins in
      const bits = wind && loud > 0.5 ? 90 : 0;
      for (let i = 0; i < bits; i++) {
        const fall = (hash(i, 1) * 380 + t * (34 + 26 * hash(i, 2))) % 380;
        const x = Math.round(hash(i, 3) * W + 9 * Math.sin(t * 1.6 + i));
        const c = [P.pink, P.sun, P.mint, P.white, P.blue][i % 5];
        f.pixel(x, Math.round(fall), c);
        if (Math.sin(t * 7 + i) > 0) f.pixel(x + 1, Math.round(fall), c);
        else f.pixel(x, Math.round(fall) + 1, c);
      }
    };
    return {
      ...{ materials, build, animate, lamps, extraLight },
      setUp: castFinal,
      timeOfDay: homeTime,
      sunArea: { center: [0, 1.5, -14], radius: 9 },
      glow: (tag, T) => [1, 0.97, 0.84, 0.25 + 0.75 * T.lamps],
      lightSteps: 18,
      lampSkips: ["steel", "black", "lampOn"],
    };
  });

/* `unlockLevel` is a training level, as with the walls. Scenes with a
   `rarity` instead turn up in chests, once (see findScene). */
const HOME_SCENES = Object.fromEntries(
  [
    ["bedroom", "BEDROOM", 0, createBedroom],
    ["hills", "GREEN HILLS", 12, createHills],
    ["beach", "BEACH", 27, createBeach],
    ["gym", "CLIMBING GYM", "epic", createGym],
    ["final", "THE FINAL", "legendary", createFinal],
  ].map(([key, label, unlock, create]) => [
    key,
    { key, label, create, ...(unlock in RARITY ? { rarity: unlock } : { unlockLevel: unlock }), grid: [HOME_VIEW.width, HOME_VIEW.height] },
  ])
);

/* ---------------------------- PAGE ROOMS ---------------------------- */
/* Every page opens on a place of its own, drawn by the same engine as the
   menu. The top rows of each are ceiling or sky: the page's title, and on a
   phone the clock and battery, sit over them. `floor` tints the page below. */
const PAGE_CEILING = 63; // rows that may be covered
const pageRoom = (key, floor, height, camera, create) => {
  const view = { width: 240, height, camera, board: { w: 1, len: 0.5, y: 1, lean: 0 } }; // the engine wants a board
  return { key, floor, view, grid: [240, height], create: () => createScene(view, create) };
};
const TROPHY_HALL = { top: 1.16, low: 0.47 }; // height of its shelves
const GYM_ZONES = ["movement", "power", "engine", "send", "test"];

/* Small pictures and words, straight onto the frame. */
const drawIcon = (f, name, x0, y0, size, color, light = [1, 1, 1], alpha = 1) => {
  const paint = { w: light, a: color, d: SHADE };
  MENU_ICONS[name].forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (paint[ch]) for (let b = 0; b < size; b++) for (let a = 0; a < size; a++) f.pixel(x0 + i * size + a, y0 + j * size + b, paint[ch], alpha);
    })
  );
};
const drawTiny = (f, text, cx, y, color) => {
  const x0 = Math.round(cx - (text.length * 4 - 1) / 2);
  tinyText(text, (x, dy) => f.pixel(x0 + x, y + dy, color));
};
const drawPatch = (f, x0, y0, w, h, color, alpha = 1) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f.pixel(x0 + x, y0 + y, color, alpha);
};
/* A hanging lantern's frame; its light is drawn each frame. */
const hangLantern = ({ beam, box }, [x, y, z], top) => {
  beam([x, y + 0.17, z], [x, top, z], 0.006, "black");
  beam([x, y + 0.12, z], [x, y + 0.17, z], 0.07, "black", 0.025);
  box(x - 0.05, x + 0.05, y - 0.03, y + 0.12, z - 0.05, z + 0.05, "flame", { glow: "lamp" });
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) beam([x + a * 0.055, y - 0.04, z + b * 0.055], [x + a * 0.055, y + 0.13, z + b * 0.055], 0.007, "black");
  box(x - 0.07, x + 0.07, y - 0.06, y - 0.03, z - 0.07, z + 0.07, "black");
};
const flicker = (t, wind, n = 0) => 1 + wind * 0.12 * (Math.sin(t * 7.3 + n * 5) * Math.sin(t * 4.1 + n));
/* A rope laid in rings on something flat. */
const ropePile = ({ beam }, [x, y, z], r, rings, mat, matB) => {
  for (let ring = 0; ring < rings; ring++)
    for (let n = 0; n < 18; n++) {
      const at = (m) => {
        const a = (m / 18) * 2 * Math.PI;
        const q = r - (ring % 2) * 0.02;
        return [x + Math.cos(a) * q, y + 0.018 + ring * 0.028, z + Math.sin(a) * q * 0.8];
      };
      beam(at(n), at(n + 1), 0.017, (n + ring) % 5 ? mat : matB);
    }
};

/* ---- quests: the board in the climbers' lodge ---- */
const QUEST_BOARD = { x: 1.06, y0: 0.96, y1: 2.03 };
const QUEST_NOTES = {
  boss: { x: 29, y: 71, w: 54, h: 92, lean: 0 },
  slots: [0, 1, 2, 3, 4, 5].map((n) => ({
    ...{ x: 90 + (n % 3) * 41 + [0, -1, 1, 1, 0, 0][n], y: 71 + Math.floor(n / 3) * 48 + [1, -1, 0, 0, 1, 0][n] },
    ...{ w: 36, h: 43, lean: [0.03, -0.04, 0.02, -0.03, 0.04, 0][n] },
  })),
};
const createQuestHall = (kit) => {
  const { part, quad, box, beam, project } = kit;
  const P = hexColors({
    log: "#9a6242", logB: "#8a5539", logC: "#a86e4a", gap: "#4a2c2a", wood: "#b5764a", woodB: "#a4683f", woodD: "#6d4030", frame: "#8a5230", frameB: "#7a4629",
    cork: "#c99a64", corkB: "#b98952", corkC: "#d8ab74", top: "#c98b50", topB: "#b97b45", black: "#241a30", steel: "#aeb6d0", red: "#d2483f", blue: "#3a7fc0",
    cream: "#f2e6cf", rope: "#2fb5a8", ropeB: "#e8f0d8", helmet: "#ff8a3c", flame: "#ffcf6a", wax: "#f2e6cf", brass: "#d9a441", page: "#fbf4e2", ink: "#6d5a78",
  });
  const PLAIN = "woodD black steel red blue cream rope ropeB helmet flame wax brass ink gap".split(" ");
  const materials = {
    log: (x, y, z) => {
      const grain = noise(x * 2.4 + Math.floor(y / 0.23) * 7, y * 34);
      return grain > 0.66 ? P.logC : grain > 0.34 ? P.log : P.logB;
    },
    wood: (x, y, z) => (noise(x * 2 + z * 3, y * 14) > 0.55 ? P.woodB : P.wood),
    frame: (x, y, z) => (noise(x * 9, y * 9) > 0.55 ? P.frameB : P.frame),
    cork: (x, y) => {
      const n = hash(Math.floor(x * 92), Math.floor(y * 92));
      return n > 0.88 ? P.corkC : n < 0.14 ? P.corkB : P.cork;
    },
    top: (x, y, z) => (((z + 9) / 0.16) % 1 < 0.06 ? P.woodD : noise(x * 3, z * 22) > 0.55 ? P.topB : P.top),
    front: (x, y) => (((x + 9) / 0.2) % 1 < 0.07 ? P.gap : noise(x * 24, y * 3) > 0.55 ? P.woodB : P.wood),
    page: (x, y, z) => (((z + 9) / 0.022) % 1 < 0.35 && Math.abs(Math.abs(x) - 0.075) < 0.055 ? mix3(P.page, P.ink, 0.5) : P.page),
    ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
  };
  const { x: half, y0, y1 } = QUEST_BOARD;
  const LANTERNS = [[-0.98, 2.24, 0.32], [0.98, 2.24, 0.32]];
  const CANDLE = [-0.42, 0.95, 0.5];
  const build = () => {
    // walls of round logs
    const R = 0.115;
    for (let n = 0; n < 15; n++) {
      part();
      const y = n * R * 2 + R;
      const at = (i) => {
        const a = -Math.PI / 2 + (i / 6) * Math.PI;
        return [y + Math.sin(a) * R, Math.cos(a) * R * 0.62 - R * 0.62];
      };
      for (let i = 0; i < 6; i++) quad([-2, at(i)[0], at(i)[1]], [2, at(i)[0], at(i)[1]], [2, at(i + 1)[0], at(i + 1)[1]], [-2, at(i + 1)[0], at(i + 1)[1]], "log");
    }
    // the board
    box(-half, half, y0, y1, 0, 0.03, "cork");
    box(-half - 0.06, half + 0.06, y1, y1 + 0.07, 0, 0.09, "frame");
    box(-half - 0.06, half + 0.06, y0 - 0.07, y0, 0, 0.09, "frame");
    for (const s of [-1, 1]) box(s > 0 ? half : -half - 0.06, s > 0 ? half + 0.06 : -half, y0, y1, 0, 0.08, "frame");
    for (const s of [-1, 1]) for (const y of [y0 - 0.035, y1 + 0.035]) beam([s * (half + 0.03), y, 0.09], [s * (half + 0.03), y, 0.1], 0.014, "brass");
    // a beam under the ceiling, and two ice axes over the board
    box(-2, 2, 2.62, 2.8, 0.1, 0.42, "frame");
    for (const s of [-1, 1]) {
      const [low, high] = [[s * 0.42, 2.2, 0.05], [s * -0.3, 2.56, 0.07]];
      beam(low, high, 0.016, s > 0 ? "red" : "blue");
      beam(low, [low[0] + s * 0.05, low[1] - 0.026, 0.05], 0.01, "steel", 0.003);
      beam(high, [high[0] - s * 0.03, high[1] - 0.12, 0.07], 0.016, "steel", 0.005);
      beam(high, [high[0] + s * 0.1, high[1] + 0.035, 0.07], 0.018, "steel", 0.02);
    }
    LANTERNS.forEach((p) => hangLantern(kit, p, 3));
    // the counter in front of it
    box(-2, 2, 0.72, 0.78, 0.3, 0.86, "top");
    part();
    quad([-2, 0, 0.82], [2, 0, 0.82], [2, 0.72, 0.82], [-2, 0.72, 0.82], "front");
    ropePile(kit, [-0.86, 0.78, 0.56], 0.15, 4, "rope", "ropeB");
    // a helmet on the rope
    rock(kit, [-0.86, 0.94, 0.56], [0.115, 0.085, 0.13], 5, "helmet", 0.03);
    box(-0.98, -0.74, 0.895, 0.915, 0.46, 0.7, "black");
    // the guest book, a candle and a mug
    part();
    for (const s of [-1, 1]) quad([0, 0.795, 0.42], [s * 0.15, 0.81, 0.42], [s * 0.15, 0.805, 0.66], [0, 0.79, 0.66], "page");
    box(-0.165, 0.165, 0.78, 0.786, 0.41, 0.675, "red");
    beam([CANDLE[0], 0.78, CANDLE[2]], [CANDLE[0], 0.79, CANDLE[2]], 0.055, "brass");
    beam([CANDLE[0], 0.79, CANDLE[2]], [CANDLE[0], 0.9, CANDLE[2]], 0.02, "wax");
    beam([0.36, 0.78, 0.5], [0.36, 0.88, 0.5], 0.042, "blue");
    beam([0.4, 0.86, 0.5], [0.445, 0.83, 0.5], 0.008, "blue");
    beam([0.445, 0.83, 0.5], [0.4, 0.8, 0.5], 0.008, "blue");
  };
  const lamps = [
    { p: [0, 3, 3.1], aim: [0, 1.2, 0], power: 1.2, inner: 0.55, outer: 1.05, falloff: 0.04, color: [1, 0.88, 0.7] },
  ];

  /* ---- the notes ---- */
  const PAPER = hexColor("#f6e9c8");
  const OLD_PAPER = hexColor("#ead3a0");
  const STAMP = hexColor("#2f9e58");
  const drawPaper = (f, { x, y, w, h, lean }, paper, pin, { picked, done, ragged }) => {
    const lift = picked ? 2 : 0;
    const shift = (j) => Math.round((j - h / 2) * lean);
    const torn = (i, j) => ragged && ((j === 0 || j === h - 1) && hash(i, j + x) > 0.6);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) if (!torn(i, j)) f.pixel(x + i + shift(j) + 2 + lift, y + j + 2 + lift, SHADE, 0.32);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        if (torn(i, j)) continue;
        const edge = j === h - 1 || i === w - 1 ? 0.16 : 0;
        const spot = noise(i * 0.16 + x, j * 0.16 + y) > 0.72 ? 0.07 : 0;
        f.pixel(x + i + shift(j) - lift, y + j - lift, mix3(paper, [0.35, 0.2, 0.15], edge + spot + (done ? 0.18 : 0)));
      }
    const [px, py] = [x + (w >> 1) + shift(0) - lift, y - lift];
    for (const [a, b, k] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [-1, 0, 0], [-1, 1, 0], [0, -1, 0.45], [1, -1, 0], [0, 2, -0.4], [1, 2, -0.4]]) f.pixel(px + a, py + b + 1, k < 0 ? mix3(pin, SHADE, -k) : mix3(pin, [1, 1, 1], k));
    return [x - lift, y - lift];
  };
  const drawPips = (f, x, y, w, count, goal, color) => {
    const wide = Math.floor((w + 1) / goal) - 1;
    const room = wide > 0 ? goal * (wide + 1) - 1 : w;
    const left = x + ((w - room) >> 1);
    if (wide > 0) for (let n = 0; n < goal; n++) drawPatch(f, left + n * (wide + 1), y, wide, 4, n < count ? color : [0.62, 0.52, 0.44]);
    else drawPatch(f, x, y, w, 4, [0.62, 0.52, 0.44]), drawPatch(f, x, y, Math.round((w * count) / goal), 4, color);
  };
  const drawStamp = (f, cx, cy) => {
    for (let a = 0; a < 60; a++) for (const r of [12, 13]) f.pixel(Math.round(cx + Math.cos(a / 9.55) * r), Math.round(cy + Math.sin(a / 9.55) * r), STAMP, hash(a, r) > 0.12 ? 0.95 : 0.4);
    for (let i = 0; i < 12; i++) for (let k = 0; k < 3; k++) f.pixel(cx - 5 + i, cy + (i < 4 ? i : 7 - i) - 1 + k, STAMP);
  };
  const animate = (f, T, t, wind, show) => {
    LANTERNS.forEach(([x, y, z], n) => {
      const on = flicker(t, wind, n);
      f.halo([x, y + 0.04, z], 34, [1, 0.62, 0.25], 0.26 * on);
      f.halo([x, y + 0.04, z], 11, [1, 0.8, 0.45], 0.3 * on);
    });
    const [cx, cy] = project(CANDLE).map(Math.round);
    const sway = wind ? Math.round(Math.sin(t * 3) * 0.7) : 0;
    [["#ff8a2a", 1, 0], ["#ff8a2a", 0, 0], ["#ffd35a", 0, -1], ["#ffd35a", 1, -1], ["#fff0b0", 0, 0], ["#ffd35a", sway, -2], ["#ff8a2a", sway, -3]].forEach(([c, a, b]) => f.pixel(cx + a, cy + b, hexColor(c)));
    f.halo([CANDLE[0], CANDLE[1] + 0.02, CANDLE[2]], 17, [1, 0.6, 0.25], 0.22 * flicker(t, wind, 4));
    if (!show) return;
    const { boss, notes, reward, picked } = show;
    if (boss) {
      const spot = QUEST_NOTES.boss;
      const [x, y] = drawPaper(f, spot, OLD_PAPER, boss.color, { picked: picked === boss.id, done: boss.done, ragged: true });
      drawTiny(f, "WANTED", x + 27, y + 7, SHADE);
      drawPatch(f, x + 7, y + 16, 40, 44, [0.3, 0.13, 0.17]);
      const glare = wind && t % 6 < 0.5 ? [1, 0.75, 0.3] : boss.color;
      drawIcon(f, "boss", x + 9, y + 21, 3, glare, [0.98, 0.93, 0.84]);
      drawTiny(f, `${boss.xp} XP`, x + 27, y + 65, [0.5, 0.2, 0.15]);
      drawPips(f, x + 7, y + 77, 40, boss.goal - boss.count, boss.goal, boss.color);
      if (boss.done) drawStamp(f, x + 27, y + 38);
      if (picked === boss.id) drawFrameCorners(f, x - 3, y - 3, x + spot.w + 2, y + spot.h + 2, 8);
    }
    notes.forEach((q, n) => {
      const spot = QUEST_NOTES.slots[n];
      const [x, y] = drawPaper(f, spot, PAPER, q.color, { picked: picked === q.id, done: q.done });
      drawIcon(f, q.skill, x + 6, y + 7, 2, q.done ? mix3(q.color, [0.6, 0.55, 0.5], 0.5) : mix3(q.color, SHADE, 0.12), mix3(SHADE, q.color, 0.12));
      drawPips(f, x + 4, y + 35, 28, q.count, q.goal, mix3(q.color, SHADE, 0.12));
      if (q.done) drawStamp(f, x + 18, y + 19);
      if (picked === q.id) drawFrameCorners(f, x - 2, y - 2, x + spot.w + 1, y + spot.h + 1, 7);
    });
    // the last note is what they're all for
    const spot = QUEST_NOTES.slots[5];
    const [x, y] = drawPaper(f, spot, hexColor("#cfe3d2"), hexColor(C.green), {});
    drawTiny(f, `${reward.count} OF ${reward.goal}`, x + 18, y + 7, [0.12, 0.35, 0.22]);
    if (reward.small) drawPicture(f, reward.small, x + 18 - (reward.small.w >> 1), y + 36 - reward.small.h);
    if (reward.count >= reward.goal) drawStamp(f, x + 18, y + 19);
    if (show.chest) drawChest(f, show.chest, [0.86, 0.78, 0.62], t, wind);
  };
  return {
    ...{ materials, build, animate, lamps },
    timeOfDay: roomTime,
    extraLight: (p, n, T, out) => {
      for (const l of LANTERNS) {
        const [x, y, z] = sub(l, p);
        const d2 = 0.06 + x * x + y * y + z * z;
        const k = (0.16 * (0.35 + 0.65 * Math.max(0, (x * n[0] + y * n[1] + z * n[2]) / Math.sqrt(d2)))) / d2;
        out[0] += k;
        out[1] += k * 0.66;
        out[2] += k * 0.32;
      }
    },
    glow: () => [1, 0.86, 0.5, 0.95],
    skyFill: 0.2,
    bounce: 0,
    shades: 60,
    lampSkips: ["frame", "flame", "black"],
  };
};
/* Marks what's picked. */
const drawFrameCorners = (f, x0, y0, x1, y1, long, color = hexColor(C.gold)) => {
  for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]])
    for (let k = 0; k < long; k++) {
      f.pixel(x + dx * k, y, color);
      f.pixel(x, y + dy * k, color);
    }
};

/* ---- stats: a trophy for every benchmark ---- */
/* Better ranks earn a bigger trophy in a better metal: a medal, a cup, a cup
   with handles, and one with a star on top. All carry the benchmark's color. */
const TROPHY_METALS = ["#d07f3e", "#b9c4dc", "#ffbe32", "#5fdfe8"];
const trophyShape = (level, own) => {
  const metal = TROPHY_METALS[level];
  const [WOOD, DARK] = ["#7c4a34", "#4e2c26"];
  // Turned on a lathe: rows of [height, radius].
  const turned = (rows, color, hollow) => {
    const [low, high] = [rows[0][0], rows.at(-1)[0]];
    const radius = (y) => {
      let i = 0;
      while (i < rows.length - 2 && rows[i + 1][0] < y) i++;
      return lerp(rows[i][1], rows[i + 1][1], smoothstep(rows[i][0], rows[i + 1][0], y));
    };
    const most = Math.max(...rows.map((r) => r[1]));
    return [
      solid([0, (low + high) / 2, 0], Math.hypot((high - low) / 2, most), (x, y, z) => {
        const r = Math.hypot(x, z);
        const wall = Math.max(r - radius(clamp(y, low, high)), low - y, y - high);
        return (hollow ? Math.max(wall, Math.min(radius(clamp(y, low, high)) - 0.035 - r, y - hollow) * 1) : wall) * 0.6;
      }),
      color,
    ];
  };
  const block = (y0, y1, half, color) => [roundBox([0, (y0 + y1) / 2, 0], [half, (y1 - y0) / 2, half], 0.012), color];
  const badge = (cy, r) => (x, y, z) => (z > 0 && Math.abs(x) * 0.9 + Math.abs(y - cy) * 0.8 < r ? own : metal);
  if (level === 0) {
    const coin = solid([0, 0.42, 0], 0.27, (x, y, z) => Math.max(Math.hypot(x, y - 0.42) - 0.24, Math.abs(z) - 0.045) * 0.9);
    const ring = solid([0, 0.42, 0.045], 0.26, (x, y, z) => Math.hypot(Math.hypot(x, y - 0.42) - 0.215, z - 0.045) - 0.026);
    return [{ parts: [block(0, 0.11, 0.2, WOOD)] }, { parts: [[bone([0, 0.1, 0], [0, 0.22, 0], 0.045), metal]] }, { parts: [[coin, (x, y) => (Math.hypot(x, y - 0.42) < 0.13 ? own : metal)]] }, { parts: [[ring, metal]] }];
  }
  const tall = [0, 0.5, 0.6, 0.62][level];
  const wide = [0, 0.19, 0.24, 0.26][level];
  const foot = level === 1 ? 0.12 : 0.17;
  const groups = [
    { parts: [block(0, foot * 0.55, wide * 0.95, DARK)] },
    { parts: [[roundBox([0, foot * 0.7, 0], [wide * 0.76, foot * 0.36, wide * 0.76], 0.012), (x, y, z) => (z > 0 && Math.abs(x) < wide * 0.45 && y > foot * 0.45 && y < foot * 0.95 ? "#ffd98a" : WOOD)]] },
    { parts: [turned([[foot, wide * 0.6], [foot + 0.04, wide * 0.5], [foot + 0.1, 0.045], [foot + 0.15, 0.06], [foot + 0.19, 0.045], [foot + 0.25, wide * 0.55], [foot + 0.36, wide * 0.92], [foot + tall, wide]], badge(foot + tall * 0.72, wide * 0.52), level < 3 && foot + 0.4)] },
    { parts: [[solid([0, foot + tall, 0], wide + 0.03, (x, y, z) => Math.hypot(Math.hypot(x, z) - wide, y - foot - tall) - 0.02), metal]] },
  ];
  if (level > 1)
    for (const s of [-1, 1]) {
      const c = [s * (wide + 0.03), foot + tall * 0.7];
      groups.push({ parts: [[solid([...c, 0], 0.2, (x, y, z) => (Math.hypot(Math.hypot((x - c[0]) * 1.15, (y - c[1]) * 0.85) - 0.12, z) - 0.027) * 0.85), metal]] });
    }
  if (level === 3) {
    const y0 = foot + tall;
    groups.push({ parts: [turned([[y0, wide * 0.9], [y0 + 0.06, wide * 0.7], [y0 + 0.1, 0.05], [y0 + 0.14, 0.04]], metal)] });
    const points = Array.from({ length: 10 }, (_, i) => [Math.sin((i / 5) * Math.PI) * (i % 2 ? 0.065 : 0.15), y0 + 0.26 + Math.cos((i / 5) * Math.PI) * (i % 2 ? 0.065 : 0.15)]);
    const outline = lineDistance(points, true);
    groups.push({ parts: [[solid([0, y0 + 0.26, 0], 0.17, (x, y, z) => Math.max(outline(x, y), Math.abs(z) - 0.035) * 0.85), "#ffcf3f"]] });
  }
  return groups;
};
const trophyPictures = {};
const trophyPicture = (level, own) =>
  (trophyPictures[`${level}${own}`] = trophyPictures[`${level}${own}`] || (() => {
    const [w, h] = [44, 48];
    const { pixels } = drawFigure(trophyShape(level, own), { w, h, scale: 38, origin: [w / 2, h - 4], turn: -0.35, nod: -0.16, vivid: true, ledge: 0.03, light: ITEM_LIGHT });
    const data = new Uint8ClampedArray(w * h * 4);
    pixels.forEach((c, o) => c && data.set([...c.map((v) => v * 255), 255], o * 4));
    return trimRender({ left: 0, top: 0, w, h, data });
  })());
const TROPHY_LABELS = { send: "SEND", flash: "FLASH", powerHour: "HOUR", fourByFour: "4X4", dyno: "DYNO", cleanFeet: "FEET", repeaters: "REPS", twoArm: "2 ARM", oneArm: "1 ARM", pinch: "PINCH" };
/* Where the trophy of a benchmark stands, as pixels: middle and foot. */
const trophySpot = (key) => {
  const row = GYM_SCALES.includes(key) ? GYM_SCALES : FINGER_SCALES;
  const wide = row === GYM_SCALES ? 0.45 : 0.6;
  const x = (row.indexOf(key) - (row.length - 1) / 2) * wide;
  return viewPixel(ROOMS.stats.view, [x, row === GYM_SCALES ? TROPHY_HALL.top : TROPHY_HALL.low, 0.12]).map(Math.round);
};
const createTrophyHall = (kit) => {
  const { part, quad, box, beam, project } = kit;
  const P = hexColors({
    paper: "#1f5a5c", paperB: "#1a4e52", leaf: "#2b6e6a", wood: "#8a4a34", woodB: "#7a3f2d", woodD: "#54291f", back: "#3d2745", backB: "#472e4f", gold: "#d9a441", goldB: "#f2c869",
    carpet: "#b0304a", carpetB: "#9a2842", floor: "#4a2c34", floorB: "#54333a", rope: "#c23a5a", glass: "#ffe9b0", black: "#1b1730", white: "#f2e6cf",
  });
  const PLAIN = "woodD gold goldB rope glass black white".split(" ");
  const materials = {
    paper: (x, y) => {
      const u = ((x + 9 + (Math.floor((y + 9) / 0.2) % 2) * 0.1) % 0.2) - 0.1;
      const v = ((y + 9) % 0.2) - 0.1;
      const d = Math.abs(u) * 1.5 + Math.abs(v);
      return d < 0.03 ? P.gold : d < 0.075 && d > 0.045 ? P.leaf : ((x + 9) / 0.1) % 1 < 0.5 ? P.paper : P.paperB;
    },
    wood: (x, y, z) => (noise(x * 3 + z * 3, y * 16) > 0.55 ? P.woodB : P.wood),
    back: (x, y) => (((x + 9) / 0.15) % 1 < 0.5 ? P.back : P.backB),
    carpet: (x, y, z) => (z > 1.02 ? (Math.floor((x + 9) / 0.07) % 2 ? P.gold : P.carpet) : noise(x * 26, z * 20) > 0.6 ? P.carpetB : P.carpet),
    floor: (x, y, z) => (Math.floor((x + 9) / 0.3) + Math.floor((z + 9) / 0.3)) % 2 ? P.floor : P.floorB,
    ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
  };
  const half = 1.4;
  const { top, low } = TROPHY_HALL;
  const ceiling = 1.66;
  const build = () => {
    part();
    quad([-2, 0, 3], [2, 0, 3], [2, 0, 0], [-2, 0, 0], "floor");
    box(-1.2, 1.2, 0, 0.012, 0.32, 1.06, "carpet");
    part();
    quad([-2, 0, 0], [2, 0, 0], [2, 3, 0], [-2, 3, 0], "paper");
    // the cabinet, open at the front
    box(-half, half, 0.12, ceiling, 0.004, 0.012, "back");
    box(-half - 0.07, half + 0.07, 0, 0.14, 0, 0.3, "wood");
    box(-half - 0.1, half + 0.1, ceiling, ceiling + 0.07, 0, 0.32, "wood");
    box(-half - 0.13, half + 0.13, ceiling + 0.07, ceiling + 0.1, 0, 0.35, "gold");
    for (const s of [-1, 1]) {
      box(s > 0 ? half : -half - 0.07, s > 0 ? half + 0.07 : -half, 0.14, ceiling, 0, 0.3, "wood");
      for (const y of [0.24, 1.56]) box(s > 0 ? half - 0.005 : -half - 0.075, s > 0 ? half + 0.075 : -half + 0.005, y - 0.02, y + 0.02, 0, 0.31, "gold");
    }
    for (const y of [top, low]) {
      box(-half, half, y - 0.13, y, 0, 0.26, "wood");
      box(-half, half, y - 0.012, y, 0.25, 0.268, "gold");
    }
    // the plaque over it, and lamps leaning over the shelves
    box(-0.5, 0.5, 1.8, 2.02, 0, 0.05, "woodD");
    box(-0.52, 0.52, 2.02, 2.04, 0, 0.06, "gold");
    box(-0.52, 0.52, 1.78, 1.8, 0, 0.06, "gold");
    for (const x of [-1.05, 1.05]) {
      beam([x, 2, 0], [x, 2.06, 0.2], 0.012, "gold");
      beam([x - 0.13, 2.05, 0.22], [x + 0.13, 2.05, 0.22], 0.035, "gold");
      box(x - 0.12, x + 0.12, 2.005, 2.016, 0.19, 0.25, "glass", { glow: "lamp" });
    }
    // posts with a velvet rope
    const POSTS = [-1.12, -0.38, 0.38, 1.12];
    POSTS.forEach((x, i) => {
      beam([x, 0, 0.92], [x, 0.02, 0.92], 0.07, "gold");
      beam([x, 0.02, 0.92], [x, 0.4, 0.92], 0.014, "goldB");
      beam([x, 0.4, 0.92], [x, 0.44, 0.92], 0.026, "goldB");
      if (!i) return;
      const at = (k) => [lerp(POSTS[i - 1], x, k / 10), 0.38 - 0.14 * Math.sin((k / 10) * Math.PI), 0.92];
      if (i !== 2) for (let k = 0; k < 10; k++) beam(at(k), at(k + 1), 0.018, "rope");
    });
  };
  const lamps = [
    { p: [0, 2.9, 2.6], aim: [0, 0.9, 0], power: 1.15, inner: 0.6, outer: 1.1, falloff: 0.05, color: [1, 0.9, 0.74] },
  ];
  const drawTrophy = (f, { key, color, level, picked }, t, wind) => {
    const [cx, foot] = trophySpot(key);
    const beat = wind ? 0.5 + 0.5 * Math.sin(t * 1.2 + cx) : 0.5;
    // a warm light behind each
    for (let y = -42; y < 0; y++)
      for (let x = -16; x <= 16; x++) {
        const d = Math.hypot(x / 16, (y + 19) / 23);
        if (d < 1) f.pixel(cx + x, foot + y, [1, 0.78, 0.45], (level < 0 ? 0.08 : picked ? 0.5 : 0.24) * (Math.ceil((1 - d) * 3) / 3));
      }
    const label = TROPHY_LABELS[key];
    drawPatch(f, cx - 12, foot + 2, 24, 9, mix3(P.gold, SHADE, picked ? 0 : 0.25));
    drawTiny(f, label, cx, foot + 4, SHADE);
    if (level < 0) {
      // nothing yet: only the stand waits
      drawPatch(f, cx - 5, foot - 3, 11, 3, mix3(CUP_BASE, SHADE, 0.35));
      drawTiny(f, "?", cx + 1, foot - 11, [0.72, 0.62, 0.72]);
    } else {
      const picture = trophyPicture(level, color);
      drawPatch(f, cx - (picture.w >> 1) + 1, foot - 1, picture.w, 2, SHADE, 0.45);
      drawPicture(f, picture, cx - (picture.w >> 1), foot - picture.h + 1);
      // now and then one glints
      const g = (t + cx * 0.37) % 7;
      if (wind && g < 0.5) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], ...(g < 0.25 ? [[2, 0], [-2, 0], [0, 2], [0, -2]] : [])]) f.pixel(cx - 4 + a, foot - picture.h + 9 + b, [1, 1, 1], 0.9);
    }
    if (picked) drawFrameCorners(f, cx - 17, foot - 42, cx + 17, foot + 13, 6, mix3(hexColor(C.gold), [1, 1, 1], 0.4 * beat));
  };
  const animate = (f, T, t, wind, show) => {
    for (const x of [-1.05, 1.05]) f.halo([x, 2.0, 0.22], 24, [1, 0.8, 0.45], 0.2);
    if (!show) return;
    const [px, py] = project([0, 1.91, 0.05]).map(Math.round);
    const text = textPixels(show.plaque, 76);
    for (let y = 0; y < text.h; y++) for (let x = 0; x < text.w; x++) if (text.lit(x, y)) f.pixel(px - (text.w >> 1) + x, py - (text.h >> 1) + y, P.goldB);
    show.trophies.forEach((trophy) => drawTrophy(f, trophy, t, wind));
  };
  return {
    ...{ materials, build, animate, lamps },
    timeOfDay: (h) => ({ ...roomTime(h), amb: roomTime(h).amb.map((v) => v * 0.85) }),
    glow: () => [1, 0.92, 0.7, 0.95],
    skyFill: 0.2,
    bounce: 0,
    shades: 60,
    lampSkips: ["glass"],
  };
};

/* ---- timer: the training cellar ---- */
/* The scoreboard's face is left empty: the page writes the time on it. */
const CELLAR = { board: { x0: -1.37, x1: 0.02, y0: 0.93, y1: 1.72 }, rigX: 0.74, grip: 1.55, z: 0.5 };
const createCellar = (kit) => {
  const { part, quad, box, beam, project, CAM } = kit;
  const P = hexColors({
    brick: "#6a4a6e", brickB: "#5e4164", brickC: "#785478", mortar: "#3d2b4a", floor: "#4a4468", floorB: "#433d60", gap: "#2a2444", ply: "#c99a64", plyB: "#bb8b56", bolt: "#5a3a34",
    wood: "#b5764a", woodB: "#a4683f", woodD: "#6d4030", black: "#1b1730", steel: "#7d86a8", mat: "#2fb5a8", matB: "#289c92", stripe: "#ffc53d", red: "#d2483f", blue: "#3a7fc0", orange: "#ff8a3c",
    face: "#0e0b1d", cream: "#f2e6cf", chalk: "#fbf8f0", pipe: "#9a6a4a",
  });
  const PLAIN = "woodD black steel stripe red blue orange face cream chalk pipe".split(" ");
  const materials = {
    brick: (x, y) => {
      const row = Math.floor(y / 0.1);
      const across = (x + 9) / 0.26 + (row % 2) / 2;
      if ((y / 0.1) % 1 < 0.13 || across % 1 < 0.05) return P.mortar;
      const shade = hash(Math.floor(across), row);
      return shade > 0.74 ? P.brickC : shade > 0.32 ? P.brick : P.brickB;
    },
    floor: (x, y, z) => (((x + 9) / 0.55) % 1 < 0.02 || ((z + 9) / 0.55) % 1 < 0.03 ? P.gap : noise(x * 3, z * 4) > 0.55 ? P.floorB : P.floor),
    ply: (x, y) => (Math.hypot(((x + 9) % 0.17) - 0.085, ((y + 9) % 0.17) - 0.085) < 0.012 ? P.bolt : noise(x * 3, y * 18) > 0.6 ? P.plyB : P.ply),
    wood: (x, y, z) => (noise(x * 14 + z * 3, y * 3) > 0.55 ? P.woodB : P.wood),
    mat: (x, y, z) => (Math.abs(Math.abs(x - CELLAR.rigX) - 0.4) < 0.025 ? P.stripe : noise(x * 6, z * 6) > 0.55 ? P.matB : P.mat),
    ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
  };
  const { board: b, rigX, grip, z: rigZ } = CELLAR;
  const LAMP = [rigX, 2.15, 1.05];
  const build = () => {
    part();
    quad([-2, 0, 3], [2, 0, 3], [2, 0, 0], [-2, 0, 0], "floor");
    part();
    quad([-2, 0, 0], [2, 0, 0], [2, 3, 0], [-2, 3, 0], "brick");
    box(-2, 2, 0, 0.1, 0, 0.02, "black");
    // pipes under the ceiling
    for (const [y, r, mat] of [[2.16, 0.035, "pipe"], [2.28, 0.02, "steel"]]) beam([-2, y, 0.12], [2, y, 0.12], r, mat);
    for (const x of [-1.25, 0.3]) box(x - 0.02, x + 0.02, 2.1, 2.34, 0, 0.17, "black");
    // the scoreboard, on chains
    box(b.x0 - 0.045, b.x1 + 0.045, b.y0 - 0.045, b.y1 + 0.045, 0.04, 0.13, "black");
    box(b.x0, b.x1, b.y0, b.y1, 0.13, 0.135, "face");
    for (const x of [b.x0 + 0.12, b.x1 - 0.12]) beam([x, b.y1 + 0.04, 0.09], [x, 2.15, 0.12], 0.008, "steel");
    for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) box(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0.13, 0.14, "steel");
    // the plywood panel behind the rig, and rungs up it
    box(rigX - 0.62, rigX + 0.66, 0.1, 2.02, 0.02, 0.06, "ply");
    // the rig: two posts, a beam and feet
    for (const s of [-1, 1]) {
      const x = rigX + s * 0.53;
      box(x - 0.035, x + 0.035, 0, 1.98, rigZ - 0.09, rigZ - 0.02, "wood");
      beam([x, 0.03, rigZ - 0.3], [x, 0.03, rigZ + 0.28], 0.03, "woodD");
      beam([x, 0.32, rigZ - 0.05], [x, 0.05, rigZ + 0.2], 0.018, "woodD");
    }
    box(rigX - 0.6, rigX + 0.6, 1.86, 1.96, rigZ - 0.1, rigZ - 0.01, "wood");
    box(rigX - 0.46, rigX + 0.46, grip - 0.01, 1.87, rigZ - 0.09, rigZ - 0.05, "ply");
    box(rigX - 0.8, Math.min(1.9, rigX + 0.8), 0.004, 0.06, rigZ - 0.32, rigZ + 0.5, "mat");
    // under the scoreboard: a shelf of weights, chalk and tape
    box(-1.42, 0.02, 0.4, 0.45, 0.03, 0.34, "wood");
    for (const x of [-1.36, -0.08]) box(x, x + 0.05, 0, 0.4, 0.06, 0.3, "woodD");
    box(-1.42, 0.02, 0.1, 0.14, 0.03, 0.34, "wood");
    const bell = (x, y, z, r, mat) => {
      rock(kit, [x, y + r, z], [r, r, r * 0.9], 3, mat, 0.02);
      beam([x - r * 0.6, y + r * 1.5, z], [x - r * 0.5, y + r * 2.3, z], 0.013, "steel");
      beam([x + r * 0.6, y + r * 1.5, z], [x + r * 0.5, y + r * 2.3, z], 0.013, "steel");
      beam([x - r * 0.55, y + r * 2.3, z], [x + r * 0.55, y + r * 2.3, z], 0.015, "steel");
    };
    bell(-1.2, 0.45, 0.2, 0.085, "red");
    bell(-0.96, 0.45, 0.2, 0.07, "blue");
    bell(-1.18, 0.14, 0.2, 0.075, "stripe");
    for (let i = 0; i < 4; i++) beam([-0.78 + i * 0.045, 0.23, 0.12], [-0.78 + i * 0.045, 0.23, 0.13], 0.085 - i * 0.012, "black");
    beam([-0.62, 0.45, 0.2], [-0.62, 0.57, 0.2], 0.065, "orange", 0.075);
    rock(kit, [-0.62, 0.575, 0.2], [0.07, 0.035, 0.07], 8, "chalk", 0.4);
    beam([-0.4, 0.45, 0.2], [-0.4, 0.49, 0.2], 0.045, "cream");
    beam([-0.4, 0.49, 0.2], [-0.4, 0.53, 0.2], 0.04, "blue");
    beam([-0.2, 0.45, 0.2], [-0.2, 0.62, 0.2], 0.032, "mat");
    beam([-0.2, 0.62, 0.2], [-0.2, 0.66, 0.2], 0.018, "black");
    // a rope coiled on the floor shelf
    ropePile(kit, [-0.36, 0.14, 0.18], 0.13, 4, "orange", "cream");
    // the lamp over the rig
    beam([LAMP[0], 2.6, LAMP[2]], [LAMP[0], LAMP[1] + 0.05, LAMP[2]], 0.006, "black");
    beam([LAMP[0], LAMP[1] + 0.06, LAMP[2]], [LAMP[0], LAMP[1] - 0.03, LAMP[2]], 0.03, "black", 0.11);
  };
  const lamps = [
    { p: [LAMP[0] - 0.1, 2.9, 1.7], aim: [rigX, 0.7, 0.3], power: 1.25, inner: 0.45, outer: 0.95, falloff: 0.06, color: [1, 0.88, 0.7] },
    { p: [-1.1, 2.8, 2.4], aim: [-0.8, 0.8, 0], power: 0.6, inner: 0.5, outer: 1, falloff: 0.05, color: [0.8, 0.82, 1] },
  ];
  const climber = stageClimber({ at: project([rigX, 0.06, rigZ]), scale: CAM.f / (CAM.z - rigZ) });
  let shown = false;
  const animate = (f, T, t, wind, show) => {
    f.halo([LAMP[0], LAMP[1] - 0.03, LAMP[2]], 30, [1, 0.85, 0.5], 0.26);
    if (!show) return;
    // the scoreboard lights the cellar in the color of what's on
    if (show.glow) {
      const c = show.glow;
      const beat = wind && show.hanging ? 0.88 + 0.12 * Math.sin(t * 6) : 1;
      const [lx, ly, lz] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0.75];
      f.addLight((x, y, z, nx, ny, nz) => {
        const [dx, dy, dz] = [lx - x, ly - y, lz - z];
        const d2 = 0.3 + dx * dx * 0.5 + dy * dy + dz * dz;
        const k = Math.round(((0.4 + 0.6 * Math.max(0, (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2))) / d2) * beat * 5) / 8;
        return k > 0.05 ? [c[0] * k, c[1] * k, c[2] * k] : null;
      });
      const [x0, y0] = project([b.x0, b.y1, 0.135]).map(Math.round);
      const [x1, y1] = project([b.x1, b.y0, 0.135]).map(Math.round);
      for (let x = x0; x < x1; x++) for (const y of [y0, y1 - 1]) f.pixel(x, y, c, 0.8);
      for (let y = y0; y < y1; y++) for (const x of [x0, x1 - 1]) f.pixel(x, y, c, 0.8);
      // how far along it is, as a row of bulbs
      const bulbs = 24;
      for (let i = 0; i < bulbs; i++) {
        const x = x0 + 4 + Math.round((i * (x1 - x0 - 10)) / (bulbs - 1));
        drawPatch(f, x, y1 - 6, 2, 2, i < Math.round(show.progress * bulbs) ? c : [0.2, 0.17, 0.32]);
      }
    }
    if (show.tool) {
      const [cx, foot] = project([rigX, grip + 0.17, rigZ]).map(Math.round);
      drawPicture(f, show.tool, cx - (show.tool.w >> 1), foot - (show.tool.h >> 1));
    }
    if (shown) climber(f, show, t, wind, show.glow && show.glow.map((v) => 0.93 + 0.07 * v));
    shown = true;
  };
  return {
    ...{ materials, build, animate, lamps },
    timeOfDay: (h) => ({ ...roomTime(h), amb: [0.36, 0.33, 0.47] }),
    skyFill: 0.2,
    bounce: 0,
    shades: 60,
    lampSkips: ["black"],
  };
};

/* ---- log: base camp ---- */
const CAMP_FIRE = [0.92, 0.02, -0.55];
const CAMP_PLACE = [0.2, 0, 0.3]; // where the climber stands
const createCamp = (kit) => {
  const { W, CAM, part, quad, box, beam, tri, project } = kit;
  const HZ = CAM.horizon;
  const P = hexColors({
    turf: "#7a9a55", turfB: "#6a8a4c", turfC: "#8fae5e", dirt: "#a88a68", dirtB: "#977a5b", snow: "#eaf1fb", snowB: "#cfdcf0", rock: "#8a86a0", rockB: "#75718c", rockC: "#a09cb4",
    tent: "#ffb52e", tentB: "#f09a1e", door: "#5a2a3c", pole: "#e8e2d4", wood: "#a86e46", woodB: "#94603c", woodD: "#6d4030", page: "#fbf4e2", ink: "#7a6480", cover: "#c93a55",
    black: "#1b1730", flame: "#ffcf6a", steel: "#aeb6d0", red: "#e0485a", log: "#7d5740", pack: "#2f8fd0", packB: "#236fa8", bed: "#ff7a4a", mtn: "#8f93c9", mtnB: "#666ba8",
  });
  const PLAIN = "snow door pole woodD cover black flame steel red log pack packB bed".split(" ");
  const height = (x, z) => {
    if (z > -1.6) return 0;
    const away = -1.6 - z;
    return -0.05 * away + 0.16 * away * (noise(x * 0.3 + 2, z * 0.25 + 5) - 0.42) * smoothstep(0, 5, away);
  };
  const materials = {
    turf: (x, y, z) => {
      const n = noise(x * 1.6 + 3, z * 1.1) * 0.65 + noise(x * 6, z * 5) * 0.35;
      const away = smoothstep(4, 15, -z);
      if (n + away * 0.5 > 0.72) return hash(Math.floor(x * 40), Math.floor(z * 24)) > 0.6 ? P.snowB : P.snow;
      if (n < 0.33) return noise(x * 14, z * 9) > 0.5 ? P.dirt : P.dirtB;
      const blade = hash(Math.floor(x * 70), Math.floor(z * 30));
      return blade > 0.72 ? P.turfC : blade > 0.32 ? P.turf : P.turfB;
    },
    rock: (x, y, z) => {
      if (y > 0.3 && noise(x * 5, z * 5) > 0.45) return P.snow;
      const n = noise(x * 5 + z * 3, y * 7);
      return n > 0.62 ? P.rockC : n > 0.36 ? P.rock : P.rockB;
    },
    tent: (x, y, z) => (((z + 9) / 0.5) % 1 < 0.08 ? P.tentB : noise(x * 3, y * 3) > 0.62 ? P.tentB : P.tent),
    wood: (x, y, z) => (((y + 9) / 0.115) % 1 < 0.1 ? P.woodD : noise(x * 3, y * 26 + z * 3) > 0.55 ? P.woodB : P.wood),
    crateTop: (x, y, z) => (((z + 9) / 0.12) % 1 < 0.08 ? P.woodD : noise(x * 3, z * 26) > 0.55 ? P.woodB : P.wood),
    page: (x, y, z) => (((z + 9) / 0.026) % 1 < 0.35 ? mix3(P.page, P.ink, 0.45) : P.page),
    ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
  };
  const TENT = { x: -1.02, z: -1.75, half: 0.78, tall: 1.12, long: 1.3 };
  const CRATE = { x: -0.76, z: 0.62, top: 0.42 };
  const LANTERN = [-1.04, CRATE.top + 0.07, 0.5];
  const POLES = [[-1.62, 1.9, -1.0], [1.62, 2.0, -1.2]];
  const build = () => {
    landscape(kit, height, [3.6, 2.8, 2.2, 1.6, 1, 0.5, 0, -0.5, -1, -1.5, -2, -2.6, -3.3, -4.2, -5.3, -6.6, -8.2, -10, -12.5, -15, -18, -22, -27], "turf", 60);
    // the tent, open toward us
    const { x, z, half, tall, long } = TENT;
    const arch = (k) => [x + Math.cos(Math.PI * (1 - k)) * half, Math.pow(Math.sin(Math.PI * k), 0.72) * tall];
    part();
    const N = 14;
    for (let i = 0; i < N; i++) {
      const [a, b] = [arch(i / N), arch((i + 1) / N)];
      quad([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1] * 0.96, z - long], [a[0], a[1] * 0.96, z - long], "tent");
    }
    part();
    for (let i = 0; i < N; i++) {
      const [a, b] = [arch(i / N), arch((i + 1) / N)];
      tri([x, 0, z - 0.05], [a[0], a[1], z - 0.05], [b[0], b[1], z - 0.05], "door", { glow: "tent" });
    }
    for (const s of [-1, 1]) {
      part();
      for (let i = 0; i < 6; i++) {
        const at = (k) => (s < 0 ? arch(k) : [2 * x - arch(k)[0], arch(k)[1]]);
        const [a, b] = [at((i / 6) * 0.42), at(((i + 1) / 6) * 0.42)];
        tri([x + s * half * 0.62, 0, z - 0.01], [a[0], a[1], z - 0.01], [b[0], b[1], z - 0.01], "tent");
      }
    }
    for (let i = 0; i < N; i++) {
      const [a, b] = [arch(i / N), arch((i + 1) / N)];
      beam([a[0], a[1], z + 0.01], [b[0], b[1], z + 0.01], 0.018, "pole");
    }
    box(x - 0.3, x + 0.3, 0.02, 0.1, z - 0.8, z - 0.02, "bed");
    // the crate, with the logbook on it and a lantern beside
    const { x: cx, z: cz, top } = CRATE;
    box(cx - 0.36, cx + 0.4, 0, top - 0.03, cz - 0.25, cz + 0.25, "wood");
    box(cx - 0.4, cx + 0.44, top - 0.03, top, cz - 0.28, cz + 0.28, "crateTop");
    for (const s of [-0.36, 0.36]) box(cx + s - 0.01, cx + s + 0.05, 0, top - 0.03, cz + 0.25, cz + 0.27, "woodD");
    box(cx - 0.08, cx + 0.34, top, top + 0.012, cz - 0.15, cz + 0.17, "cover");
    part();
    for (const s of [-1, 1]) quad([cx + 0.13, top + 0.022, cz - 0.14], [cx + 0.13 + s * 0.195, top + 0.038, cz - 0.14], [cx + 0.13 + s * 0.195, top + 0.034, cz + 0.155], [cx + 0.13, top + 0.018, cz + 0.155], "page");
    beam([cx + 0.2, top + 0.045, cz + 0.12], [cx + 0.37, top + 0.05, cz + 0.02], 0.009, "red");
    hangLantern(kit, LANTERN, LANTERN[1] + 0.2);
    // a pack with a rolled mat, and ice axes stuck in the snow
    rock(kit, [1.2, 0.21, 0.4], [0.17, 0.22, 0.14], 6, "pack", 0.08);
    rock(kit, [1.2, 0.14, 0.52], [0.11, 0.09, 0.06], 9, "packB", 0.06);
    beam([1.03, 0.45, 0.4], [1.37, 0.45, 0.4], 0.045, "red");
    for (const x of [1.12, 1.28]) beam([x, 0.02, 0.56], [x, 0.44, 0.46], 0.01, "black");
    // the fire: stones, logs, and a log to sit on
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 2 * Math.PI;
      rock(kit, [CAMP_FIRE[0] + Math.cos(a) * 0.25, 0.02, CAMP_FIRE[2] + Math.sin(a) * 0.22], [0.07, 0.055, 0.06], i, "rock");
    }
    for (const a of [0.3, 1.4, 2.5]) beam([CAMP_FIRE[0] - Math.cos(a) * 0.17, 0.03, CAMP_FIRE[2] - Math.sin(a) * 0.14], [CAMP_FIRE[0] + Math.cos(a) * 0.17, 0.11, CAMP_FIRE[2] + Math.sin(a) * 0.14], 0.028, "log");
    beam([0.62, 0.09, -1.5], [1.5, 0.09, -1.6], 0.085, "log");
    // boulders, and the poles the flags hang from
    rock(kit, [1.75, 0.1, -2.4], [0.6, 0.55, 0.5], 4, "rock", 0.3);
    rock(kit, [0.35, 0, -3.4], [0.34, 0.24, 0.3], 7, "rock", 0.3);
    POLES.forEach(([a, b, c]) => {
      beam([a, 0, c], [a, b, c], 0.022, "woodD", 0.016);
      rock(kit, [a, 0.02, c], [0.13, 0.09, 0.12], 3, "rock");
    });
  };

  /* Big mountains, close by, pink when the sun is low. */
  const PEAKS = [[-10, 58, 0.72], [62, 100, 0.95], [128, 74, 0.8], [186, 118, 1.05], [262, 70, 0.8]];
  const skyline = Array.from({ length: W }, (_, x) =>
    Math.max(...PEAKS.map(([cx, tall, slope]) => tall - Math.abs(x - cx) * slope)) + 9 * (noise(x * 0.12, 4) - 0.5) + 5 * (noise(x * 0.42, 9) - 0.5)
  );
  const far = (x, y, T, sky) => {
    const top = HZ + 8 - skyline[x];
    if (y < top) return null;
    const light = T.amb.map((v, i) => clamp(v + T.col[i] * 0.55));
    const [near] = PEAKS.map(([cx, tall, slope]) => [cx, tall - Math.abs(x - cx) * slope]).sort((a, b) => b[1] - a[1]);
    const bend = 9 * (noise(y * 0.09, near[0]) - 0.5);
    const sunny = x + bend < near[0];
    const deep = (y - top) / 60;
    const bare = noise(x * 0.16 + (sunny ? 0 : 40), y * 0.11) > 0.82 - deep * 0.55;
    const c = bare ? (sunny ? P.mtn : P.mtnB) : sunny ? P.snow : P.snowB;
    const glow = smoothstep(0.5, 0.05, Math.min(T.m, 1 - T.m) * 2.4) * (T.day ? 1 : 0);
    const warm = sunny ? mix3(light, [1.15, 0.72, 0.55], glow * 0.7) : light.map((v, i) => v * [0.68, 0.74, 0.9][i]);
    return mix3([c[0] * warm[0], c[1] * warm[1], c[2] * warm[2]], sky, 0.1 + 0.3 * clamp(deep * 0.7));
  };
  const sky = createSky(kit, far);
  const climber = stageClimber({ at: project(CAMP_PLACE), scale: CAM.f / (CAM.z - CAMP_PLACE[2]) });
  const FLAG_DAYS = [C.magenta, C.gold, C.green, C.cyan, C.violet, "#ff8a3c", "#4aa8ff"].map(hexColor);
  let shown = false;
  const animate = (f, T, t, wind, show) => {
    sky(f, T, t, T.orb);
    const light = outdoorTint(T);
    // a line of flags: one for each day of the week, in color if they trained
    const [a, b] = POLES;
    const line = (k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) - 0.34 * Math.sin(k * Math.PI) - 0.03, lerp(a[2], b[2], k)];
    for (let i = 0; i < 160; i++) f.point(line(i / 160), SHADE, 0.8);
    (show?.week || [0, 0, 0, 0, 0, 0, 0]).forEach((trained, d) => {
      const k = (d + 0.5) / 7;
      const c = trained ? FLAG_DAYS[d] : [0.72, 0.7, 0.78];
      for (let i = 0; i < 9; i++) {
        const [p, q] = [line(k + (i / 9 - 0.5) * 0.095), line(k + ((i + 1) / 9 - 0.5) * 0.095)];
        const wave = (n) => wind * 0.05 * Math.sin(t * 4 + d * 1.7 + n * 0.8);
        const [u, v] = [wave(i), wave(i + 1)];
        const shade = (0.86 + 2.2 * (v - u)) * (trained ? 1 : 0.62);
        const own = c.map((s, n) => clamp(s * shade * light[n]));
        const drop = trained ? 0.24 : 0.17;
        f.tri(p, q, [q[0], q[1] - drop + v * 0.5, q[2] + 0.02], own);
        f.tri(p, [q[0], q[1] - drop + v * 0.5, q[2] + 0.02], [p[0], p[1] - drop + u * 0.5, p[2] + 0.02], own);
      }
    });
    drawFire(f, CAMP_FIRE, t, 0.55 + 0.45 * T.lamps);
    f.halo([LANTERN[0], LANTERN[1] + 0.04, LANTERN[2]], 24, [1, 0.65, 0.3], (0.08 + 0.26 * T.lamps) * flicker(t, wind));
    // snow in the air
    if (wind)
      for (let i = 0; i < 26; i++) {
        const p = [-1.7 + ((3.4 * hash(i, 1) + t * 0.09 + 0.12 * Math.sin(t * 0.8 + i)) % 3.4), 2.4 - ((2.4 * hash(i, 2) + t * 0.16) % 2.4), -1.2 + 2 * hash(i, 3)];
        f.point(p, [1, 1, 1], 0.55);
      }
    if (!show) return;
    if (shown) climber(f, show, t, wind, light.map((v, i) => Math.min(1, v + T.lamps * [0.34, 0.14, 0][i])));
    shown = true;
  };
  return {
    ...{ materials, build, animate },
    timeOfDay: (h) => {
      const T = homeTime(h);
      return { ...T, orb: [120 - Math.cos(Math.PI * T.m) * 104, 118 - Math.sin(Math.PI * T.m) * 78] };
    },
    extraLight: (p, n, T, out) => {
      const [x, y, z] = sub([LANTERN[0], LANTERN[1] + 0.1, LANTERN[2]], p);
      const d2 = 0.03 + x * x + y * y + z * z;
      const k = (0.05 + 0.1 * T.lamps) * (0.3 + 0.7 * Math.max(0, (x * n[0] + y * n[1] + z * n[2]) / Math.sqrt(d2))) / d2;
      out[0] += k;
      out[1] += k * 0.62;
      out[2] += k * 0.28;
    },
    sunArea: { center: [0, 0.6, -0.8], radius: 4.2 },
    glow: (tag, T) => (tag === "tent" ? [1, 0.66, 0.3, 0.25 + 0.6 * T.lamps] : [1, 0.86, 0.5, 0.95]),
    shades: 60,
  };
};

/* ---- charts: the observatory ---- */
/* Your results as a constellation, seen through the open dome. */
const STAR_CHART = { x0: 52, x1: 188, y0: 78, y1: 134 };
const createObservatory = (kit) => {
  const { W, H, part, quad, box, beam, tri } = kit;
  const P = hexColors({
    dome: "#33407e", domeB: "#2c3870", rib: "#c98b3c", ribB: "#e8b45a", wall: "#3d2f63", wallB: "#372a5a", trim: "#d9a441", floor: "#2c2450", floorB: "#352b5e", star: "#e8b45a",
    brass: "#d9993c", brassB: "#f2c869", brassD: "#94602c", glass: "#9fe8ff", wood: "#8a4a34", woodB: "#7a3f2d", woodD: "#54291f", black: "#161228", page: "#f6ecd2", ink: "#5a4a8a",
    sea: "#2f8fc0", land: "#5fae6a", red: "#c23a5a", green: "#3f8a5c", flame: "#ffcf6a",
  });
  const PLAIN = "rib ribB trim star brass brassB brassD glass woodD black sea red green flame".split(" ");
  const back = -1.3;
  const SLIT = { half: 1.12, y0: 0.98, y1: 1.72 }; // straight up to y1, then round
  const materials = {
    dome: (x, y, z) => (((y + 9) / 0.3) % 1 < 0.035 ? P.rib : noise(x * 2, y * 5 + z) > 0.55 ? P.domeB : P.dome),
    wall: (x, y, z) => (((x + z * 0.7 + 9) / 0.16) % 1 < 0.08 ? P.trim : ((x + z * 0.7 + 9) / 0.16) % 1 < 0.54 ? P.wall : P.wallB),
    floor: (x, y, z) => {
      const [u, v] = [x, z - 0.2];
      const r = Math.hypot(u, v);
      const a = Math.atan2(v, u);
      if (Math.abs(r - 1.22) < 0.03 || Math.abs(r - 1.08) < 0.012) return P.star;
      if (r < 1.02 && r < 0.42 + 0.58 * Math.pow(Math.abs(Math.cos(a * 4)), 10)) return r < 0.36 ? P.floor : P.star;
      return r > 1.22 ? P.floorB : P.floor;
    },
    wood: (x, y, z) => (noise(x * 3 + z * 2, y * 16) > 0.55 ? P.woodB : P.wood),
    page: (x, y, z) => (Math.abs(((x * 3 + z * 7 + 9) % 0.3) - 0.15) < 0.025 ? P.ink : P.page),
    globe: (x, y, z) => (noise(x * 11 + 3, y * 11 + z * 6) > 0.56 ? P.land : P.sea),
    ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
  };
  const CANDLE = [-1.02, 0.72, 0.42];
  const build = () => {
    part();
    quad([-3, 0, 3], [3, 0, 3], [3, 0, back], [-3, 0, back], "floor");
    // the back of the dome, around the opening
    const { half, y0, y1 } = SLIT;
    part();
    quad([-3, 0, back], [3, 0, back], [3, y0 - 0.12, back], [-3, y0 - 0.12, back], "wall");
    part();
    for (const s of [-1, 1]) quad([s * 3, y0 - 0.12, back], [s * half, y0 - 0.12, back], [s * half, y1, back], [s * 3, y1, back], "dome");
    quad([-half, y0 - 0.12, back], [half, y0 - 0.12, back], [half, y0, back], [-half, y0, back], "dome");
    const N = 20;
    const round = (k) => [-Math.cos(k * Math.PI) * half, y1 + Math.sin(k * Math.PI) * 1.0];
    for (let i = 0; i < N; i++) {
      const [a, b] = [round(i / N), round((i + 1) / N)];
      quad([a[0], a[1], back], [b[0], b[1], back], [b[0], 5, back], [a[0], 5, back], "dome");
      beam([a[0], a[1], back + 0.03], [b[0], b[1], back + 0.03], 0.045, "ribB");
      const [c, d] = [[a[0] * 1.13, y1 + (a[1] - y1) * 1.13], [b[0] * 1.13, y1 + (b[1] - y1) * 1.13]];
      beam([c[0], c[1], back + 0.02], [d[0], d[1], back + 0.02], 0.02, "rib");
    }
    for (const s of [-1, 1]) {
      quad([s * 3, y1, back], [s * half, y1, back], [s * half, 5, back], [s * 3, 5, back], "dome");
      beam([s * half, y0, back + 0.03], [s * half, y1, back + 0.03], 0.045, "ribB");
      beam([s * half * 1.13, y0, back + 0.02], [s * half * 1.13, y1, back + 0.02], 0.02, "rib");
      // curved side walls with their ribs
      for (let i = 0; i < 6; i++) {
        const at = (k) => [s * (1.98 - 0.5 * (1 - Math.cos((k / 6) * 1.2))), back + (k / 6) * 2.4];
        const [p, q] = [at(i), at(i + 1)];
        part();
        quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], 0.86, q[1]], [p[0], 0.86, p[1]], "wall");
        quad([p[0], 0.86, p[1]], [q[0], 0.86, q[1]], [q[0] * 0.8, 3, q[1]], [p[0] * 0.8, 3, p[1]], "dome");
      }
    }
    box(-3, 3, y0 - 0.16, y0 - 0.06, back, back + 0.12, "trim");
    // the telescope on its mount, aimed at the opening
    const joint = [0.92, 0.95, 0.2];
    for (const a of [0.4, 2.5, 4.6]) beam([joint[0], 0.55, joint[2]], [joint[0] + Math.cos(a) * 0.36, 0.01, joint[2] + Math.sin(a) * 0.3], 0.024, "wood");
    beam([joint[0], 0.5, joint[2]], [joint[0], 0.92, joint[2]], 0.035, "brassD");
    beam([joint[0] - 0.09, 0.93, joint[2]], [joint[0] + 0.09, 0.93, joint[2]], 0.05, "brass");
    const along = normalize([-0.72, 0.5, -0.6]);
    const spot = (k, off = 0) => [joint[0] + along[0] * k, joint[1] + 0.08 + along[1] * k + off, joint[2] + along[2] * k];
    const tube = (k0, k1, r0, r1, mat) => {
      part();
      const s = normalize(cross(along, [0, 1, 0]));
      const u = cross(s, along);
      const at = (k, r, i) => spot(k).map((v, j) => v + r * (s[j] * Math.cos((i / 10) * 2 * Math.PI) + u[j] * Math.sin((i / 10) * 2 * Math.PI)));
      for (let i = 0; i < 10; i++) {
        quad(at(k0, r0, i), at(k0, r0, i + 1), at(k1, r1, i + 1), at(k1, r1, i), mat);
        tri(spot(k1), at(k1, r1, i), at(k1, r1, i + 1), mat === "brassB" ? "glass" : mat);
        tri(spot(k0), at(k0, r0, i), at(k0, r0, i + 1), mat);
      }
    };
    tube(-0.42, 0.1, 0.055, 0.07, "brass");
    tube(0.1, 0.62, 0.085, 0.1, "brass");
    tube(0.62, 0.7, 0.118, 0.118, "brassB");
    tube(0.06, 0.12, 0.096, 0.096, "brassD");
    tube(-0.5, -0.42, 0.036, 0.036, "black");
    beam(spot(-0.2, 0.12), spot(0.25, 0.14), 0.018, "brassB");
    // the desk: charts, a globe, books and a candle
    box(-1.7, -0.52, 0.62, 0.67, 0.1, 0.68, "wood");
    for (const x of [-1.5, -0.62]) box(x, x + 0.06, 0, 0.62, 0.14, 0.62, "woodD");
    box(-1.44, -0.62, 0.48, 0.62, 0.62, 0.65, "wood");
    box(-1.06, -1.0, 0.53, 0.56, 0.65, 0.67, "trim");
    part();
    quad([-1.24, 0.675, 0.24], [-0.66, 0.675, 0.2], [-0.62, 0.675, 0.56], [-1.2, 0.675, 0.6], "page");
    beam([-1.24, 0.685, 0.22], [-1.18, 0.685, 0.6], 0.016, "page");
    rock(kit, [-1.36, 0.9, 0.3], [0.13, 0.13, 0.13], 2, "globe", 0.01);
    beam([-1.36, 0.67, 0.3], [-1.36, 0.69, 0.3], 0.07, "brassD");
    beam([-1.36, 0.69, 0.3], [-1.36, 0.78, 0.3], 0.014, "brass");
    for (let i = 0; i < 14; i++) {
      const at = (k) => [-1.36 + 0.155 * Math.sin((k / 14) * Math.PI), 0.9 - 0.155 * Math.cos((k / 14) * Math.PI), 0.3];
      beam(at(i), at(i + 1), 0.011, "brassB");
    }
    [["red", 0.045], ["green", 0.035], ["ink", 0.05]].reduce((y, [mat, tall]) => {
      box(-0.84 + y * 0.03, -0.6 + y * 0.03, y, y + tall, 0.12, 0.3, mat === "ink" ? "sea" : mat);
      return y + tall;
    }, 0.67);
    beam([CANDLE[0], 0.67, CANDLE[2]], [CANDLE[0], 0.68, CANDLE[2]], 0.045, "brass");
    beam([CANDLE[0], 0.68, CANDLE[2]], [CANDLE[0], CANDLE[1] + 0.03, CANDLE[2]], 0.017, "page");
  };
  const lamps = [
    { p: [-0.6, 2.9, 2.6], aim: [0, 0.6, 0], power: 0.85, inner: 0.6, outer: 1.15, falloff: 0.05, color: [1, 0.8, 0.62] },
  ];

  /* ---- the sky ---- */
  const night = [hexColor("#0a0c2c"), hexColor("#1d2468"), hexColor("#533a8c")];
  const backdrop = Array.from({ length: W * H }, (_, o) => {
    const [x, y] = [o % W, Math.floor(o / W)];
    let c = mix3(night[0], night[1], clamp(Math.round((y / 150) * 9) / 9));
    // the milky way
    const across = (x * 0.55 - (150 - y)) / 26 + 3 * (noise(x * 0.02, y * 0.02) - 0.5);
    const milk = Math.exp(-across * across * 0.35) * (0.35 + 0.65 * noise(x * 0.09, y * 0.09));
    c = mix3(c, night[2], Math.round(milk * 6) / 7);
    const s = hash(x, y);
    if (s > 0.994 - milk * 0.02) c = mix3(c, [1, 0.95, 0.88], 0.4 + 0.6 * hash(y, x));
    return c;
  });
  const starAt = ([x, y]) => [Math.round(lerp(STAR_CHART.x0, STAR_CHART.x1, x)), Math.round(lerp(STAR_CHART.y1, STAR_CHART.y0, y))];
  const animate = (f, T, t, wind, show) => {
    for (let o = 0; o < W * H; o++) {
      if (!f.isSky(o)) continue;
      const c = backdrop[o];
      f.frame.set(c, o * 3);
    }
    const putSky = (x, y, c, a = 1) => x >= 0 && y >= 0 && x < W && y < H && f.isClear(y * W + x) && f.pixel(x, y, c, a);
    for (let i = 0; i < 16; i++) {
      const [x, y] = [30 + Math.floor(180 * hash(i, 7)), 8 + Math.floor(128 * hash(i, 8))];
      const on = 0.3 + 0.7 * Math.abs(Math.sin(t * (0.5 + hash(i)) + i));
      for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) putSky(x + a, y + b, [0.85, 0.92, 1], a || b ? on * 0.45 : 1);
    }
    // a shooting star now and then
    const s = t % 11;
    if (wind && s < 0.8) {
      const n = Math.floor(t / 11);
      const [x0, y0] = [70 + 110 * hash(n, 1), 14 + 40 * hash(n, 2)];
      for (let k = 0; k < 18; k++) putSky(Math.round(x0 - s * 80 + k * 1.6), Math.round(y0 + s * 34 - k * 0.7), [1, 1, 0.9], 1 - k / 18);
    }
    f.halo([CANDLE[0], CANDLE[1] + 0.07, CANDLE[2]], 26, [1, 0.6, 0.25], 0.28 * flicker(t, wind));
    f.point([CANDLE[0], CANDLE[1] + 0.045, CANDLE[2]], [1, 0.75, 0.3]);
    f.point([CANDLE[0], CANDLE[1] + 0.06, CANDLE[2]], [1, 0.95, 0.7]);
    f.point([CANDLE[0], CANDLE[1] + 0.075, CANDLE[2]], [1, 0.6, 0.2]);
    if (!show) return;
    const { points, color, name, since } = show;
    const c = hexColor(color);
    const spots = points.map(starAt);
    // it draws itself, star by star
    const drawn = wind ? since * 3.2 : 99;
    spots.forEach(([x, y], i) => {
      if (i > drawn) return;
      if (i) {
        const [px, py] = spots[i - 1];
        const steps = Math.max(Math.abs(x - px), Math.abs(y - py), 1);
        const upTo = Math.min(1, drawn - i + 1);
        for (let k = 0; k <= steps * upTo; k++) if (k % 4 < 3) putSky(Math.round(lerp(px, x, k / steps)), Math.round(lerp(py, y, k / steps)), mix3(c, [1, 1, 1], 0.25), 0.75);
      }
      const last = i === spots.length - 1;
      const r = last ? 4 + (wind && t % 1.6 < 0.8 ? 1 : 0) : 2;
      for (let b = -r; b <= r; b++)
        for (let a = -r; a <= r; a++) {
          const d = Math.abs(a) + Math.abs(b);
          if ((a === 0 || b === 0 || d < 3) && d <= r) putSky(x + a, y + b, d < 2 ? [1, 1, 1] : mix3(c, [1, 1, 1], 0.35), d < 2 ? 1 : 0.85);
        }
    });
    const text = textPixels(name, 150);
    const [tx, ty] = [(W - text.w) >> 1, STAR_CHART.y1 + 12];
    const edge = mix3(c, [0, 0, 0], 0.35);
    for (let y = -6; y < text.h + 6; y++)
      for (let x = -8; x < text.w + 8; x++) {
        const rim = y === -6 || y === text.h + 5 || x === -8 || x === text.w + 7;
        f.pixel(tx + x, ty + y, rim ? edge : text.lit(x, y) ? c : hexColor(C.bgDeep));
      }
  };
  return {
    ...{ materials, build, animate, lamps },
    timeOfDay: (h) => ({ ...roomTime(h), amb: [0.36, 0.35, 0.56] }),
    extraLight: (p, n, T, out) => {
      const [x, y, z] = sub([CANDLE[0], CANDLE[1] + 0.12, CANDLE[2]], p);
      const d2 = 0.05 + x * x + y * y + z * z;
      const k = (0.09 * (0.3 + 0.7 * Math.max(0, (x * n[0] + y * n[1] + z * n[2]) / Math.sqrt(d2)))) / d2;
      out[0] += k;
      out[1] += k * 0.62;
      out[2] += k * 0.3;
      // starlight through the opening
      const w = 0.28 * Math.max(0, -n[2] * 0.3 + n[1] * 0.7) * smoothstep(1.4, 0.2, Math.abs(p[0]));
      out[1] += w * 0.5;
      out[2] += w;
    },
    skyFill: 0.2,
    bounce: 0,
    shades: 60,
    lampSkips: ["dome", "rib", "ribB"],
  };
};

/* ---- the gym: a wall for every kind of session ---- */
const GYM_HALL = { wide: 0.67, z: 0.42 };
const zoneX = (n) => (n - 2) * GYM_HALL.wide;
const createGymHall = (kit) => {
  const { part, quad, box, beam, project, CAM } = kit;
  const back = -0.95;
  const P = hexColors({
    ply: "#e9dcc2", plyB: "#dccdb0", navy: "#2d3a74", kick: "#2a2540", mat: "#3a4f9a", matB: "#334689", seam: "#1f2a5a", steel: "#4b5068", black: "#1b1730", wall: "#3a3158", wallB: "#443a66",
    cyan: "#2fc4c4", magenta: "#ff3d7f", green: "#4ccf78", gold: "#ffbf34", violet: "#9a7bff", white: "#f2ede2", lampOn: "#fff0c4", wood: "#b5764a", woodD: "#7c4a34", orange: "#ff8330",
  });
  const ZONE_MATS = ["cyan", "magenta", "green", "gold", "violet"];
  const PLAIN = "kick steel black white lampOn wood woodD orange".split(" ").concat(ZONE_MATS);
  // Five facets side by side, each leaning its own way.
  const low = 0.24;
  const FOOT = [-0.95, -0.62, -0.98, -0.72, -0.6, -0.95];
  const HEAD = [-1.12, -0.1, -0.3, -0.62, -0.02, -0.7];
  const edge = (i) => (i - 2.5) * 0.8;
  const top = 2.5;
  const facets = ZONE_MATS.map((_, i) => wallFacet([[edge(i), low, FOOT[i]], [edge(i + 1), low, FOOT[i + 1]], [edge(i + 1), top, HEAD[i + 1]], [edge(i), top, HEAD[i]]]));
  const plywood = (facet, tone, i) => (x, y, z) => {
    const [u, v] = facet.uv(x, y, z);
    if ((v + 9.55) % 1.1 < 0.014) return mix3(P.ply, P.black, 0.35);
    // each has its own stripe of paint
    const paint = [Math.abs(v - 0.5 - u * 0.5) < 0.2, v > 1.1 + Math.abs(u - 0.4) * 1.6, Math.hypot(u - 0.4, v - 1.05) < 0.42 && Math.hypot(u - 0.4, v - 1.05) > 0.24, v < 0.55 + u * 0.4, (Math.floor(u / 0.2) + Math.floor(v / 0.2)) % 2 && v < 0.86][i];
    const own = paint ? mix3(tone, P.black, 0.08) : noise(u * 2, v * 5) > 0.55 ? P.plyB : P.ply;
    return Math.hypot(((u + 9) % 0.17) - 0.085, ((v + 9) % 0.17) - 0.085) < 0.013 ? mix3(own, P.black, 0.4) : own;
  };
  const materials = {
    mat: (x, y, z) => (((x + 9.38) / 0.76) % 1 < 0.02 || ((z + 9) / 0.9) % 1 < 0.02 ? P.seam : noise(x * 1.7, z * 2.3) > 0.55 ? P.matB : P.mat),
    wall: (x, y) => (((y + 9) / 0.22) % 1 < 0.1 ? P.wallB : P.wall),
    ...Object.fromEntries(facets.map((facet, i) => [`zone${i}`, plywood(facet, P[ZONE_MATS[i]], i)])),
    ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
  };
  /* Holds: small feet on the slab, few and far on the steep one, a long
     circle to go round, one proud line, and a neat grid to measure on. */
  const ROUTES = [
    [["chip", 0.2, 0.3, 14], ["chip", 0.55, 0.5, 14], ["crimp", 0.3, 0.8, 17], ["chip", 0.62, 1.05, 14], ["crimp", 0.35, 1.35, 18], ["jug", 0.6, 1.7, 20], ["chip", 0.15, 1.6, 13]],
    [["jug", 0.3, 0.35, 26], ["sloper", 0.6, 0.95, 28], ["jug", 0.28, 1.75, 28]],
    [["jug", 0.2, 0.5, 18], ["jug", 0.5, 0.32, 18], ["pinch", 0.72, 0.65, 18], ["jug", 0.72, 1.2, 18], ["crescent", 0.45, 1.6, 20], ["jug", 0.18, 1.35, 18], ["pocket", 0.12, 0.9, 16]],
    [["bucket", 0.3, 0.4, 24], ["pinch", 0.5, 0.85, 22, 0.4], ["crescent", 0.3, 1.25, 24], ["wedge", 0.55, 1.62, 28], ["jug", 0.45, 2.0, 24]],
    [["jug", 0.2, 0.35, 17], ["jug", 0.6, 0.35, 17], ["jug", 0.4, 0.85, 17], ["jug", 0.4, 1.3, 17], ["jug", 0.4, 1.75, 17]],
  ];
  const build = () => {
    part();
    quad([-3, 0, 3.6], [3, 0, 3.6], [3, 0, back], [-3, 0, back], "mat");
    part();
    quad([-3, 0, back - 0.4], [3, 0, back - 0.4], [3, 5, back - 0.4], [-3, 5, back - 0.4], "wall");
    facets.forEach((facet, i) => {
      part();
      quad(...facet.corners, `zone${i}`);
      part();
      const [a, b] = facet.corners;
      quad([a[0], 0, a[2]], [b[0], 0, b[2]], b, a, "kick");
      beam(facet.corners[3], facet.corners[2], 0.03, "steel");
      ROUTES[i].forEach(([shape, u, v, cm, turn]) => boltOn(kit, facet, [shape, u, v, cm, i === 1 || i === 3 ? "white" : ZONE_MATS[i], turn]));
      // an arrow up the test wall's side, for measuring
      if (i === 4) for (let n = 0; n < 9; n++) box(facet.at(0.06, 0)[0], facet.at(0.06, 0)[0] + (n % 2 ? 0.04 : 0.08), 0.4 + n * 0.2, 0.42 + n * 0.2, facet.at(0.06, 0.2 + n * 0.2, 0.02)[2], facet.at(0.06, 0.2 + n * 0.2, 0.03)[2], "white");
    });
    // the rail, its lights, and a banner over each wall
    for (const dy of [0, 0.12]) beam([-2.6, 2.5 + dy, 0.35], [2.6, 2.5 + dy, 0.35], 0.016, "steel");
    for (let i = 0; i < 20; i++) beam([-2.6 + i * 0.26, 2.5 + (i % 2) * 0.12, 0.35], [-2.34 + i * 0.26, 2.5 + ((i + 1) % 2) * 0.12, 0.35], 0.008, "steel");
    ZONE_MATS.forEach((mat, i) => {
      const x = zoneX(i);
      box(x - 0.2, x + 0.2, 1.88, 2.34, 0.34, 0.345, mat);
      part();
      kit.tri([x - 0.2, 1.88, 0.345], [x + 0.2, 1.88, 0.345], [x, 1.76, 0.345], mat);
      beam([x - 0.215, 2.34, 0.345], [x + 0.215, 2.34, 0.345], 0.014, "wood");
      for (const s of [-0.18, 0.18]) beam([x + s, 2.35, 0.345], [x + s, 2.5, 0.35], 0.005, "black");
    });
    // a bench and a bucket of chalk at the sides
    box(1.62, 2.3, 0.2, 0.25, 0.3, 0.55, "wood");
    box(1.68, 1.73, 0, 0.2, 0.33, 0.52, "steel");
    beam([-1.86, 0, 0.15], [-1.86, 0.2, 0.15], 0.075, "orange", 0.09);
    rock(kit, [-1.86, 0.2, 0.15], [0.085, 0.045, 0.085], 8, "white", 0.4);
  };
  const lamps = [
    { p: [0, 3.9, 3.0], aim: [0, 0.8, -0.5], power: 1.2, inner: 0.7, outer: 1.3, falloff: 0.02, color: [1, 0.95, 0.86] },
  ];
  const climber = stageClimber({ at: project([0, 0, GYM_HALL.z]), scale: CAM.f / (CAM.z - GYM_HALL.z) });
  const tone = ZONE_MATS.map((m) => P[m]);
  let shown = false;
  let where = null; // the climber's place along the walls, which eases
  const animate = (f, T, t, wind, show) => {
    const on = show ? GYM_ZONES.indexOf(show.zone) : -1;
    if (on >= 0) {
      const [x0, c] = [zoneX(on), tone[on]];
      f.addLight((x, y, z, nx, ny, nz) => {
        // a cone of light from the rail, wider toward the floor
        const reach = 0.24 + (2.5 - y) * 0.09;
        const d = Math.abs(x - x0 * (1 + 0.13 * clamp(-z))) / reach;
        if (d > 1.25) return null;
        const k = (d < 0.85 ? 0.42 : d < 1.05 ? 0.26 : 0.12) * (0.55 + 0.45 * Math.max(nz, ny));
        return [k * (0.7 + 0.5 * c[0]), k * (0.7 + 0.5 * c[1]), k * (0.7 + 0.5 * c[2])];
      });
      // the others wait in the dark
      const [zx] = project([x0, 1, 0]);
      if (show.only)
        for (let y = 0; y < f.H; y++)
          for (let x = 0; x < f.W; x++) {
            const d = Math.abs(x + 0.5 - zx) / 34;
            if (d > 1) {
              const o = (y * f.W + x) * 3;
              const k = d > 1.25 ? 0.5 : 0.72;
              for (let i = 0; i < 3; i++) f.frame[o + i] *= k;
            }
          }
    }
    GYM_ZONES.forEach((zone, i) => {
      const [cx, cy] = project([zoneX(i), 2.1, 0.345]).map(Math.round);
      const lit = i === on || !show?.only;
      drawIcon(f, PLAN_ICONS[zone] || zone, cx - 12, cy - 13, 2, [1, 1, 1], mix3(tone[i], SHADE, 0.72), lit ? 1 : 0.5);
      if (i === on) f.halo([zoneX(i), 2.55, 0.4], 20, [1, 0.95, 0.8], 0.4);
    });
    if (!show) return;
    const goal = zoneX(Math.max(0, on));
    if (where === null || !wind) where = goal;
    const step = goal - where;
    where += Math.abs(step) < 0.02 ? step : step * 0.3;
    const walking = Math.abs(step) > 0.05;
    const shift = [Math.round(project([where, 0, GYM_HALL.z])[0] - project([0, 0, GYM_HALL.z])[0]), walking ? -Math.round(3 * Math.abs(Math.sin(t * 11))) : 0];
    if (shown) climber(f, { ...{ look: show.look, gear: show.gear, mood: show.mood, since: show.since }, shift }, t, wind);
    shown = true;
  };
  return {
    ...{ materials, build, animate, lamps },
    timeOfDay: (h) => ({ ...roomTime(h), amb: [0.46, 0.43, 0.54] }),
    skyFill: 0.2,
    bounce: 0,
    shades: 60,
    lampSkips: ["steel", "black", "wood", ...ZONE_MATS],
  };
};

/* ---- settings: the gear room ---- */
const GEAR_NOOKS = [-0.93, -0.31, 0.31, 0.93];
const createGearRoom = (kit) => {
  const { part, quad, box, beam, project } = kit;
  const P = hexColors({
    slat: "#4f6a8c", slatB: "#476182", gap: "#2c3f5c", wood: "#c08a58", woodB: "#ae7a4b", woodD: "#7c4a34", inside: "#3a2f52", insideB: "#42375c", floor: "#6a5470", floorB: "#604b66", black: "#1b1730",
    steel: "#aeb6d0", orange: "#ff8a3c", cream: "#f2e6cf", teal: "#2fb5a8", red: "#d2483f", gold: "#ffc53d", box: "#c99a64", boxB: "#b98952", tape: "#e8d8b0", blue: "#3a7fc0", glow: "#ffe2a0",
  });
  const PLAIN = "woodD black steel orange cream teal red gold tape blue glow".split(" ");
  const materials = {
    slat: (x, y) => (((y + 9) / 0.17) % 1 < 0.13 ? P.gap : hash(Math.floor((y + 9) / 0.17)) > 0.5 ? P.slat : P.slatB),
    wood: (x, y, z) => (noise(x * 3 + z * 3, y * 16) > 0.55 ? P.woodB : P.wood),
    inside: (x) => (((x + 9) / 0.12) % 1 < 0.5 ? P.inside : P.insideB),
    floor: (x, y, z) => (((x + 9) / 0.3) % 1 < 0.03 ? P.black : hash(Math.floor((x + 9) / 0.3)) > 0.5 ? P.floor : P.floorB),
    box: (x, y) => (noise(x * 20, y * 20) > 0.6 ? P.boxB : P.box),
    ...Object.fromEntries(PLAIN.map((name) => [name, () => P[name]])),
  };
  const SHELF = { y: 1.0, tall: 0.56 };
  const carabiner = (x, y, mat) => {
    const at = (k) => [x + Math.cos((k / 10) * 2 * Math.PI) * 0.035, y + Math.sin((k / 10) * 2 * Math.PI) * 0.06, 0.05];
    for (let k = 0; k < 10; k++) beam(at(k), at(k + 1), 0.011, k === 1 || k === 2 ? "steel" : mat);
  };
  const build = () => {
    part();
    quad([-2, 0, 3], [2, 0, 3], [2, 0, 0], [-2, 0, 0], "floor");
    part();
    quad([-2, 0, 0], [2, 0, 0], [2, 3, 0], [-2, 3, 0], "slat");
    // four nooks, one for each piece of gear
    const { y, tall } = SHELF;
    box(-1.28, 1.28, y, y + tall, 0.005, 0.012, "inside");
    box(-1.3, 1.3, y - 0.06, y, 0, 0.32, "wood");
    box(-1.3, 1.3, y + tall, y + tall + 0.05, 0, 0.32, "wood");
    for (let i = 0; i <= 4; i++) box(-1.265 + i * 0.62, -1.215 + i * 0.62, y, y + tall, 0, 0.31, "wood");
    for (const x of GEAR_NOOKS) box(x - 0.2, x + 0.2, y + tall - 0.012, y + tall - 0.001, 0.2, 0.26, "glow", { glow: "lamp" });
    // what's on hooks above, and stacked below
    for (let i = 0; i < 9; i++) {
      const x = -1.16 + i * 0.29;
      beam([x, 1.86, 0], [x, 1.86, 0.06], 0.01, "steel");
      carabiner(x, 1.8, ["orange", "teal", "gold", "red", "blue"][i % 5]);
    }
    box(-1.35, 1.35, 0.42, 0.47, 0, 0.36, "wood");
    for (const x of [-1.3, 1.22]) box(x, x + 0.08, 0, 0.94, 0.02, 0.34, "woodD");
    ropePile(kit, [-0.98, 0.47, 0.18], 0.15, 6, "orange", "cream");
    ropePile(kit, [-0.62, 0.47, 0.18], 0.14, 4, "teal", "gold");
    box(-0.36, 0.04, 0.47, 0.72, 0.04, 0.3, "box");
    box(-0.2, -0.12, 0.47, 0.725, 0.035, 0.305, "tape");
    rock(kit, [0.32, 0.59, 0.2], [0.14, 0.12, 0.15], 5, "red", 0.03);
    rock(kit, [0.66, 0.59, 0.2], [0.14, 0.12, 0.15], 6, "blue", 0.03);
    box(0.86, 1.16, 0.47, 0.64, 0.06, 0.3, "teal");
    beam([0.95, 0.68, 0.18], [1.07, 0.68, 0.18], 0.012, "black");
    for (const x of [0.95, 1.07]) beam([x, 0.63, 0.18], [x, 0.68, 0.18], 0.01, "black");
    box(-1.0, -0.42, 0, 0.32, 0.3, 0.72, "box");
    box(-0.75, -0.67, 0, 0.325, 0.295, 0.725, "tape");
    box(0.3, 0.72, 0, 0.26, 0.34, 0.72, "wood");
  };
  const lamps = [
    { p: [-0.4, 2.9, 2.6], aim: [0, 0.9, 0], power: 1.15, inner: 0.6, outer: 1.15, falloff: 0.05, color: [1, 0.92, 0.8] },
  ];
  const animate = (f, T, t, wind, show) => {
    GEAR_NOOKS.forEach((x, i) => {
      const [cx, foot] = project([x, SHELF.y, 0.17]).map(Math.round);
      f.halo([x, SHELF.y + SHELF.tall - 0.05, 0.2], 24, [1, 0.8, 0.5], 0.22);
      const picture = show?.gear[i];
      if (!picture) return;
      drawPatch(f, cx - (picture.w >> 1) + 2, foot - 1, picture.w - 4, 2, SHADE, 0.45);
      drawPicture(f, picture, cx - (picture.w >> 1), foot - picture.h);
    });
  };
  return {
    ...{ materials, build, animate, lamps },
    timeOfDay: roomTime,
    glow: () => [1, 0.92, 0.7, 0.95],
    skyFill: 0.2,
    bounce: 0,
    shades: 60,
    lampSkips: ["glow"],
  };
};

const ROOMS = {
  quests: pageRoom("quests", "#4a2c2a", 226, { y: 1.25, z: 5, f: 460, horizon: 143 }, createQuestHall),
  stats: pageRoom("stats", "#4a2c34", 236, { y: 1.25, z: 5.4, f: 420, horizon: 122 }, createTrophyHall),
  timer: pageRoom("timer", "#433d60", 236, { y: 1.3, z: 5.2, f: 430, horizon: 104 }, createCellar),
  log: pageRoom("log", "#56703f", 226, { y: 1.2, z: 5.2, f: 440, horizon: 112 }, createCamp),
  charts: pageRoom("charts", "#2c2450", 236, { y: 1.2, z: 5, f: 430, horizon: 124 }, createObservatory),
  gym: pageRoom("gym", "#334689", 252, { y: 1.3, z: 6.2, f: 420, horizon: 144 }, createGymHall),
  items: pageRoom("items", "#604b66", 206, { y: 1.2, z: 5, f: 430, horizon: 112 }, createGearRoom),
};

const BIGGEST_HUNG_PX = 58;
/* Hangs a set on the pegboard: in rows, at their sizes next to each other,
   as big as fits. Returns renders for the scene. */
const hangSet = (set) => {
  const { board, camera } = SHOP_VIEW;
  const perMetre = camera.f / camera.z;
  const room = [board.w * perMetre - 6, board.len * perMetre - 10];
  const GAP = 6;
  const inRows = (zoom) => {
    const rows = [];
    let across = Infinity;
    for (const { id } of set.holds) {
      const model = HOLD_MODELS[id];
      const metres = (model.cm / 100) * zoom;
      const w = metres * perMetre;
      const h = (w * model.mesh.height) / model.mesh.width;
      if (across + w > room[0]) {
        rows.push({ holds: [], w: -GAP, h: 0 });
        across = 0;
      }
      const row = rows.at(-1);
      row.holds.push({ id, model, metres, w });
      row.w += w + GAP;
      row.h = Math.max(row.h, h);
      across += w + GAP;
    }
    return { rows, tall: rows.reduce((sum, r) => sum + r.h + GAP, -GAP) };
  };
  const widest = Math.max(...set.holds.map(({ id }) => HOLD_MODELS[id].cm / 100)) * perMetre;
  let zoom = BIGGEST_HUNG_PX / widest;
  while (zoom > 0.2 && inRows(zoom).tall > room[1]) zoom *= 0.96;
  const { rows, tall } = inRows(zoom);
  const spare = (room[1] - tall) / (rows.length + 1);
  const scene = getScene(SHOP_DEF);
  const middle = shopPixel([SHOP.boardX, 0, 0])[0];
  let y = shopPixel([0, board.y + board.len, 0])[1] + 5 + spare;
  return rows.flatMap((row) => {
    const gap = GAP + Math.min(8, (room[0] - row.w) / (row.holds.length + 1));
    let x = middle - (row.w + (gap - GAP) * (row.holds.length - 1)) / 2;
    const cy = Math.round(y + row.h / 2);
    y += row.h + GAP + spare;
    return row.holds.map(({ id, model, metres, w }) => {
      const cx = Math.round(x + w / 2);
      x += w + gap;
      return scene.renderModelHold(model, id, metres, cx, cy, 0);
    });
  });
};

/* Shows a wall with its holds and keeps it moving, stretched to fill its parent. `floating` is the hold
   being dragged, if any, and `show` whatever else the scene needs to know. */
const SCENE_READY = "crimpquest:scene";
const SCENE_FRAME_MS = 83; // 12 a second suits pixel art and spares the battery
const SCENE_MAX_REST_MS = 250;
const BUILD_STEP_MS = 24;
const RELIGHT_HOURS = 0.04;
const localHour = () => {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60;
};
const FRAMES_TO_SETTLE = 3; // until everyone in the scene is drawn
function LivingWall({ def, renders, outline = {}, floating, show, isCovered }) {
  const canvasRef = useRef(null);
  const state = useRef({ holds: null, time: null, job: null, latest: null, frames: 0 });
  state.current.latest = { renders, outline, floating, show, isCovered };

  const refresh = (animate) => {
    const s = state.current;
    const { renders, outline, floating, show } = s.latest;
    if (!s.time) {
      // Built a little at a time, so the page can be used meanwhile.
      const { prepare } = getScene(def, true);
      const until = performance.now() + BUILD_STEP_MS;
      while (!prepare.next().done) if (performance.now() > until) return false;
    }
    const scene = getScene(def);
    const holds = renders.filter((r) => r !== floating);
    const hour = localHour();
    const moved = s.holds && (holds.length !== s.holds.length || holds.some((r, i) => r !== s.holds[i]));
    if (!s.time || (moved && s.job)) {
      // The first draw, or a hold moved while relighting: light it all now.
      s.time = s.job?.time || scene.timeOfDay(hour);
      s.job = null;
      scene.lightStill(s.time, holds);
    } else if (moved) {
      scene.lightStill(s.time, holds, true);
    } else if (animate && s.job) {
      if (s.job.steps.next().done) {
        s.time = s.job.time;
        s.job = null;
      }
    } else if (animate && Math.abs(hour - s.time.h) > RELIGHT_HOURS) {
      // The clock moved on: relight a little each frame.
      const time = scene.timeOfDay(hour);
      s.job = { time, steps: scene.lightInSteps(time, holds) };
    }
    if (moved || animate) {
      const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      scene.drawFrame(s.time, calm ? 30 : 30 + performance.now() / 1000, calm ? 0 : 0.6, show);
    }
    s.holds = holds;
    const ctx = canvasRef.current.getContext("2d");
    s.image = s.image || ctx.createImageData(scene.width, scene.height);
    const outlined = renders.map((r, i) => [r, outline[i] && [...outline[i], 255]]).filter(([, color]) => color);
    scene.present(s.time, floating, outlined, s.image.data);
    ctx.putImageData(s.image, 0, 0);
    return true;
  };

  useEffect(() => {
    // The first draw builds the scene, so the page gets to appear before it.
    if (state.current.holds) refresh(false);
  });
  useEffect(() => {
    let visible = true;
    let next = 0;
    let handle = requestAnimationFrame(function tick(ms) {
      handle = requestAnimationFrame(tick);
      // The page can be gone already, just before this is told to stop.
      if (!canvasRef.current || !visible || ms < next || state.current.latest.isCovered?.()) return;
      const start = performance.now();
      if (!refresh(true)) return;
      if (state.current.frames < FRAMES_TO_SETTLE && ++state.current.frames === FRAMES_TO_SETTLE) window.dispatchEvent(new Event(SCENE_READY));
      if (state.current.frames < FRAMES_TO_SETTLE) return;
      // Slow phones get fewer frames rather than a sluggish app.
      next = ms + Math.max(SCENE_FRAME_MS, Math.min(SCENE_MAX_REST_MS, (performance.now() - start) * 3));
    });
    const observer = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    observer.observe(canvasRef.current);
    return () => {
      cancelAnimationFrame(handle);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fill = { position: "absolute", inset: 0, width: "100%", height: "100%", imageRendering: "pixelated" };
  return (
    <>
      {/* Covered by the scene as soon as it's ready. */}
      <div
        style={{
          ...fill,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: C.bgDeep,
          color: C.boneDim,
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 8,
        }}
      >
        LOADING...
      </div>
      <canvas ref={canvasRef} data-living-wall={def.key} width={def.grid[0]} height={def.grid[1]} style={fill} />
    </>
  );
}

/* ---------------------------- WALL EDITOR --------------------------- */
/* Full-screen, so dragging and pinching never fight with page scrolling.
   One finger on a hold drags it, one finger on empty wall pans, two
   fingers zoom. Holds are dragged in from the tray and back out to it. */
const OUTLINE = { selected: [255, 197, 61], fits: [92, 224, 138], blocked: [229, 72, 77] };
const MAX_ZOOM = 8;
const TAP_SLOP = 7; // px a finger may wander and still count as a tap
const GRAB_RADIUS = 16; // px around a hold that still picks it up
const ROTATE_STEP = 15; // degrees
const FINGER_LIFT = 44; // px a dragged hold floats above the finger so it stays visible

function WallEditor({ data, persist, def, onClose }) {
  const placed = usePlacedHolds(data, def);
  const lootItems = data.loot || [];
  const placedIds = new Set((data.wallHolds || []).map((w) => w.lootItemId));
  const tray = lootItems
    .filter((i) => i.slot === "wall" && i.image && !placedIds.has(i.id))
    .sort((a, b) => (b.isPrefab ? 1 : 0) - (a.isPrefab ? 1 : 0));
  useSprites(tray.map((i) => i.image));

  const viewportRef = useRef(null);
  const trayRef = useRef(null);
  const [size, setSize] = useState(null); // viewport size in px
  const [view, setView] = useState(null); // { zoom, x, y } — x/y is the wall's top-left corner in the viewport
  const [selectedId, setSelectedId] = useState(null); // a placed hold
  const [armedId, setArmedId] = useState(null); // a tray item waiting for a tap on the wall
  const [drag, setDrag] = useState(null);
  const [msg, setMsg] = useState("");
  const [undoStack, setUndoStack] = useState([]);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  // Where the selected hold was last put down. Turning it nudges from here
  // each time, so repeated turns in a tight gap don't make it creep away.
  const anchor = useRef(null);

  const [gw, gh] = def.grid;
  const baseW = size ? Math.min(size.w, (size.h * gw) / gh) : 0;
  const wallSize = (zoom) => ({ w: baseW * zoom, h: (baseW * zoom * gh) / gw });

  const clampView = (v) => {
    const zoom = Math.max(1, Math.min(MAX_ZOOM, v.zoom));
    const wall = wallSize(zoom);
    const fit = (pos, wallLen, viewLen) =>
      wallLen <= viewLen ? (viewLen - wallLen) / 2 : Math.max(viewLen - wallLen, Math.min(0, pos));
    return { zoom, x: fit(v.x, wall.w, size.w), y: fit(v.y, wall.h, size.h) };
  };
  const zoomAt = (v, zoom, px, py) => {
    const z = Math.max(1, Math.min(MAX_ZOOM, zoom));
    const f = z / v.zoom;
    return clampView({ zoom: z, x: px - (px - v.x) * f, y: py - (py - v.y) * f });
  };
  /* Frames the climbable part of the wall rather than the whole picture. */
  const faceView = () => {
    const { top, bottom, topX, bottomX } = def.face;
    const left = Math.min(topX[0], bottomX[0]);
    const right = Math.max(topX[1], bottomX[1]);
    const one = wallSize(1);
    const zoom = Math.min(size.w / ((right - left) * one.w * 1.05), size.h / ((bottom - top) * one.h * 1.05));
    const wall = wallSize(Math.max(1, zoom));
    return clampView({
      zoom,
      x: size.w / 2 - ((left + right) / 2) * wall.w,
      y: size.h / 2 - ((top + bottom) / 2) * wall.h,
    });
  };

  useEffect(() => {
    const el = viewportRef.current;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      observer.disconnect();
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    if (size && size.w && size.h) setView(faceView());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size && size.w, size && size.h]);

  /* React attaches wheel listeners as passive, which can't stop the page
     from zooming on trackpad pinch, so this one is attached by hand. */
  useEffect(() => {
    const el = viewportRef.current;
    const onWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      setView((v) => v && zoomAt(v, v.zoom * Math.exp(-e.deltaY * 0.002), e.clientX - rect.left, e.clientY - rect.top));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  /* -------- changes to the wall -------- */
  const commit = (update) => {
    setUndoStack((s) => [...s, data.wallHolds || []]);
    persist((prev) => ({ ...prev, wallHolds: update(prev.wallHolds || []) }));
  };
  const undo = () => {
    if (!undoStack.length) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    persist((prev) => ({ ...prev, wallHolds: last }));
    setSelectedId(null);
    setMsg("Undone.");
  };
  const removeHold = (id) => {
    commit((holds) => holds.filter((w) => w.id !== id));
    setSelectedId(null);
    setMsg("Taken off the wall. It's back in the tray.");
  };

  /* Nearest free spot for a hold, ignoring the one being moved itself. */
  const spotFor = (item, holdId, x, y, rot) => {
    const sprite = spriteCache.get(item.image)?.sprite;
    if (!sprite) return null;
    const others = placed.filter((p) => p.hold.id !== holdId).map((p) => p.render);
    // Prefabs are whole boulders meant to be set deliberately, so they may
    // go anywhere, including over other holds.
    const taken = item.isPrefab ? new Uint8Array(gw * gh) : buildOccupancy(def, others);
    return findFreeSpot(def, sprite, item, taken, x, y, rot);
  };

  /* Drops a hold as close to (x, y) as its shape allows. `holdId` is set
     when moving one that's already up. */
  const dropHold = (item, holdId, x, y, rot) => {
    const spot = spotFor(item, holdId, x, y, rot);
    if (!spot) {
      setMsg("No room there. Try a clearer spot.");
      return;
    }
    if (holdId) {
      commit((holds) => holds.map((w) => (w.id === holdId ? { ...w, ...spot } : w)));
      setSelectedId(holdId);
    } else {
      const id = uid();
      commit((holds) => [...holds, { id, lootItemId: item.id, ...spot, wallId: def.key }]);
      setSelectedId(id);
      setArmedId(null);
    }
    setMsg("");
  };

  const rotateSelected = (delta) => {
    const { hold, item } = selected;
    if (anchor.current?.id !== hold.id || anchor.current.nudgedX !== hold.x || anchor.current.nudgedY !== hold.y) {
      anchor.current = { id: hold.id, x: hold.x, y: hold.y };
    }
    const rot = ((hold.rot || 0) + delta + 360) % 360;
    const spot = spotFor(item, hold.id, anchor.current.x, anchor.current.y, rot);
    if (!spot) {
      setMsg("No room to turn it here.");
      return;
    }
    anchor.current.nudgedX = spot.x;
    anchor.current.nudgedY = spot.y;
    commit((holds) => holds.map((w) => (w.id === hold.id ? { ...w, ...spot, rot } : w)));
    setMsg("");
  };

  /* -------- gestures -------- */
  const toWall = (clientX, clientY, v = view) => {
    const rect = viewportRef.current.getBoundingClientRect();
    const wall = wallSize(v.zoom);
    return [(clientX - rect.left - v.x) / wall.w, (clientY - rect.top - v.y) / wall.h];
  };

  const holdAt = (clientX, clientY) => {
    const [x, y] = toWall(clientX, clientY);
    const px = wallSize(view.zoom).w / gw; // screen px per wall pixel
    let best = null;
    let bestD = GRAB_RADIUS / px;
    // Topmost first, so ties go to what's visible.
    [...placed].reverse().forEach((p) => {
      let d = Infinity;
      eachSolid(p.render, (gx, gy) => {
        d = Math.min(d, Math.hypot(gx + 0.5 - x * gw, gy + 0.5 - y * gh));
      });
      if (d < 0.8) d = 0;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    });
    return best;
  };

  const insideTray = (clientY) => clientY >= trayRef.current.getBoundingClientRect().top;

  const onPointerDown = (e) => {
    if (!view || e.button > 0) return;
    const trayId = e.target.closest("[data-tray-id]")?.dataset.trayId;
    const onWall = viewportRef.current.contains(e.target);
    if (!trayId && !onWall) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 2 && gesture.current?.type !== "tray") {
      // A second finger always means zoom; whatever the first was doing is dropped.
      setDrag(null);
      gesture.current = { type: "pinch" };
      return;
    }
    if (pointers.current.size > 1) return;

    const start = { x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", pointerId: e.pointerId };
    if (trayId) {
      gesture.current = { type: "tray", ...start, item: tray.find((i) => i.id === trayId) };
    } else {
      e.currentTarget.setPointerCapture(e.pointerId);
      const hit = holdAt(e.clientX, e.clientY);
      const [x, y] = toWall(e.clientX, e.clientY);
      gesture.current = hit
        ? { type: "hold", ...start, item: hit.item, hold: hit.hold, grabX: hit.hold.x - x, grabY: hit.hold.y - y }
        : { type: "pan", ...start, view };
    }
  };

  const onPointerMove = (e) => {
    const before = pointers.current.get(e.pointerId);
    const g = gesture.current;
    if (!before || !g) return;
    const now = { x: e.clientX, y: e.clientY };

    if (g.type === "pinch") {
      const ids = [...pointers.current.keys()];
      const other = pointers.current.get(ids.find((id) => id !== e.pointerId));
      if (other) {
        const rect = viewportRef.current.getBoundingClientRect();
        const mid = (p) => [(p.x + other.x) / 2 - rect.left, (p.y + other.y) / 2 - rect.top];
        const gap = (p) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
        const [ax, ay] = mid(before);
        const [bx, by] = mid(now);
        setView((v) => zoomAt({ ...v, x: v.x + bx - ax, y: v.y + by - ay }, (v.zoom * gap(now)) / gap(before), bx, by));
      }
      pointers.current.set(e.pointerId, now);
      return;
    }
    pointers.current.set(e.pointerId, now);
    if (e.pointerId !== g.pointerId) return;

    const dx = now.x - g.x;
    const dy = now.y - g.y;
    const dist = Math.hypot(dx, dy);
    if (!g.moved) {
      if (dist < TAP_SLOP) return;
      g.moved = true;
      if (g.type === "tray") {
        rootRef.current.setPointerCapture(e.pointerId);
      }
      if (g.type !== "pan") {
        setArmedId(null);
        setSelectedId(null);
        setMsg("");
      }
    }
    if (g.type === "pan") {
      setView(clampView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy }));
      return;
    }
    // Eased in with distance so the hold doesn't jump when first grabbed.
    const lift = g.touch ? Math.min(FINGER_LIFT, dist) : 0;
    const [wx, wy] = toWall(now.x, now.y - lift);
    g.drag = {
      item: g.item,
      holdId: g.hold?.id,
      rot: g.hold?.rot,
      x: wx + (g.grabX || 0),
      y: wy + (g.grabY || 0),
      clientX: now.x,
      clientY: now.y - lift,
      overTray: insideTray(now.y),
    };
    setDrag(g.drag);
  };

  const onPointerUp = (e) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (!g) return;
    if (g.type === "pinch") {
      // Wait for both fingers to lift so the leftover one can't grab a hold.
      if (!pointers.current.size) gesture.current = null;
      return;
    }
    if (e.pointerId !== g.pointerId) return;
    gesture.current = null;
    setDrag(null);

    if (g.moved) {
      // Read from the gesture, not state: the last move may not have rendered yet.
      const drop = g.drag;
      if (!drop) return;
      if (drop.overTray) {
        if (drop.holdId) removeHold(drop.holdId);
        return;
      }
      dropHold(drop.item, drop.holdId, drop.x, drop.y, drop.rot);
      return;
    }
    // Taps
    if (g.type === "tray") {
      setSelectedId(null);
      setArmedId((id) => (id === g.item.id ? null : g.item.id));
      setMsg("");
    } else if (armedId) {
      const item = tray.find((i) => i.id === armedId);
      if (item) dropHold(item, null, ...toWall(g.x, g.y));
    } else {
      setSelectedId(g.type === "hold" && g.hold.id !== selectedId ? g.hold.id : null);
      setMsg("");
    }
  };

  const onPointerCancel = (e) => {
    pointers.current.delete(e.pointerId);
    if (gesture.current?.type !== "pinch" || !pointers.current.size) gesture.current = null;
    setDrag(null);
  };

  /* -------- what to paint -------- */
  const dragging = drag && !drag.overTray ? drag : null;
  const shown = placed.filter((p) => !drag || p.hold.id !== drag.holdId);
  const renders = shown.map((p) => p.render);
  const outline = {};
  const selectedIndex = shown.findIndex((p) => p.hold.id === selectedId);
  if (selectedIndex >= 0) outline[selectedIndex] = OUTLINE.selected;
  const dragSprite = dragging && spriteCache.get(dragging.item.image)?.sprite;
  if (dragSprite) {
    const rough = renderHold(dragSprite, dragging.item, def, dragging.x, dragging.y, dragging.rot);
    const [x, y] = clampToFace(def, rough, dragging.x, dragging.y);
    const r = renderHold(dragSprite, dragging.item, def, x, y, dragging.rot);
    const blocked = !dragging.item.isPrefab && overlapsTaken(def, buildOccupancy(def, renders), r);
    outline[renders.length] = blocked ? OUTLINE.blocked : OUTLINE.fits;
    renders.push(r);
  }

  const wall = view && wallSize(view.zoom);
  const selected = placed.find((p) => p.hold.id === selectedId);
  const armed = tray.find((i) => i.id === armedId);
  const hint =
    msg ||
    (drag
      ? drag.overTray
        ? drag.holdId
          ? "Let go to take it off the wall."
          : "Drag it up onto the wall."
        : "Green fits. Red gets nudged to the nearest gap."
      : armed
      ? `${armed.name || "Hold"}, ${sizeText(holdSize(armed))}. Tap the wall to place it.`
      : selected
      ? selected.item.name || "Hold selected."
      : "Drag holds up from the tray. Pinch to zoom.");

  const text = { fontFamily: "'VT323', monospace", color: C.boneDim };
  const stepZoom = (f) => setView((v) => v && zoomAt(v, v.zoom * f, size.w / 2, size.h / 2));

  const rootRef = useRef(null);
  return (
    <div
      ref={rootRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: C.bg,
        display: "flex",
        flexDirection: "column",
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: 10 }}>
        <span style={{ flex: 1, fontFamily: "'Press Start 2P', monospace", fontSize: 10, color: C.cyan }}>
          {def.label}
        </span>
        <Btn onClick={undo} color={C.gold} small disabled={!undoStack.length}>
          Undo
        </Btn>
        <Btn onClick={onClose} color={C.green} small>
          Done
        </Btn>
      </div>

      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <div
        ref={viewportRef}
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
          touchAction: "none",
          background: C.bgDeep,
          cursor: armedId ? "crosshair" : drag ? "grabbing" : "grab",
        }}
      >
        {view && (
          <div data-wall-stage="" style={{ position: "absolute", left: view.x, top: view.y, width: wall.w, height: wall.h }}>
            <LivingWall def={def} renders={renders} outline={outline} floating={dragSprite && renders[renders.length - 1]} />
          </div>
        )}
      </div>
        <div style={{ position: "absolute", right: 10, bottom: 10, display: "flex", gap: 6 }}>
          <Btn onClick={() => stepZoom(1 / 1.5)} color={C.cyan} small>
            -
          </Btn>
          <Btn onClick={() => stepZoom(1.5)} color={C.cyan} small>
            +
          </Btn>
          <Btn onClick={() => size && setView(faceView())} color={C.cyan} small>
            Fit
          </Btn>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 10px", minHeight: 50, boxSizing: "border-box" }}>
        <span style={{ ...text, flex: 1, fontSize: 17, lineHeight: 1.1, color: msg ? C.gold : C.boneDim }}>{hint}</span>
        {selected && !drag && (
          <>
            <Btn onClick={() => rotateSelected(-ROTATE_STEP)} color={C.gold} small>
              ↺ Turn
            </Btn>
            <Btn onClick={() => rotateSelected(ROTATE_STEP)} color={C.gold} small>
              Turn ↻
            </Btn>
            <Btn onClick={() => removeHold(selected.hold.id)} color={C.red} small>
              Remove
            </Btn>
          </>
        )}
      </div>

      <div
        ref={trayRef}
        style={{
          height: 104,
          flexShrink: 0,
          background: C.panel,
          borderTop: `3px solid ${drag?.overTray && drag.holdId ? C.red : C.panelHi}`,
        }}
      >
        <div style={{ ...text, fontSize: 15, padding: "6px 10px 4px" }}>
          {tray.length ? `NOT ON A WALL: ${tray.length}` : "Every hold you own is on a wall. Chests and the shop have more."}
        </div>
        <div
          style={{ display: "flex", gap: 8, overflowX: "auto", padding: "0 10px 10px", touchAction: "pan-x" }}
        >
          {tray.map((item) => (
            <div
              key={item.id}
              data-tray-id={item.id}
              title={item.name}
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 60,
                height: 60,
                flexShrink: 0,
                boxSizing: "border-box",
                padding: 4,
                // Sideways swipes scroll the tray; upward ones reach us as a drag.
                touchAction: "pan-x",
                cursor: "grab",
                background: C.bgDeep,
                border: `2px solid ${armedId === item.id ? C.bone : RARITY[item.rarity].color}`,
                opacity: drag?.item.id === item.id ? 0.35 : 1,
              }}
            >
              <TilePicture item={item} />
            </div>
          ))}
        </div>
      </div>

      {drag?.overTray && (
        <img
          src={drag.item.image}
          alt=""
          style={{
            position: "fixed",
            left: drag.clientX,
            top: drag.clientY,
            width: 48,
            height: 48,
            objectFit: "contain",
            transform: "translate(-50%, -50%)",
            imageRendering: "pixelated",
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}

/* ---------------------------- WALL TAB ------------------------------ */
/* Shows the active wall and opens the editor. Holds are unlocked the same
   way gear is (via LOOT, slot="wall") but placed by hand. */
function WallTab({ data, persist, trainingLevel }) {
  const [editing, setEditing] = useState(false);
  // A locked wall being looked at. It can't be edited, and isn't saved.
  const [preview, setPreview] = useState(null);

  const isUnlocked = (key) => trainingLevel >= WALL_DEFS[key].unlockLevel || (data.openWalls || []).includes(key);
  const ownWall = data.activeWall in WALL_DEFS && isUnlocked(data.activeWall) ? data.activeWall : "backyard";
  const locked = !!preview && !isUnlocked(preview);
  const activeWall = locked ? preview : ownWall;
  const wallDef = LIVING_WALLS[activeWall];
  const placed = usePlacedHolds(data, wallDef);
  const renders = placed.map((p) => p.render);

  const placedIds = new Set((data.wallHolds || []).map((w) => w.lootItemId));
  const waiting = (data.loot || []).filter((i) => i.slot === "wall" && i.image && !placedIds.has(i.id)).length;

  const switchWall = (key) => {
    setPreview(isUnlocked(key) ? null : key);
    if (isUnlocked(key)) persist((prev) => ({ ...prev, activeWall: key }));
  };

  return (
    // The editor covers this one, so only one of them needs to run.
    <Page
      def={wallDef}
      idle={editing}
      renders={renders}
      below
      overlap={0}
      spots={!locked && <SceneSpot grid={wallDef.grid} label="Edit wall" box={[0, 0, ...wallDef.grid]} onTap={() => setEditing(true)} />}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {WALL_ORDER.map((key) => {
          const def = WALL_DEFS[key];
          const unlocked = isUnlocked(key);
          const isActive = key === activeWall;
          return (
            <button
              key={key}
              onClick={() => switchWall(key)}
              style={{
                flex: 1,
                fontFamily: "'Press Start 2P', monospace",
                fontSize: 8,
                padding: "10px 2px",
                background: isActive ? C.cyan : C.panel,
                color: isActive ? C.bgDeep : C.boneDim,
                border: "none",
                borderTop: `3px solid ${isActive ? "rgba(255,255,255,0.35)" : C.panelHi}`,
                borderLeft: `3px solid ${isActive ? "rgba(255,255,255,0.35)" : C.panelHi}`,
                borderRight: `3px solid ${C.bgDeep}`,
                borderBottom: `3px solid ${C.bgDeep}`,
                opacity: unlocked || isActive ? 1 : 0.55,
                cursor: "pointer",
              }}
            >
              {unlocked ? def.label : `🔒 LV.${def.unlockLevel}`}
            </button>
          );
        })}
      </div>

      <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.cyan}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            marginBottom: 10,
          }}
        >
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 10, color: C.cyan }}>
            {wallDef.label} SPRAY WALL
          </span>
          <span style={{ fontFamily: "'VT323', monospace", fontSize: 15, color: C.boneDim }}>
            {locked ? "Preview" : `${placed.length} placed`}
          </span>
        </div>

        {locked ? (
          <Btn onClick={() => setPreview(null)} color={C.cyan} full>
            Back to {WALL_DEFS[ownWall].label}
          </Btn>
        ) : (
          <Btn onClick={() => setEditing(true)} color={C.cyan} full>
            Edit wall
          </Btn>
        )}
        <div
          style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: locked ? C.gold : C.boneDim, marginTop: 10 }}
        >
          {locked
            ? `Reach Training Level ${wallDef.unlockLevel} to climb on this wall.`
            : waiting
              ? `${waiting} hold${waiting === 1 ? "" : "s"} waiting to go up.`
              : "No holds waiting. Open chests or visit the shop for more."}
        </div>
      </Panel>

      {editing && <WallEditor data={data} persist={persist} def={wallDef} onClose={() => setEditing(false)} />}
    </Page>
  );
}

/* ------------------------------ SHOP -------------------------------- */
/* Billy's shop: 10 single holds in the counter (see generateShop) and one
   featured HOLD_SETS bundle on the pegboard. Tap something and Billy has an
   opinion about it. Everything is limited stock: once bought, it's gone
   until tomorrow's refresh. */
const BILLY_ON_HOLDS = [
  [/giant/i, ["Took two goats to hang that one.", "Big. Your tape measure called. It's scared."]],
  [/slick/i, ["Polished smooth. Like my uncle's head.", "Zero friction. Think happy thoughts."]],
  [/chip/i, ["Feet go on that. Or hands, if you're me.", "Tiny. I've stood on smaller. With all four."]],
  [/pocket|slot/i, ["Pick your best finger. Be nice to it.", "Deep enough to trust. Mostly."]],
  [/crimp|edge/i, ["Small. Sharp. Builds character.", "Half-crimp it. Your tendons have opinions."]],
  [/pinch|fin|tufa/i, ["Squeeze. Then squeeze more. That's the lesson.", "Good for the thumbs. I wouldn't know."]],
  [/jug|rail|lip/i, ["A jug. No shame in it. Some, but not a lot.", "Hold on to that and you can have a chat up there."]],
  [
    /sloper|dune|stone|pebble|egg|ball|dish|knob|nub/i,
    ["Good eye. It looks friendly. It is not friendly.", "Nothing to grip. You just have to believe."],
  ],
];
const BILLY_SMALL_TALK = [
  "My cousins climb dams. For the salt. Look it up.",
  "Shoes? I was born with mine.",
  "Rest days are for humans.",
  "Never take beta from a sheep.",
  "I flashed a cliff this morning. For breakfast.",
  "Brush your holds. I'm not your mother.",
  "Got doubles? Sell them in your inventory, on Profile.",
  "New stock every day. I carry it down the mountain myself.",
];
const BILLY_SOLD = ["Sold! Tighten the bolt. Then tighten it again.", "Yours. Treat it better than your skin.", "Good pick. I nearly ate that one."];
const pickLine = (lines) => lines[Math.floor(Math.random() * lines.length)];
const billyGreeting = ({ set, setSold, isGift, hour }) => {
  if (setSold || !set) return "Back again? The board's bare, but look in the counter.";
  if (isGift) return `First set's on the house. ${set.name}. Don't tell the others.`;
  if (hour < 5) return `Can't sleep? Me neither. ${set.name} is on the board.`;
  if (hour < 11) return `Morning! Kettle's on. ${set.name} just came in.`;
  if (hour < 18) return `Come in, come in. ${set.name} is on the board today.`;
  return `Still open. ${set.name} is on the board tonight.`;
};
const billyOnHold = (listing) => {
  if (!HOLD_MODELS[listing.holdId]) return "Never seen one like it. You made that yourself?";
  const known = BILLY_ON_HOLDS.find(([name]) => name.test(listing.name));
  return pickLine(known ? known[1] : ["Funny shape, that. Holds just fine.", "Hang it anywhere. Then fall off it."]);
};

const SPEECH_MS = 32; // per letter
const isCalm = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* Billy's face and what he's saying, typed out letter by letter. */
const PORTRAIT_SIZE = 64;
let portrait = null;
function BillySpeech({ text, at, onTap }) {
  const canvasRef = useRef(null);
  const [now, setNow] = useState(at);
  const typed = isCalm() ? text.length : Math.max(0, Math.floor((now - at) / SPEECH_MS));
  const talking = typed < text.length;

  useEffect(() => {
    if (!talking) return;
    const timer = setInterval(() => setNow(performance.now()), SPEECH_MS * 2);
    return () => clearInterval(timer);
  }, [at, talking]);

  const open = talking && Math.floor(typed / 4) % 2 === 0;
  useEffect(() => {
    portrait =
      portrait ||
      createBilly({ w: PORTRAIT_SIZE, h: PORTRAIT_SIZE, scale: 86, waist: 0.86, light: [-0.5, 0.75, 0.62] });
    const image = new ImageData(PORTRAIT_SIZE, PORTRAIT_SIZE);
    portrait.draw({ look: "side", talk: open }, (x, y, c) => {
      if (x < 0 || y < 0 || x >= PORTRAIT_SIZE || y >= PORTRAIT_SIZE) return;
      image.data.set([...c.map((v) => v * 255), 255], (y * PORTRAIT_SIZE + x) * 4);
    });
    canvasRef.current.getContext("2d").putImageData(image, 0, 0);
  }, [open]);

  return (
    <button
      onClick={onTap}
      aria-label={`Billy says: ${text}`}
      style={{
        display: "flex",
        gap: 12,
        width: "100%",
        boxSizing: "border-box",
        padding: 10,
        marginBottom: 12,
        textAlign: "left",
        background: C.bgDeep,
        border: `3px solid ${C.bone}`,
        cursor: "pointer",
      }}
    >
      <canvas
        ref={canvasRef}
        width={PORTRAIT_SIZE}
        height={PORTRAIT_SIZE}
        style={{ width: 72, height: 72, flexShrink: 0, background: C.panelHi, imageRendering: "pixelated" }}
      />
      <span style={{ flex: 1, minHeight: 74 }}>
        <span style={{ display: "block", fontFamily: "'Press Start 2P', monospace", fontSize: 8, color: C.gold, marginBottom: 6 }}>
          BILLY
        </span>
        <span style={{ fontFamily: "'VT323', monospace", fontSize: 19, lineHeight: 1, color: C.bone }}>
          {text.slice(0, typed)}
        </span>
      </span>
    </button>
  );
}

/* A picture shrunk to fit w x h pixels, once it's loaded (see useSprites). */
const fitPicture = (src, [w, h]) => {
  const sprite = spriteCache.get(src)?.sprite;
  if (!sprite) return null;
  const k = Math.min(1, w / sprite.w, h / sprite.h);
  const [sw, sh] = [Math.max(1, Math.round(sprite.w * k)), Math.max(1, Math.round(sprite.h * k))];
  const data = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const from = (Math.floor((y + 0.5) / k) * sprite.w + Math.floor((x + 0.5) / k)) * 4;
      if (sprite.data[from + 3] > 127) data.set(sprite.data.subarray(from, from + 4), (y * sw + x) * 4);
    }
  }
  return { w: sw, h: sh, data };
};

/* A single hold's picture, sized for its place in the counter: small ones
   leave room around them. */
const goodsPicture = (listing, room) => {
  const [w, h] = room.map((side) => side * pictureShare(holdSize(listing)));
  const model = holdModel({ itemId: listing.holdId, color: listing.color });
  if (model) return modelPicture(model, w, h);
  return fitPicture(listing.image, [w, h]);
};

function ShopTab({ data, persist }) {
  const coins = data.coins ?? 50;
  const shop = data.shop;
  const singles = shop?.singles || [];
  const set = HOLD_SETS[shop?.setId];
  const setSold = !!shop?.setBought;
  const isGift = shop?.setId === GIFT_SET && giftPending(data);
  const setPrice = isGift ? 0 : set ? RARITY_BUY_PRICE[set.rarity] * set.holds.length : 0;

  // What's picked: "set", a listing's id, or nothing.
  const [picked, setPicked] = useState("set");
  const [speech, setSpeech] = useState(null);
  // Billy's side of it. The scene reads this every frame.
  const stage = useRef({ mood: null, look: null, at: 0, until: 0 });
  const say = (text, mood = null, look = null) => {
    const at = performance.now();
    stage.current = { mood, look, at, until: at + text.length * SPEECH_MS };
    setSpeech({ text, at });
  };

  // The scene takes a moment to build, so the page gets to appear before it.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 50);
    return () => clearTimeout(timer);
  }, []);
  const open = ready && !!shop;
  useEffect(() => {
    if (!open) return;
    const greeting = billyGreeting({ set, setSold, isGift, hour: localHour() });
    if (setSold || !set) setPicked(null);
    say(greeting, setSold ? null : "present");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shop?.date]);

  const uploads = useSprites(singles.filter((l) => !HOLD_MODELS[l.holdId] && l.image).map((l) => l.image));
  const renders = useMemo(() => (open && set && !setSold ? hangSet(set) : []), [open, set, setSold]);
  const goods = useMemo(
    () => (open ? singles.slice(0, SHOP.shelves.length * SHOP.perShelf) : []).map((listing, n) => ({
      id: listing.id,
      render: goodsPicture(listing, shopSlot(n).room),
      price: RARITY_BUY_PRICE[listing.rarity],
      color: hexColor(RARITY[listing.rarity].color),
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, shop?.singles, uploads]
  );

  if (!shop) return null; // it's drawn up as the page opens

  const isSold = (id) => shop.boughtSingleIds.includes(id);
  const show = {
    picked,
    setSold,
    goods: goods.map((g) => ({ ...g, sold: isSold(g.id) })),
    get mood() {
      return stage.current.mood;
    },
    get look() {
      return stage.current.look;
    },
    get since() {
      return (performance.now() - stage.current.at) / 1000;
    },
    get talking() {
      return performance.now() < stage.current.until;
    },
  };

  const short = (price) => `You're ${price - coins} coins short. Sell me your doubles, from the inventory on Profile.`;
  const pickSet = () => {
    if (!set) return;
    setPicked("set");
    if (setSold) say("The board's empty. That was you, remember?", null, "board");
    else if (coins < setPrice) say(short(setPrice), "present");
    else if (isGift) say("All of it. Free. I'm in a good mood.", "present", "board");
    else say(`${set.name}. All ${set.holds.length}, or none. I don't split families.`, "present", "board");
  };
  const pickSingle = (listing) => {
    setPicked(listing.id);
    if (isSold(listing.id)) say("Gone. New stock tomorrow.", null, "down");
    else if (coins < RARITY_BUY_PRICE[listing.rarity]) say(short(RARITY_BUY_PRICE[listing.rarity]), null, "down");
    else say(billyOnHold(listing), null, "down");
  };
  const chat = () => say(pickLine(BILLY_SMALL_TALK.filter((line) => line !== speech?.text)));

  const buySingle = (listing) => {
    if (isSold(listing.id) || coins < RARITY_BUY_PRICE[listing.rarity]) return;
    const price = RARITY_BUY_PRICE[listing.rarity];
    const newItem = {
      id: uid(),
      tier: "shop",
      rarity: listing.rarity,
      slot: "wall",
      isPrefab: false,
      date: today(),
      itemId: listing.holdId,
      ...(listing.color ? { color: listing.color } : {}),
      name: listing.name,
      image: listing.image,
      w: listing.w,
      h: listing.h,
    };
    persist((prev) => ({
      ...prev,
      coins: (prev.coins ?? 50) - price,
      loot: [...(prev.loot || []), newItem],
      shop: { ...prev.shop, boughtSingleIds: [...prev.shop.boughtSingleIds, listing.id] },
    }));
    playJingle(BUY_JINGLE);
    say(pickLine(BILLY_SOLD), "cheer");
  };

  const buySet = () => {
    if (!set || setSold || coins < setPrice) return;
    const newItems = set.holds.map((hold) => ({
      id: uid(),
      tier: "shop",
      rarity: set.rarity,
      slot: "wall",
      isPrefab: false,
      date: today(),
      itemId: hold.id,
      name: hold.name,
      image: hold.image,
      w: hold.w,
      h: hold.h,
    }));
    persist((prev) => ({
      ...prev,
      coins: (prev.coins ?? 50) - setPrice,
      loot: [...(prev.loot || []), ...newItems],
      shop: { ...prev.shop, setBought: true },
      ...(isGift ? { claimedGifts: [...(prev.claimedGifts || []), GIFT_SET] } : {}),
    }));
    playJingle(BUY_JINGLE);
    say(isGift ? "Enjoy. The next one costs." : "The whole lot! You'll need a bigger wall.", "cheer");
  };

  const listing = singles.find((l) => l.id === picked);
  const offer =
    picked === "set" && set
      ? {
          name: set.name,
          note: `${set.holds.length} ${RARITY[set.rarity].label} HOLDS`,
          rarity: set.rarity,
          sold: setSold,
          price: setPrice,
          buy: buySet,
        }
      : listing && {
          name: listing.name,
          note: `${RARITY[listing.rarity].label} · ${sizeText(holdSize(listing))}`,
          hold: listing,
          rarity: listing.rarity,
          sold: isSold(listing.id),
          price: RARITY_BUY_PRICE[listing.rarity],
          buy: () => buySingle(listing),
        };

  const { board } = SHOP_VIEW;
  const boardBox = [
    ...shopPixel([SHOP.boardX - board.w / 2, board.y + board.len, 0]),
    ...shopPixel([SHOP.boardX + board.w / 2, board.y, 0]),
  ];
  const slotWide = shopSlot(1).tag[0] - shopSlot(0).tag[0];

  return (
    <Page
      def={SHOP_DEF}
      overlap={1}
      renders={renders}
      show={show}
      spots={
            <>
              <SceneSpot grid={SHOP_DEF.grid}
                label={set ? `Featured set: ${set.name}${setSold ? ", sold" : ""}` : "Pegboard"}
                box={boardBox}
                onTap={pickSet}
              />
              <SceneSpot grid={SHOP_DEF.grid} label="Talk to Billy" box={[14, 160, 100, 244]} onTap={chat} />
              {singles.slice(0, goods.length).map((l, n) => {
                const { foot, tag } = shopSlot(n);
                return (
                  <SceneSpot grid={SHOP_DEF.grid}
                    key={l.id}
                    label={`${l.name}, ${isSold(l.id) ? "sold" : `${RARITY_BUY_PRICE[l.rarity]} coins`}`}
                    box={[tag[0] - slotWide / 2, foot[1] - 30, tag[0] + slotWide / 2, tag[1] + 5]}
                    onTap={() => pickSingle(l)}
                  />
                );
              })}
            </>
      }
    >
        <BillySpeech text={speech?.text || ""} at={speech?.at || 0} onTap={chat} />

        {offer ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8 }}>
              {offer.hold && <BesideHand item={offer.hold} width={72} height={40} />}
              <span style={{ fontFamily: "'VT323', monospace", fontSize: 22, lineHeight: 1, color: C.bone, flex: 1 }}>{offer.name}</span>
              <span
                style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 8, whiteSpace: "nowrap", color: RARITY[offer.rarity].color }}
              >
                {offer.note}
              </span>
            </div>
            <Btn
              onClick={offer.buy}
              color={picked === "set" ? C.magenta : C.cyan}
              disabled={offer.sold || coins < offer.price}
              full
            >
              {offer.sold ? (
                "Sold — back tomorrow"
              ) : picked === "set" && isGift ? (
                "Free gift: take the set"
              ) : (
                <>
                  {picked === "set" ? "Buy full set" : "Buy"} — <CoinIcon /> {offer.price}
                </>
              )}
            </Btn>
          </>
        ) : (
          <div style={{ fontFamily: "'VT323', monospace", fontSize: 18, color: C.boneDim }}>
            Tap a hold in the counter to see what it costs.
          </div>
        )}
    </Page>
  );
}

/* ------------------------- ITEM MANAGER ----------------------------- */
/* Lets the user add their own catalog items directly — no round trip
   needed for plain, already-transparent single images. Sheets that need
   segmenting still go through chat; this just handles the simple case
   entirely client-side via FileReader, merged into the effective catalog
   by getEffectiveCatalog(). */

/* What goes in an item's tile. Holds are drawn bigger or smaller by their
   real size, which is also in the corner. The tile must be `relative`. */
function TilePicture({ item }) {
  const size = holdSize(item);
  const share = `${size ? pictureShare(size) * 100 : 100}%`;
  return (
    <>
      <img
        src={item.image}
        alt={item.name || item.rarity}
        draggable={false}
        style={{ width: share, height: share, objectFit: "contain", imageRendering: "pixelated", pointerEvents: "none" }}
      />
      {size && (
        <span style={{ ...pixelFont(6, C.bone), position: "absolute", left: 0, bottom: 0, padding: "2px 1px 1px 2px", background: C.panelHi, pointerEvents: "none" }}>
          {size.label}
        </span>
      )}
    </>
  );
}

/* A hold beside a hand, both to scale. */
const HAND = [
  "......##......",
  "...##.##.##...",
  "...##.##.##...",
  "...##.##.##...",
  "...##.##.##.##",
  "...##.##.##.##",
  "...##.##.##.##",
  "...##.##.##.##",
  "...##.##.##.##",
  "...###########",
  "#..###########",
  "##.###########",
  "##############",
  ".#############",
  "..############",
  "...##########.",
  "....########..",
  ".....#######..",
  ".....#######..",
]; // one pixel is a centimetre
const [HAND_WIDE, HAND_TALL] = [HAND[0].length, HAND.length];
function BesideHand({ item, width, height }) {
  const size = holdSize(item);
  const gap = 8;
  const k = Math.min((width - gap) / (size.wide + HAND_WIDE), height / Math.max(size.tall, HAND_TALL));
  return (
    <div role="img" aria-label={`${item.name || "Hold"} next to a hand: ${sizeText(size)}`} style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap, width, height }}>
      <img src={item.image} alt="" style={{ width: size.wide * k, height: size.tall * k, imageRendering: "pixelated" }} />
      <svg width={HAND_WIDE * k} height={HAND_TALL * k} viewBox={`0 0 ${HAND_WIDE} ${HAND_TALL}`} shapeRendering="crispEdges" style={{ flexShrink: 0 }}>
        <path d={HAND.map((row, y) => [...row].map((ch, x) => (ch === "#" ? `M${x} ${y}h1v1h-1z` : "")).join("")).join("")} fill={C.boneDim} />
      </svg>
    </div>
  );
}

/* Runs things one at a time, so the page can respond in between. */
const waitingTurns = [];
const nextTurn = () => {
  waitingTurns.shift()?.();
  if (waitingTurns.length) setTimeout(nextTurn, 0);
};
const takeTurn = (run) => {
  if (waitingTurns.push(run) === 1) setTimeout(nextTurn, 0);
};

/* An item's picture, drawn only once it's about to scroll into view: there
   are hundreds of them, and most are made on the spot from a 3D model. */
function ItemPicture({ item }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    let live = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        takeTurn(() => live && setSeen(true));
        observer.disconnect();
      },
      { rootMargin: "100px" }
    );
    observer.observe(ref.current);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, []);
  return (
    <span ref={ref} style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      {seen && <TilePicture item={item} />}
    </span>
  );
}

function ItemsPage({ data, persist }) {
  const [name, setName] = useState("");
  const [slot, setSlot] = useState("shoes");
  const [rarity, setRarity] = useState("common");
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);

  const [filterSlot, setFilterSlot] = useState("all");
  const [filterRarity, setFilterRarity] = useState("all");
  const [filterSource, setFilterSource] = useState("all");
  const [selectedKey, setSelectedKey] = useState(null);

  const customItems = data.customItems || [];
  const SLOT_SORT_ORDER = ["shoes", "chalk", "harness", "trainingTool", "wall", "wallPrefab", "wallSet"];
  const RARITY_SORT_ORDER = ["common", "rare", "epic", "legendary"];
  const allItems = [...allBuiltInItems(), ...customItems.map((i) => ({ ...i, source: "custom" }))].sort(
    (a, b) => {
      const slotDiff = SLOT_SORT_ORDER.indexOf(a.slot) - SLOT_SORT_ORDER.indexOf(b.slot);
      if (slotDiff !== 0) return slotDiff;
      const rarityDiff = RARITY_SORT_ORDER.indexOf(a.rarity) - RARITY_SORT_ORDER.indexOf(b.rarity);
      if (rarityDiff !== 0) return rarityDiff;
      return (a.name || "").localeCompare(b.name || "");
    }
  );

  // Set holds are system-only (never hand-uploaded), so they're excluded
  // from the "add custom item" form's slot picker but still filterable
  // and labeled correctly in the browsing list below.
  const creatableSlotOptions = [
    ["shoes", "SHOES"],
    ["chalk", "CHALK"],
    ["harness", "HARNESS"],
    ["trainingTool", "TRAINING TOOL"],
    ["wall", "WALL HOLD"],
    ["wallPrefab", "WALL PREFAB"],
  ];
  const slotOptions = [...creatableSlotOptions, ["wallSet", "SET HOLD"]];
  const slotLabel = (key) => slotOptions.find((s) => s[0] === key)?.[1] || key.toUpperCase();


  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setPreview(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => setPreview({ dataUrl, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => setError("Couldn't read that as an image.");
      img.src = dataUrl;
    };
    reader.onerror = () => setError("Couldn't read that file.");
    reader.readAsDataURL(file);
  };

  const canSave = name.trim().length > 0 && preview;

  const startEdit = (item) => {
    setEditingId(item.id);
    setName(item.name || "");
    setSlot(item.slot);
    setRarity(item.rarity);
    setPreview({ dataUrl: item.image, w: item.w, h: item.h });
    setError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setName("");
    setSlot("shoes");
    setRarity("common");
    setPreview(null);
    setError("");
  };

  const saveItem = () => {
    if (!canSave) return;
    if (editingId) {
      persist((prev) => ({
        ...prev,
        customItems: (prev.customItems || []).map((i) =>
          i.id === editingId
            ? { ...i, slot, rarity, name: name.trim(), image: preview.dataUrl, w: preview.w, h: preview.h }
            : i
        ),
      }));
    } else {
      const item = {
        id: uid(),
        slot,
        rarity,
        name: name.trim(),
        image: preview.dataUrl,
        w: preview.w,
        h: preview.h,
      };
      persist((prev) => ({ ...prev, customItems: [...(prev.customItems || []), item] }));
    }
    cancelEdit();
  };

  const deleteItem = (id) => {
    persist((prev) => ({ ...prev, customItems: (prev.customItems || []).filter((i) => i.id !== id) }));
    if (editingId === id) cancelEdit();
  };

  const filtered = allItems.filter((i) => {
    if (filterSlot !== "all" && i.slot !== filterSlot) return false;
    if (filterRarity !== "all" && i.rarity !== filterRarity) return false;
    if (filterSource !== "all" && i.source !== filterSource) return false;
    return true;
  });

  // What they wear, in the nooks.
  const worn = GEAR_SLOTS.map(({ key }) => wornItem(data, key)?.image);
  const pictures = useSprites(worn.filter(Boolean));
  const gear = useMemo(() => worn.map((image) => image && fitPicture(image, [46, 42])), [pictures, worn.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Page def={ROOMS.items} show={{ gear }}>
      <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.green}>
        <div style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 10, color: C.green, marginBottom: 4 }}>
          {editingId ? "EDIT ITEM" : "ADD CUSTOM ITEM"}
        </div>
        <div style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.boneDim, marginBottom: 12 }}>
          {editingId
            ? "Change any field and save — updates in place, no new entry created."
            : "Upload an already-transparent image — it becomes a real possible chest drop immediately, same as anything built in."}
        </div>

        <Field label="NAME">
          <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </Field>

        <Field label="SLOT">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {creatableSlotOptions.map(([key, label]) => (
              <Btn key={key} small color={slot === key ? C.green : C.panelHi} onClick={() => setSlot(key)}>
                {label}
              </Btn>
            ))}
          </div>
        </Field>

        <Field label="RARITY">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {["common", "rare", "epic", "legendary"].map((r) => (
              <Btn
                key={r}
                small
                color={rarity === r ? RARITY[r].color : C.panelHi}
                onClick={() => setRarity(r)}
              >
                {RARITY[r].label}
              </Btn>
            ))}
          </div>
        </Field>

        <Field label="IMAGE — already-transparent PNG">
          <input
            type="file"
            accept="image/*"
            onChange={handleFile}
            style={{ ...inputStyle, padding: 8, fontSize: 15 }}
          />
        </Field>

        {error && (
          <div style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.red, marginBottom: 8 }}>
            {error}
          </div>
        )}

        {preview && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <div
              style={{
                width: 60,
                height: 60,
                border: `2px solid ${C.panelHi}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: C.bgDeep,
                flexShrink: 0,
              }}
            >
              <img
                src={preview.dataUrl}
                alt="preview"
                style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", imageRendering: "pixelated" }}
              />
            </div>
            <span style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.boneDim }}>
              {preview.w}×{preview.h}px
            </span>
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <Btn onClick={saveItem} color={C.green} disabled={!canSave} full={!editingId}>
            {editingId ? "Update item" : "Add to catalog"}
          </Btn>
          {editingId && (
            <Btn onClick={cancelEdit} color={C.panelHi} small>
              Cancel
            </Btn>
          )}
        </div>
      </Panel>

      <Panel style={{ padding: 14 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            marginBottom: 10,
          }}
        >
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 10, color: C.bone }}>
            ALL ITEMS
          </span>
          <span style={{ fontFamily: "'VT323', monospace", fontSize: 15, color: C.boneDim }}>
            {filtered.length} / {allItems.length}
          </span>
        </div>

        <Field label="SLOT">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {[["all", "ALL"], ...slotOptions].map(([key, label]) => (
              <Btn key={key} small color={filterSlot === key ? C.cyan : C.panelHi} onClick={() => setFilterSlot(key)}>
                {label}
              </Btn>
            ))}
          </div>
        </Field>

        <Field label="RARITY">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {[["all", "ALL"], ["common", "COMMON"], ["rare", "RARE"], ["epic", "EPIC"], ["legendary", "LEGENDARY"]].map(
              ([key, label]) => (
                <Btn
                  key={key}
                  small
                  color={filterRarity === key ? (key === "all" ? C.cyan : RARITY[key].color) : C.panelHi}
                  onClick={() => setFilterRarity(key)}
                >
                  {label}
                </Btn>
              )
            )}
          </div>
        </Field>

        <Field label="SOURCE">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {[["all", "ALL"], ["built-in", "BUILT-IN"], ["custom", "CUSTOM"]].map(([key, label]) => (
              <Btn key={key} small color={filterSource === key ? C.cyan : C.panelHi} onClick={() => setFilterSource(key)}>
                {label}
              </Btn>
            ))}
          </div>
        </Field>

        <div style={{ marginTop: 14 }}>
          {filtered.length === 0 ? (
            <div style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: C.boneDim }}>
              No items match these filters.
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {filtered.map((item) => {
                const key = item.source + "-" + item.id;
                const isSelected = selectedKey === key;
                return (
                  <button
                    key={key}
                    onClick={() => setSelectedKey(isSelected ? null : key)}
                    title={item.name}
                    style={{
                      position: "relative",
                      width: 48,
                      height: 48,
                      border: `2px solid ${isSelected ? C.cyan : RARITY[item.rarity].color}`,
                      background: C.bgDeep,
                      padding: 3,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ItemPicture item={item} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedKey &&
          (() => {
            const item = filtered.find((i) => i.source + "-" + i.id === selectedKey);
            if (!item) return null;
            return (
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 14,
                  borderTop: `1px solid ${C.panelHi}`,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <img
                  src={item.image}
                  alt={item.name}
                  style={{ width: 56, height: 56, objectFit: "contain", imageRendering: "pixelated", flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'VT323', monospace", fontSize: 19, color: C.bone }}>
                    {item.name || "(unnamed)"}
                  </div>
                  <div style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: RARITY[item.rarity].color }}>
                    {slotLabel(item.slot)} · {RARITY[item.rarity].label} · {item.source}
                    {item.setName ? ` · ${item.setName}` : ""}
                    {holdSize(item) ? ` · ${sizeText(holdSize(item))}` : ""}
                  </div>
                  {item.source === "custom" && (
                    <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                      <button
                        onClick={() => startEdit(item)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: C.cyan,
                          fontFamily: "'Press Start 2P', monospace",
                          fontSize: 9,
                          cursor: "pointer",
                          padding: 4,
                        }}
                      >
                        EDIT
                      </button>
                      <button
                        onClick={() => {
                          deleteItem(item.id);
                          setSelectedKey(null);
                        }}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: C.red,
                          fontFamily: "'Press Start 2P', monospace",
                          fontSize: 9,
                          cursor: "pointer",
                          padding: 4,
                        }}
                      >
                        DEL
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
      </Panel>
    </Page>
  );
}

/* ------------------------- EXPORT / IMPORT -------------------------- */
/* Whole-save backup as a plain JSON file — no account, no network. The
   only way data currently moves between devices. */

function DataPanel({ data, persist }) {
  const [message, setMessage] = useState(null);
  const fileInputRef = useRef(null);

  const exportData = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `crimpquest-export-${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage({ type: "success", text: "Export downloaded." });
  };

  const triggerImport = () => fileInputRef.current?.click();

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // clear so re-selecting the same file still fires onChange
    if (!file) return;
    setMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch {
        setMessage({ type: "error", text: "That file isn't valid JSON." });
        return;
      }
      if (!isValidSave(parsed)) {
        setMessage({ type: "error", text: "That doesn't look like a Crimp Quest export." });
        return;
      }
      if (!window.confirm("This replaces everything on this device with the imported file. Continue?")) return;
      persist(() => migrateSave(parsed));
      setMessage({ type: "success", text: "Import complete." });
    };
    reader.onerror = () => setMessage({ type: "error", text: "Couldn't read that file." });
    reader.readAsText(file);
  };

  return (
    <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.cyan}>
      <div style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 9, color: C.cyan, marginBottom: 4 }}>
        EXPORT / IMPORT
      </div>
      <div style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.boneDim, marginBottom: 12 }}>
        Download your whole save — custom items included — as a file, or load one back in. Handy for
        moving to a new device or keeping a backup. Doesn't sync automatically — you move the file
        yourself.
      </div>

      {message && (
        <div
          style={{
            fontFamily: "'VT323', monospace",
            fontSize: 15,
            color: message.type === "error" ? C.red : C.green,
            marginBottom: 10,
          }}
        >
          {message.text}
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <Btn onClick={exportData} color={C.cyan} small>
          Export data
        </Btn>
        <Btn onClick={triggerImport} color={C.panelHi} small>
          Import data
        </Btn>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json"
        style={{ display: "none" }}
        onChange={handleImportFile}
      />
    </Panel>
  );
}

/* --------------------------- LOAD ERROR ----------------------------- */
/* Shown instead of the app when a save exists (or might) but couldn't be
   read. Nothing is written until the user picks "Start fresh". */
function LoadError({ rawSave, onRetry, onStartFresh }) {
  const [confirming, setConfirming] = useState(false);

  const downloadRaw = () => {
    const url = URL.createObjectURL(new Blob([rawSave], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `crimpquest-damaged-save-${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Panel style={{ padding: 16 }} accent={C.red}>
      <div style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 12, color: C.red, marginBottom: 12 }}>
        COULDN'T LOAD YOUR SAVE
      </div>
      <div style={{ fontFamily: "'VT323', monospace", fontSize: 18, color: C.bone, marginBottom: 16 }}>
        {rawSave
          ? "Your save is there but it's damaged. Nothing has been changed. Download a copy before starting fresh."
          : "Your save couldn't be read. Nothing has been changed, so try again first."}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <Btn onClick={onRetry} color={C.cyan} small>
          Try again
        </Btn>
        {rawSave && (
          <Btn onClick={downloadRaw} color={C.gold} small>
            Download copy
          </Btn>
        )}
        <Btn
          onClick={() => (confirming ? onStartFresh() : setConfirming(true))}
          color={confirming ? C.red : C.panelHi}
          small
        >
          {confirming ? "Tap again to erase save" : "Start fresh"}
        </Btn>
      </div>
    </Panel>
  );
}

/* -------------------------- LOOT REVEAL ----------------------------- */
/* Opening a chest, full screen: it drops in, shakes while the light in its
   seams climbs toward the item's rarity, then bursts open and the item flies
   out. A merge spins the five items together instead. A tap skips ahead, and
   the next one closes. Purely cosmetic: the item is already saved. */
const LAND_SECONDS = 0.5;
const SUSPENSE = { common: 0.8, rare: 1.3, epic: 1.9, legendary: 2.7 }; // seconds of shaking
const LID_STEPS = [0, 0.1, 0.4, 0.75, 1];
const LID_SECONDS = 0.3;
const REVEAL_CHEST_PX = 104; // pixels per metre
const REVEAL_PIXELS = 78000; // how many the whole screen is drawn in
const REVEAL_FRAME_MS = 40;

/* The chest with its lid at each step. They take a moment to draw, so that's
   done one at a time, and they're kept. */
const chestFrames = {};
const nextChestFrame = (key) => {
  const frames = (chestFrames[key] = chestFrames[key] || []);
  if (frames.length < LID_STEPS.length)
    frames.push(drawChestModel(key, { w: 92, h: 114, scale: REVEAL_CHEST_PX, open: LID_STEPS[frames.length], glow: "#fff0b8" }));
  return frames;
};

function RevealStage({ item, chest, fused, open, onReady }) {
  const canvasRef = useRef(null);
  const latest = useRef({});
  latest.current = { open, onReady };
  const pictures = useSprites((fused || []).map((i) => i.image).filter(Boolean));
  const parts = useMemo(() => (fused || []).map((i) => fitPicture(i.image, [34, 34])).filter(Boolean), [pictures]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canvas = canvasRef.current;
    const { clientWidth, clientHeight } = canvas;
    const cell = Math.max(2, Math.ceil(Math.sqrt((clientWidth * clientHeight) / REVEAL_PIXELS)));
    const W = (canvas.width = Math.ceil(clientWidth / cell));
    const H = (canvas.height = Math.ceil(clientHeight / cell));
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(W, H);
    const calm = isCalm();
    const rank = RARITY_ORDER.indexOf(item.rarity);
    const colors = RARITY_ORDER.map((r) => hexColor(RARITY[r].color));
    const own = colors[rank];
    const [cx, itemY] = [W / 2, H * REVEAL_ITEM_AT];
    let floor = Math.round(H * 0.64); // the burst kicks the chest down, clear of the text
    const backdrop = hexColor(C.bgDeep);
    const suspense = SUSPENSE[item.rarity];

    const pixels = new Float32Array(W * H * 3);
    const put = (x, y, c, a = 1) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) pixels[i + k] += (c[k] - pixels[i + k]) * a;
    };
    const sparks = Array.from({ length: 36 + rank * 34 }, (_, i) => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.5;
      const speed = H * (0.35 + Math.random() * 0.75);
      return {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.7 + Math.random() * 1.1,
        size: Math.random() > 0.6 ? 2 : 1,
        c: i % 3 ? own : i % 2 ? [1, 1, 1] : [1, 0.85, 0.4],
      };
    });
    const dust = Array.from({ length: 22 }, () => [Math.random() < 0.5 ? -1 : 1, 0.3 + Math.random() * 0.7, Math.random()]);

    /* Light behind everything: a glow round the item, turning rays, and the
       beam out of the chest. In few steps, so it stays pixel art. */
    const drawLight = (since, tease, level) => {
      const c = since < 0 ? tease : own;
      const burst = since < 0 ? 0 : clamp(since / 0.35);
      const glowY = since < 0 ? floor - 22 : itemY;
      const reach = since < 0 ? 46 + 34 * level : Math.min(W, H) * (0.42 + 0.16 * burst);
      const turn = since * 0.22;
      const flash = since < 0 ? 0 : clamp(1 - since / 0.28);
      const [near, far] = [16, 16 + 52 * burst];
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const [dx, dy] = [x + 0.5 - cx, y + 0.5 - glowY];
          const d = Math.sqrt(dx * dx + dy * dy);
          let a = d < reach ? (Math.ceil((1 - d / reach) * 5) / 5) * (since < 0 ? 0.1 + 0.35 * level : 0.5) : 0;
          if (burst) {
            const ray = (((Math.atan2(dy, dx) + turn) / (2 * Math.PI)) * 14 + 28) % 1;
            if (ray < 0.42) a += 0.26 * burst * clamp(1.5 - d / (H * 0.42));
            if (chest && y < floor - 20) {
              const up = (floor - 20 - y) / (floor - 20 - itemY);
              if (up < 1.05 && Math.abs(dx) < near + (far - near) * up * 0.6) a += 0.22 * burst * (1.1 - up);
            }
          }
          a = Math.min(0.85, Math.round(a * 14) / 14);
          const i = (y * W + x) * 3;
          for (let k = 0; k < 3; k++) pixels[i + k] = backdrop[k] + (c[k] - backdrop[k]) * a + (1 - backdrop[k]) * flash * 0.8;
        }
    };
    const drawFloor = (wide, a) => {
      for (let y = -9; y <= 9; y++) for (let x = -wide; x <= wide; x++) if (Math.hypot(x / wide, y / 9) < 1) put(cx + x, floor - 6 + y, [0.03, 0.02, 0.08], a);
    };
    const drawModel = ({ w, h, pixels: model }, x0, y0) =>
      model.forEach((c, o) => c && put(x0 + (o % w), y0 + Math.floor(o / w), c));

    const start = performance.now();
    let opened = calm ? -10 : null; // when it burst, in seconds
    if (calm) latest.current.onReady();
    let step = -1;
    const draw = (ms) => {
      const t = (ms - start) / 1000;
      const frames = chest ? (calm ? Array.from(LID_STEPS, () => nextChestFrame(chest)).at(-1) : nextChestFrame(chest)) : LID_STEPS;
      const ready = frames.length === LID_STEPS.length;
      const waited = clamp((t - LAND_SECONDS) / suspense);
      if (opened === null && ready && (waited >= 1 || latest.current.open)) {
        opened = t;
        latest.current.onReady();
      }
      const since = opened === null ? -1 : t - opened;
      if (since >= 0) floor = Math.round(H * (0.84 - 0.2 * (1 - clamp(since / 0.22)) ** 2));
      // The light climbs through the rarities, each with a jolt and a note.
      const at = Math.min(rank, Math.floor(waited * (rank + 1)));
      if (since < 0 && t > LAND_SECONDS && at !== step) {
        step = at;
        playTone(262 * Math.pow(1.335, at), 0.12, 0.04);
      }
      const jolt = since < 0 ? clamp(1 - ((waited * (rank + 1)) % 1) * 4) : 0;
      drawLight(since, colors[Math.max(0, at)], t < LAND_SECONDS ? 0 : 0.25 + 0.75 * waited);

      if (chest) {
        const fall = clamp(t / LAND_SECONDS);
        const bounce = fall < 0.62 ? 1 - (fall / 0.62) ** 2 : 0.1 * Math.sin(((fall - 0.62) / 0.38) * Math.PI);
        const up = calm ? 0 : Math.round(bounce * floor);
        drawFloor(Math.max(8, 52 - Math.round(up / 6)), 0.55 * (1 - clamp(up / floor)));
        const force = since < 0 && t > LAND_SECONDS ? 0.6 + 1.8 * waited + 2.5 * jolt : 0;
        const [sx, sy] = [Math.round(Math.sin(t * 47) * force), Math.round(Math.abs(Math.sin(t * 31)) * force)];
        // the lid lifts a crack with every jolt, then flies open
        const lid = since < 0 ? (jolt > 0.45 && step > 0 ? 1 : 0) : 1 + Math.floor(clamp(since / LID_SECONDS) * (LID_STEPS.length - 2));
        const model = frames[Math.min(lid, frames.length - 1)];
        drawModel(model, Math.round(cx - model.w / 2) + sx, floor - model.h - up - sy + 6);
        const land = t - LAND_SECONDS * 0.62;
        if (!calm && land > 0 && land < 0.6)
          for (const [side, v, s] of dust) put(cx + side * (34 + 40 * v * Math.sqrt(land)), floor - 3 - 16 * s * land * v, [0.95, 0.93, 0.9], 0.7 * (1 - land / 0.6));
      } else if (since < 0) {
        // the five items circle in on each other
        const near = 1 - waited * waited;
        parts.forEach((picture, i) => {
          const angle = (i / parts.length) * 2 * Math.PI + t * (2 + 9 * waited * waited);
          const r = 8 + Math.min(W * 0.33, 62) * near;
          const [px, py] = [cx + Math.cos(angle) * r - picture.w / 2, H * 0.45 + Math.sin(angle) * r * 0.8 - picture.h / 2];
          for (let o = 0; o < picture.w * picture.h; o++)
            if (picture.data[o * 4 + 3] > 127) put(px + (o % picture.w), py + Math.floor(o / picture.w), mix3([0, 1, 2].map((k) => picture.data[o * 4 + k] / 255), [1, 1, 1], waited ** 3));
        });
      }

      if (since >= 0 && !calm) {
        const from = chest ? floor - 40 : itemY;
        for (const { vx, vy, life, size, c } of sparks) {
          if (since > life) continue;
          const [x, y] = [cx + vx * since * 0.55, from + vy * since * 0.8 + H * 0.62 * since * since];
          for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) put(x + i, y + j, c, clamp((life - since) * 3));
        }
        // a ring for the good ones, and a twinkle that stays for the best
        const ring = since * H * 0.9;
        if (rank > 1 && since < 0.6)
          for (let a = 0; a < 400; a++) for (const d of [0, 1, 2]) put(cx + Math.cos(a / 63.7) * (ring + d), itemY + Math.sin(a / 63.7) * (ring + d), mix3(own, [1, 1, 1], 0.5), 0.8 * (1 - since / 0.6));
        if (rank > 1)
          for (let i = 0; i < rank * 8; i++) {
            const life = (since * 0.6 + hash(i, 1)) % 1;
            const round = Math.floor(since * 0.6 + hash(i, 1));
            const [x, y] = [cx + (hash(i, round, 2) - 0.5) * W * 0.9, itemY + (hash(i, round, 3) - 0.5) * H * 0.42];
            const shine = Math.sin(life * Math.PI) * clamp(since * 2);
            put(x, y, [1, 1, 1], shine);
            if (shine > 0.6) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + dx, y + dy, own, shine * 0.8);
          }
      }
      for (let o = 0; o < W * H; o++) {
        for (let k = 0; k < 3; k++) image.data[o * 4 + k] = pixels[o * 3 + k] * 255;
        image.data[o * 4 + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    };

    let next = 0;
    let handle = requestAnimationFrame(function tick(ms) {
      if (!calm) handle = requestAnimationFrame(tick);
      if (ms < next) return;
      const began = performance.now();
      draw(Math.max(ms, start));
      next = ms + Math.max(REVEAL_FRAME_MS, (performance.now() - began) * 1.6);
    });
    return () => cancelAnimationFrame(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, parts]);

  return <canvas ref={canvasRef} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", imageRendering: "pixelated" }} />;
}

const REVEAL_ITEM_AT = 0.25; // how far down the screen the item ends up
/* `chest` is the tier it came out of, or `fused` the items merged into it.
   `isNew` marks a first find, and `left` is how many more there are to open. */
function LootReveal({ item, chest, fused, isNew, left, onNext, onClose }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const show = () => {
    setShown(true);
    playJingle(RARITY_JINGLE[item.rarity] || RARITY_JINGLE.common);
  };
  const rarity = RARITY[item.rarity];
  const { color } = rarity;
  const size = holdSize(item);
  const slotLabel = item.isPrefab
    ? "WALL PREFAB"
    : { scene: "NEW MENU SCENE", wall: "WALL HOLD" }[item.slot] || GEAR_SLOTS.find((s) => s.key === item.slot)?.label || (item.slot || "").toUpperCase();

  return (
    <div
      role="dialog"
      aria-label={shown ? `${rarity.label}: ${item.name || slotLabel}` : "Opening"}
      onClick={() => (shown ? onClose() : setOpen(true))}
      style={{ position: "fixed", inset: 0, zIndex: 200, background: C.bgDeep, cursor: "pointer", overflow: "hidden" }}
    >
      <RevealStage item={item} chest={chest} fused={fused} open={open} onReady={show} />
      {shown && (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: `${REVEAL_ITEM_AT * 100}%`, height: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {item.image ? (
              <img
                src={item.image}
                alt={item.name}
                className="cq-loot"
                style={{ width: "min(200px, 30vh)", height: "min(200px, 30vh)", objectFit: "contain", imageRendering: "pixelated", filter: `drop-shadow(0 0 18px ${color})` }}
              />
            ) : (
              <div className="cq-loot" style={{ width: 120, height: 120, background: C.panelHi, border: `4px solid ${color}` }} />
            )}
          </div>
          <div className="cq-loot-text" style={{ position: "absolute", left: 16, right: 16, top: `calc(${REVEAL_ITEM_AT * 100}% + min(122px, 18vh))`, textAlign: "center" }}>
            <div style={{ display: "inline-flex", gap: 8 }}>
              <span style={{ ...pixelFont(10, C.bgDeep), padding: "7px 9px 5px 10px", background: color }}>{rarity.label}</span>
              {isNew && <span style={{ ...pixelFont(10, C.bgDeep), padding: "7px 9px 5px 10px", background: C.green }}>NEW</span>}
              {size && <span style={{ ...pixelFont(10, C.bone), padding: "7px 9px 5px 10px", background: C.panelHi }}>{sizeText(size)}</span>}
            </div>
            <div style={{ ...pixelFont(15, C.bone), lineHeight: 1.4, marginTop: 14, textShadow: `3px 3px 0 ${C.bgDeep}` }}>{item.name || `${slotLabel} TOKEN`}</div>
            <div style={{ ...textFont(19, C.bone), marginTop: 4, textShadow: `2px 2px 0 ${C.bgDeep}` }}>{slotLabel}</div>
          </div>
        </>
      )}
      <div style={{ position: "absolute", left: 16, right: 16, bottom: "max(18px, env(safe-area-inset-bottom))", textAlign: "center" }}>
        {shown && left > 0 && (
          <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 360, margin: "0 auto 12px" }}>
            <Btn onClick={onNext} color={color} full>
              Open next ({left} left)
            </Btn>
          </div>
        )}
        <span style={textFont(17, C.boneDim)}>{shown ? "Tap anywhere to continue" : "Tap to skip"}</span>
      </div>
    </div>
  );
}

/* Now and then a chest holds a new scene for the main menu instead of an
   item. Each is found once, and isn't an item: it can't be sold or merged. */
const SCENE_CHANCE = { epic: { daily: 0.02, standard: 0.06, rankup: 0.12 }, legendary: { standard: 0.02, rankup: 0.05 } };
const findScene = (tier, data) => {
  let roll = Math.random();
  for (const { key, label, rarity } of Object.values(HOME_SCENES)) {
    if (!rarity || (data.foundScenes || []).includes(key)) continue;
    roll -= SCENE_CHANCE[rarity][tier] || 0;
    if (roll < 0) return { id: uid(), slot: "scene", scene: key, name: label, rarity, image: SCENE_PICTURES[key] };
  }
  return null;
};
/* What's shown when one is found: too slow to render on the spot. */
const SCENE_PICTURES = {
  gym: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFgAAABYCAYAAABxlTA0AAAQAElEQVR4Aeyd65kjt7GG63EGSAEpQCFQIbRC4IbACWEmhGEIwxCWIYghmCG4QzjnfQsNsnnZnZEl+5wfGnc1gEKhUPhQuDa1/se//vXP//mb/nMY/CP+/vuPIvA3wP9ReCP+Bvi/DfBvv32LQb/++i1++WVFv77EL9Cvv77Fr4S//PJbyn779hYvL/ukHjf9R6iXVcd+f4i3N2lP+EfoEKOsejr9ARtsw0K2YU2//fZCO6WBjfE1fQOPTvf99eDB8/kcF5rne/ko/K8zC0GJM/LSPFMO+VJq1DZF3XQK4lGn6LQhbJ2Sv4k5SsyUm2uNaKZrpktpUUgPqrVFi3PSTN5c1NVppk51nNVFHgakjtRdu4y8TqYnbFgT9VKXes62inhJ+1rqKa1FpW4au2BzIlwTpWg/TErfPg8Al1JuJUZqzV7iXbamEWCE/YACUIKtSCXeao2yUNVQ4rWUqApgVAGcOm2jAkTKbzb0yURbMPo8I1fJ63pblqMsOlqr0Sq6rRi5AiAFHaUhTz1t2lGOeNZBmSyLfG1RLAdVZQltR0GPfMu11qKZB9CmaWAIfspFhKY/UolSKrm3zwPAeoKCpTYkVUOwPKgghlfzEMH7eBdluiefjkd4+E2WjTgdDnQqQC1iSmrs+YScDaIBFUDT8MyMOMNHQxT4M7qPx0Oot/NRlM8c59MpTuiJilXIFkN08MAqAW7R4Ks/sEr53jYAQoiHyhh1p0MYr4AqUSXSluhytZVo0xR6sPak4rj+JRQFYFGi/mtOjz0AbGNTPQ1NEWvskXxHmkMUhcom2ThbhGkzDZ/Pp/RAKz8BUJwBFDDOxM90QtEg9SMHUjT0lDQjY3l5Rc9DX1UvcdBkkNKRQcXUQc8lkOl55qPLspIdaKdIAmunamfqx4YMsUnbtNERp83JxwbrTyI+Y686bTc1JzRRcT7bADbFOHD4kDS4oQeA9Z5OK7nUvKRHXIBsWJIlzC+0ZU6Py8ZpHHLGkwBGTzwRZpr8I14+qPMOMdIjVP5Imf3xHJJxeQfKShc5wBM0013X8WKL8vd163F2wK2s9e+xQTrGRT8DkZmILgdj2jQTu3TOiAvBHT0AnJ6zgMakcieOSh6dyAxhTYJ3pnYb4IKHCUOEuazFdre90nYTU6sxMXxfX3ex2+163naKrbSWHXGG6LRp8TGV+NgWymyj6tkROQ8P/epSp6R+6aKTerdJU69P3aM+wmvZ13h9fcWWLdrnq/2NOEDWhfrIofWAbRzPigwptX4eAB6ZFB3RSwiOxHnzEFmeGbCCBgegFvoEE8gXbAX0kPm4jwIFVBh2zmd1Zto4vkWc3jKvng+RdNpn2EhfKI6xKSd0d6uUO59wKeo5ERbmUWXLeR/WEehVv2SedRemBOtmYUiZ+bAP7ZoPbxmeCaUToXTYHzQ/tP+wR6+tK7Yx2dhiW2H0JLlL5C74IcC3cldFt/w5wcUR43VachB1vsv5iLjc81zjCLnJOkUDLtKEp9jEuUxheJzhzxvy5G3iVK50yLyG7xQo4nCycTQW/dZznJmba9dzohzdkTrVK53Jm+Gfixs99FOv6Zm6B7GSRZl27CZ3Udo260nUCi2YQwclwkOa55JVMICHjOfPU4DTT35WCl3USa0RjN5giQ1sp1dpNHn9AQTMUM65Tt6Yt1KKjNlphX304GfIkNMrzyd3ChAy19aqhWqR6bH+1puzDvg97Pzxth6p66E8GY6w01I3SQCk9qyLOpnv5fUWlDSX8SIrC2N6qjLsTGR65OH9FODU+CB6ZWAKFXX1+pW1lVqCaTKF7JtGui7UWo0dLr7ZVGQ0RnOhgiZACf4EZk0CkESjkaKKOU4znkq1poduQ4qzmLETMfJTsiQAAqxrhfXZmXItJi/XEvIrjVB3EnEMUOSHVJCR7gUeAE4hMVhJrpO0b5Wz4AwIBdpu5ti1CI1bC9kI6o8NPbCZWrzuJhaqiXCboYvPbrcJw4n8bFQNvIp9KgtubqPoCAE+nslYK1/idnDvkHMYaueVABU9gqctArsUy0B+RnxRjxhor0mpsKDiK/hdMcm4zODykjvowlwiDwCjn85SfJEg0FACnmuMRD6uBYfDHMcjjQBkwd3UFk0wIVf/Cc9FIOXHS0C0tINZWCQrK3bNTtgtHfDxsQtpx4q/4SDQGAmWacQ30yaSNpssF/xpteDQNX0fnqCe2ULbUfrpo/0UoyMZHSyWerDThryG7YO00aoRNAt8CFS10BJ0Plnr5wFgG7AW+CwOpoFtLDwze0akTyU2DOXGMNvQwCSOCLSYwwSm8OAKCK4ee3WVvI/awAGmYG/Z2m2465A8feUGCr16ruBavgNdcl2wfCkVNl3AQ+Th0audpzMk98QasCb1SWT1Rz2D5FC/wT09AnwvsUpj7irVo8dzCelEWNwpAGqesphie49TM0/GXTzSqHx1Bc/ezwC/4aVCSuKVRHlQr052CWmDc7V55iDGkzHGfQXo6pBnzDcwd3BNld0QtJFYF1oZ+x3DM1tEGkP91oAKtF2f1GvSTMM7egA4dxB3QiYtv90G8yYSJmRK1EDdzHvB1oihRsJhdsK1yVKCi5IC0RryZt2dEEQyL19afWSRMk+GacM1ZZ1Doxk9bl1BlIdAUM1TuJJmx81omqXABrJmABxeTkuwi84A9MtlDnVjaSylCc+Q2oO1hbFXgrC7WkHfPcG6eb4McOUkM0309BTxvpuj0ttDU68es4k4TPd6MQ3JJgFmng6ZMpwmjOe4XQo7LOPlLeKNzbyhIFNmyX4SUAnQ0dSeRxJYM060s0erEymswFu9qBHEOT1c4PuMpVlWhz+wVy84Sd+j71lM3xiVF2Lqe8ORT5anttRnCMFmP4++jRXDWD0PAK/yVtGZxQfbl/IVwycAbtBKyJkWAxHyAWBx0HjDi1y26JKKQCC9erAEen/ktHWKnNwH/z60E6H0SOpLcO9lsuUwR3gjRCPSNwW7YkZJckfhYrd2AlpOsuC5NcNSKCvVRlaPlwkd2BF3f18EOGJTryXVveFeIHlrpcS9OJ/rBmPFjhbxXEsSMy0wRLGONw3jvRRg+gYNLoEuHk0HmP1ADGVaSyVUSpHsxNSN5AiJXh+Z19R9LKeL0BaA4pTpgva6PXNvIp3Yv5+iVagxLzOax0cJ5SRduOH193q/BDAjjN6j6LwQQW0lJi5eiOZzfTE/JYBs2xIcC11zQWRJyB/I4LDIHqET5EqukNPN+YA3KyrjQoD6wHtgAFdgt9DZldhF+QmQCuH9I29NODd9jleVRt+xeHq8lji2e/R391Ir+UMRTcH0kbqEnwNMKbadvYBtkFDmqqYnT8w7GtYFfCtASEBRjCO+fuAnyBmSgY3nqcWpMfdh8In95wnvFGyrQQJ0FB601IYMGZndXwu/Jy7v93aIj82em7hDvG8OQMSHJaYvi3eaeyckb2ZQdJrZph2O2MTc6w7Jmc15OomXTqADeAhySjlzH+2V6KXiJfI5wAh6DZeLEYoFlq71YTjTaFFMX0FwCa3clLSOm74nh1fj0DBxYzRxoJi2U8yCDOAz/CDMMlTFfpCVxEhyvvRyC+lF0/5UY39qsccDLehkUFg1DLPD0xXUzZLpCKRd7lAErRN3y9wE+hXFGzapTxOUQdbiz7r4U4CpjrWG4U6PHiG3X3QWG4KZ8z+HC9Yiuh1oVT+nh2zZR8JIB/NkZ4OSKM+FQsQ3ri/dMbiYYZ8gexhoTOoVQDfe2wK2oWkqi+DLbp+XX5hPnk0bWcPNC9WxP284BBWqBU4YYoFn4CBn1C7E/nxcuucnKoBMAAEaweiEasoLJLEvP58CPDQN53UXlUCfgq8LZcmmZqJb5ozXugHbPt/5kVLwFNKTnV+lHFooPHPO9hOSecqsyaN0lnVsvrCFG5kixE5jzjvawXwWYhNs35LApMfRgAzxkh72YzSi+Wi5lIm/4PUlgM9s1D0HdGC71+4B2MsXDdeOBqxbti0aV/FjwZFi+TPOFjL0SKcAtpjc+eIc5Ftm6CGJJnrLCCSenYCpR3AoRw8X9oDvtSY5SkLj6ZzUjheq35HEJsvBlvoLq5g2xbM/qi+s7AWHMdu5estas4OMywtk+teSKSprR+qCl3mr1xcBDoZZMP0y6bMVEXBPRwMU9W6bM4Ixw4gqmquKjG40hN1H4zKHq7OoTAOuxgmEyhYAM73EhepQgiE+cxCgc+EfoBkAlDsDIJahXkmXRchoEhMc+RRnIatM5xVYoQLUICXw2+023j/4RIQtgia11mLHWtCw1bTAbolvIEOKUl+E09rEhfjElGaHhMKZc319CWDbbpEE9V5JCfbIrMTyafiQVf4pAbJupHGtVaNPxQZTz6gsdicanacngM3Fj4XQhm6Y7z+mU3xf6H1zAkzRHRp6iJlRqW+aABgbqJmr0i3f56a8jduQV+EPcF3gPHRYmlmF9ZUOZg1xDZInmF59vr29hZ+XhmzPu76/BnDKa2JGVq+5g8sWp8+jNgwCaKZYhjI+RnJVIObaelJ0euynb8Vaq7EBZIGdW8NzSBP6c4BdO9G110pqmWMLLwjx3zSg4LcpwcupQs+049JmppkT89/hwJSD3cGf8ePBnx5QwDTAvnEduyckwIc6FgLsFGVbEXv6/BzgpUJaYIctCnqlJnCm9BYrKMzTGiyxbGCE+0mKdVtI09a2gUFJVcgXPZL3jzrueRWQvVveAvRG71Uj4FzlVArxVPMI3S1YoUA7HehlRz792/NWL5D+nk06cHq0uYJ2AHCLKzP00xq0ypE618Va6qnn758DnMiuC1ptT4vNprF9Y8pzr+m8eGS+O8wn5kohPjNnX+X1s28sfhoK1FfNKrojvavX0t+CkyL0aJE6GzWLfoMVeTBQJDuKgtbpXK1eneEAyCdsFXjBdDqwIyyzJlXe86k+XvETw7Wso2ydHvFPAO5VKKxxW47GpZKiEzeVPB7nJ3v+gMEa7QnsUFteAyKZz4n3W9mGHyeVJ/nJQwVribtk7x33tQUnxQge3It9LbsLOnwcJlJFAiyU5GGjQHeCRzkeRmGNHBV39TTnZGgsFGzTORGWcPvppzHFpffXbTi6jMfd388Bxjjl9SB7jMWSq8pgjnNRCw4gNJLWaqRyrrLa47B5K5t4q9t4qTvCXWik0o25Mf6KP1pTNlMc2O/tmRgl4298+h/2FDpa2/VkQQVSRhU9gA0FMh38+S3QLyXv76+54MHia3mL1/ddvCZ47ECoj/WRNrOTYWpysWs4m2WFSQd0dFl2TT8HeCWZSnRV7HMF3sQUO0A0Tt3c+ivsxxuwxJ1s1Km0vL6kCJ524kaK5iqsKB2TwZzvu9dT5p0M9dDrB6adA7ZIR8FlLWD4pCy1EVIhxqtRm6zWLaVbLz0SATyf6ezE6RC70xMpIn/mMHJkbnbe1mkOJ8BlCPIwDXKgpGF7FscXDj4nToNLMYte6FOAu5E0ZimivbUHWQAAEABJREFUkfIqc0WrNT7wkgnNBePEn2g0hmLBOH894w/+/AFdZW52s25Z5WzoovI2MFM0VlzrXCXprLWANUpriVXcrMZLd4NtSXcDe1ASNFhxYFFLAiwXOU04HE7xjROkofVbDnxpJeOQhGcByyqLQ8ceeb1a3po+BXgtjF6SGOshQs3QASCp1Yc8HrInGrOdWnx/bbkg6DEf7xOzBJk8SN0+6HFlTzLnTsbhJ3vQGIp+yR687gLrgsTxXHZokcPLOkzjGGeYXgAZWt4svdQLLX9YKE+SPzrBBrpYenpNHMyUyHBPT21xsd/CC30ZYPACIIaFKxY1ZK9SwQYv1m5YUdlCNb74tt2Wg9oUlbwJnr95WOp7EljyCfvPsmxxRcnki7ARYmgthkxshI6mdecdT+x+fmQO+pxSHKlgisL+bDnJvXMTuNvhQExZnXt9fwlgt2ONXQMjH91UgRH2rKQqkjgQ5m5aFBqSHoZB5v1wKshMXjSa91/7WLe0AUw0Gw06GyOjtpaHlmJaon7vFJp2I+tTAWqbjqGjbKKQlt9KxBJVVTqR16u4LuoL6Y1iN/QEYOGSulwpERvAdZN+YLXOCx+Q7nveM5N9d2lPSMr0Uv09Vume6m+H4Rr0TMuwIqmL3bwdLTeMpwltlsjE5siFYaRlwAdQq3DK2uHZ2ixSHo/9yau7BuMudG7b3BVtmt5OeVQ5B0+grI7iC5WHw575198RH8PTH6yb5wFgdiUAqowzDruC6rAp8cLt/ssR7yWLurCLfO4BPJKSSM8m6+YZRqyZ6Q2poHMzjf09xVvD76iUShUILXxmJgXhEVwe8gNCtINL3PTItyxxy+oI5uqp2jg6UF7DRc33h9dv7A6OLIAUy4fzyWWa1THcYeRRmVXORdIFMgVXrweAp22w94twzztxUlPW/aUnIOMaEQCb9ppwW4RnOPQ0WJm/nKxnpfShU8xTRtrwSuNk3hF8AXYUuqgJpOD6yWfPpc0LHwHcdgmq87G7AoEzP32Cwm+g7NTo6PQE6KJ4ohPUkzJ3VT4AbD4mBnN2tJwa+rYEF01/aETMVyFRProwA2F4YyjduZSq/jukQdbktIAHGl1Tt5Xms+PhnYcFT5wJnNMde129T8B1UeWNS3qq7VSfoFqe5ppMUrbS9qqTrTMy99l/6amGzJwx5AqurAGucYlJgjmY29gcItfbKPM06mKcOteUAstL/hL9U8EPwL3qBB480MODoKw/CfUjfDeksVCnJ1HQftNxPK3hRnC6C+1a5XO+ucHOqnB3vI0PToHvnPxSaPV69GDrSUOGVFdUOVoOTg9Lgqu4aR0nJWVQfhjUw2Qi1htJBDY8n5RNTn/B04t6gjdpASHWH9POV4SdwTunBcIbXQpI8HmM+QWYUwp1n/nCXPjaHMFaR65ABffDE2Cxa8ATbYtTkUflinc6VyvowtiY5ycabFw5Pz2dGR0oVuSGHgD2czWjJmyDpDQLZ2zRRL0mcc4OLifFTGPeChOb0tlDvqf6u/OGDGMAvT1nvJc8wZKyNvKMS6azzMwRF77GSSqWYPVHIamn8k1+7yzqoJEk0xPBKtyWuXNAPVNjjQSXedIqBbJVUEWJ4A5cPG6rb88U44nP609Ebp4HgHMBYD9i6LVfwcYJ7yUIqzBt/DzGEbYmzxeqrdC5S3KKMJ2EVablD5Jvg7J30JMhOr7y2HD2N5GntJsCqQgOoUJrWmzUId7YXeYFkYcLpLXJ/0baednFWttMv7D4uZjVBWCaES+Hc3yD9ix4gu/87Y7CEFU3z1OAOVbzDa5kewe4lvKaTuMioTZWfCXUrdLrCNmePlSYDkBPUJPI0OhUSpySOX9lYcr1MkTAhWJElmekR7iwM9BzM+JLAUIDiSgVYB81CWySyeqLxblwExcQ7cQIdw7uGF740u0OQhvcRQjamzx2Cqo8grDqJfwwvxXKzzRrkfE1PQB84p5Bz/X7m1NbW0sTr+xJd7XFFkCDP+cmh5Nwun3pAJJBjQJL7PLA6nEaaxkTYG1wJfCgvY/pFX9dRnYXXmLoTmBRUkFJ+Hq+uCJDfsH+QWE74PUydDNGCirBKEaTmI6cUuC4T9bR0ETq8+cB4GG8hm2YGtYq/CpR8F6Vb0tldHI8jsg5y6Ein+TlEfxLgsjIV5ZkPrYtIz99WRKLaLWj4EJ6kwZLd+WRjm0cWTu0GnDNb7gLgGqXJzR3DIV2mPa4/MEuYJpa9NoiF70xNVjck93rpsbrVGJHqJxzt3cRlt1yL6Hcmh4AHpl674gbshzFgQbae6ZVjrnhfNUaw07mV8nCX5It+KBexfhw+AkkNtwUTx7MVb6q9d6Kg/izva5F7qByAbF7bskvGrZju+m7iBRA9ysXVxs6xhI6Ru/cbpMdQx+zIWBLy1xuetQwwqcAC65GYfaQS3B7a1laqNiJX7Ct+CL0hUg34gaiLNUNF0iGI2C56Lj9wXpbkzKfvrArt2GUn7h/thZpw7V/bwvvKoc6OIEKWLaJYeSl+X5/DHcEWJHTgnOvfG2zbhdF75GlnItR59y9f/MfA6Hsof/XocoOegA4e95asWMoPmCMEzr6Yo/xe/Z8BxpgvsMGa1Kfd6V+D7vsMJJ7+1KHwLlau8Ef5HydJEi4D9VnwZTP2NdfDfsrc6b6tG3iaN+0N93NzWV3HxexXAuoxKw3AHKrZbtGbdqpHCJojTx8sXlgcaPfF6GRty63ZMUDwM2WSUoQClafxWRwH0w1ecxE64uN6Gy4VA7P/6x1f250RE3nW7IzIBur9A+SmSBJNIcpXpSh6Z+QxbIPUsZURvprSQqm20xv/w7MayduATcAnN6dlmpDYSdB/Sqz7uxUGpzxrm684ZLbU70Kx63Ueb7XMqYHPQA8BLM4nqv3dqW9iDsFvjNefle2WeZfy9kZ7v71kVPU2PONzF1JL7ksNCNhSGMcppa9EDzjZkvGJeOScUSMQqYIxrMkHUnHysQAGe6jYUtLqWwLoKpDcedd1xHjhQXQ60rn3FYroJbw8OFpbsuhQ1tVYlkXOkSQ6e1qLHofH69m39ADwJZw2LggCiQzLgXSLML+mBok4HIz7UsPybAQKzRMoJsifylZhX74TOmptjgXRtCK/NlVyoJkDmVA9pj8ypy8Y9gK7sQC98oXGe+GxxcKwRZk74jl4fNRUYQadhKFD7kkeFwM+/pCYvV0gFcMUAnsi9Ii7CHTSXcyJl3kXIyMS0JqqBE2PgkknLNezs7uPbcY8OIx9n9CmMV8yurPmnKENMKF298Hexdsu/RU52TJxezEl2PlJOdsZQSbPgoXQxdJ89b0AHChRAKLlBUIEtHrI/OaIqapPcApWFMogcHzidu14z7/LYY47cM5MD0H0f707hgjoPOCeZvyI0GodoloPsalSyIjy+uS8Tx9Wz/rCSi9cELrOwJ2FgDonYJ3wu4gBFDQjUvmLZo56Z75CDHH24lOouF2wJ5FcuSP8AHgxh6tAGLuezmvD0GbLWV6cT3nrj4DwaUMbx4y2WX4wzz/04NNndmY12gMw5o9Rz6yvJ2NWNeMUWx5rPuW0zPETuqp5X0v+Ela3b0kmrQxhyYdTfJyjalzAJidISlvmJTywQ5CUM35nJ4CbMvtPep60JCL3+DSoARZwIgTMDu4xJ2ZmwqX9hVqIbAuEIiMkpfwnmea9mZTbBRDAp1waPRD/KLlj0WG3r6VO7G5wJPQn/ys+aqvNZwjHWPFY07YQLbXTpOUm5jDr1I99gDwkVsivzMNb2+ijWwhlIhmLAGjhsHDvihshTZ4rMfILacfK7VyQbPc/y+a+fYIcdoD4fCumOYw0lpMfFEetr6z6HmR7pFYnu3eMRr9IbYkzwXO43JfBOVc6QFgTyvf3mbmmOAcX+O9tvz1Dh12LZWxgpfWKEtGAcXd1FhZa7jqDn6s/vDDVep5VBlU0Ynkq/RnhMi/91ALjz+F0nyB0hEqnmrdfmMbep17vfwxX9LBXTectyW93nx/AuvcPcqN8AFg/8ELb9NSQLckkj+cwyCi9C4+TaOxJYe+PMmKDDVCI41rTIbLa8gsyczW2JE2zNOXESj1LDYYl7LQYkvGkdsxcr7Ph3ifudwhXpaMtS7E8NKlIPYbm9lwMWD5MoPmwraOulzU1jYduEz338EUaO132+qPse2cMYUq4yInWc+aHgC+ZFJZKmMxeCGuQeb1/3ahEi2s+MFWhynSFEZjJrH+GIfVE8vb4dVdszOUSV5P5jvn9Iz1102HwVKnRDTUVbGt0NJsNNP/xOlyh83m348idVmGlZWHNqBIkPOARDwVAnrKqWChy+LeC2f3iYekSAKPHR6rTa/pBwB3lQcKHVJdL+I/B2Pvqsh/wenlVOON/e23Y2VlLSvJLv/feNtIO6pV9tkSNs9sv35Wd7YOQAub/cpakcRUWPDiSD5TH2HXUWCVyOnDisI/eAEhw1vGD+kHAF80ZcE0CPj8Eus/++oOIzCImul0ZKno7cR3OjzIBmehH70+FfhRwVs+OGKRo4d60cnZLbbnI8M9wh+A30rfpgodIacwAbfCNrLVXDsqfL233w2/hrsCWmcl0WpNspzUGAC52G1K9FFYbvJj+fsBwEvuKqANTAdsxmmZcfeN4VBkeBp6sGCSu5RImUsqbSRbLswREPLAuD6ovyaImV7LGJfI6kpBQEBfONf7bzscClAXWq/ARdAEZFoiOh6d3ZOcI3MUc9HyG9uYriziqB3pUdaQ6gHYWCQ+PXZ9fwIwxdV+lV9izFwsJmdOa+fTAXyPkf8My9KuRegxwNOTCWp9GKPc+IpEzTnNUUNuMBKzyNMX5iUf7zpzeXLeTOF/hdTLZM7ta8gPLmnr8HbwwIW5YFu3v9ZxR3A4nHKUKG4H5Mg1ASHOKe4c3g0bh/X0eQ4wFffhTxnjBD5lsdwhseX2yMsSRgjDq0CNIkOi47IqmiULLSiHYyTxIbHQALpd1Y9kywEetwdz4e4i6pR66u59n3GfVnzwmgkqcaw73TFduBdOQ1koBVpQlZI0JT+GmoAoiWl9oTcO6+nzHOBFVFuEbJBs44YOF2+YXreNuQpwMVB58+5JA2a+FoSgMqV4hFa2cPYX7OA+4L7Ms7R6nvH/MM/KLUQIRNH8gePVV82ByFzexiSSl4fm5o9WSvbIo0MNwQeAhyIgC75ODbmbcLclh+EuyC4Ko8xaSDAuhOfOgEmX8+CNuIMeYr5lZgD2K4fxHxJlKMzTy+PW+dzID4U3zB8kMNo69dr8d4S4fp+Z9hoe7cnNj5i2z9Ke0LwPNo9mMx0G9ysl/E8iJFSFssopv6YHgO2LLIBUK5X342NbR4fbpqRkPsomBwDVmfHVK8uRdigKONGh1uifJyu41yIPY/r98JzTWvaU9oNeqzU70UVOm+hOZrFzjtItR+hKfgMWxZ17/Zxk+dyRmHFX3xOAhZgeqo2zOpruCmBRfs3gMjIPGtqriPOy4To/FBMAAASrSURBVKBCRCLI/+jHhYRdXAJomUHJp2HuRZUdZYx/SvfCn6VVeJHRAqBhdPlpSTBBNv+fDDy5ucgljzLuKrzvlU6MxPwcBbrOyekcynDp7S+BiN48TwCeY1eYIGw0ohtCgtXDVo2Uh5A3FoM35tQ3jNzTpf5bEJq9JkSj5i8W3a96zUd5ZAVWHScEGlMOweVZl38ah2nDHnoL/kXJTyKYnbmYIaaphhnCy+ieNiMl+sstmiAPwGlugGfuuY0rpae7+zC+pgeAnbTrpZcjHnwYwAsauDQLiX06bgBw1HSA3ujZA6C7t3T4uLVJexle51rD/xrtQHlDh+lmOzEoHJaogf8zjKw3iReDuw81ytw8KLC+NYngbRohbE00DbE547AzvCgUDSojbflWK1MF688aIPJ+9jwALKD4L2VUXJjQDbNmeIYCAaBY7ZBnf8/3L3k4AKKmBY+PucH3jEgw4QfGbQC5badohBv2rYaVeYs+A2TU+1CF4oOoJtdp00u2AWwEeS6ZQ4DcoU+WpMya1ysjh/LplYRbQOMWktL9EVrn3IZ9cnLH9LrNX/vIl+edsL/0yds4GU/oAeBpWGITGEs5FLVwFNYuex2j1uyRfQmRM+6FUU4H6PMfhnFK8B/TKLRG4xcxRVOd1Wdiea3TVqmHeeOlR2WBRS4DlUmZ4GVcIvrDB6WKONLWMv3e5ZwL3ODbGU4VQ5Y+ySxtvF+DMoPXE4AdrjNzzJmLnBNfhbEAwf5gCo8Nc3vWectb/hL9YYDMGWs4auDdEW+gtEe9Hk/wtJh8O9lGORcaT0HKehpMIp68r7ywgSdsg+KYk4u105trSHo3yDmfZkcqjJCLmye7/ADKQmdZryw9ARpmWZl39ACw/+7kNy5NXrhn8CbNybuXsSbsojLe+XT+H3yrRqKY4HkYdbHzSlTAjzAdIAJpAwVVz7naQcHLgzAjQ69OoCmYWMu+yDxGRvYIh4Tzus1zy5UXDABt2s5wOsx7X8DVHstYnm+e2UGmn9EDwALrkFahCqRecIlR44P3doGI+IORRWXHiHkdgPxZ1guLpDsT53E9Y4ipPQE0IpkhGVeJRFkBuAJ+EUip9SuBhGF/+7NU59QElja21qI6/xLneepQlqP4T58HgC/Sz0ovvGfeZKMuZY3YLsm4ZHxFyiclIHRnIqdAF7aOnL9JugV0KtFb9KYhZTwJmcuTNiqxEJ2WJzbC4emG9sVAzVMYSwIq8GFAbbWGHxZep20ItHI7FmV5rVbkIhf/dy5jdtzJjPn3meP9GGDVaKNhWoPldiX0TNE9z6JJAJfeZAj50yqPp9nI1JsVfPoScA83gj08+9NCCmC2gfscO9TQuo2nHWQa73MwuXREprkp3EN2MiLhHOyUVZw2slddp+gQ2tA7J3D+ougNPQD8z39+j6TfPwghwt+T3uP3j9f4Tk9+bKb4jJTrtI3v2yt98JX2+3YH79+nD/X9GT1ZFpteX+Pj4z0+vn/E9+/f4/sH4e413rFvW6fYNdo5Yef7e/j/DjPoO3i8I799/4jN60fsKPf779/jHV1x9/cA8F3+38k/icDfAP9JAD8r/jfAnyH0J/P/FwAA//8LlQ7FAAAABklEQVQDAB/D3CwypOJOAAAAAElFTkSuQmCC",
  final: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFgAAABYCAYAAABxlTA0AAAQAElEQVR4Aeycj5XburGH56QDtMAW2IJa2FeCUsK6hLsleEvwlmCVEJUQlRCV8N73zQAkJWrXvje2T96JNxgCmP/4AQRB6jp/+9e//vm/v+nnYfC3+P33UxH4DfBPhTfiN8C/GuD/+ftr/Ka/jsH9fP2yFdxai8M8xTxNMfW2vNYmcmobitRRV661NE1tsUd5Kcokfc76h+xrK88YM7ajvxj+osYvA5gx5pDmucXz8yEul2sCNgHIFcCvAC2p9PQ0xeV6jfkwxQFSt4UQRWgvaNH/lJ/xpb4akrzjcU7b41PVM3GkbvbLql8GsCMqcCLBdbDX4H9XJY1LNgDQFQ2QrPTrJUIw1WUOsu1KDsDH4KboQZmk4O2EMQ3tLjT1g8vFP6JfUn4ZwK6yl9dzFJ3i7XSOEyBczqdo1zN0gc5xPl/i00vJzyDz909vpQv/DRtlNRWFT/YBXN7r2zkkea760dZOMrb+y/LXXH8ZwL9mOP95UXYAu6I+pnNczv/NdGL879P9FO8B5ra8fEBXbuf/dPqZ+X2EjbJvAtx4mr9LPiWQx38xNTB4Fx9xuUN4t4KvPLrfo0Amea58Ph7C9vfQgTPax/rX8DjlufV7/H2k0ziZfH5+Ijceez3fe/1v58OxY2N7P9738JF/h2/sAL5X2PZ5WIfkk9gndK7k8ID0MXFMjTee8By6cPdIN/L0cNX5d/h730/59sQwsdLe0/NEc+JE8p58y2/kc+EE8/ryxqRRmDcG8d1lB7DnxW+R3q/s09ZtmsF5JicHJ+eeSLE9ljVuqQYQ8+EQ0yTNMc3UC9HH/wTN8O5JfsPeWpm2lc8hDk9PcTg83flbfc/zU8xb+TTHPB2gEXOKqU2MaxBjYBzfg80WgT3AJDwGbsJFJJMJHUl8pZlBV8ApZuVPxxoQyTpobQ+AN88kj/yA/HA4hgOTJvgHfBQQcwhW+atJcRIv3Kq5slsNkLcNBl3t5LPqs0Z+vTbuMGSsMv3of54mTPDHqNvlHBP6bkWu8IPxpzkOkP0LD3DjRTMENtSpi55jMWfHbNvxNSYgyRgSfcLclB3AN9JNh5xJdMOIxgzP4Z97j2C0DEBW1pBJKE+CfVPTUV8dwaDrqIihohQx5Ypy1VWc1NlcBDAHCwCyGSM2tuoNsdFsMOdpihkQnWBBEkxjSmjG2UlE11wk84q2WbnIltLwyiQ5Zu315UpPIs6i1xs7gHVuUtbq6ESfziTPj0gKgiA0ORNyhU4zCRHYQc+syrmv3MPxGA2gQA8LijNFpd+Jhx+zRM/Cikm/1OmeCyVZir+T0qThA31zngFqBtzMD77+jG1zmlpMgKJN+CdTsi3ZlmxvKO3xyWpIOBzSoI1aNncAJ7dfKs3eeaeq5LhmBC7szc4u9yqY6gEiSZOCkcVLa966UGALYSkbqn7pvxN0w1ZbL4KZqwi/ipnr8APQtV2jdSAF2ba+JcEdi8O+du8SCerT7YhmV1tbnbGrPgSYcacBEGW9vbTg20GcWNH9W4IjlVKJQVmTUSZEbbeohavcu8QVEPzt0mzlqAZ9K1ViPgPMJqAwDeHEersnsDDKvsUrpy4+g8TrGcXGg2yeYnLlEqcB/sxqLF2SGYWwlTtDxJd3Ky2k+AgzoEnt9SN6F+Dh4pFxY89q17f8ONOCDzUA3XhApA3xRx3cQA7aRH3LufCQka7UqIEvVwb5KAZC2NeY8F/U2E1cq+k99KlvH0oJqLFi/dOtoJ0uPvjgw6DEG0eunP4e2pUvyBNAq19+gdMxcjc2CGvSIS4OKLTh0MAFjY/LuwCPycHtrQcd45mKAUdSQ6NWdAAIICD07OsXrUqYJeQqIOkBOiY3xThJ2DroIvZ1tbQVQOwv1EnwwIpPn37+xCsrTtVBggUXbXcd/TRE1PgfqtYcPFInUUOWNZoN/ymgzja8fdHnnrvlPATYgW6Vljb+KNkddSYRETLlOTDzZEHAYq3AFCx5NOE5YCLIoEeLueRKvzUmJ9Ri1SFjbGxEM0QfNChwq+TE0ZSXpHKnyqH8oEKKrMi8EhuGPReAdnTjMHF8I/5M0plr96OeExDkpd6eGN+eecN5CHCOMdVMMhv9AhAIG+u0zpyukUHoNuRJ7HEk5TnTvbJNAAfffW+GP7vnpR9sGUyCxeq8Xj5x679CrFH54Z+rbi5k7HYiGsbeGZ06f6lQEJwZcxyiC5zEaD70FiXdAhLb2zyxHfU8k0u+qpk7qdrcEL6YdpxueI+bO4DJa9HctmUufYNPR9bEAZoRzdxZT5AAkx7yaWoxMzqf0gJ95M3q+fgcx+djHA7qsz4EkUG7lxaZ8oRPXH6juEqNMYiQaefPT5oKAQnlFka44JejeDoEdYNHbi1C7MmYBkfJRk4gmSuY3NtMH9JHTlCsf43nQmNSglpu8/IO7QB+R29lL96mmAC5SHAvJOzJgpWAztRXgwOnGdPMoA4T+Ta+S7zF6+sr31V5v++eWUdxbU/0HDbVUhKqpbc0iBEAsvS3jZSV1Pje+kl0zv2hd+u18kKc+S2uZLAIcqN3w08jLvIWpWr0kNXZXHcAe7uW/D2TktaVYJwg4vrCUM+wOFnEK21uW3rmJ9EMc5JcebMrA6YPwSGne1tUzjW5smWZ36C4k6+aHVwYQEc+NChi5Cni5XSNV0+Ypg9/W8yvrDs3g9K2Nh61ZlKwpG50UbsvO4B5Jt/okAuvkjes3uEWz4CbVVhRkQN0o+plYff+NM205OKDLWKjCt+iDPgcDM3vAVQrj4/TI3/4MFUnVF8+4Pg5MP5O6oKuWHsp2yMh4vO2Aps8k8clV8SMO8bAtrLMHlpIud6WPcAZQaVrbuMuPZNa2Io25MPOrjpZEzq41TMPGJkjozidTkqSGnvcPNVWUN8wUOxFP5LnW22BuUseVeygBHLVSdEmPv1y9/CT1iPthadjaPKB11GhW2Ia6YueuQFtz5l8U5cLcRqEyjfLHuCGg26Gy97awLtpphAw2XVpNhLBth2i5QqFZYElYKc3film3zVpFMOPNA5Ed0DCPHpyyBZtuRqP2vagLaiD1+tGMGKnlRepi6wUZ00CT/M1jjwXmOvASnbS1clhQchrLgKMfOCxOaf8z152AOuYp8/iZyaDeXInq7WUM7pJvE0AOj9HW8gncnopH11XuzPJv769cWfAxOeBD0F+3RqKToTE+AmGTgkY2wegdp2lApBgdelHWvg0GEqAaTw/TXGYWT6kaZQkVi4lJzcXgW9wjbiTWwGK8cEfeu/txXuA8ZX6F25pItJdZ5h+heH1+PoaU7jXcnLAoDGoxgjUV8ek3eusJXkCp97iJplcMGIoNCgp1AJO+kUI+88UgZVOJPDp7RqfeJC45+IunvMks/FmKChftzO2MhhW0veGR29jpWXSDuDkckE/grOeK4/uUuw3Tw7uXxzOW4LM/LEiuYphPhdMeEsOWNvAsXWRbkmLIh/RZrUq+2ukO2OfzzxHeOiBM98giKjgzqUsv5OYuDb2VbFuzoidf4MeA9xn0l01b5cRAAQmVuqVp6fBU412sHL9LMguCrgOil35haMb20HqcEmAzTqJCwV34No0zzp+4J/x/D7CUy8/Sk2NO234J7aAquPvbaTHUbf2/8ZCcWyZGwBzHw2rv1TvATZad2UeJsncJ8fAotH4+efKnhuHP+I6H1m4pEMyE8QSTN0zPw9dDgfaw5omo1JFvUabXbDUCeRg1fiRZAx2hGDLjQMpejJxtS7Ew8y49kmBXKaYp4khNvbq3mbx5Li/KzGC3OntAe4KBswmDZPwvT5YZ/Iaq7jl5i9EcJwU9WhaaPJWtgabebE4Pj/z6swDUYTRf315zV+SwVkTtqOq9lf9uI6KzMGWddHeYnAyD/aHvPWJ6ThGO8GG53//pn6+cpObK3g212ffTonAJLAThlmo9xFhvhM/BNjEUnM0SMRB5UMML2NG87vu+VPM108xuRd3tExGcqUOmpmQ4/EpV8iJ00Sg+/bmh511hWcMhnJbM8hMpi76tWVdtGrfaqplFLYsTgQCeWJPfuOB9wpZC7gvJ44r82S1TpwukljJPGbYXniJx96lNMZdnr/vugN4YMr4LUmmyf2THk0mGwRtnDQa4Feib/xiy8mCvslIBUBq94s3Le+KrIq0YbKMZ9u6K/3lquI9Bty3uHroFeD2SZXpjJjOp5gElHwa0ZNsS2hUn6MqfcR/quwATkQZLQVHXiEcU8C4kkfAs4NvD5wy/PynDXjHFeDiwreIKy/6KiV1m8ySqWJUfjlztU2s6gSXEBxAU/tHXipkjz8cE58s6BmULHhOtKdn+u+X9MPqdnH92VW8B5g4FbqupACnl0QZjhFhXS5TvJ0aRyBWJnsdErDmscjbHDcW7YBYMQyKgoUaDBg/lGismgJ4xEqVn3LJlFkQrAKS4ssft9g8+0CjQcTMgwXiqSnbJuyYNGzkzDfPBJc26t9ddgDXUL2m53SULRybCqHgtfBV1++6MzP7NAMcb3TnoOGpgttKD4Jc/5nSKV45tr1APrH9D03mwxOLFvAdhIOJn/xn/kzoRL4HgPUbNSwSB2/PyhwpW6cLD+Dr6cwJidE+H6NJjIleuFf/mUx3AKexkTfUJoBDIGjsoLnXzvESwVbQOF96xkw+oJlx6WHg+gU8V4TA+t8V+7BRDpuzJy0bqv4k8nTrW5zuXYGe471zanhC1uLMh6gL30o4xLP1MemsZPtvr5zlmQw2aIeVpA9Jf99DO4A1NmwaO/jKJLteJvbYiV+UyYS4JIOO5wDVBDLoD6p+0EUDvn2B9j8e9JhkH4h1+1NI35c6X4Kd99MIwwhbf2jV7clvE7xSs4W85C/ebHNXt5E5cy+rsuFBBNBpBPtRDXtTdgArM7GsQa01Vu/CoEESwIWYNivUE9cr31VfXulTEKwl+wyMwSSYCTLve9SYLnqqSQvjBzXcfYYrP6tmDDGRaQ5ZR7hlTTM/rk4sBt5MTjM5MuxgS1EFlKnSmhp88zou8qXRv60fAqyK28K0bA1ASkK6ubSn8MQwSN75SnI0/G8etB0kqLZHne3tqGVsCBeJu/WG/Zea+iBlEGOTYDXSyFWcAfCo3La1NPObIQ+WuLAlnKGZk4WgmzujB2O0yiHWm4Jv1jty4mzYo7kDGDchuDVPfbplJrEl8CC7Ts+8qR2gIzk9MdG8VnLc8Qkc/S/VaeebEyOZWA1uPzwr4H5QumjYW3fWn6oExueCW9lSA5BgBfnobPVNq03h/izfB1nZsy1kwuLASUkhqrihZYPvG4rolRQe7W3ZAdymA/JuRWsUA6ZjfPixJwA5+CYxSYA3A7C06LvEMdDO8TTuhtKdh8p314TUxULfYyhI88TEz9IcM6cHTxBpi0PzkuzTrfVEvpw5OcqfuUsFDxwskopkkLpsk/x2ErgPF42k74kv3am2uewA9h+Q5KzjpM6MHFfY+M+87ZxPb9wK13jjl4kTM3MxfwAADrhJREFU7YnZdSDmdeFY4wowGEoZQv6VLcE6GVzsKydnFhLrqU+EfV9Axl1gP19jvQUhTDFjb6TtICUfmJJALf0hJ+jiq7ESQcPcaBVMGqBjHHN/82jG6aGRL4HyZCEOyv01xp+8fHX2Fw/c1YSY1DdoBzBTAmw8mDA0GQOABLMFnI15I7GJVd5o55Er+8gYgNvBMmCSd+C40aXVSuX0/f4q+bg1/PR6AJhdLvYTCXIEVXwlM2tZysx5YpUfng7xdDwGCz38MGWtjRh43p8Yn4sstxs87Eo53LH3AKOybtdlZaIGCkBN0ADP4FYm6HSkHHV/FvLlQpk6TkQRGthP8wHAeVw3+rltzPT7toERbPrKISYyktSJmNSnn/m0KXKiJ/Swc9U12lI0Jrxhg76x7SdFY3RVHIe5n3i5MM95cvFwh6AjmOrXncovO6xq9b3DynpzZczGDp1s2KP5EGBGmOrcwNTCx7zxYeeS5D+BfYu3txe2ipd4ff0UJ76K+WVMngnnVuKtz57klnPVji3mcn4jlwv7G3tc719GzTZkkg5CG7cnn87W+huUcnT1KenT00tS+hIQyK2CuH7xy7yJra5A5QMJ+fnkJ9Nz+IbpP4pxK8ixA6ir27Zb4cvLpxwryZvihhLdgeXDegfwMLHOINVgXrEHNBMe6+CafQFj5kn4Qt/oy2Dts7oSlF67r6kzs7pypTiF2DpwiSiIK6j+67asvjLjo8BYjctvg5UZInWgjMPSEFz8msuImXkwOfp0TzVf5VL20fclSEDl5d3IQR+XxOMEBfDpAwYR4JGJbci7wS90JHJTdgCnFANSxYFucCKzOe9wKXalkuY0oGvNbY8eV2Cjn7eqt15pw2H18nTGx3iTUyI5ad7eA3R5Jm29EobmBhnDrUKZNjNbj/4rJ/QUQKQTbi2tsZVEC3Wrz3jwE/1P0J3glLc5By2YivVhrVwQc2J4IGYN6PJ8eCtXb0t7gEdQ6jXNMhEEcgS8kjhAyZ4nCG8pg1qbqFm6EkxQPalOHVogJUYChVOBqRXryiwqfYGp+ANAbYzhgLSTr66UbfyZj/0BZmvuy8asu43WcJq1uuq4UnLyk1sX4/jPwqr3+Goe0r10D7AaDNxqIfoFbs26AaVFLuTcXs64iZq8cvtFBejgRzqjh42DESx9EYaqdLVzsPoTUGsskJexE0cni7eye2XxGCaO9NLCu8db+4yrenS7AKTIv/KVzc1l5L5h5XMm+Yx1y/9W+zHAWyuSHV1X32hbZ0DljOa2rdQHYw3KnnLrFVyMNoySy+sA4VeeEwAHgJRhACbyaCVPHYGvWm72uqxW65C5miVXuTxckY5X7ayZDCZdD3KKKi7pFLR0zadkatqDORh39R5gPQ2l0TZ259VKYk1x39uWyNKcU8NwNnIAHH1sS+p5m825V5JYDkQJFrSVZ49cbecWQwz9yF9o5LQwCI2eNhsWALPN4He1Nw7OURq62etjK73eSR23FPooGVIbwmxAZgzVQ/v9UgDfyHF606djkKoSSwffck8zCSg2gAOqiRgeLnd/3aYOII9wHKVsL7RJsgaB1eK7hbGAMOqvQNI2+6SqTcnpJHN/Ud8HkTmVlAFlo/zZNOfhy5i2W2NsnHZWO3ODWCTKK67Wg/Y57AG+0zEViSVBHBIavnpt8nJ92znyJuQ/jVUkf93rNOX249gmT1klqCYyQNaHveIbUZLDMBi9g6VVDK76wIwWXHJGJduPLqk7lKmrf6+JE0LqxxVrVjuNXDwsGAT5f+DEBETjxLEQPpBtyx7gjXTK98UNwybRK0Eg4RaUlURb8KTsh8E2OnYlhM1RUGdhUIwZ7RLqmxDMZwmyrQLKjQHd2MKzaGPtyrO+p2GjnvRIXtGdLE8t5q1W5aC9e7fxwxxS5POl5CQLxzbVXXkf4MZ7FGe8O/0+1MHldsnMGj9+XsLD+jhPDo3dgNA34Uy2K9nvTXI1UQnF0L8164kJzJMFeaWubImOwDYGDjwhEOxLlC5Ebhlydap/KzcisBoIsTI5NKOVT+oxFvM1zkpsJa0o7v4eA4xyJjIGc2dkt4KRkktM2MmneFimPQwVB9mV6Kvnv2ynuSnDF2PEn4MoIUbEQAqXK9tM8mHDyCYRe40tup6BjSGzkcvELaw/pktWWKOWbS/V1iH2MiDtJe30T2Qm3xbCXdGjkyLdCt8BWCUCCrBkdyFCkRFSAvZ29uWghH6uNJoPS/+NzJS2clysXVw5OIfrw4koq+xBS11jenyztq8absix38oEWPwkDkoBjHyNo4002toHk+OXGO0WmQJNNzSa2ire0gOAiU4yqTTq7IwLcpeOXmEZeBBdVofXlVwBt3Qrs6e99SD1R3tJ2njSKti0uqBXCvThud3tQ7YgpS/GtMZzLJIWElrImRU7EC9WjDX1Ox8NOOlpqe0NPkY35QHApEPhowF2NHR8Y1Kzvqa1toaaq1Oy31gFWNDEF1f7Es2lCMZKPmQUkXKZkMeDGDzR3QPZbMFjo4tpAhItnvid7el4jASZcVAApTtt+KQEnMoPw1FSBrjs+/mhSMPUw5Y20ehtr90QWW8t1R5g9ji/CZikZA5SWhiYhnwqSiN5aaaeYvyRRiZgf9X1ITA8qcGw8DfxfXcABUcTyMEx9J4wauDIlNFYJgIAUawrfLTplt9qBw9dXjb4KONpSDtrlLKYiWRHWWvmN4W5OCHu48zccIVa1x45rRxa75cdwAVIJWrgxdRBDOcNMOlTFrHgAAE5aSutIv1I6phxd4OCSbMSUG+Bz0CjO019xYFXVmszJvK1YOQ0UqmmvoSHVKm9uJ9sWDTzPOcvFgpXvQLVnORLjn9Q6cm9pRb1vxFrlZrJ2rO1A1jmQiRPYRhwQMV2Y6Br4O4QGciiRKq2s1WXGqggal289Tp41hL2Q9hdu5pyOADv6hriAqF6hqy+PqTir944csL2o9CQVD3y8o5BIZmjzk7eOdWqa+PdoKdWjM2VFDe9an4McHqq4OsASNsRlT0dSyVFuiQ0BPAXvZLDQajT6qe4LvB7yT5tVNaJpJ/TzDM9RwHkTHT6S32UVelkrnFF2mW55fmhnR9mVSn2rY18KWU2NmTG1e1xV0ay7SKhbYtqU3YAO6hBqx4gx70xCZIN11WNFiwWM1DboG8ZOskabpKJHsDJT1BUhoxPxfMFOQ8a7wKPa74llp78ovu0Sg64+PUW1vfo6bMIW+Spi0LWJeCaiVFXUaa2PoyFOuPLHgpD92ZQ8NeyA3gV2dKBZLtTj5AVSa6hSk9wcpF1dasKrxyiNFdfMRVDMLsv7QOZAxu+UegFQW8pS12Vu23ZLAq9oW/sSDjlN8kJnfJSTTlNJ9S2ZJzU8IKPQpdOb7desxpQhY/9tnwIsLaRD5+GjeSHjpHU1lnJYqvrQKAEIQHlIUZdSbO2aHPFby+pqw53S76il3/1JbJHUV6jrp4Ns7nxIxPQW/q3w82L79LBniJ3pfJXfdsS/vudk7G1SR9o5X8vwssL8hXs0adGZVs+BHhRNGZSRlrY1VBgS5nEUHjqz5NHHp/SDNAVVrOlInl1PZIWiEEKXT3RXebgZCajM/ElP73i05qIaA05HPzmwyBrwaq9uwG6E161uUktfJBKoQtt4vavWJVzSWzf0uiVfL1+CPDWsbE9G5pIayY2yAGVw0qeA/485SHfo9EE0A0KHQBIDhz1BBKwGL49qp5irwKDlnHKf+WiEyR2oJbfajG32O/6OKPgyHhZsc5ZccZ0chBqsRDSnPT0rg0SY5u7JxcykAP12JGa2+xLltfby4cApyq+KODCrUvwSjAlebEPu9qEZJxxM3CTYZCkljp5aXpkmGloW9/+vKPiLakyKG25ZExOBbnvERNWFieYRAmFT2Mk2W2RQDW2oKi4gkqzCgEEH0kUqIesWyt9fabv0g680yrYmRna3CFciZTX7eUbAOOK4AaoJ/gWBNMZYHSX6ObgWS3+hxxpAwDyukZV6OnTlW3iUgFAvNJ4cK1YW1+2iyovNcoQP+TgBHQYwAEpcZdYqQgv87ODTQJKbbfDaFPw/UG1Yjnu5GJpLbFArB7QNwDGGUn5H3usM05LHqQ/g6JFs/iC+vLifzFzivwnA6f6r2wYYepwEVvSH0OXU9QYoADor/wWf1wf8YZM/wKR/Z5btr30/phQWcZaV1wBLd/Yg4ynT+uSKdnq2h8Sa2XWK30TYFUzQE/SfhHO4BUgxdletZGK56pA344ryxrC3GsnKso6cG1g5DqpybP3IZVDVIylPSSPrWKfpzqoZkEvWIW8UmeXCxGZs7oz6G4K2wH+kqFvGjVO/OmG/rbsADYRH2bWpahVkf62VPL1WjalW6tjtAke7mf2x6zLYxhU+iwunQQUn6nqRaL/ncUVt6gChB6XfjbkVNzseukhULdXhFoBV9312pVhoMK1So5hyyh27ACeJ49XLeaJU0JXeq/S6T090m3c+p4oZn6NneenmPMLmg8SyXjEajNbR5E6B/VS/xAzbf9/h/23FI/pGAs/bYjBx515mmKmX/u7MaQ548gbNHMaMT/75irZfno6chpayRyWSaAxZ15PS+xaYLcI7AAm+qKBj5hZeNLCfKehzjw9FnLzIXB6vb0iQ+hbQpDF9reJfRslB3JL+nRlSbozFnVWXoowvYltH627UrrBneTi2QpTX3EybUjZYTtZ28Wp6x7g4vdri8N8jRlK5517XykbejsZiSq/hm853prua5Jtkyrydvx3SVAG4Z3I5Xvhgdh9jCF7XK95DrucoWWQt/4X9qaxBziTiPwXOSa50f1mc6yfraLgmrwAX/Jfo53j2ki8WUu2Jds/gvTFZBIjpmpXPNuP/Mv/iFabi//wcjM4xyTxWZ/JJOZGNpo7gP/4/ByfvzzHly9/xNevX+L4x9d4hv7xjy/xz38+JmXqSfc6X//xFX9f4uvnoi/UX/74HP8f6euXL/HlK7lDYpP9z58ZG9RlA9hR7wAegt/1j0HgN8A/Bsd3vfwG+F1ofozg/wAAAP//QlPLVQAAAAZJREFUAwCVCfgdjE5GGwAAAABJRU5ErkJggg==",
};

/* Opening chests, from any page. Returns `open(tier)`, `showMerged(item, from)`
   for merges, and the reveal to render. */
function useChests(data, bw, persist) {
  const [reveal, setReveal] = useState(null);
  const { byTier, bestTier } = chestsWaiting(data, bw);
  const isNew = (item) => !!item.itemId && !(data.loot || []).some((i) => i.itemId === item.itemId && i.color === item.color);
  const open = (tier) => {
    if (byTier[tier] <= 0) return;
    // Rolled once here (not inside persist's updater) so the reveal shows
    // exactly the item that got saved, not a second independent roll.
    const item = findScene(tier, data) || rollLoot(tier, data);
    persist((prev) => ({
      ...prev,
      ...(item.slot === "scene"
        ? { foundScenes: [...(prev.foundScenes || []), item.scene], homeScene: item.scene }
        : { loot: [...(prev.loot || []), item] }),
      openedChests: { ...prev.openedChests, [tier]: prev.openedChests[tier] + 1 },
    }));
    setReveal({ item, chest: tier, isNew: item.slot === "scene" || isNew(item) });
  };
  // More of the same first, then whatever else is waiting.
  const nextTier = reveal?.chest && (byTier[reveal.chest] > 0 ? reveal.chest : bestTier);
  const left = nextTier ? Object.values(byTier).reduce((a, b) => a + b) : 0;
  return {
    open,
    showMerged: (item, fused) => setReveal({ item, fused, isNew: isNew(item) }),
    reveal: reveal && <LootReveal key={reveal.item.id} {...reveal} left={left} onNext={() => open(nextTier)} onClose={() => setReveal(null)} />,
  };
}

/* Small transient card at the bottom of the screen whenever Training XP
   increases — shows the XP gained and animates the training bar filling
   from its old position to its new one. Auto-dismisses; no interaction
   needed. Skipped in favor of LevelUpReveal when the gain also crosses a
   level threshold, so the two never stack. */
function XPToast({ toast, onDone }) {
  const [animPct, setAnimPct] = useState(toast.prevPct);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    playTone(660, 0.07, 0.045);
    const chime = setTimeout(() => playTone(880, 0.09, 0.045), 90);

    const DURATION = 650;
    const start = performance.now();
    let raf;
    const step = (now) => {
      const p = Math.min(1, (now - start) / DURATION);
      const eased = 1 - Math.pow(1 - p, 2);
      setAnimPct(toast.prevPct + (toast.nextPct - toast.prevPct) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);

    const closeTimer = setTimeout(() => setClosing(true), 2400);
    const doneTimer = setTimeout(onDone, 2800);

    return () => {
      clearTimeout(chime);
      clearTimeout(closeTimer);
      clearTimeout(doneTimer);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast.id]);

  return (
    <div
      style={{
        position: "fixed",
        left: "50%",
        bottom: "calc(20px + env(safe-area-inset-bottom, 0px))",
        transform: "translateX(-50%)",
        zIndex: 150,
        width: "min(340px, calc(100vw - 32px))",
        pointerEvents: "none",
      }}
    >
      <div
        className={closing ? "cq-toast-out" : "cq-toast-in"}
        style={{
          background: C.panel,
          border: `2px solid ${C.magenta}`,
          boxShadow: `0 0 0 2px ${C.bgDeep}, 0 8px 24px rgba(0,0,0,0.5)`,
          padding: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            marginBottom: 8,
          }}
        >
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 9, color: C.magenta }}>
            TRAINING XP
          </span>
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 11, color: C.green }}>
            +{toast.delta}
          </span>
        </div>
        <XPBar pct={animPct} color={C.magenta} segments={16} />
      </div>
    </div>
  );
}

/* Full-screen level-up reveal — a sunburst behind the number,
   fired when Training Level actually increases (not just XP gained).
   Shows the new level and the Gold Chest(s) it unlocks — Training Level
   is already the earn-rate for the standard chest tier (see CHEST_TIERS),
   so this is a real reward already granted, not something invented for
   the popup. */
function LevelUpReveal({ info, onClose }) {
  useEffect(() => {
    if (!info) return;
    playJingle(LEVEL_UP_JINGLE);
  }, [info]);

  if (!info) return null;
  const color = C.magenta;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 210,
        background: "rgba(12,10,28,0.92)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        cursor: "pointer",
      }}
    >
      <div
        style={{
          position: "relative",
          width: 240,
          height: 240,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          className="cq-rays"
          style={{
            position: "absolute",
            inset: -80,
            borderRadius: "50%",
            background: `repeating-conic-gradient(${color}55 0deg 6deg, transparent 6deg 24deg)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: -25,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${color}66 0%, transparent 70%)`,
          }}
        />
        <div
          className="cq-pop"
          style={{
            position: "relative",
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 64,
            color: C.bone,
            textShadow: `4px 4px 0 ${color}`,
          }}
        >
          {info.level}
        </div>
      </div>

      <div style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 12, color, marginTop: 18, letterSpacing: 1 }}>
        LEVEL UP
      </div>
      <div style={{ fontFamily: "'VT323', monospace", fontSize: 20, color: C.bone, marginTop: 6 }}>
        TRAINING LVL {info.level}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 22 }}>
        <img
          src={CHEST_TIERS.standard.image}
          alt=""
          style={{ width: 40, height: 40, objectFit: "contain", imageRendering: "pixelated" }}
        />
        <div style={{ fontFamily: "'VT323', monospace", fontSize: 18, color: C.gold }}>
          +{info.chestsUnlocked} GOLD CHEST{info.chestsUnlocked > 1 ? "S" : ""}
        </div>
      </div>

      <div style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.boneDim, marginTop: 26 }}>
        Tap anywhere to continue
      </div>
    </div>
  );
}

/* ----------------------------- MY CLIMBER --------------------------- */
const pixelFont = (fontSize, color) => ({ fontFamily: "'Press Start 2P', monospace", fontSize, color });
const textFont = (fontSize, color) => ({ fontFamily: "'VT323', monospace", fontSize, color });

const GEAR_SLOTS = [
  { key: "shoes", label: "CLIMBING SHOES", short: "SHOES" },
  { key: "chalk", label: "CHALK BAG", short: "CHALK" },
  { key: "harness", label: "HARNESS", short: "HARNESS" },
  { key: "trainingTool", label: "TRAINING TOOL", short: "TOOL" },
];
const RARITY_ORDER = ["common", "rare", "epic", "legendary"];
const NOTHING = "none"; // an equippedItems entry for a slot left empty on purpose
/* What's worn in a slot: the user's pick, or the rarest they own. */
const wornItem = (data, slot) => {
  if (!GEAR_SLOTS.some((s) => s.key === slot)) return null;
  const pick = data.equippedItems?.[slot];
  if (pick === NOTHING) return null;
  const items = (data.loot || []).filter((i) => i.slot === slot && i.image);
  const rank = (i) => RARITY_ORDER.indexOf(i.rarity);
  return items.find((i) => i.id === pick) || items.sort((a, b) => rank(b) - rank(a))[0] || null;
};

/* A row of things to tap, one of them picked. */
const Chip = ({ picked, onClick, children }) => (
  <button
    onClick={onClick}
    aria-pressed={picked}
    style={{
      ...pixelFont(8, picked ? C.bgDeep : C.bone),
      padding: "9px 8px",
      background: picked ? C.cyan : C.panelHi,
      border: "none",
      cursor: "pointer",
      textTransform: "uppercase",
    }}
  >
    {children}
  </button>
);
const Swatches = ({ colors, picked, onPick, label }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
    {colors.map((color, i) => (
      <button
        key={color}
        aria-label={`${label} ${i + 1}`}
        aria-pressed={color === picked}
        onClick={() => onPick(color)}
        style={{
          width: 32,
          height: 32,
          padding: 0,
          background: color,
          border: `3px solid ${color === picked ? C.bone : C.bgDeep}`,
          boxShadow: color === picked ? `0 0 0 2px ${C.cyan}` : "none",
          cursor: "pointer",
        }}
      />
    ))}
  </div>
);

/* Little heads to pick a hairstyle from, drawn one at a time and kept. */
const HEAD_W = 40;
const HEAD_H = 44;
const headPictures = new Map();
function HeadPicture({ look }) {
  const canvasRef = useRef(null);
  const key = JSON.stringify([look.skin, look.hair, look.hairColor, look.coverColor, look.beard]);
  useEffect(() => {
    const show = (image) => canvasRef.current?.getContext("2d").putImageData(image, 0, 0);
    if (headPictures.has(key)) {
      show(headPictures.get(key));
      return;
    }
    const timer = setTimeout(() => {
      const image = new ImageData(HEAD_W, HEAD_H);
      const { pixels, spot } = drawFigure(climberHead(look), {
        ...{ w: HEAD_W, h: HEAD_H, scale: 68, origin: [HEAD_W / 2, 24], light: [-0.5, 0.75, 0.62], turn: -0.2, nod: 0 },
      });
      const put = (x, y, c) => image.data.set([...c.map((v) => v * 255), 255], (y * HEAD_W + x) * 4);
      pixels.forEach((c, o) => c && put(o % HEAD_W, Math.floor(o / HEAD_W), c));
      for (const s of [-1, 1]) {
        const eye = spot([s * 0.1, 0, 0.19]);
        if (eye) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]]) put(eye[0] + dx, eye[1] + dy, hexColor(EYE));
      }
      if (headPictures.size > 60) headPictures.clear();
      headPictures.set(key, image);
      show(image);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return <canvas ref={canvasRef} width={HEAD_W} height={HEAD_H} style={{ width: "100%", display: "block", imageRendering: "pixelated" }} />;
}

/* A see-through button over something in a scene, given its corners in the scene's pixels. */
const SceneSpot = ({ grid: [width, height], label, box: [x0, y0, x1, y1], onTap }) => (
  <button
    aria-label={label}
    onClick={onTap}
    style={{
      position: "absolute",
      left: `${(x0 / width) * 100}%`,
      top: `${(y0 / height) * 100}%`,
      width: `${((x1 - x0) / width) * 100}%`,
      height: `${((y1 - y0) / height) * 100}%`,
      background: "transparent",
      border: "none",
      padding: 0,
      cursor: "pointer",
      WebkitTapHighlightColor: "transparent",
    }}
  />
);

const HAIR_NAMES = { short: "Short", curly: "Curly", long: "Long", bun: "Bun", buzz: "Buzz", bald: "Bald", beanie: "Beanie", hijab: "Hijab" };
const TOP_NAMES = { tee: "T-shirt", tank: "Tank", long: "Long sleeve", hoodie: "Hoodie" };
const BEARD_NAMES = { none: "None", stache: "Mustache", beard: "Beard" };
const BOTTOM_NAMES = { pants: "Pants", shorts: "Shorts" };
const WARDROBE_TABS = ["skin", "hair", "beard", "top", "bottom"];

/* Changes how the climber looks. `change` gets the parts that change. */
function Wardrobe({ look, change }) {
  const [tab, setTab] = useState("hair");
  const chips = (key, names) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
      {LOOK_CHOICES[key].map((v) => (
        <Chip key={v} picked={look[key] === v} onClick={() => change({ [key]: v })}>
          {names[v]}
        </Chip>
      ))}
    </div>
  );
  const swatches = (key, label) => (
    <Swatches colors={LOOK_CHOICES[key]} picked={look[key]} label={label} onPick={(color) => change({ [key]: color })} />
  );
  const covered = look.hair === "beanie" || look.hair === "hijab";
  const surprise = () => change(Object.fromEntries(Object.entries(LOOK_CHOICES).map(([key, choices]) => [key, pickLine(choices)])));
  return (
    <div>
      <div style={{ display: "flex", gap: 4, marginBottom: 12 }}>
        {WARDROBE_TABS.map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            style={{
              ...pixelFont(8, tab === key ? C.cyan : C.boneDim),
              flex: 1,
              padding: "8px 0",
              background: "transparent",
              border: "none",
              borderBottom: `3px solid ${tab === key ? C.cyan : C.panelHi}`,
              cursor: "pointer",
              textTransform: "uppercase",
            }}
          >
            {key === "bottom" ? "legs" : key}
          </button>
        ))}
      </div>
      <div style={{ minHeight: 82 }}>
        {tab === "skin" && swatches("skin", "Skin")}
        {tab === "hair" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 4, marginBottom: 10 }}>
              {LOOK_CHOICES.hair.map((hair) => (
                <button
                  key={hair}
                  aria-label={HAIR_NAMES[hair]}
                  aria-pressed={look.hair === hair}
                  onClick={() => change({ hair })}
                  style={{
                    padding: 0,
                    minWidth: 0,
                    background: C.bgDeep,
                    border: `2px solid ${look.hair === hair ? C.cyan : C.panelHi}`,
                    cursor: "pointer",
                  }}
                >
                  <HeadPicture look={{ ...look, hair }} />
                </button>
              ))}
            </div>
            {look.hair !== "bald" && (covered ? swatches("coverColor", HAIR_NAMES[look.hair]) : swatches("hairColor", "Hair"))}
          </>
        )}
        {tab === "beard" && (
          <>
            {chips("beard", BEARD_NAMES)}
            {look.beard !== "none" && swatches("hairColor", "Beard")}
          </>
        )}
        {tab === "top" && (
          <>
            {chips("top", TOP_NAMES)}
            {swatches("topColor", "Top")}
          </>
        )}
        {tab === "bottom" && (
          <>
            {chips("bottom", BOTTOM_NAMES)}
            {swatches("bottomColor", "Legs")}
          </>
        )}
      </div>
      <div style={{ marginTop: 12 }}>
        <Btn onClick={surprise} color={C.magenta} small>
          Surprise me
        </Btn>
      </div>
    </div>
  );
}

/* Everything owned for one slot, to put on or take off. */
function SlotPicker({ data, slot, onPick }) {
  const items = (data.loot || [])
    .filter((i) => i.slot === slot.key)
    .sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity));
  const worn = wornItem(data, slot.key);
  // One tile per thing, however many copies there are.
  const kinds = items.filter((i, n) => i.id === worn?.id || !items.some((o, m) => (m < n || o.id === worn?.id) && o !== i && (o.itemId || o.id) === (i.itemId || i.id)));
  const tile = (picked, color) => ({
    width: 56,
    height: 56,
    padding: 4,
    background: picked ? C.panelHi : C.bgDeep,
    border: `2px solid ${color}`,
    boxShadow: picked ? `0 0 0 2px ${C.bone}` : "none",
    cursor: "pointer",
  });
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
        <span style={{ ...textFont(20, C.bone), lineHeight: 1 }}>{worn ? worn.name || `${slot.label} TOKEN` : "Nothing"}</span>
        <span style={{ ...pixelFont(8, worn ? RARITY[worn.rarity].color : C.boneDim), whiteSpace: "nowrap" }}>
          {worn ? RARITY[worn.rarity].label : slot.label}
        </span>
      </div>
      {items.length === 0 ? (
        <div style={textFont(17, C.boneDim)}>None yet. Open chests to find some.</div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {kinds.map((item) => (
            <button
              key={item.id}
              aria-label={`${item.name || slot.label}, ${RARITY[item.rarity].label}`}
              aria-pressed={item.id === worn?.id}
              onClick={() => onPick(item)}
              style={tile(item.id === worn?.id, RARITY[item.rarity].color)}
            >
              {item.image ? (
                <img src={item.image} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", imageRendering: "pixelated" }} />
              ) : (
                <span style={pixelFont(14, C.boneDim)}>?</span>
              )}
            </button>
          ))}
          <button aria-label="Nothing" aria-pressed={!worn} onClick={() => onPick(null)} style={{ ...tile(!worn, C.panelHi), ...pixelFont(8, C.boneDim) }}>
            NONE
          </button>
        </div>
      )}
    </div>
  );
}

/* What a scene needs to show the user's climber: who they are, what they
   wear, their cups, the training tool on the wall (if it's given a size) and
   the chests waiting.
   `act(mood)` makes them do something. */
function useClimber(data, { cups, chest, toolSize }) {
  // The scene reads this every frame.
  const stage = useRef({ mood: null, at: 0 });
  const act = (mood) => (stage.current = { mood, at: performance.now() });
  const tapClimber = () => act({ flex: "cheer", cheer: "wave" }[stage.current.mood] || "flex");

  const look = climberLook(data.profile);
  const worn = Object.fromEntries(GEAR_SLOTS.map(({ key }) => [key, wornItem(data, key)]));
  const pictures = useSprites([...Object.values(worn).map((i) => i?.image), chest?.tier.image].filter(Boolean));
  const gear = useMemo(() => {
    const items = [worn.shoes, worn.chalk, worn.harness];
    return {
      ...Object.fromEntries(items.filter(Boolean).map((i) => [i.slot, gearStyle(i, spriteCache.get(i.image)?.sprite)])),
      ids: items.map((i) => i && [i.itemId || i.id, !!spriteCache.get(i.image)?.sprite]).join(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worn.shoes, worn.chalk, worn.harness, pictures]);
  const toolId = worn.trainingTool?.itemId;
  const tool = useMemo(() => toolSize && ITEM_MODELS[toolId] && drawItem(toolId, ...toolSize), [toolId]); // eslint-disable-line react-hooks/exhaustive-deps
  const toolPicture = useMemo(() => tool || (toolSize && fitPicture(worn.trainingTool?.image, toolSize)), [tool, worn.trainingTool, pictures]); // eslint-disable-line react-hooks/exhaustive-deps
  const chestPicture = useMemo(() => fitPicture(chest?.tier.image, [40, 36]), [chest?.tier, pictures]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = {
    name: data.profile.name || "CLIMBER",
    look,
    gear,
    cups: cups.map((rarity) => hexColor(RARITY[rarity].color)),
    tool: toolPicture,
    chest: chest && chestPicture && { picture: chestPicture, count: chest.count, color: hexColor(chest.tier.color) },
    get mood() {
      return stage.current.mood;
    },
    get since() {
      return (performance.now() - stage.current.at) / 1000;
    },
  };
  return { look, worn, show, act, tapClimber };
}

/* The climber in their den, with their name, title, gear and wardrobe. */
function ClimberPage({ data, persist, cups, title, onTitle, chest, onChest, children }) {
  const { name } = data.profile;
  const [open, setOpen] = useState(null); // "name", "look", a gear slot, or nothing
  const [draftName, setDraftName] = useState(name || "CLIMBER");
  const toggle = (what) => setOpen(open === what ? null : what);

  const { look, worn, show, act, tapClimber } = useClimber(data, { cups, chest, toolSize: [74, 52] });

  useEffect(() => {
    document.fonts?.load(`8px ${SIGN_FONT}`).catch(() => {});
    const timer = setTimeout(() => act("wave"), 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveName = () => {
    const v = draftName.trim() || "CLIMBER";
    setDraftName(v);
    setOpen(null);
    persist((prev) => ({ ...prev, profile: { ...prev.profile, name: v }, ...adminPerks(prev, v) }));
  };
  const wear = (slot, item) => {
    persist((prev) => ({ ...prev, equippedItems: { ...(prev.equippedItems || {}), [slot]: item ? item.id : NOTHING } }));
    act(item ? (slot === "trainingTool" ? "flex" : "cheer") : "admire");
  };
  const changeLook = (parts) => persist((prev) => ({ ...prev, profile: { ...prev.profile, look: { ...climberLook(prev.profile), ...parts } } }));

  const [standX, standY] = denPixel(DEN.climber);
  const [chestX, chestY] = denPixel(DEN.chest);
  const { board } = DEN_VIEW;
  const toolBox = [...denPixel([DEN.toolX - board.w / 2, board.y + board.len, 0]), ...denPixel([DEN.toolX + board.w / 2, board.y, 0])];
  const shelfBox = [...denPixel([DEN.shelf.x0, DEN.shelf.y + 0.2, 0]), ...denPixel([DEN.shelf.x1, DEN.shelf.y - 0.1, 0])];
  const slot = GEAR_SLOTS.find((s) => s.key === open);
  const spot = { grid: DEN_DEF.grid };

  return (
    <Page
      def={DEN_DEF}
      show={show}
      spots={
        <>
          <SceneSpot {...spot} label="Training tool" box={toolBox} onTap={() => toggle("trainingTool")} />
          <SceneSpot {...spot} label={`Titles: ${cups.length} cups`} box={shelfBox} onTap={onTitle} />
          <SceneSpot {...spot} label="Your climber" box={[standX - 38, standY - 150, standX + 40, standY + 4]} onTap={tapClimber} />
          {chest && <SceneSpot {...spot} label={`${chest.count} chests to open`} box={[chestX - 24, chestY - 48, chestX + 26, chestY + 4]} onTap={onChest} />}
        </>
      }
    >
      <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.cyan}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <button
            onClick={() => toggle("name")}
            aria-label="Change name"
            style={{ ...pixelFont(12, C.bone), background: "transparent", border: "none", padding: 0, cursor: "pointer", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis" }}
          >
            {name || "CLIMBER"}
          </button>
          <button
            onClick={onTitle}
            aria-label={title ? `Title: ${title.name}` : "Pick a title"}
            style={{
              ...pixelFont(8, title ? C.bgDeep : C.boneDim),
              background: title ? RARITY[title.rarity].color : "transparent",
              border: title ? "none" : `2px dashed ${C.panelHi}`,
              padding: "7px 8px",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {title ? title.name : "PICK A TITLE"}
          </button>
        </div>

        {open === "name" && (
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <input
              style={inputStyle}
              aria-label="Name"
              value={draftName}
              maxLength={16}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && saveName()}
            />
            <Btn onClick={saveName} color={C.cyan} small>
              SET
            </Btn>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
          {GEAR_SLOTS.map((s) => {
            const item = worn[s.key];
            return (
              <button
                key={s.key}
                aria-label={`${s.label}: ${item?.name || "nothing"}`}
                aria-expanded={open === s.key}
                onClick={() => toggle(s.key)}
                style={{ minWidth: 0, padding: 0, background: "transparent", border: "none", cursor: "pointer" }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    aspectRatio: "1",
                    padding: 5,
                    background: open === s.key ? C.panelHi : C.bgDeep,
                    border: `2px ${item ? "solid" : "dashed"} ${item ? RARITY[item.rarity].color : C.panelHi}`,
                  }}
                >
                  {item ? (
                    <img src={item.image} alt="" style={{ width: "100%", height: "100%", minHeight: 0, objectFit: "contain", imageRendering: "pixelated" }} />
                  ) : (
                    <span style={pixelFont(12, C.boneDim)}>+</span>
                  )}
                </span>
                <span style={{ ...pixelFont(7, open === s.key ? C.cyan : C.boneDim), display: "block", marginTop: 6 }}>{s.short}</span>
              </button>
            );
          })}
          <button
            aria-label="Change look"
            aria-expanded={open === "look"}
            onClick={() => toggle("look")}
            style={{ minWidth: 0, padding: 0, background: "transparent", border: "none", cursor: "pointer" }}
          >
            <span
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                aspectRatio: "1",
                padding: 5,
                background: open === "look" ? C.panelHi : C.bgDeep,
                border: `2px solid ${C.cyan}`,
              }}
            >
              <span style={{ width: "88%" }}>
                <HeadPicture look={look} />
              </span>
            </span>
            <span style={{ ...pixelFont(7, open === "look" ? C.cyan : C.boneDim), display: "block", marginTop: 6 }}>LOOK</span>
          </button>
        </div>

        {(slot || open === "look") && (
          <div style={{ marginTop: 12, padding: 12, background: C.bgDeep, border: `2px solid ${C.panelHi}` }}>
            {slot ? <SlotPicker data={data} slot={slot} onPick={(item) => wear(slot.key, item)} /> : <Wardrobe look={look} change={changeLook} />}
          </div>
        )}
      </Panel>
      {children}
    </Page>
  );
}
const NO_HOLDS = [];
const NO_CUPS = [];

/* ----------------------------- MAIN MENU ---------------------------- */
/* The first screen: the climber somewhere nice, and the way to every page. */

/* Small pictures for the buttons. "w" is light, "a" the button's own color,
   "d" a dark detail. */
const MENU_ICONS = {
  movement: ["............", "..www.......", "..waw.......", "..waaw......", "..waaaw.....", ".waaaaaww...", ".waaaaaaaww.", ".waaaaaaaaaw", ".wwwwwwwwwww", ".www.....www", "............", "............"],
  reading: ["............", "............", "...wwwwww...", "..w......w..", ".w..aaaa..w.", "w..aawwaa..w", "w..aawwaa..w", ".w..aaaa..w.", "..w......w..", "...wwwwww...", "............", "............"],
  power: [".......aaa..", "......aaa...", ".....aaa....", "....aaa.....", "...aaaaaaa..", "..wwwwaaa...", ".....aaa....", "....aaa.....", "...aaa......", "..aaa.......", "..aa........", "..a........."],
  engine: ["............", "..ww....ww..", ".waaw..waaw.", "waaaawwaaaaw", "waaaaaaaaaaw", "waaaaaaaaaaw", ".waaaaaaaaw.", "..waaaaaaw..", "...waaaaw...", "....waaw....", ".....ww.....", "............"],
  body: ["............", "............", "..ww....ww..", ".waw....waw.", ".waw....waw.", ".wawwwwwwaw.", ".wawwwwwwaw.", ".waw....waw.", ".waw....waw.", "..ww....ww..", "............", "............"],
  boss: ["............", "..wwwwwwww..", ".wwwwwwwwww.", ".waawwwwaaw.", ".waaawwaaaw.", ".waawwwwaaw.", ".wwwwaawwww.", "..wwwwwwww..", "...ww..ww...", "...wwwwww...", "...w.ww.w...", "............"],
  send: ["............", "..w.........", "..waaaaaaa..", "..waaaaaaaa.", "..waaaaaaa..", "..waaaaaa...", "..w.........", "..w.........", "..w.........", "..w.........", ".www........", "............"],
  wall: ["............", ".wwwwwwwwww.", ".w..a.....w.", ".w.aa..aa.w.", ".w.....aa.w.", ".w..a.....w.", ".w.aaa..a.w.", ".w..a...a.w.", ".w.....aa.w.", ".wwwwwwwwww.", "..w......w..", "..w......w.."],
  shop: ["............", ".aaaaaaaaaa.", ".awaawaawaa.", ".awaawaawaa.", "..w......w..", "..w.aa...w..", "..w.aa.wwww.", "..w....waaw.", "..w....waaw.", "..w....wwww.", ".wwwwwwwwww.", "............"],
  timer: ["....wwww....", ".....ww.....", "...wwwwww...", "..w......w..", ".w...a....w.", ".w...a....w.", ".w...a....w.", ".w...aaa..w.", ".w........w.", "..w......w..", "...wwwwww...", "............"],
  stats: ["............", ".wwwwwwwwww.", "..wwwwwwww..", ".w.wwwwww.w.", ".w.waaaaw.w.", "..wwaaaaww..", "...waaaaw...", "....wwww....", ".....ww.....", ".....ww.....", "...wwwwww...", "............"],
  charts: ["............", ".w..........", ".w.......aa.", ".w.......aa.", ".w....aa.aa.", ".w....aa.aa.", ".w.aa.aa.aa.", ".w.aa.aa.aa.", ".w.aa.aa.aa.", ".w..........", ".wwwwwwwwww.", "............"],
  log: ["............", "..wwwwwwww..", "..waaaaaaw..", "..wwwwwwww..", "..w......w..", "..w.wwww.w..", "..w......w..", "..w.www..w..", "..w......w..", "..w.wwww.w..", "..wwwwwwww..", "............"],
};
const MenuIcon = ({ name, color, size = 30 }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" style={{ display: "block" }}>
    {MENU_ICONS[name].flatMap((row, y) =>
      [...row].map((ch, x) => ch !== "." && <rect key={`${x},${y}`} x={x} y={y} width="1.02" height="1.02" fill={ch === "a" ? color : C.bone} />)
    )}
  </svg>
);

const HOME_ORDER = Object.keys(HOME_SCENES);
const MENU_GLASS = "rgba(12,10,28,0.8)"; // the scene stays faintly visible behind
const menuPanel = { background: MENU_GLASS, border: `2px solid ${C.panelHi}`, boxSizing: "border-box" };

/* A number on a button's corner: something is waiting there. */
const Badge = ({ children, color = C.green }) => (
  <span style={{ ...pixelFont(8, C.bgDeep), position: "absolute", top: -6, right: -4, padding: "4px 4px 3px 5px", background: color }}>{children}</span>
);
const MenuButton = ({ name, label, color, badge, onClick }) => (
  <button
    className="cq-btn"
    onClick={onClick}
    style={{
      ...menuPanel,
      position: "relative",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 7,
      padding: "9px 2px",
      borderBottom: `4px solid ${color}`,
      cursor: "pointer",
    }}
  >
    <MenuIcon name={name} color={color} />
    <span style={pixelFont(9, C.bone)}>{label}</span>
    {!!badge && <Badge>{badge}</Badge>}
  </button>
);

function MainMenu({ data, bw, persist, trainingLevel, trainingPct, err, onGo }) {
  const isUnlocked = (key) => (HOME_SCENES[key].rarity ? (data.foundScenes || []).includes(key) : trainingLevel >= HOME_SCENES[key].unlockLevel);
  const unlocked = HOME_ORDER.filter(isUnlocked);
  const key = unlocked.includes(data.homeScene) ? data.homeScene : unlocked[0];
  const scene = HOME_SCENES[key];
  const step = (by) => {
    const next = unlocked[(unlocked.indexOf(key) + by + unlocked.length) % unlocked.length];
    persist((prev) => ({ ...prev, homeScene: next }));
  };

  const chests = chestsWaiting(data, bw);
  const quests = questsThisWeek(data, bw);
  const nextQuest = [...quests.all, quests.boss].find((q) => q && !q.done);
  const placed = new Set((data.wallHolds || []).map((w) => w.lootItemId));
  const holdsWaiting = (data.loot || []).filter((i) => i.slot === "wall" && i.image && !placed.has(i.id)).length;
  const cups = TITLES.filter((t) => t.check(data, bw)).sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity));
  const { show, look, tapClimber } = useClimber(data, { cups: cups.map((t) => t.rarity), chest: chests.best, toolSize: [60, 38] });
  const title = data.profile.equippedTitleId && cups.find((t) => t.id === data.profile.equippedTitleId);

  // The menu shows at once; the scene takes a moment to build.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 50);
    return () => clearTimeout(timer);
  }, []);

  const { width, height } = HOME_VIEW;
  const [feetX, feetY] = HOME_FEET;
  const [chestX, chestY] = homePixel(HOME_CHEST);
  const arrow = (by, label) => (
    <button
      onClick={() => step(by)}
      aria-label={label}
      style={{ ...menuPanel, ...pixelFont(12, C.bone), width: 40, height: 40, padding: 0, cursor: "pointer" }}
    >
      {by < 0 ? "◀" : "▶"}
    </button>
  );
  return (
    <div style={{ position: "fixed", inset: 0, background: C.bgDeep, overflow: "hidden" }}>
      <div style={{ position: "relative", height: "100%", maxWidth: 520, margin: "0 auto", overflow: "hidden" }}>
        {/* Fills the screen, and stands on its bottom edge: the menu covers
            the ground, and what's cut off on short screens is sky. */}
        <div style={{ position: "absolute", left: "50%", bottom: 0, transform: "translateX(-50%)", minWidth: "100%", minHeight: "100%", height: "auto", aspectRatio: `${width} / ${height}` }}>
          {ready && (
            <div className="cq-scene" style={{ position: "absolute", inset: 0 }}>
              <LivingWall key={key} def={scene} renders={NO_HOLDS} show={show} />
              <SceneSpot grid={scene.grid} label="Your climber" box={[feetX - 48, feetY - 190, feetX + 50, feetY + 4]} onTap={tapClimber} />
              {chests.best && (
                <SceneSpot grid={scene.grid} label={`${chests.best.count} chests to open`} box={[chestX - 24, chestY - 48, chestX + 26, chestY + 6]} onTap={() => onGo("profile")} />
              )}
            </div>
          )}
        </div>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(rgba(12,10,28,0.55), rgba(12,10,28,0) 24%, rgba(12,10,28,0) 62%, rgba(12,10,28,0.6))" }} />

        {/* ---- who you are ---- */}
        <div className="cq-from-top" style={{ position: "absolute", top: 0, left: 0, right: 0, padding: `calc(${SAFE_TOP} + 10px) 12px 0` }}>
          <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
            <button
              onClick={() => onGo("profile")}
              style={{ ...menuPanel, flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "5px 10px 5px 6px", cursor: "pointer", textAlign: "left", position: "relative" }}
            >
              <span style={{ width: 38, flexShrink: 0, background: "#4a4480", border: `2px solid ${C.cyan}`, padding: "2px 2px 0" }}>
                <HeadPicture look={look} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ ...pixelFont(10, C.bone), display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{data.profile.name || "CLIMBER"}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 8, margin: "7px 0 0" }}>
                  <span style={pixelFont(8, C.magenta)}>LV {trainingLevel}</span>
                  <span style={{ flex: 1, height: 7, background: C.bgDeep, border: `1px solid ${C.panelHi}` }}>
                    <span style={{ display: "block", height: "100%", width: `${trainingPct * 100}%`, background: C.magenta }} />
                  </span>
                </span>
                {title && <span style={{ ...textFont(15, RARITY[title.rarity].color), display: "block", marginTop: 3, lineHeight: 1 }}>{title.name}</span>}
              </span>
            </button>
            <span style={{ ...menuPanel, ...pixelFont(10, C.gold), display: "flex", alignItems: "center", gap: 6, padding: "0 10px" }}>
              <CoinIcon /> {data.coins ?? 50}
            </span>
            <button onClick={() => onGo("items")} title="Settings" aria-label="Settings" style={{ ...menuPanel, ...pixelFont(14, C.boneDim), width: 40, padding: 0, cursor: "pointer" }}>
              ⚙
            </button>
          </div>
          <h1 className="cq-logo" style={{ ...pixelFont(24, C.bone), textAlign: "center", margin: "22px 0 0", textShadow: `3px 3px 0 ${C.magenta}, 6px 6px 0 ${C.bgDeep}`, pointerEvents: "none" }}>CRIMP QUEST</h1>
        </div>

        {/* ---- where to ---- */}
        <div className="cq-from-below" style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "0 12px max(14px, env(safe-area-inset-bottom))", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", pointerEvents: "none" }}>
            {unlocked.length > 1 && (
              <>
                <span style={{ pointerEvents: "auto" }}>{arrow(-1, "Previous scene")}</span>
                <span style={{ pointerEvents: "auto" }}>{arrow(1, "Next scene")}</span>
              </>
            )}
          </div>
          {err && <div style={{ ...menuPanel, ...textFont(17, C.red), borderColor: C.red, padding: 10 }}>{err}</div>}
          {quests.week && (
            <button onClick={() => onGo("quests")} style={{ ...menuPanel, display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", cursor: "pointer", textAlign: "left" }}>
              <span style={{ ...pixelFont(8, C.green), whiteSpace: "nowrap" }}>
                QUESTS {quests.done.length}/{quests.all.length}
              </span>
              {nextQuest && <MenuIcon name={nextQuest.skill} color={SKILLS[nextQuest.skill].color} size={16} />}
              <span style={{ ...textFont(18, C.bone), flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", lineHeight: 1 }}>
                {nextQuest ? nextQuest.name : "All done this week"}
              </span>
              {nextQuest && nextQuest.goal > 1 && (
                <span style={pixelFont(8, C.gold)}>
                  {nextQuest.count}/{nextQuest.goal}
                </span>
              )}
            </button>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 7 }}>
            <button
              className="cq-btn"
              onClick={() => onGo("gym")}
              style={{ ...pixelFont(13, C.bgDeep), padding: "17px 6px 15px", background: C.magenta, border: "none", borderTop: "4px solid #ff86ae", borderBottom: "4px solid #a81f51", cursor: "pointer" }}
            >
              {data.gymSession ? "KEEP CLIMBING" : "GYM SESSION"}
            </button>
            <button
              className="cq-btn"
              onClick={() => onGo("log")}
              style={{ ...pixelFont(13, C.bone), padding: "17px 18px 15px", background: C.panelHi, border: "none", borderTop: "4px solid #4a4080", borderBottom: `4px solid ${C.bgDeep}`, cursor: "pointer" }}
            >
              LOG
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 7 }}>
            <MenuButton name="wall" label="WALL" color={C.cyan} badge={holdsWaiting} onClick={() => onGo("wall")} />
            <MenuButton name="shop" label="SHOP" color={C.gold} onClick={() => onGo("shop")} />
            <MenuButton name="timer" label="TIMER" color={C.magenta} onClick={() => onGo("timer")} />
            <MenuButton name="stats" label="STATS" color={C.gold} onClick={() => onGo("stats")} />
            <MenuButton name="charts" label="CHART" color={C.green} onClick={() => onGo("charts")} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- QUESTS ------------------------------- */
const QUEST_JINGLE = [659.25, 783.99, 1046.5];

/* A bar with one block per step, for goals small enough to count. */
const StepBar = ({ count, goal, color, height = 10 }) => (
  <span role="img" aria-label={`${count} of ${goal}`} style={{ display: "flex", gap: 2, flex: 1 }}>
    {Array.from({ length: goal }, (_, i) => (
      <span key={i} style={{ flex: 1, height, background: i < count ? color : C.bgDeep, boxShadow: i < count ? "inset 0 -3px 0 rgba(0,0,0,0.35)" : "none" }} />
    ))}
  </span>
);

/* A quest with everything to do it: what, how, and a button to count. */
function QuestCard({ quest: q, onCount, onSwap }) {
  const { color, label } = SKILLS[q.skill];
  const isBoss = q.skill === "boss";
  const add = () => {
    if (q.count + 1 >= q.goal) playJingle(QUEST_JINGLE);
    else playTone(523.25);
    onCount(1);
  };
  const small = (text, onClick) => (
    <button onClick={onClick} style={{ ...pixelFont(8, C.boneDim), padding: "10px 4px", background: "transparent", border: "none", cursor: "pointer" }}>
      {text}
    </button>
  );
  return (
    <div style={{ background: C.panel, borderLeft: `5px solid ${color}`, padding: 12, marginBottom: 10, boxShadow: isBoss ? `0 0 0 2px ${color}` : "none", opacity: q.done ? 0.75 : 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <MenuIcon name={q.skill} color={color} size={isBoss ? 40 : 26} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ ...pixelFont(7, color), display: "block", marginBottom: 6 }}>{isBoss ? "BOSS OF THE WEEK" : label}</span>
          <span style={{ ...pixelFont(isBoss ? 12 : 10, C.bone), display: "block", lineHeight: 1.3 }}>{q.name}</span>
        </span>
        <span style={{ ...pixelFont(8, q.done ? C.green : C.gold), whiteSpace: "nowrap" }}>{q.done ? "✓ DONE" : `+${q.xp} XP`}</span>
      </div>
      <div style={{ ...textFont(20, C.bone), lineHeight: 1.1 }}>{q.text}</div>
      {!q.done && <div style={{ ...textFont(17, C.boneDim), lineHeight: 1.1, marginTop: 6 }}>{q.tip}</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
        {/* A boss loses health instead of filling up. */}
        {isBoss ? <StepBar count={q.goal - q.count} goal={q.goal} color={color} height={14} /> : <StepBar count={q.count} goal={q.goal} color={color} />}
        <span style={{ ...pixelFont(8, C.bone), whiteSpace: "nowrap" }}>
          {q.count}/{q.goal}
        </span>
        {!q.auto && !q.done && (
          <Btn onClick={add} color={color}>
            {q.goal === 1 ? "Done it" : isBoss ? "Hit +1" : "+1"}
          </Btn>
        )}
      </div>
      {(q.auto || q.count > 0 || (!q.done && onSwap)) && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, minHeight: 28 }}>
          {q.auto && <span style={{ ...textFont(16, C.boneDim), lineHeight: 1.05 }}>Counts itself from your log.</span>}
          {!q.auto && q.count > 0 && small("UNDO", () => onCount(-1))}
          {!q.done && onSwap && <span style={{ marginLeft: "auto" }}>{small("SWAP", onSwap)}</span>}
        </div>
      )}
    </div>
  );
}

/* One line for something that can be opened. */
const SlimRow = ({ icon, color, title, note, done, onClick }) => (
  <button
    className="cq-btn"
    onClick={onClick}
    style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", marginBottom: 6, padding: "10px 12px", background: C.panel, border: "none", borderLeft: `5px solid ${color}`, cursor: "pointer", textAlign: "left", opacity: done ? 0.7 : 1 }}
  >
    <MenuIcon name={icon} color={color} size={20} />
    <span style={{ ...pixelFont(9, C.bone), flex: 1, minWidth: 0, lineHeight: 1.35 }}>{title}</span>
    <span style={{ ...pixelFont(8, done ? C.green : C.gold), whiteSpace: "nowrap" }}>{note}</span>
  </button>
);
const toTop = () => window.scrollTo({ top: 0, behavior: isCalm() ? "auto" : "smooth" });

function QuestsTab({ data, bw, persist, onChest }) {
  const { week, all, done, boss } = questsThisWeek(data, bw);
  // There's one quest of each kind, and a swap keeps the kind.
  const [picked, setPicked] = useState(null);
  const [doneAtStart] = useState(() => [...all, boss].filter((q) => q?.done).map((q) => q.skill));
  const gold = CHEST_TIERS.standard.image;
  const waiting = chestsWaiting(data, bw).byTier.standard;
  const pictures = useSprites([gold]);
  const prize = useMemo(() => [fitPicture(gold, [28, 22]), fitPicture(gold, [40, 36])], [gold, pictures]);
  if (!week || !boss) return null;
  const { weekKey } = week;
  const swaps = swapsLeft(week);
  const daysLeft = 7 - new Date().getDay();
  const everything = [boss, ...all];
  const current = everything.find((q) => q.skill === picked) || all.find((q) => !doneAtStart.includes(q.skill)) || everything.find((q) => !q.done) || boss;
  const pick = (q) => {
    playTone(392);
    setPicked(q.skill);
  };
  const note = (q) => ({ id: q.skill, skill: q.skill, color: hexColor(SKILLS[q.skill].color), count: q.count, goal: q.goal, done: q.done, xp: q.xp });
  const show = {
    boss: note(boss),
    notes: all.map(note),
    picked: current.skill,
    reward: { count: done.length, goal: all.length, small: prize[0] },
    chest: waiting > 0 && prize[1] && { picture: prize[1], count: waiting, color: hexColor(CHEST_TIERS.standard.color) },
  };
  const at = ({ x, y, w, h }) => [x - 2, y - 2, x + w + 2, y + h + 2];
  const spot = { grid: ROOMS.quests.grid };
  const past = data.quests.filter((w) => w.weekKey !== weekKey).sort((a, b) => weekOrder(b.weekKey) - weekOrder(a.weekKey)).slice(0, 4);
  return (
    <Page
      def={ROOMS.quests}
      show={show}
      spots={
        <>
          <SceneSpot {...spot} label={`Boss: ${boss.name}`} box={at(QUEST_NOTES.boss)} onTap={() => pick(boss)} />
          {all.map((q, n) => (
            <SceneSpot key={q.skill} {...spot} label={`${SKILLS[q.skill].label}: ${q.name}`} box={at(QUEST_NOTES.slots[n])} onTap={() => pick(q)} />
          ))}
          {show.chest && <SceneSpot {...spot} label={`${waiting} gold chests to open`} box={[172, 152, 226, 200]} onTap={onChest} />}
        </>
      }
    >
      <PanelHead title={`${done.length} OF ${all.length} DONE`} note={daysLeft === 1 ? "last day" : `${daysLeft} days left`} color={C.green} />
      <QuestCard
        key={current.id}
        quest={current}
        onCount={(by) => persist((prev) => countQuest(prev, weekKey, current.id, by))}
        onSwap={swaps > 0 ? () => persist((prev) => swapQuest(prev, weekKey, current.id)) : null}
      />
      {everything
        .filter((q) => q !== current)
        .map((q) => (
          <SlimRow
            key={q.skill}
            icon={q.skill}
            color={SKILLS[q.skill].color}
            title={q.name}
            done={q.done}
            note={q.done ? "DONE" : `${q.count}/${q.goal}`}
            onClick={() => {
              pick(q);
              toTop();
            }}
          />
        ))}
      <div style={{ ...textFont(17, C.boneDim), lineHeight: 1.15, margin: "14px 2px 8px" }}>Finish all five for a gold chest. Beat the boss for another one.</div>
      <div style={{ ...textFont(17, C.boneDim), lineHeight: 1.15, margin: "4px 2px 0" }}>
        {swaps > 0
          ? `Gym doesn't have it, or something hurts? Swap it for another of the same kind. ${swaps} ${swaps === 1 ? "swap" : "swaps"} left this week.`
          : "No swaps left this week."}
      </div>
      {past.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 14px", marginTop: 14, ...textFont(16, C.boneDim) }}>
          {past.map((w) => {
            const quests = questsOf(w, data, bw);
            return (
              <span key={w.weekKey}>
                Week {w.weekKey.split("-")[1]}: {quests.filter((q) => q.done).length}/{quests.length}
                {bossOf(w, data, bw)?.done ? " + boss" : ""}
              </span>
            );
          })}
        </div>
      )}
    </Page>
  );
}

/* --------------------------- GYM SESSION ---------------------------- */
/* A guided session: pick a plan, go through its stages, tap in the climbs.
   While it runs it lives in the save, so locking the phone or closing the app
   loses nothing:
     { plan, short, readiness, startedAt, stage, stageAt, restUntil, climbs }

   A stage's `minutes` are for the full and for the short version; 0 leaves it
   out. `skill` brings in this week's quest of that kind, `tests` opens
   benchmarks, `rest` is the pause between tries, in seconds. */
const WARM_UP = {
  name: "WARM UP",
  minutes: [15, 10],
  steps: ["Get your pulse up: skip, jog or row for 3 minutes.", "Circle your shoulders, hips and wrists.", "Climb 5 climbs, each a little harder than the last. No small holds yet."],
};
const COOL_DOWN = {
  name: "COOL DOWN",
  minutes: [5, 5],
  steps: ["One very easy climb, up and down.", "Stretch your forearms, chest and hips for a minute each."],
};
const GYM_PLANS = {
  movement: {
    name: "TECHNIQUE DAY",
    color: C.cyan,
    line: "Easy climbs, done beautifully.",
    stages: [
      { ...WARM_UP, steps: [...WARM_UP.steps, "Place every foot without a sound."] },
      { name: "DRILL ONE", minutes: [20, 15], skill: "movement", steps: ["Two or three grades under your best. If it's hard, you'll forget the drill."] },
      { name: "DRILL TWO", minutes: [20, 15], skill: "reading", steps: ["Stand back from the wall before each climb. The work happens on the ground."] },
      { name: "PERFECT REPEATS", minutes: [20, 15], rest: 90, steps: ["Pick 3 climbs you sent with a fight.", "Repeat each one 3 times. Every time, make one move smoother.", "Stop when it feels like a warm-up climb."] },
      { name: "PLAY", minutes: [10, 0], steps: ["Climb whatever looks fun.", "Try one thing you're bad at while nobody's counting."] },
      COOL_DOWN,
    ],
  },
  power: {
    name: "POWER DAY",
    color: C.magenta,
    line: "Hard moves, long rests.",
    isHard: true,
    stages: [
      { ...WARM_UP, minutes: [20, 15] },
      { name: "WAKE UP", minutes: [10, 5], rest: 60, steps: ["3 climbs of medium grade, climbed fast and sharp.", "A few jumps between big holds."] },
      { name: "LIMIT MOVES", minutes: [30, 20], rest: 180, steps: ["Pick 2 or 3 climbs you can't do yet.", "Work on the hardest 1 to 4 moves. Never more than 5 tries in a row on one move.", "Rest 3 minutes between good tries. Stop when you get weaker, not when you're empty."] },
      { name: "SKY TIME", minutes: [15, 10], rest: 90, skill: "power", steps: ["Quality over quantity: rest until you feel springy again."] },
      { name: "STRENGTH", minutes: [10, 0], rest: 120, steps: ["3 sets of 5 pull-ups. Add weight if that's easy.", "3 sets of 10 push-ups.", "3 sets of 8 leg raises."] },
      COOL_DOWN,
    ],
  },
  engine: {
    name: "PUMP DAY",
    color: C.green,
    line: "Climb more, rest less.",
    stages: [
      WARM_UP,
      { name: "MILEAGE", minutes: [20, 15], rest: 60, steps: ["8 to 10 climbs you can always do, with a minute of rest between them.", "Breathe out on every move."] },
      { name: "ENGINE ROOM", minutes: [25, 20], rest: 240, skill: "engine", steps: ["You should be able to finish, but only just. Drop a grade if you fall early."] },
      { name: "CORE", minutes: [10, 0], rest: 60, steps: ["3 rounds: 8 leg raises, a 30 second hollow hold and a 45 second plank."] },
      COOL_DOWN,
    ],
  },
  send: {
    name: "SEND DAY",
    color: C.gold,
    line: "Fresh, picky and patient.",
    isHard: true,
    stages: [
      { ...WARM_UP, minutes: [20, 15], steps: [...WARM_UP.steps, "Finish with one climb two grades under your best."] },
      { name: "READ", minutes: [10, 5], steps: ["Pick one project and two climbs you could flash.", "Talk through every hand and foot. Find the crux, and a plan B for it."] },
      { name: "FLASH TRIES", minutes: [15, 10], rest: 180, steps: ["One real try at each of the two. Commit to the plan.", "Fell? Work out why, then move on."] },
      { name: "THE PROJECT", minutes: [35, 25], rest: 300, skill: "boss", steps: ["First sort out the single moves, then link them.", "At most 6 tries from the start, 5 minutes of rest between them."] },
      { name: "VICTORY LAP", minutes: [5, 0], steps: ["Your favorite easy climb, as smoothly as you can."] },
      COOL_DOWN,
    ],
  },
  test: {
    name: "TEST DAY",
    color: C.violet,
    line: "Benchmarks. Every 6 weeks or so, well rested.",
    isHard: true,
    stages: [
      { ...WARM_UP, minutes: [20, 15] },
      { name: "CLEAN FEET", minutes: [15, 15], tests: ["cleanFeet"], steps: [] },
      { name: "LONGEST DYNO", minutes: [10, 10], rest: 90, tests: ["dyno"], steps: ["6 jumps at most. The best one counts."] },
      { name: "FLASH TEST", minutes: [15, 0], rest: 180, steps: ["Pick 3 new climbs around your best flash grade, and give each one try.", "Mark a flash below and the benchmark fills itself in."] },
      { name: "THE 4×4", minutes: [25, 20], rest: 240, tests: ["fourByFour"], steps: [] },
      COOL_DOWN,
    ],
  },
};
const PLAN_ICONS = { test: "stats" };
const stagesOf = ({ plan, short }) =>
  GYM_PLANS[plan].stages.map((stage) => ({ ...stage, minutes: stage.minutes[short ? 1 : 0] })).filter((stage) => stage.minutes > 0);
const planMinutes = (plan, short) => stagesOf({ plan, short }).reduce((sum, stage) => sum + stage.minutes, 0);

/* What to do today, and why: no two hard days in a row, nothing heavy when
   you're tired, and otherwise whatever has waited longest. */
const suggestPlan = (data, readiness) => {
  const now = today();
  const daysSince = (test) => Math.min(Infinity, ...data.sessions.filter((s) => s.type !== "REST" && s.date <= now && test(s)).map((s) => daysBetween(s.date, now)));
  const isHard = (s) => (s.plan ? GYM_PLANS[s.plan]?.isHard : s.type === "MAX HANGS" || s.type === "BOARD / SPRAY");
  if (readiness <= 4) return ["movement", "You're tired, so keep the climbs easy and climb them well."];
  if ([1, 2, 3].every((n) => data.sessions.some((s) => s.type !== "REST" && daysBetween(s.date, now) === n && s.date < now)))
    return ["movement", "You've trained 3 days in a row. Take today off, or keep it very easy."];
  const waited = (plan) => daysSince((s) => s.plan === plan);
  const longest = (plans) => plans.reduce((a, b) => (waited(b) > waited(a) ? b : a));
  if (daysSince(isHard) <= 1) return [longest(["movement", "engine"]), "Yesterday or today was already hard. Give your fingers a break."];
  const plan = longest(["power", "movement", "send", "engine"]);
  return [plan, waited(plan) === Infinity ? "You haven't done this one yet." : `It's been ${waited(plan)} days since your last one.`];
};

const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
/* The time, once a second. */
const useNow = () => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
};
/* A sound at a point in time, unless the app was asleep when it came. */
const useAlarm = (at) =>
  useEffect(() => {
    const wait = at - Date.now();
    if (!(wait > 0)) return;
    const timer = setTimeout(() => Date.now() - at < 5000 && playJingle([880, 880, 1174.66]), wait);
    return () => clearTimeout(timer);
  }, [at]);

function GymTab({ data, bw, persist, onDone }) {
  return data.gymSession && GYM_PLANS[data.gymSession.plan] ? (
    <RunningSession data={data} bw={bw} persist={persist} onDone={onDone} />
  ) : (
    <PlanPicker data={data} persist={persist} />
  );
}

/* The hall, with the climber at the wall of a plan. */
const useGymHall = (data, zone, only) => {
  const { show, act, tapClimber } = useClimber(data, { cups: NO_CUPS });
  Object.assign(show, { zone, only });
  return { show, act, tapClimber };
};
const gymSpot = (n) => {
  const [x] = viewPixel(ROOMS.gym.view, [zoneX(n), 0, 0.345]);
  return [x - 22, PAGE_CEILING, x + 22, ROOMS.gym.grid[1] - 6];
};

function PlanPicker({ data, persist }) {
  const [readiness, setReadiness] = useState(7);
  const [short, setShort] = useState(false);
  const [suggested, reason] = suggestPlan(data, readiness);
  const [picked, setPicked] = useState(null);
  const open = picked || suggested;
  const plan = GYM_PLANS[open];
  const { show } = useGymHall(data, open, false);
  const pick = (key) => {
    playTone(392);
    setPicked(key);
  };
  const start = () => {
    const now = Date.now();
    persist((prev) => ({ ...prev, gymSession: { plan: open, short, readiness, startedAt: now, stage: 0, stageAt: now, restUntil: 0, climbs: [] } }));
    playJingle(QUEST_JINGLE);
    window.scrollTo(0, 0);
  };
  return (
    <Page
      def={ROOMS.gym}
      show={show}
      spots={GYM_ZONES.map((key, n) => (
        <SceneSpot key={key} grid={ROOMS.gym.grid} label={`${GYM_PLANS[key].name} wall`} box={gymSpot(n)} onTap={() => pick(key)} />
      ))}
    >
      <Panel style={{ padding: 12, marginBottom: 14 }} accent={plan.color}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <MenuIcon name={PLAN_ICONS[open] || open} color={plan.color} size={36} />
          <span style={{ flex: 1, minWidth: 0 }}>
            {open === suggested && <span style={{ ...pixelFont(7, C.gold), display: "block", marginBottom: 7 }}>TODAY'S PICK</span>}
            <span style={{ ...pixelFont(12, plan.color), display: "block" }}>{plan.name}</span>
            <span style={{ ...textFont(18, C.boneDim), display: "block", lineHeight: 1.05, marginTop: 6 }}>{plan.line}</span>
          </span>
          <span style={{ ...pixelFont(8, C.bone), whiteSpace: "nowrap" }}>{planMinutes(open, short)} MIN</span>
        </div>
        <Btn onClick={start} color={plan.color} full>
          Start
        </Btn>
        {open === suggested && <div style={{ ...textFont(18, C.gold), lineHeight: 1.1, margin: "12px 0 0" }}>{reason}</div>}
        <div style={{ marginTop: 12 }}>
          {stagesOf({ plan: open, short }).map((stage) => (
            <div key={stage.name} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderTop: `1px solid ${C.panelHi}`, ...textFont(18, C.bone) }}>
              <span>{stage.name}</span>
              <span style={{ color: C.boneDim }}>{stage.minutes} min</span>
            </div>
          ))}
        </div>
      </Panel>
      <Panel style={{ padding: "14px 14px 4px", marginBottom: 14 }}>
        <Field label={`HOW DO YOU FEEL? ${readiness}/10`}>
          <input type="range" min="1" max="10" aria-label="How do you feel?" value={readiness} onChange={(e) => setReadiness(Number(e.target.value))} style={{ width: "100%", accentColor: C.gold }} />
        </Field>
        <Field label="TIME">
          <div style={{ display: "flex", gap: 6 }}>
            <Chip picked={!short} onClick={() => setShort(false)}>
              Full
            </Chip>
            <Chip picked={short} onClick={() => setShort(true)}>
              Short
            </Chip>
          </div>
        </Field>
      </Panel>
      {GYM_ZONES.filter((key) => key !== open).map((key) => (
        <SlimRow
          key={key}
          icon={PLAN_ICONS[key] || key}
          color={GYM_PLANS[key].color}
          title={GYM_PLANS[key].name}
          note={key === suggested ? "TODAY'S PICK" : `${planMinutes(key, short)} MIN`}
          onClick={() => {
            pick(key);
            toTop();
          }}
        />
      ))}
    </Page>
  );
}

const CLIMB_RESULTS = {
  flash: { label: "FLASH", color: C.gold },
  send: { label: "SENT", color: C.green },
  fall: { label: "FELL", color: C.boneDim },
};
const HARDEST_GRADE = 17;

/* Tap in a climb: its grade, then how it went. */
function ClimbCounter({ climbs, onChange }) {
  const [grade, setGrade] = useState(climbs.length ? climbs[climbs.length - 1].g : 3);
  const add = (r) => {
    playTone(r === "fall" ? 220 : 659.25);
    onChange((prev) => [...prev, { g: grade, r, t: Date.now() }]);
  };
  const step = (by) => (
    <button
      className="cq-btn"
      aria-label={by < 0 ? "Easier" : "Harder"}
      onClick={() => setGrade(Math.max(0, Math.min(HARDEST_GRADE, grade + by)))}
      style={{ ...pixelFont(16, C.bone), width: 52, height: 48, padding: 0, background: C.panelHi, border: "none", cursor: "pointer" }}
    >
      {by < 0 ? "−" : "+"}
    </button>
  );
  return (
    <Panel style={{ padding: 14, marginBottom: 14 }}>
      <PanelHead title="CLIMBS" note={`${climbs.filter(isTop).length} sent`} color={C.gold} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        {step(-1)}
        <span style={pixelFont(22, C.bone)}>V{grade}</span>
        {step(1)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
        {Object.entries(CLIMB_RESULTS).map(([key, { label, color }]) => (
          <Btn key={key} color={color} onClick={() => add(key)}>
            {label}
          </Btn>
        ))}
      </div>
      {climbs.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, marginTop: 12 }}>
          {climbs.slice(-14).map((c, i) => (
            <span key={`${c.t}-${i}`} style={{ ...pixelFont(8, c.r === "fall" ? C.boneDim : C.bgDeep), padding: "5px 5px 4px", background: c.r === "fall" ? C.bgDeep : CLIMB_RESULTS[c.r].color }}>
              V{c.g}
            </span>
          ))}
          <button
            onClick={() => onChange((prev) => prev.slice(0, -1))}
            style={{ ...pixelFont(8, C.boneDim), marginLeft: "auto", padding: "8px 4px", background: "transparent", border: "none", cursor: "pointer" }}
          >
            UNDO
          </button>
        </div>
      )}
    </Panel>
  );
}

/* A benchmark to do right now. */
function StageTest({ scale, entries, bw, since, persist }) {
  const [typing, setTyping] = useState(false);
  const best = bestFor(entries, scale, bw);
  const now = entries.find((e) => e.scale === scale.key && e.sessionStart === since);
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ ...textFont(19, C.bone), lineHeight: 1.15 }}>{scale.how}</div>
      <div style={{ ...textFont(18, C.gold), margin: "8px 0 10px" }}>
        {now ? `Logged: ${scale.fmt(scale.metric(now, bw))}. ` : ""}
        {best ? `Your record: ${scale.fmt(scale.metric(best, bw))} (${scale.tiers[tierIndex(scale, scale.metric(best, bw))].name})` : "No record yet."}
      </div>
      {typing ? (
        <EntryForm
          scale={scale}
          onSave={(entry) => {
            persist((prev) => ({ ...prev, entries: [...prev.entries, { ...entry, sessionStart: since }] }));
            setTyping(false);
          }}
          onCancel={() => setTyping(false)}
        />
      ) : (
        !now && (
          <Btn onClick={() => setTyping(true)} color={scale.color}>
            Log result
          </Btn>
        )
      )}
    </div>
  );
}

function RunningSession({ data, bw, persist, onDone }) {
  const session = data.gymSession;
  const plan = GYM_PLANS[session.plan];
  const stages = stagesOf(session);
  const at = Math.min(session.stage, stages.length - 1);
  const stage = stages[at];
  const [finishing, setFinishing] = useState(false);
  const now = useNow();
  useWakeLock(!finishing);

  const change = (next) =>
    persist((prev) => (prev.gymSession ? { ...prev, gymSession: { ...prev.gymSession, ...(typeof next === "function" ? next(prev.gymSession) : next) } } : prev));
  const goTo = (n) => {
    change({ stage: n, stageAt: Date.now(), restUntil: 0 });
    window.scrollTo(0, 0);
  };
  const stageEnd = session.stageAt + stage.minutes * 60000;
  useAlarm(stageEnd);
  useAlarm(session.restUntil);
  const resting = session.restUntil > now;
  const over = now >= stageEnd;

  // This week's quest of the stage's kind. Once it's done, another drill of
  // the same kind takes its place, without a counter.
  const { week, all, boss } = questsThisWeek(data, bw);
  const mine = stage.skill && [...all, boss].find((q) => q && q.skill === stage.skill);
  const [doneAtStart] = useState(() => [...all, boss].filter((q) => q?.done).map((q) => q.id));
  const drill = mine && doneAtStart.includes(mine.id) ? questById[pickQuest(stage.skill, randomFrom(`${session.startedAt}`), [mine.id])] : null;

  const { show, act, tapClimber } = useGymHall(data, session.plan, true);
  // Half the hall is enough here: the climber stands behind the sheet.
  const hall = {
    ...{ def: ROOMS.gym, show, overlap: 80 },
    spots: <SceneSpot grid={ROOMS.gym.grid} label="Your climber" box={[...gymSpot(GYM_ZONES.indexOf(session.plan)).slice(0, 3), 168]} onTap={tapClimber} />,
  };
  const count = (next) => {
    const climbs = next(session.climbs);
    if (climbs.length > session.climbs.length) act({ flash: "cheer", send: "flex", fall: "admire" }[climbs.at(-1).r]);
    change((prev) => ({ climbs: next(prev.climbs) }));
  };

  if (finishing)
    return (
      <Page {...hall}>
        <SessionEnd {...{ data, session, plan, persist, onDone }} onBack={() => setFinishing(false)} />
      </Page>
    );
  return (
    <Page {...hall}>
      <Panel style={{ padding: 14, marginBottom: 14 }} accent={plan.color}>
        <PanelHead title={plan.name} note={`${Math.floor((now - session.startedAt) / 60000)} min in`} color={plan.color} />
        <div style={{ display: "flex", gap: 3, marginBottom: 16 }}>
          {stages.map((s, i) => (
            <button
              key={s.name}
              aria-label={s.name}
              aria-current={i === at ? "step" : undefined}
              onClick={() => i !== at && goTo(i)}
              style={{ flex: s.minutes, height: 26, padding: "7px 0", background: "transparent", border: "none", cursor: "pointer" }}
            >
              <span style={{ display: "block", height: 12, background: i < at ? plan.color : i === at ? C.bone : C.bgDeep }} />
            </button>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h2 style={{ ...pixelFont(15, C.bone), lineHeight: 1.35, margin: 0 }}>{stage.name}</h2>
          <span style={pixelFont(18, over ? C.green : plan.color)}>{over ? "TIME!" : clock(Math.min(stageEnd - now, stage.minutes * 60000))}</span>
        </div>
        {stage.steps.length > 0 && (
          <ul style={{ ...textFont(20, C.bone), lineHeight: 1.12, listStyle: "none", padding: 0, margin: "14px 0 0", display: "grid", gap: 8 }}>
            {stage.steps.map((line) => (
              <li key={line} style={{ display: "flex", gap: 8 }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, marginTop: 7, flexShrink: 0, background: plan.color }} />
                {line}
              </li>
            ))}
          </ul>
        )}
        {(stage.tests || []).map((key) => (
          <StageTest key={key} scale={SCALES[key]} entries={data.entries} bw={bw} since={session.startedAt} persist={persist} />
        ))}
        {stage.rest && (
          <button
            className="cq-btn"
            onClick={() => change({ restUntil: resting ? 0 : Date.now() + stage.rest * 1000 })}
            style={{ ...pixelFont(11, resting ? C.bgDeep : C.bone), width: "100%", marginTop: 16, padding: "14px 8px", background: resting ? C.cyan : C.panelHi, border: "none", cursor: "pointer" }}
          >
            {resting ? `RESTING ${clock(Math.min(session.restUntil - now, stage.rest * 1000))}` : `REST ${clock(stage.rest * 1000)}`}
          </button>
        )}
      </Panel>

      {drill ? (
        <div style={{ background: C.panel, borderLeft: `5px solid ${SKILLS[drill.skill].color}`, padding: 12, marginBottom: 14 }}>
          <div style={{ ...pixelFont(7, SKILLS[drill.skill].color), marginBottom: 7 }}>FOR PRACTICE</div>
          <div style={{ ...pixelFont(10, C.bone), marginBottom: 8 }}>{drill.name}</div>
          <div style={{ ...textFont(20, C.bone), lineHeight: 1.1 }}>{drill.text}</div>
          <div style={{ ...textFont(17, C.boneDim), lineHeight: 1.1, marginTop: 6 }}>{drill.tip}</div>
        </div>
      ) : (
        mine && <QuestCard quest={mine} onCount={(by) => persist((prev) => countQuest(prev, week.weekKey, mine.id, by))} />
      )}

      <ClimbCounter climbs={session.climbs} onChange={count} />

      <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: 8 }}>
        <Btn onClick={() => (at > 0 ? goTo(at - 1) : onDone())} color={C.boneDim}>
          Back
        </Btn>
        <Btn onClick={() => (at < stages.length - 1 ? goTo(at + 1) : setFinishing(true))} color={plan.color} full>
          {at < stages.length - 1 ? `Next: ${stages[at + 1].name}` : "Finish"}
        </Btn>
      </div>
      {at < stages.length - 1 && (
        <button onClick={() => setFinishing(true)} style={{ ...pixelFont(8, C.boneDim), display: "block", margin: "14px auto 0", padding: 10, background: "transparent", border: "none", cursor: "pointer" }}>
          END SESSION HERE
        </button>
      )}
    </Page>
  );
}

/* Forgotten sessions end at the last thing that was tapped. */
const FORGOTTEN_MS = 4 * 3600000;
function SessionEnd({ data, session, plan, persist, onDone, onBack }) {
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const { climbs } = session;
  const [endedAt] = useState(() => {
    const last = Math.max(session.stageAt, ...climbs.map((c) => c.t));
    return Date.now() - last > FORGOTTEN_MS ? last : Date.now();
  });
  const minutes = Math.max(1, Math.round((endedAt - session.startedAt) / 60000));
  const date = localDateStr(new Date(session.startedAt));
  const tops = climbs.filter(isTop);
  const [bests] = useState(() => newGymBests(climbs, data.entries, date));
  const save = () => {
    const done = { id: uid(), date, type: "CLIMBING", plan: session.plan, minutes, climbs, readiness: session.readiness, note };
    persist((prev) => (prev.gymSession ? { ...prev, gymSession: null, sessions: [done, ...prev.sessions], entries: [...prev.entries, ...bests] } : prev));
    playJingle(LEVEL_UP_JINGLE);
    onDone();
  };
  const drop = () => {
    if (!asking) return setAsking(true);
    persist((prev) => ({ ...prev, gymSession: null }));
    onDone();
  };
  const facts = [
    ["TIME", `${minutes} min`],
    ["SENT", tops.length],
    ["HARDEST", tops.length ? `V${Math.max(...tops.map((c) => c.g))}` : "–"],
    ["FLASHED", tops.length ? `${Math.round((100 * tops.filter((c) => c.r === "flash").length) / tops.length)}%` : "–"],
  ];
  return (
    <Panel style={{ padding: 14 }} accent={plan.color}>
      <div style={{ ...pixelFont(14, plan.color), textAlign: "center", margin: "8px 0 18px" }}>GOOD WORK!</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
        {facts.map(([label, value]) => (
          <div key={label} style={{ background: C.bgDeep, padding: 12, textAlign: "center" }}>
            <div style={{ ...pixelFont(14, C.bone), marginBottom: 8 }}>{value}</div>
            <div style={pixelFont(7, C.boneDim)}>{label}</div>
          </div>
        ))}
      </div>
      {bests.map((e) => (
        <div key={e.scale} style={{ display: "flex", justifyContent: "space-between", background: C.gold, padding: "10px 12px", marginBottom: 8, ...pixelFont(9, C.bgDeep) }}>
          <span>NEW {SCALES[e.scale].name}</span>
          <span>{SCALES[e.scale].fmt(SCALES[e.scale].metric(e))}</span>
        </div>
      ))}
      <Field label="NOTE">
        <input style={inputStyle} value={note} onChange={(e) => setNote(e.target.value)} placeholder="what worked, what didn't, what's next" />
      </Field>
      <Btn onClick={save} color={plan.color} full>
        Save session
      </Btn>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
        <Btn onClick={onBack} color={C.boneDim} small>
          Keep climbing
        </Btn>
        <Btn onClick={drop} color={C.red} small>
          {asking ? "Really delete it?" : "Don't save"}
        </Btn>
      </div>
    </Panel>
  );
}

/* --------------------------- PROFILE ------------------------------- */
const CHEST_NOTES = {
  daily: "First session of the day. Never legendary.",
  standard: "One per Training Level, full quest week and beaten boss.",
  rankup: "One per new rank. Mostly epic and legendary.",
  holdbox: "One per day you open the app. Holds only.",
};
/* Naming yourself "admin" unlocks the test account, once. */
const adminPerks = (data, name) => {
  const isAdmin = (n) => (n || "").trim().toLowerCase() === "admin";
  if (!isAdmin(name) || isAdmin(data.profile.name)) return {};
  const xp = trainingXPBreakdown(data, data.profile.bodyweight || 64).total;
  return {
    coins: (data.coins ?? 50) + 1000000,
    adminBonusXP: (data.adminBonusXP || 0) + Math.max(0, trainingLevelThreshold(30) - xp),
  };
};

const PanelHead = ({ title, note, color }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
    <span style={pixelFont(10, color)}>{title}</span>
    <span style={textFont(17, C.boneDim)}>{note}</span>
  </div>
);
/* A panel that opens when its heading is tapped. */
const Fold = ({ title, note, color, open, onToggle, children }) => (
  <Panel style={{ padding: 14, marginBottom: 14 }}>
    <button
      onClick={onToggle}
      aria-expanded={open}
      style={{ display: "flex", width: "100%", alignItems: "baseline", gap: 10, padding: 0, background: "transparent", border: "none", cursor: "pointer" }}
    >
      <span style={pixelFont(10, color)}>{title}</span>
      <span style={{ ...textFont(17, C.boneDim), marginLeft: "auto" }}>{note}</span>
      <span style={pixelFont(8, C.boneDim)}>{open ? "▲" : "▼"}</span>
    </button>
    {open && <div style={{ marginTop: 12 }}>{children}</div>}
  </Panel>
);

/* Chests earned but not opened: per tier, in all, and the best one. */
const chestsWaiting = (data, bw) => {
  const earned = {
    daily: new Set((data.sessions || []).map((s) => s.date)).size,
    standard: trainingLevelFromXP(trainingXPBreakdown(data, bw).total) - 1 + fullyCompletedQuestWeeks(data, bw) + bossesBeaten(data, bw),
    rankup: totalRankUpEvents(data, bw),
    holdbox: (data.loginDates || []).length,
  };
  const byTier = Object.fromEntries(Object.keys(earned).map((key) => [key, Math.max(0, earned[key] - data.openedChests[key])]));
  const count = Object.values(byTier).reduce((a, b) => a + b);
  const bestTier = ["rankup", "standard", "holdbox", "daily"].find((key) => byTier[key] > 0);
  return { byTier, bestTier, best: bestTier ? { tier: CHEST_TIERS[bestTier], count } : null };
};
function ProfileTab({ data, bw, persist }) {
  const earnedSet = new Set(TITLES.filter((t) => t.check(data, bw)).map((t) => t.id));
  const equipped =
    data.profile.equippedTitleId && earnedSet.has(data.profile.equippedTitleId)
      ? TITLES.find((t) => t.id === data.profile.equippedTitleId)
      : null;
  const xpBreakdown = trainingXPBreakdown(data, bw);
  const lootItems = data.loot || [];

  const { byTier: unopenedByTier, bestTier, best: bestChest } = chestsWaiting(data, bw);

  const { open: openChest, showMerged, reveal } = useChests(data, bw, persist);
  const waiting = Object.values(unopenedByTier).reduce((a, b) => a + b, 0);

  const [confirmingReset, setConfirmingReset] = useState(false);
  const resetItems = () => {
    if (!confirmingReset) {
      setConfirmingReset(true);
      return;
    }
    persist((prev) => ({ ...prev, loot: defaultLoot(), wallHolds: [] }));
    setConfirmingReset(false);
  };

  const [invFilterSlot, setInvFilterSlot] = useState("all");
  const [invFilterRarity, setInvFilterRarity] = useState("all");
  const [invSelectedId, setInvSelectedId] = useState(null);
  const wearItem = (slot, pick) =>
    persist((prev) => ({ ...prev, equippedItems: { ...(prev.equippedItems || {}), [slot]: pick } }));
  const invFiltered = lootItems
    .filter((item) => invFilterSlot === "all" || item.slot === invFilterSlot)
    .filter((item) => invFilterRarity === "all" || item.rarity === invFilterRarity)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const selected = invFiltered.find((i) => i.id === invSelectedId);
  const selectedSlot = GEAR_SLOTS.find((s) => s.key === selected?.slot);
  const isWorn = !!selected && wornItem(data, selected.slot)?.id === selected.id;
  const isPlaced = (data.wallHolds || []).some((w) => w.lootItemId === invSelectedId);
  const sellItem = (item) => {
    persist((prev) => ({
      ...prev,
      coins: (prev.coins ?? 50) + RARITY_SELL_PRICE[item.rarity],
      loot: (prev.loot || []).filter((i) => i.id !== item.id),
    }));
    playJingle(SELL_JINGLE);
    setInvSelectedId(null);
  };

  // The free set from Billy can go back to him, all of it at once.
  const gift = giftedHolds(data);
  const [returning, setReturning] = useState(null); // the hold it was asked about
  const giveBack = () => {
    if (returning !== selected.id) {
      setReturning(selected.id);
      return;
    }
    persist(returnGift);
    playJingle(SELL_JINGLE);
    setInvSelectedId(null);
  };

  const [mergeMode, setMergeMode] = useState(false);
  const [mergeSelected, setMergeSelected] = useState([]);
  const toggleMergeMode = () => {
    setMergeMode((m) => !m);
    setMergeSelected([]);
    setInvSelectedId(null);
  };
  const toggleMergeSelect = (id) => {
    setMergeSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };
  const mergeSelectedItems = lootItems.filter((i) => mergeSelected.includes(i.id));
  let mergeError = "";
  if (mergeSelectedItems.length === 5) {
    const mergeRarity = mergeSelectedItems[0].rarity;
    if (mergeRarity === "legendary") mergeError = "Legendary items can't be merged.";
    else if (!mergeSelectedItems.every((i) => i.rarity === mergeRarity)) mergeError = "All 5 must be the same rarity.";
    else {
      const isHold = mergeSelectedItems.every((i) => i.slot === "wall");
      const isGear = mergeSelectedItems.every((i) => i.slot !== "wall");
      if (!isHold && !isGear) mergeError = "Wall holds can only merge with other wall holds.";
    }
  }
  const canMerge = mergeSelectedItems.length === 5 && !mergeError;
  const doMerge = () => {
    if (!canMerge) return;
    const removeIds = new Set(mergeSelectedItems.map((i) => i.id));
    const merged = rollMergeResult(mergeSelectedItems, data);
    persist((prev) => ({ ...prev, loot: [...(prev.loot || []).filter((i) => !removeIds.has(i.id)), merged] }));
    showMerged(merged, mergeSelectedItems);
    setMergeSelected([]);
    setMergeMode(false);
  };

  const toggleEquip = (id) => {
    persist((prev) => ({
      ...prev,
      profile: { ...prev.profile, equippedTitleId: prev.profile.equippedTitleId === id ? null : id },
    }));
  };

  const [chestPick, setChestPick] = useState(null);
  const chestKey = chestPick || bestTier || "daily";
  const chestTier = CHEST_TIERS[chestKey];

  const [titlesOpen, setTitlesOpen] = useState(false);
  const [xpOpen, setXpOpen] = useState(false);
  const chestsRef = useRef(null);
  const titlesRef = useRef(null);
  const goTo = (ref) =>
    requestAnimationFrame(() => {
      const top = ref.current.getBoundingClientRect().top + window.scrollY - 12;
      window.scrollTo({ top, behavior: isCalm() ? "auto" : "smooth" });
    });
  const showTitles = () => {
    setTitlesOpen(true);
    goTo(titlesRef);
  };
  const earnedTitles = TITLES.filter((t) => earnedSet.has(t.id)).sort(
    (a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity)
  );

  return (
      <ClimberPage
        data={data}
        persist={persist}
        cups={earnedTitles.map((t) => t.rarity)}
        title={equipped}
        onTitle={showTitles}
        chest={bestChest}
        onChest={() => {
          setChestPick(bestTier);
          goTo(chestsRef);
        }}
      >

      <div ref={chestsRef}>
        <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.gold}>
          <PanelHead title="CHESTS" note={waiting ? `${waiting} waiting` : "all opened"} color={C.gold} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 12 }}>
            {["daily", "standard", "rankup", "holdbox"].map((key) => {
              const tier = CHEST_TIERS[key];
              const left = unopenedByTier[key];
              const picked = key === chestKey;
              return (
                <button
                  key={key}
                  aria-pressed={picked}
                  onClick={() => setChestPick(key)}
                  style={{
                    minWidth: 0,
                    padding: "10px 4px 8px",
                    background: picked ? C.panelHi : C.bgDeep,
                    border: `2px solid ${picked ? tier.color : C.panelHi}`,
                    cursor: "pointer",
                  }}
                >
                  <img
                    src={tier.image}
                    alt=""
                    style={{
                      width: "78%",
                      aspectRatio: "1",
                      objectFit: "contain",
                      imageRendering: "pixelated",
                      filter: left ? "none" : "grayscale(1) brightness(0.55)",
                    }}
                  />
                  <span style={{ ...textFont(15, left ? tier.color : C.boneDim), display: "block", lineHeight: 1, marginTop: 6 }}>
                    {left} unopened
                  </span>
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 10 }}>
            <span style={{ ...pixelFont(9, chestTier.color), whiteSpace: "nowrap" }}>{chestTier.label}</span>
            <span style={{ ...textFont(16, C.boneDim), lineHeight: 1.05, textAlign: "right" }}>{CHEST_NOTES[chestKey]}</span>
          </div>
          <Btn onClick={() => openChest(chestKey)} color={chestTier.color} disabled={unopenedByTier[chestKey] <= 0} full>
            {unopenedByTier[chestKey] > 0 ? `Open (${unopenedByTier[chestKey]} left)` : "No chests to open"}
          </Btn>
        </Panel>
      </div>

      <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.magenta}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <span style={pixelFont(10, C.magenta)}>INVENTORY — {lootItems.length}</span>
          <Btn small color={mergeMode ? C.magenta : C.panelHi} onClick={toggleMergeMode}>
            {mergeMode ? "Cancel merge" : "Merge items"}
          </Btn>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {[["all", "ALL"], ...GEAR_SLOTS.map((s) => [s.key, s.short]), ["wall", "HOLDS"]].map(([key, label]) => (
            <Chip key={key} picked={invFilterSlot === key} onClick={() => setInvFilterSlot(key)}>
              {label}
            </Chip>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          {RARITY_ORDER.map((key) => {
            const picked = invFilterRarity === key;
            return (
              <button
                key={key}
                aria-label={`Only ${RARITY[key].label}`}
                aria-pressed={picked}
                onClick={() => setInvFilterRarity(picked ? "all" : key)}
                style={{
                  ...pixelFont(7, picked ? C.bgDeep : RARITY[key].color),
                  flex: 1,
                  minWidth: 0,
                  padding: "8px 0",
                  background: picked ? RARITY[key].color : "transparent",
                  border: `2px solid ${RARITY[key].color}`,
                  opacity: invFilterRarity === "all" || picked ? 1 : 0.4,
                  cursor: "pointer",
                }}
              >
                {RARITY[key].label}
              </button>
            );
          })}
        </div>

        <div style={{ maxHeight: 236, overflowY: "auto", background: C.bgDeep, border: `2px solid ${C.panelHi}`, padding: 8 }}>
          {invFiltered.length === 0 ? (
            <div style={textFont(17, C.boneDim)}>{lootItems.length ? "Nothing matches these filters." : "Empty. Open a chest!"}</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(50px, 1fr))", gap: 6 }}>
              {invFiltered.map((item) => {
                const picked = mergeMode ? mergeSelected.includes(item.id) : invSelectedId === item.id;
                const isWorn = wornItem(data, item.slot)?.id === item.id;
                return (
                  <button
                    key={item.id}
                    aria-pressed={picked}
                    onClick={() => (mergeMode ? toggleMergeSelect(item.id) : setInvSelectedId(picked ? null : item.id))}
                    title={item.name}
                    style={{
                      position: "relative",
                      minWidth: 0,
                      aspectRatio: "1",
                      padding: 3,
                      background: picked ? C.panelHi : C.bg,
                      border: `2px solid ${RARITY[item.rarity].color}`,
                      boxShadow: picked ? `0 0 0 2px ${mergeMode ? C.green : C.bone}` : "none",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: mergeMode && !picked && mergeSelected.length >= 5 ? 0.4 : 1,
                    }}
                  >
                    {item.image ? (
                      <TilePicture item={item} />
                    ) : (
                      <span style={pixelFont(14, C.boneDim)}>?</span>
                    )}
                    {isWorn && (
                      <span style={{ ...pixelFont(6, C.bgDeep), position: "absolute", top: 0, right: 0, padding: 2, background: C.cyan }}>ON</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {mergeMode && (
          <div style={{ marginTop: 12 }}>
            <div style={{ ...textFont(16, C.boneDim), lineHeight: 1.1, marginBottom: 8 }}>
              Pick 5 items of the same rarity to fuse into 1 random item of the next rarity up. Wall holds only
              fuse with other wall holds. Legendary items can't be merged.
            </div>
            <div style={{ ...textFont(17, mergeError ? C.red : C.bone), marginBottom: 8 }}>
              {mergeSelected.length}/5 selected{mergeError ? ` — ${mergeError}` : ""}
            </div>
            <Btn onClick={doMerge} color={C.green} disabled={!canMerge} full>
              Merge
            </Btn>
          </div>
        )}

        {!mergeMode && selected && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
            <div
              style={{
                width: holdSize(selected) ? 112 : 76,
                height: 76,
                flexShrink: 0,
                boxSizing: "border-box",
                padding: 5,
                background: C.bgDeep,
                border: `2px solid ${RARITY[selected.rarity].color}`,
              }}
            >
              {holdSize(selected) ? (
                <BesideHand item={selected} width={98} height={62} />
              ) : (
                selected.image && (
                  <img
                    src={selected.image}
                    alt={selected.name}
                    style={{ width: "100%", height: "100%", objectFit: "contain", imageRendering: "pixelated" }}
                  />
                )
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ ...textFont(20, C.bone), lineHeight: 1 }}>
                {selected.name || `${selectedSlot?.label || selected.slot.toUpperCase()} TOKEN`}
              </div>
              <div style={{ ...pixelFont(8, RARITY[selected.rarity].color), margin: "6px 0 8px" }}>
                {RARITY[selected.rarity].label}
                {holdSize(selected) && <span style={{ color: C.bone }}> · {sizeText(holdSize(selected))}</span>}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {selectedSlot && (
                  <Btn small color={isWorn ? C.panelHi : C.cyan} onClick={() => wearItem(selected.slot, isWorn ? NOTHING : selected.id)}>
                    {selected.slot === "trainingTool" ? (isWorn ? "Take down" : "Hang up") : isWorn ? "Take off" : "Wear"}
                  </Btn>
                )}
                <Btn small color={C.gold} onClick={() => sellItem(selected)} disabled={isWorn || isPlaced}>
                  Sell — <CoinIcon size={11} /> {RARITY_SELL_PRICE[selected.rarity]}
                </Btn>
              </div>
              {(isWorn || isPlaced) && (
                <div style={{ ...textFont(15, C.boneDim), marginTop: 6 }}>
                  {isWorn ? "In use, so it can't be sold." : "Remove from the wall first to sell."}
                </div>
              )}
              {gift.includes(selected) && (
                <div style={{ marginTop: 10 }}>
                  <Btn small color={returning === selected.id ? C.red : C.cyan} onClick={giveBack}>
                    {returning === selected.id ? `Really give back all ${gift.length}?` : "Give the set back"}
                  </Btn>
                  <div style={{ ...textFont(15, C.boneDim), lineHeight: 1.1, marginTop: 6 }}>
                    A gift from Billy. All {gift.length} go back to him, also from your walls, for no coins.
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Panel>

      <div ref={titlesRef}>
        <Fold
          title="TITLES"
          note={`${earnedSet.size}/${TITLES.length}`}
          color={C.gold}
          open={titlesOpen}
          onToggle={() => setTitlesOpen(!titlesOpen)}
        >
          <XPBar pct={earnedSet.size / TITLES.length} color={C.gold} segments={TITLES.length} />
          <div style={{ display: "grid", gap: 6, marginTop: 12 }}>
            {[...earnedTitles, ...TITLES.filter((t) => !earnedSet.has(t.id))].map((t) => {
              const earned = earnedSet.has(t.id);
              const rarity = RARITY[t.rarity];
              const isEquipped = data.profile.equippedTitleId === t.id;
              return (
                <button
                  key={t.id}
                  disabled={!earned}
                  aria-pressed={isEquipped}
                  onClick={() => toggleEquip(t.id)}
                  style={{
                    padding: 10,
                    textAlign: "left",
                    background: isEquipped ? rarity.color : C.bgDeep,
                    border: "none",
                    borderLeft: `4px solid ${earned ? rarity.color : C.panelHi}`,
                    cursor: earned ? "pointer" : "default",
                  }}
                >
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={pixelFont(9, isEquipped ? C.bgDeep : earned ? C.bone : C.boneDim)}>
                      {earned ? "" : "🔒 "}
                      {t.name}
                    </span>
                    <span style={{ ...pixelFont(7, isEquipped ? C.bgDeep : rarity.color), whiteSpace: "nowrap" }}>{rarity.label}</span>
                  </span>
                  <span style={{ ...textFont(16, isEquipped ? C.bgDeep : C.boneDim), display: "block", lineHeight: 1.1, marginTop: 4 }}>
                    {t.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </Fold>
      </div>

      <Fold title="TRAINING XP" note={`${xpBreakdown.total} XP`} color={C.magenta} open={xpOpen} onToggle={() => setXpOpen(!xpOpen)}>
        {[
          ["Sessions & benchmarks logged", xpBreakdown.activity, `capped at ${DAILY_ACTIVITY_XP_CAP}/day — rest days count too`],
          ["New ranks reached", xpBreakdown.rankUps, `${RANK_UP_XP} XP each, once per new best`],
          ["Weeks trained", xpBreakdown.consistency, `${CONSISTENCY_XP_PER_WEEK} XP per distinct week active`],
          ["Weekly quests completed", xpBreakdown.quests, "varies per quest — see WEEKLY QUESTS above"],
        ].map(([label, val, note]) => (
          <div
            key={label}
            style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: `1px solid ${C.panelHi}` }}
          >
            <div>
              <div style={textFont(18, C.bone)}>{label}</div>
              <div style={textFont(15, C.boneDim)}>{note}</div>
            </div>
            <div style={pixelFont(11, C.magenta)}>+{val}</div>
          </div>
        ))}
      </Fold>

      <DataPanel data={data} persist={persist} />

      <div style={{ padding: "0 14px" }}>
        <Btn onClick={resetItems} color={confirmingReset ? C.red : C.panelHi} small>
          {confirmingReset ? "Tap again to confirm reset" : "Reset items"}
        </Btn>
        <div style={{ ...textFont(15, C.boneDim), lineHeight: 1.1, marginTop: 6 }}>
          Permanently clears all unlocked items and placed wall holds back to the starter set. Chests you've
          already opened don't come back. Doesn't touch your coins, benchmarks or training log.
        </div>
      </div>

      {reveal}
      </ClimberPage>
  );
}

/* --------------------------- STATS -------------------------------- */

function StatsTab({ data, bw, persist, rank, children }) {
  const [open, setOpen] = useState(null);
  const trophies = SCALE_ORDER.map((key) => {
    const scale = SCALES[key];
    const best = bestFor(data.entries, scale, bw);
    const share = best && tierIndex(scale, scale.metric(best, bw)) / (scale.tiers.length - 1);
    return { key, color: scale.color, level: best ? Math.min(3, Math.floor(share * 4)) : -1, picked: key === open };
  });
  const cards = useRef({});
  const visit = (key) => {
    playTone(392);
    setOpen(key);
    // Once it's open, or it would stop short.
    requestAnimationFrame(() => requestAnimationFrame(() => cards.current[key]?.scrollIntoView({ block: "start", behavior: isCalm() ? "auto" : "smooth" })));
  };
  const [bwEdit, setBwEdit] = useState(String(bw));

  const saveBw = () => {
    const v = parseFloat(bwEdit);
    if (!isNaN(v) && v > 0) {
      persist((prev) => ({ ...prev, profile: { ...prev.profile, bodyweight: v } }));
    }
  };

  const delEntry = (id) => {
    persist((prev) => ({ ...prev, entries: prev.entries.filter((e) => e.id !== id) }));
  };

  return (
    <Page
      def={ROOMS.stats}
      show={{ plaque: `RANK ${rank}`, trophies }}
      spots={SCALE_ORDER.map((key) => {
        const [x, y] = trophySpot(key);
        return <SceneSpot key={key} grid={ROOMS.stats.grid} label={`${SCALES[key].name} trophy`} box={[x - 17, y - 42, x + 17, y + 13]} onTap={() => visit(key)} />;
      })}
    >
      {children}
      <Panel style={{ padding: 12, marginBottom: 14 }}>
        <Field label="BODYWEIGHT (KG)">
          <div style={{ display: "flex", gap: 8 }}>
            <input
              style={inputStyle}
              inputMode="decimal"
              value={bwEdit}
              onChange={(e) => setBwEdit(e.target.value)}
            />
            <Btn onClick={saveBw} color={C.cyan} small>
              SET
            </Btn>
          </div>
        </Field>
        <div style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: C.boneDim }}>
          Every % below is calculated against this number.
        </div>
      </Panel>

      {[
        ["IN THE GYM", GYM_SCALES],
        ["FINGERS", FINGER_SCALES],
      ].map(([title, scales]) => (
        <div key={title}>
          <h2 style={{ ...pixelFont(10, C.boneDim), margin: "22px 2px 12px" }}>{title}</h2>
          {scales.map((k) => (
            <div key={k} ref={(el) => (cards.current[k] = el)} style={{ scrollMarginTop: `calc(${SAFE_TOP} + ${BAR_HEIGHT + 10}px)` }}>
              <ScaleCard
                scale={SCALES[k]}
                entries={data.entries}
                bw={bw}
                open={open === k}
                onToggle={() => setOpen(open === k ? null : k)}
                onAdd={(entry) => persist((prev) => ({ ...prev, entries: [...prev.entries, entry] }))}
                onDelete={delEntry}
              />
            </div>
          ))}
        </div>
      ))}
      <div style={{ ...textFont(15, C.boneDim), marginTop: 24, borderTop: `2px solid ${C.panel}`, paddingTop: 12, lineHeight: 1.5 }}>
        Ranks marked YOUR OWN SCALE are invented for motivation — they're not
        population data. The V-grade ladder is derived from a third-party
        reconstruction of Lattice's chart, converted with your assumed 0.90
        edge coefficient. Treat all of it as a training signal, not a ranking.
      </div>
    </Page>
  );
}

/* Types in one result for a benchmark. */
function EntryForm({ scale, onSave, onCancel }) {
  const [vals, setVals] = useState({});
  const [hand, setHand] = useState("R");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");

  const parsed = Object.fromEntries(scale.fields.map((f) => [f.id, parseFloat(vals[f.id])]));
  const isOk = scale.fields.every((f) => !isNaN(parsed[f.id]) && (f.max == null || (parsed[f.id] >= 0 && parsed[f.id] <= f.max)));
  const submit = () => {
    if (isOk) onSave({ id: uid(), scale: scale.key, date, hand: scale.hasHand ? hand : "", note, ...parsed });
  };

  return (
    <Panel style={{ padding: 12, background: C.bgDeep }}>
      {scale.fields.map((f) => (
        <Field key={f.id} label={f.label}>
          {f.options ? (
            <select style={inputStyle} aria-label={f.label} value={vals[f.id] ?? ""} onChange={(e) => setVals({ ...vals, [f.id]: e.target.value })}>
              <option value="">Pick one</option>
              {f.options.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <input
              style={inputStyle}
              aria-label={f.label}
              inputMode="decimal"
              step={f.step}
              value={vals[f.id] ?? ""}
              onChange={(e) => setVals({ ...vals, [f.id]: e.target.value })}
            />
          )}
        </Field>
      ))}

      {scale.hasHand && (
        <Field label="HAND">
          <div style={{ display: "flex", gap: 8 }}>
            {["R", "L"].map((h) => (
              <Btn
                key={h}
                small
                color={hand === h ? scale.color : C.panelHi}
                onClick={() => setHand(h)}
              >
                {h === "R" ? "RIGHT" : "LEFT"}
              </Btn>
            ))}
          </div>
        </Field>
      )}

      <Field label="DATE">
        <input
          type="date"
          style={inputStyle}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>

      <Field label="NOTE (readiness, conditions...)">
        <input
          style={inputStyle}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. 7/10 readiness, tendons fine"
        />
      </Field>

      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <Btn onClick={submit} color={scale.color} small>
          Save
        </Btn>
        <Btn onClick={onCancel} color={C.panelHi} small>
          Cancel
        </Btn>
      </div>
    </Panel>
  );
}

function ScaleCard({ scale, entries, bw, open, onToggle, onAdd, onDelete }) {
  const [adding, setAdding] = useState(false);

  const mine = entries
    .filter((e) => e.scale === scale.key)
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const isSplit = !!scale.splitByHand;

  const best = bestFor(entries, scale, bw);
  const bestMetric = best ? scale.metric(best, bw) : null;
  const ti = bestMetric != null ? tierIndex(scale, bestMetric) : 0;
  const tier = scale.tiers[ti];
  const next = scale.tiers[ti + 1];

  // Grades have no steps in between, so there the bar shows the whole ladder.
  const pct = scale.isGrade
    ? ti / (scale.tiers.length - 1)
    : next && bestMetric != null
    ? (bestMetric - tier.min) / (next.min - tier.min)
    : bestMetric != null
    ? 1
    : 0;

  // Per-hand breakdown (one-arm max tracks left/right separately)
  const bestR = isSplit ? bestForHand(entries, scale, bw, "R") : null;
  const bestL = isSplit ? bestForHand(entries, scale, bw, "L") : null;
  const metricR = bestR ? scale.metric(bestR, bw) : null;
  const metricL = bestL ? scale.metric(bestL, bw) : null;
  const tiR = metricR != null ? tierIndex(scale, metricR) : null;
  const tiL = metricL != null ? tierIndex(scale, metricL) : null;
  const maxTi = isSplit ? Math.max(tiR ?? -1, tiL ?? -1) : ti;

  return (
    <Panel style={{ padding: 14, marginBottom: 14 }} accent={open ? scale.color : null}>
      <div
        onClick={onToggle}
        style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}
      >
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontFamily: "'Press Start 2P', monospace",
              fontSize: 11,
              color: scale.color,
              marginBottom: 6,
            }}
          >
            {scale.name}
          </div>
          <div style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: C.boneDim }}>
            {scale.sub}
          </div>
        </div>
        <div
          style={{
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 10,
            color: C.boneDim,
            paddingLeft: 8,
          }}
        >
          {open ? "▲" : "▼"}
        </div>
      </div>

      {/* current rank */}
      <div style={{ marginTop: 14 }}>
        {isSplit ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {[
              ["RIGHT", metricR, tiR],
              ["LEFT", metricL, tiL],
            ].map(([label, m, tIdx]) => {
              if (m == null) {
                return (
                  <div key={label}>
                    <div style={{ fontFamily: "'VT323', monospace", fontSize: 15, color: C.boneDim, marginBottom: 6 }}>
                      {label}
                    </div>
                    <div style={{ fontFamily: "'VT323', monospace", fontSize: 17, color: C.boneDim }}>
                      No entries yet
                    </div>
                  </div>
                );
              }
              const t = scale.tiers[tIdx];
              const n = scale.tiers[tIdx + 1];
              const p = n ? (m - t.min) / (n.min - t.min) : 1;
              return (
                <div key={label}>
                  <div style={{ fontFamily: "'VT323', monospace", fontSize: 15, color: C.boneDim, marginBottom: 6 }}>
                    {label}
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                    <span
                      style={{
                        fontFamily: "'Press Start 2P', monospace",
                        fontSize: 11,
                        background: scale.color,
                        color: C.bgDeep,
                        padding: "6px 8px",
                      }}
                    >
                      {t.name}
                    </span>
                    <span style={{ fontFamily: "'VT323', monospace", fontSize: 22, color: C.bone }}>
                      {scale.fmt(m)}
                    </span>
                  </div>
                  <XPBar pct={p} color={scale.color} segments={10} />
                  <div style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.boneDim, marginTop: 5 }}>
                    {n ? `${scale.fmt(n.min - m)} to ${n.name}` : "Ladder maxed"}
                  </div>
                </div>
              );
            })}
          </div>
        ) : bestMetric == null ? (
          <div style={{ fontFamily: "'VT323', monospace", fontSize: 20, color: C.boneDim }}>
            No entries yet. Log one to get a rank.
          </div>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <span
                style={{
                  fontFamily: "'Press Start 2P', monospace",
                  fontSize: 14,
                  background: scale.color,
                  color: C.bgDeep,
                  padding: "8px 10px",
                }}
              >
                {tier.name}
              </span>
              {!scale.isGrade && (
                <span style={{ fontFamily: "'VT323', monospace", fontSize: 26, color: C.bone }}>
                  {scale.fmt(bestMetric)}
                </span>
              )}
              <span style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: C.boneDim }}>
                best · {scale.metricLabel.toLowerCase()}
              </span>
            </div>

            <div style={{ marginTop: 12 }}>
              <XPBar pct={pct} color={scale.color} segments={18} />
              <div
                style={{
                  fontFamily: "'VT323', monospace",
                  fontSize: 17,
                  color: C.boneDim,
                  marginTop: 6,
                }}
              >
                {next
                  ? `${(scale.gap || scale.fmt)(next.min - bestMetric)} to ${next.name}`
                  : "Ladder maxed. Nothing above this."}
              </div>
            </div>
          </>
        )}
      </div>

      {open && (
        <div style={{ marginTop: 18 }}>
          {scale.how && <div style={{ ...textFont(18, C.bone), lineHeight: 1.25, marginBottom: 12 }}>{scale.how}</div>}
          {/* source honesty tag */}
          <div
            style={{
              fontFamily: "'VT323', monospace",
              fontSize: 15,
              color: scale.sourceTone === "invented" ? C.gold : C.cyan,
              background: C.bgDeep,
              border: `2px solid ${scale.sourceTone === "invented" ? C.gold : C.cyan}`,
              padding: 8,
              marginBottom: 14,
              lineHeight: 1.4,
            }}
          >
            SOURCE: {scale.source}
          </div>

          {/* ladder */}
          <div style={{ marginBottom: 16 }}>
            {scale.tiers.map((t, i) => {
              const reached = isSplit ? i <= maxTi : bestMetric != null && i <= ti;
              const current = !isSplit && i === ti && bestMetric != null;
              const isR = isSplit && i === tiR;
              const isL = isSplit && i === tiL;
              return (
                <div
                  key={t.name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "7px 8px",
                    background: current ? scale.color : "transparent",
                    borderLeft: `4px solid ${reached ? scale.color : C.panelHi}`,
                    marginBottom: 2,
                  }}
                >
                  <span
                    style={{
                      fontFamily: "'Press Start 2P', monospace",
                      fontSize: 8,
                      color: current ? C.bgDeep : reached ? C.bone : C.boneDim,
                      flex: 1,
                    }}
                  >
                    {reached ? "" : "🔒 "}
                    {t.name}
                  </span>
                  {isSplit && (isR || isL) && (
                    <span style={{ display: "flex", gap: 4 }}>
                      {isR && (
                        <span
                          style={{
                            fontFamily: "'Press Start 2P', monospace",
                            fontSize: 7,
                            background: scale.color,
                            color: C.bgDeep,
                            padding: "2px 5px",
                          }}
                        >
                          R
                        </span>
                      )}
                      {isL && (
                        <span
                          style={{
                            fontFamily: "'Press Start 2P', monospace",
                            fontSize: 7,
                            background: C.bone,
                            color: C.bgDeep,
                            padding: "2px 5px",
                          }}
                        >
                          L
                        </span>
                      )}
                    </span>
                  )}
                  <span
                    style={{
                      fontFamily: "'VT323', monospace",
                      fontSize: 17,
                      color: current ? C.bgDeep : C.boneDim,
                    }}
                  >
                    {t.min > 0 ? scale.fmt(t.min) : "—"}
                  </span>
                </div>
              );
            })}
          </div>

          {/* add form */}
          {!adding ? (
            <Btn onClick={() => setAdding(true)} color={scale.color} full>
              + Log entry
            </Btn>
          ) : (
            <EntryForm
              scale={scale}
              onSave={(entry) => {
                onAdd(entry);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          )}

          {/* history */}
          {mine.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div
                style={{
                  fontFamily: "'Press Start 2P', monospace",
                  fontSize: 8,
                  color: C.boneDim,
                  marginBottom: 8,
                }}
              >
                HISTORY
              </div>
              {mine.map((e) => {
                const m = scale.metric(e, bw);
                return (
                  <div
                    key={e.id}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                      padding: "8px 0",
                      borderBottom: `1px solid ${C.panelHi}`,
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontFamily: "'VT323', monospace",
                          fontSize: 19,
                          color: C.bone,
                        }}
                      >
                        {scale.fmt(m)}
                        {e.hand ? ` · ${e.hand}` : ""}{" "}
                        <span style={{ color: C.boneDim, fontSize: 16 }}>{e.date}</span>
                      </div>
                      {e.note && (
                        <div
                          style={{
                            fontFamily: "'VT323', monospace",
                            fontSize: 16,
                            color: C.boneDim,
                            lineHeight: 1.3,
                          }}
                        >
                          {e.note}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => onDelete(e.id)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: C.red,
                        fontFamily: "'Press Start 2P', monospace",
                        fontSize: 8,
                        cursor: "pointer",
                        padding: 4,
                      }}
                    >
                      DEL
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

/* --------------------------- TIMER -------------------------------- */

const GRACE_SECONDS = 5;

/* Keeps the screen on while `active`. The browser drops the lock whenever the
   app is hidden, so it's requested again on return. Where wake lock is missing
   or refused (old browsers, low battery) everything just runs without it. */
const useWakeLock = (active) => {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return;
    let lock = null;
    let stopped = false;
    const acquire = async () => {
      if (document.hidden || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        // It may have stopped while the request was pending.
        if (stopped) next.release().catch(() => {});
        else lock = next;
      } catch {
        /* refused — screen may sleep as usual */
      }
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      if (lock) lock.release().catch(() => {});
    };
  }, [active]);
};

/* Text on the scoreboard grows with the page: `size` is in the scene's pixels. */
const boardText = (size, color) => ({ ...pixelFont(0, color), fontSize: `calc(min(100vw, ${PAGE_WIDTH}px) * ${size / 240})`, lineHeight: 1 });
function TimerTab({ data }) {
  const [work, setWork] = useState(7);
  const [rest, setRest] = useState(3);
  const [reps, setReps] = useState(6);
  const [sets, setSets] = useState(5);
  const [betweenSets, setBetweenSets] = useState(150);
  const [sound, setSound] = useState(true);

  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState("idle"); // idle | grace | hang | rest | setrest | done
  const [left, setLeft] = useState(0);
  const [rep, setRep] = useState(1);
  const [set, setSet] = useState(1);

  const audioRef = useRef(null);

  // Wall-clock timestamp (ms) for when the current phase's countdown hits
  // zero. The tick below derives `left` from this against Date.now() every
  // time it runs, rather than decrementing a counter — so the countdown
  // keeps counting in real time even if the tab is backgrounded or the app
  // is closed and reopened mid-phase, instead of silently pausing while no
  // interval callbacks fire.
  const endTimeRef = useRef(null);

  const beep = useCallback(
    (freq, dur = 0.09) => {
      if (!sound) return;
      try {
        if (!audioRef.current) {
          audioRef.current = new (window.AudioContext || window.webkitAudioContext)();
        }
        const ctx = audioRef.current;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "square";
        o.frequency.value = freq;
        g.gain.value = 0.06;
        o.connect(g);
        g.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + dur);
      } catch {
        /* audio unavailable — silent */
      }
    },
    [sound]
  );

  const reset = () => {
    setRunning(false);
    setPhase("idle");
    setLeft(0);
    setRep(1);
    setSet(1);
    endTimeRef.current = null;
  };

  const startPhase = (nextPhase, seconds) => {
    setPhase(nextPhase);
    setLeft(seconds);
    endTimeRef.current = Date.now() + seconds * 1000;
  };

  const start = () => {
    setRep(1);
    setSet(1);
    setRunning(true);
    startPhase("grace", GRACE_SECONDS);
    beep(220);
  };

  useEffect(() => {
    if (!running) return;

    const tick = () => {
      const remaining = Math.max(0, Math.round((endTimeRef.current - Date.now()) / 1000));

      if (remaining > 0) {
        if (remaining <= 3) beep(440, 0.05);
        setLeft(remaining);
        return;
      }

      // countdown hit zero — advance the phase
      if (phase === "grace") {
        startPhase("hang", work);
        beep(880);
        return;
      }

      if (phase === "hang") {
        if (rep >= reps) {
          if (set >= sets) {
            setRunning(false);
            setPhase("done");
            endTimeRef.current = null;
            beep(1200, 0.4);
            return;
          }
          startPhase("setrest", betweenSets);
          beep(660, 0.2);
          return;
        }
        startPhase("rest", rest);
        beep(330);
        return;
      }

      if (phase === "rest") {
        setRep(rep + 1);
        startPhase("hang", work);
        beep(880);
        return;
      }

      if (phase === "setrest") {
        setSet(set + 1);
        setRep(1);
        startPhase("hang", work);
        beep(880);
      }
    };

    const id = setInterval(tick, 1000);
    // Recompute the instant the tab/app becomes visible again instead of
    // waiting up to a second for the next tick, so resuming from
    // background shows the caught-up time immediately.
    const onVisible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [running, left, phase, rep, set, reps, sets, work, rest, betweenSets, beep]);

  useWakeLock(running);

  const phaseColor =
    phase === "grace"
      ? C.red
      : phase === "hang"
      ? C.magenta
      : phase === "rest"
      ? C.cyan
      : phase === "setrest"
      ? C.gold
      : C.boneDim;

  const phaseLabel =
    phase === "grace"
      ? "GET READY"
      : phase === "hang"
      ? "HANG"
      : phase === "rest"
      ? "REST"
      : phase === "setrest"
      ? "SET REST"
      : phase === "done"
      ? "DONE"
      : "READY";

  // Total seconds for whatever phase is active — drives the swipe-fill
  // below, which grows toward 100% as `left` approaches 0. Denominator is
  // (total - 1), not total, so the fill actually reaches the right edge on
  // the last displayed second instead of capping just short of it.
  const phaseTotal =
    phase === "grace" ? GRACE_SECONDS : phase === "hang" ? work : phase === "rest" ? rest : phase === "setrest" ? betweenSets : 0;
  const fillPct =
    phaseTotal > 1
      ? Math.min(100, Math.max(0, ((phaseTotal - left) / (phaseTotal - 1)) * 100))
      : phaseTotal === 1
      ? 100
      : 0;

  const { show, act, tapClimber } = useClimber(data, { cups: NO_CUPS, toolSize: [74, 36] });
  useEffect(() => {
    if (phase === "done") act("cheer");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  // Not spread: `show` reads the clock each time it's asked.
  Object.assign(show, { glow: phase === "idle" ? hexColor(C.gold) : hexColor(phase === "done" ? C.green : phaseColor), progress: fillPct / 100, hanging: phase === "hang" && running });
  const { view, grid } = ROOMS.timer;
  const { x0, x1, y0, y1 } = CELLAR.board;
  const [left0, top0] = viewPixel(view, [x0, y1, 0.13]);
  const [right0, bottom0] = viewPixel(view, [x1, y0, 0.13]);
  const [standX, standY] = viewPixel(view, [CELLAR.rigX, 0, CELLAR.z]);
  const face = phase === "idle" ? work : phase === "done" ? "NICE" : left;

  return (
    <Page
      def={ROOMS.timer}
      show={show}
      spots={
        <>
          <div
            style={{
              position: "absolute",
              left: `${(left0 / grid[0]) * 100}%`,
              top: `${(top0 / grid[1]) * 100}%`,
              width: `${((right0 - left0) / grid[0]) * 100}%`,
              height: `${((bottom0 - top0) / grid[1]) * 100}%`,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "space-evenly",
              paddingBottom: "4%",
              boxSizing: "border-box",
              pointerEvents: "none",
            }}
          >
            <span style={boardText(7, phase === "idle" ? C.gold : phase === "done" ? C.green : phaseColor)}>{phaseLabel}</span>
            <span role="timer" style={boardText(String(face).length > 3 ? 22 : 29, C.bone)}>{face}</span>
            <span style={{ ...boardText(5, C.boneDim), display: "flex", gap: "1.6em" }}>
              <span>
                REP <b style={{ fontWeight: "normal", color: C.bone }}>{rep}/{reps}</b>
              </span>
              <span>
                SET <b style={{ fontWeight: "normal", color: C.bone }}>{set}/{sets}</b>
              </span>
            </span>
          </div>
          <SceneSpot grid={grid} label="Your climber" box={[standX - 34, standY - 150, standX + 34, standY]} onTap={tapClimber} />
        </>
      }
    >
      <Panel style={{ padding: 14, marginBottom: 14 }} accent={phaseColor}>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            {!running && phase !== "done" && (
              <Btn onClick={start} color={C.magenta}>
                Start
              </Btn>
            )}
            {running && (
              <Btn onClick={() => setRunning(false)} color={C.gold}>
                Pause
              </Btn>
            )}
            {!running && phase !== "idle" && phase !== "done" && (
              <Btn onClick={() => setRunning(true)} color={C.green}>
                Resume
              </Btn>
            )}
            <Btn onClick={reset} color={C.panelHi}>
              Reset
            </Btn>
            <Btn onClick={() => setSound(!sound)} color={sound ? C.cyan : C.panelHi} small>
              {sound ? "🔊" : "🔇"}
            </Btn>
          </div>
      </Panel>

      <Panel style={{ padding: 14 }}>
        <div
          style={{
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 9,
            color: C.boneDim,
            marginBottom: 12,
          }}
        >
          PROTOCOL
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {[
            ["HANG (S)", work, setWork],
            ["REST (S)", rest, setRest],
            ["REPS / SET", reps, setReps],
            ["SETS", sets, setSets],
            ["SET REST (S)", betweenSets, setBetweenSets],
          ].map(([label, val, setter], i) => (
            <Field key={i} label={label}>
              <input
                style={inputStyle}
                inputMode="numeric"
                value={val}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setter(isNaN(v) ? 0 : v);
                }}
                disabled={running}
              />
            </Field>
          ))}
        </div>
        <div style={{ fontFamily: "'VT323', monospace", fontSize: 17, color: C.boneDim, lineHeight: 1.4 }}>
          Defaults are your endurance protocol: 5×6 at 7s on / 3s off, 50–60% of
          max load, 2–3 min between sets.
        </div>
      </Panel>
    </Page>
  );
}

/* ----------------------------- LOG -------------------------------- */

/* GitHub-style contribution grid — one column per week, one cell per
   day, colored by how many sessions were logged that day. A full year
   doesn't fit a phone screen, so the grid scrolls horizontally inside
   its own container instead of squeezing the rest of the page. */
const ACTIVITY_WEEKS = 53;
const MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const activityColor = (count) => {
  if (count <= 0) return C.panelHi;
  if (count === 1) return `${C.green}50`;
  if (count === 2) return `${C.green}9A`;
  return C.green;
};

function ActivityGrid({ sessions }) {
  const byDate = {};
  sessions.forEach((s) => {
    byDate[s.date] = (byDate[s.date] || 0) + 1;
  });

  const todayD = new Date(today() + "T00:00:00");
  const end = new Date(todayD);
  end.setDate(end.getDate() + (6 - end.getDay()));
  const start = new Date(end);
  start.setDate(start.getDate() - (ACTIVITY_WEEKS * 7 - 1));

  const weeks = [];
  const cursor = new Date(start);
  for (let w = 0; w < ACTIVITY_WEEKS; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = localDateStr(cursor);
      days.push({
        date: dateStr,
        count: byDate[dateStr] || 0,
        future: cursor > todayD,
        isFirstOfMonth: cursor.getDate() === 1,
        month: cursor.getMonth(),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(days);
  }

  let lastMonth = -1;
  const monthLabels = weeks.map((days) => {
    const marker = days.find((d) => d.isFirstOfMonth);
    if (marker && marker.month !== lastMonth) {
      lastMonth = marker.month;
      return MONTH_ABBR[marker.month];
    }
    return "";
  });

  return (
    <div style={{ overflowX: "auto", paddingBottom: 6 }}>
      <div style={{ display: "flex", gap: 3, width: "max-content" }}>
        {weeks.map((days, wi) => (
          <div key={wi} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div
              style={{
                height: 12,
                fontFamily: "'VT323', monospace",
                fontSize: 11,
                color: C.boneDim,
                whiteSpace: "nowrap",
              }}
            >
              {monthLabels[wi]}
            </div>
            {days.map((day) => (
              <div
                key={day.date}
                title={day.future ? "" : `${day.date} — ${day.count} session${day.count === 1 ? "" : "s"}`}
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 2,
                  background: day.future ? "transparent" : activityColor(day.count),
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 8 }}>
        <span style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.boneDim }}>Less</span>
        {[0, 1, 2, 3].map((lvl) => (
          <div key={lvl} style={{ width: 11, height: 11, borderRadius: 2, background: activityColor(lvl) }} />
        ))}
        <span style={{ fontFamily: "'VT323', monospace", fontSize: 14, color: C.boneDim }}>More</span>
      </div>
    </div>
  );
}

const formatDayHeader = (dateStr) => {
  const d = new Date(dateStr + "T00:00:00");
  return d
    .toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
    .toUpperCase();
};

const LOG_DAYS_PER_PAGE = 5;

/* One line on what was done. */
const sessionSummary = (s) => {
  const tops = topsOf(s);
  const best = Math.max(-1, ...(s.climbs || []).filter(isTop).map((c) => c.g));
  return [
    s.plan && GYM_PLANS[s.plan]?.name.toLowerCase(),
    s.sets && s.reps && `${s.sets}×${s.reps}`,
    s.load,
    s.minutes && `${s.minutes} min`,
    tops > 0 && `${tops} sent`,
    best >= 0 && `best V${best}`,
  ].filter(Boolean);
};

function LogTab({ data, persist, onGym }) {
  const [form, setForm] = useState({
    date: today(),
    type: "MAX HANGS",
    sets: "",
    reps: "",
    load: "",
    minutes: "",
    sent: "",
    readiness: 7,
    note: "",
  });
  const isGym = isGymSession(form);
  const isRest = form.type === "REST";
  const [page, setPage] = useState(0);

  // The flags over the camp: one for each day of this week, Sunday first.
  const { show, act, tapClimber } = useClimber(data, { cups: NO_CUPS });
  const trained = new Set(data.sessions.filter((s) => s.type !== "REST").map((s) => s.date));
  show.week = Array.from({ length: 7 }, (_, d) => {
    const day = new Date();
    day.setDate(day.getDate() - day.getDay() + d);
    return trained.has(localDateStr(day));
  });
  const [standX, standY] = viewPixel(ROOMS.log.view, CAMP_PLACE);

  const add = () => {
    const { sets, reps, load, minutes, sent, ...rest } = form;
    const s = { id: uid(), ...rest, ...(isRest ? {} : isGym ? { minutes, sent } : { sets, reps, load }) };
    persist((prev) => ({ ...prev, sessions: [s, ...prev.sessions] }));
    setForm({ ...form, sets: "", reps: "", load: "", minutes: "", sent: "", note: "" });
    setPage(0);
    act("cheer");
    toTop();
  };

  const del = (id) =>
    persist((prev) => ({ ...prev, sessions: prev.sessions.filter((s) => s.id !== id) }));

  const sessions = [...data.sessions].sort((a, b) => (a.date < b.date ? 1 : -1));
  const grouped = {};
  sessions.forEach((s) => {
    (grouped[s.date] = grouped[s.date] || []).push(s);
  });
  const dates = Object.keys(grouped).sort((a, b) => (a < b ? 1 : -1));
  const pageCount = Math.max(1, Math.ceil(dates.length / LOG_DAYS_PER_PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const pageDates = dates.slice(safePage * LOG_DAYS_PER_PAGE, safePage * LOG_DAYS_PER_PAGE + LOG_DAYS_PER_PAGE);

  return (
    <Page
      def={ROOMS.log}
      show={show}
      spots={<SceneSpot grid={ROOMS.log.grid} label="Your climber" box={[standX - 38, standY - 135, standX + 40, standY + 4]} onTap={tapClimber} />}
    >
      <button
        className="cq-btn"
        onClick={onGym}
        style={{ ...menuPanel, background: C.panel, borderColor: C.magenta, width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 12, marginBottom: 14, cursor: "pointer", textAlign: "left" }}
      >
        <MenuIcon name="power" color={C.magenta} />
        <span style={{ flex: 1 }}>
          <span style={{ ...pixelFont(10, C.magenta), display: "block", marginBottom: 6 }}>{data.gymSession ? "SESSION RUNNING" : "AT THE GYM?"}</span>
          <span style={{ ...textFont(17, C.boneDim), lineHeight: 1.05, display: "block" }}>
            {data.gymSession ? "Go back to your gym session." : "Start a guided gym session. It logs itself when you finish."}
          </span>
        </span>
        <span style={pixelFont(10, C.bone)}>▶</span>
      </button>
      <Panel style={{ padding: 14, marginBottom: 14 }}>
        <div
          style={{
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 9,
            color: C.magenta,
            marginBottom: 14,
          }}
        >
          NEW SESSION
        </div>

        <Field label="TYPE">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {SESSION_TYPES.map((t) => (
              <Btn
                key={t}
                small
                color={form.type === t ? C.magenta : C.panelHi}
                onClick={() => setForm({ ...form, type: t })}
              >
                {t}
              </Btn>
            ))}
          </div>
        </Field>

        <Field label="DATE">
          <input
            type="date"
            style={inputStyle}
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
        </Field>

        {!isRest && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {(isGym
              ? [
                  ["minutes", "MINUTES"],
                  ["sent", "CLIMBS SENT"],
                ]
              : [
                  ["sets", "SETS"],
                  ["reps", "REPS / SET"],
                ]
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                <input style={inputStyle} inputMode="numeric" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
              </Field>
            ))}
          </div>
        )}

        {!isRest && !isGym && (
          <Field label="LOAD">
            <input
              style={inputStyle}
              value={form.load}
              onChange={(e) => setForm({ ...form, load: e.target.value })}
              placeholder="e.g. bodyweight, +20kg, 13kg assist"
            />
          </Field>
        )}

        <Field label={`READINESS — ${form.readiness}/10`}>
          <input
            type="range"
            min="1"
            max="10"
            value={form.readiness}
            onChange={(e) => setForm({ ...form, readiness: parseInt(e.target.value, 10) })}
            style={{ width: "100%", accentColor: C.gold }}
          />
        </Field>

        <Field label="NOTE">
          <input
            style={inputStyle}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder="how the fingers felt, pump, anything off"
          />
        </Field>

        <Btn onClick={add} color={C.magenta} full>
          Save session
        </Btn>
      </Panel>

      <Panel style={{ padding: 14, marginBottom: 14 }}>
        <div
          style={{
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 9,
            color: C.green,
            marginBottom: 12,
          }}
        >
          ACTIVITY
        </div>
        <ActivityGrid sessions={sessions} />
      </Panel>

      {dates.length === 0 ? (
        <Panel style={{ padding: 20, textAlign: "center" }}>
          <div style={{ fontFamily: "'VT323', monospace", fontSize: 20, color: C.boneDim }}>
            No sessions logged. Train something.
          </div>
        </Panel>
      ) : (
        pageDates.map((date) => (
          <Panel key={date} style={{ padding: 12, marginBottom: 8 }}>
            <div
              style={{
                fontFamily: "'Press Start 2P', monospace",
                fontSize: 9,
                color: C.gold,
                marginBottom: 10,
              }}
            >
              {formatDayHeader(date)}
            </div>
            {grouped[date].map((s, i) => {
              const parts = sessionSummary(s);
              return (
                <div
                  key={s.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    paddingTop: i > 0 ? 10 : 0,
                    marginTop: i > 0 ? 10 : 0,
                    borderTop: i > 0 ? `1px solid ${C.panelHi}` : "none",
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontFamily: "'Press Start 2P', monospace",
                        fontSize: 9,
                        color: C.cyan,
                        marginBottom: 6,
                      }}
                    >
                      {s.type}
                    </div>
                    {parts.length > 0 && (
                      <div style={{ fontFamily: "'VT323', monospace", fontSize: 19, color: C.bone }}>
                        {parts.join(" · ")}
                      </div>
                    )}
                    <div style={{ fontFamily: "'VT323', monospace", fontSize: 17, color: C.gold }}>
                      readiness {s.readiness}/10
                    </div>
                    {s.note && (
                      <div
                        style={{
                          fontFamily: "'VT323', monospace",
                          fontSize: 17,
                          color: C.boneDim,
                          lineHeight: 1.3,
                          marginTop: 4,
                        }}
                      >
                        {s.note}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => del(s.id)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: C.red,
                      fontFamily: "'Press Start 2P', monospace",
                      fontSize: 8,
                      cursor: "pointer",
                      padding: 4,
                    }}
                  >
                    DEL
                  </button>
                </div>
              );
            })}
          </Panel>
        ))
      )}

      {pageCount > 1 && (
        <Panel style={{ padding: 10, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Btn small disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
            Prev
          </Btn>
          <div style={{ fontFamily: "'VT323', monospace", fontSize: 17, color: C.boneDim }}>
            Page {safePage + 1} / {pageCount}
          </div>
          <Btn small disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
            Next
          </Btn>
        </Panel>
      )}
    </Page>
  );
}

/* ------------------------- CHARTS' ROOM ----------------------------- */
/* The best of each day, as stars: earliest on the left, best at the top. */
const CONSTELLATION_STARS = 9;
const constellation = (scale, entries, bw) => {
  const days = {};
  for (const e of entries) if (e.scale === scale.key) days[e.date] = Math.max(days[e.date] ?? -Infinity, scale.metric(e, bw));
  const values = Object.keys(days).sort().slice(-CONSTELLATION_STARS).map((d) => days[d]);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return values.map((v, i) => [i / Math.max(1, values.length - 1), high > low ? 0.08 + (0.87 * (v - low)) / (high - low) : 0.5]);
};
// What's up there before there's anything to show: a mountain, roughly.
const FIRST_STARS = [[0, 0.1], [0.17, 0.42], [0.27, 0.3], [0.48, 0.95], [0.62, 0.55], [0.72, 0.66], [1, 0.08]];

function ChartsPage({ data, bw }) {
  const skies = SCALE_ORDER.map((key) => ({ color: SCALES[key].color, name: SCALES[key].name, points: constellation(SCALES[key], data.entries, bw) })).filter((s) => s.points.length > 1);
  const [turn, setTurn] = useState(0);
  const at = useRef(null);
  useEffect(() => {
    at.current = performance.now() + (turn ? 0 : 500);
  }, [turn]);
  const sky = skies.length ? skies[turn % skies.length] : { color: C.gold, name: "NO STARS YET", points: FIRST_STARS };
  const show = {
    ...sky,
    get since() {
      return Math.max(0, (performance.now() - at.current) / 1000);
    },
  };
  return (
    <Page
      def={ROOMS.charts}
      show={show}
      spots={
        <SceneSpot
          grid={ROOMS.charts.grid}
          label={skies.length > 1 ? "Next constellation" : "Your constellation"}
          box={[30, 60, 210, 165]}
          onTap={() => {
            playTone(523.25);
            setTurn(turn + 1);
          }}
        />
      }
    >
      <div style={{ ...textFont(18, C.boneDim), lineHeight: 1.1, margin: "0 2px 14px" }}>
        {skies.length > 1 ? "Your results, as stars. Tap the sky for the next one." : skies.length ? "Your results, as stars." : "Log a benchmark on two days and it gets its own constellation."}
      </div>
      <ChartsTab data={data} bw={bw} />
    </Page>
  );
}

/* ---------------------------- CHARTS ------------------------------ */

const PixelDot = ({ cx, cy, fill }) => (
  <rect x={cx - 3} y={cy - 3} width={6} height={6} fill={fill} />
);

function ChartsTab({ data, bw }) {
  return (
    <div>
      {SCALE_ORDER.map((k) => {
        const scale = SCALES[k];
        const filtered = data.entries.filter((e) => e.scale === k);
        const isSplit = !!scale.splitByHand;

        let rows;
        if (isSplit) {
          // merge by date so R and L can share an x-axis; missing side = gap
          const byDate = {};
          filtered
            .sort((a, b) => (a.date < b.date ? -1 : 1))
            .forEach((e) => {
              if (!byDate[e.date]) byDate[e.date] = { date: e.date };
              const v = parseFloat(scale.metric(e, bw).toFixed(1));
              if (e.hand === "R") byDate[e.date].r = v;
              else if (e.hand === "L") byDate[e.date].l = v;
            });
          rows = Object.values(byDate)
            .sort((a, b) => (a.date < b.date ? -1 : 1))
            .map((r) => ({ ...r, date: r.date.slice(5) }));
        } else {
          rows = filtered
            .sort((a, b) => (a.date < b.date ? -1 : 1))
            .map((e) => ({
              date: e.date.slice(5),
              v: parseFloat(scale.metric(e, bw).toFixed(1)),
            }));
        }

        return (
          <Panel key={k} style={{ padding: 14, marginBottom: 14 }}>
            <div
              style={{
                fontFamily: "'Press Start 2P', monospace",
                fontSize: 10,
                color: scale.color,
                marginBottom: 4,
              }}
            >
              {scale.name}
            </div>
            <div
              style={{
                fontFamily: "'VT323', monospace",
                fontSize: 16,
                color: C.boneDim,
                marginBottom: isSplit ? 6 : 12,
              }}
            >
              {scale.metricLabel} · {scale.unit}
            </div>

            {isSplit && (
              <div style={{ display: "flex", gap: 16, marginBottom: 10 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 18, height: 3, background: scale.color, display: "inline-block" }} />
                  <span style={{ fontFamily: "'VT323', monospace", fontSize: 15, color: C.boneDim }}>
                    RIGHT
                  </span>
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      width: 18,
                      height: 3,
                      background: `repeating-linear-gradient(90deg, ${C.bone} 0 4px, transparent 4px 7px)`,
                      display: "inline-block",
                    }}
                  />
                  <span style={{ fontFamily: "'VT323', monospace", fontSize: 15, color: C.boneDim }}>
                    LEFT
                  </span>
                </span>
              </div>
            )}

            {filtered.length < 2 ? (
              <div
                style={{
                  fontFamily: "'VT323', monospace",
                  fontSize: 19,
                  color: C.boneDim,
                  padding: "20px 0",
                }}
              >
                {filtered.length === 0
                  ? "No data yet."
                  : "One point so far. Log another to draw a line."}
              </div>
            ) : (
              <div style={{ height: 180 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={{ top: 5, right: 8, bottom: 0, left: -20 }}>
                    <CartesianGrid stroke={C.panelHi} strokeDasharray="2 3" />
                    <XAxis
                      dataKey="date"
                      stroke={C.boneDim}
                      tick={{ fontFamily: "'VT323', monospace", fontSize: 14, fill: C.boneDim }}
                    />
                    <YAxis
                      stroke={C.boneDim}
                      domain={["dataMin - 5", "dataMax + 5"]}
                      tick={{ fontFamily: "'VT323', monospace", fontSize: 14, fill: C.boneDim }}
                    />
                    <Tooltip
                      contentStyle={{
                        background: C.bgDeep,
                        border: `2px solid ${scale.color}`,
                        borderRadius: 0,
                        fontFamily: "'VT323', monospace",
                        fontSize: 16,
                        color: C.bone,
                      }}
                      labelStyle={{ color: C.boneDim }}
                    />
                    {isSplit ? (
                      <>
                        <Line
                          type="linear"
                          dataKey="r"
                          name="Right"
                          stroke={scale.color}
                          strokeWidth={3}
                          dot={<PixelDot fill={scale.color} />}
                          activeDot={<PixelDot fill={C.bone} />}
                          connectNulls
                          isAnimationActive={false}
                        />
                        <Line
                          type="linear"
                          dataKey="l"
                          name="Left"
                          stroke={C.bone}
                          strokeWidth={3}
                          strokeDasharray="6 4"
                          dot={<PixelDot fill={C.bone} />}
                          activeDot={<PixelDot fill={C.bone} />}
                          connectNulls
                          isAnimationActive={false}
                        />
                      </>
                    ) : (
                      <Line
                        type="linear"
                        dataKey="v"
                        stroke={scale.color}
                        strokeWidth={3}
                        dot={<PixelDot fill={scale.color} />}
                        activeDot={<PixelDot fill={C.bone} />}
                        isAnimationActive={false}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
