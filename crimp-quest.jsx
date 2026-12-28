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
};

/* ---------------------------- SCALES ------------------------------ */
/* Each scale carries a `source` so invented tiers never masquerade
   as real data. */

const SCALES = {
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

const SCALE_ORDER = ["repeaters", "twoArm", "oneArm", "pinch"];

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

/* Four independent chest tiers, each earned a different way:
   - DAILY: earned by logging your first session of a calendar day.
     Can't drop legendary — this is the low-stakes, frequent chest.
   - STANDARD: earned per Training Level gained, plus a bonus for
     fully completing a week's 5 quests. The "normal" chest.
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
  basement: { key: "basement", label: "BASEMENT", unlockLevel: 5 },
  beachside: { key: "beachside", label: "BEACHSIDE", unlockLevel: 10 },
  mountaintop: { key: "mountaintop", label: "MOUNTAIN TOP", unlockLevel: 15 },
  space: { key: "space", label: "SPACE", unlockLevel: 20 },
};
const WALL_ORDER = ["backyard", "basement", "beachside", "mountaintop", "space"];

const GEAR_CATALOG = {
  shoes: {
    common: [
      {
        id: "rental",
        name: "Rental Shoe",
        image: "data:image/png;base64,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",
      },
      {
        id: "bd_focus",
        name: "Black Diamond Focus",
        image: "data:image/png;base64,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",
      },
      {
        id: "la_sportiva_stick_kit",
        name: "La Sportiva Stick Kit",
        image: "data:image/png;base64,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4i1XK/b/wLD6a4Z//oY7I6Dl+y+Y8lxxq8lA+ovwatt2Up/de/xAZqO27qVmLAhI2oaIMqLRQZeTvHbHAUTCRofRjJaTndfKWD5JKhO7g13nMHe1xVtPGDJXGEYe1zT9gcC1S7huitAUsJTL4FP1E50Mx4tze2E+f9nSR1b6XDywrFpcsNP8fM7LKBm752QreVcubps6OwxWAts4CNcQmgJh1MUv78nRIIeOCKh5accUC6i41sobA56/P0nL9Q3s3WRYcnWZbL2PLKfpfVjiXRtQeMyruiFMxKFKfJrsou86kMmq/I5jhINWJVAldn49viaoxJ3DwegwInNGe/XZcanGEzUIi2/x6X2qnsSlhvBxReZPHEYe1xyr3E/sPXVAKmrtWWaAGAogLYddt88cZyYH6MPLK7EHoBDFO8/hwbeysznTLwABmHybf8r/paFyj+E49SDU+OkYjHCrf2+7/eCMbSdb0mQwM6nibpO3/QogJSF16d73BpCKWnuWGZtxGMxs7haCUA3w+h1jANXYU9GRgvSRpCQU+wapr2ut7jbvGSCTVbWapDetTCmN40wc61N+gVe+XpzVuWeycvveB0AqautZNO1O43AgljaUsXGNwnEESmleu+PAUfutxJ6KhQC0fb743gcykyrW4zqV34IV0thTIB0uF8OrX5k5nQBY+a0su3/V9/4EMlntPUvMTPHGciyMMjO+m7icBs/2ODB4EDnUf+q33ZOt9u6FxggLS0vMeIpR+ZcL10lUry9asqfx2raffWA51FRTTTXVVFNNNdVUU0011VRTTTW9k/4fvhKta1saNQIAAAAASUVORK5CYII=",
      },
      {
        id: "wild_climb_pantera_v2",
        name: "Wild Climb Pantera V2",
        image: "data:image/png;base64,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",
      },
    ],
    legendary: [
      {
        id: "drago",
        name: "La Sportiva Drago",
        image: "data:image/png;base64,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",
      },
      {
        id: "scarpa_drago_lv",
        name: "Scarpa Drago LV",
        image: "data:image/png;base64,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",
      },
    ],
    rare: [
      {
        id: "ocun_sigma",
        name: "Ocun Sigma",
        image: "data:image/png;base64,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",
      },
      {
        id: "la_sportiva_miura",
        name: "La Sportiva Miura",
        image: "data:image/png;base64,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",
      },
      {
        id: "la_sportiva_tarantula",
        name: "La Sportiva Tarantula",
        image: "data:image/png;base64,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",
      },
      {
        id: "scarpa_zenit",
        name: "Scarpa Zenit",
        image: "data:image/png;base64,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",
      },
    ],
    epic: [
      {
        id: "boreal_mutant",
        name: "Boreal Mutant",
        image: "data:image/png;base64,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",
      },
      {
        id: "la_sportiva_instinct_vsr",
        name: "La Sportiva Instinct VSR",
        image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAACXBIWXMAAAsTAAALEwEAmpwYAAAE7mlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgOS4xLWMwMDIgNzkuNzhiNzYzOCwgMjAyNS8wMi8xMS0xOToxMDowOCAgICAgICAgIj4gPHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj4gPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9IiIgeG1sbnM6eG1wPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1sbnM6eG1wTU09Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC9tbS8iIHhtbG5zOnN0RXZ0PSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvc1R5cGUvUmVzb3VyY2VFdmVudCMiIHhtcDpDcmVhdG9yVG9vbD0iQWRvYmUgUGhvdG9zaG9wIDI2LjUgKFdpbmRvd3MpIiB4bXA6Q3JlYXRlRGF0ZT0iMjAyNi0wNy0xN1QxOToxOToxNiswMzowMCIgeG1wOk1vZGlmeURhdGU9IjIwMjYtMDctMTdUMTk6MjA6MDErMDM6MDAiIHhtcDpNZXRhZGF0YURhdGU9IjIwMjYtMDctMTdUMTk6MjA6MDErMDM6MDAiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIiB4bXBNTTpJbnN0YW5jZUlEPSJ4bXAuaWlkOmEzNzA4OGUzLTA5MGUtNGI0MC04N2UzLTRlYTEyNjEzZWNlZiIgeG1wTU06RG9jdW1lbnRJRD0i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",
      },
    ],
  },
  harness: {
    rare: [
      {
        id: "ct_wall",
        name: "Climbing Technology Wall",
        image: "data:image/png;base64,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",
      },
      {
        id: "bd_momentum",
        name: "Black Diamond Momentum",
        image: "data:image/png;base64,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",
      },
    ],
    epic: [
      {
        id: "igazu_epic",
        name: "Edelrid Igazu",
        image: "data:image/png;base64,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",
      },
    ],
    common: [
      {
        id: "rental_harness",
        name: "Rental Harness",
        image: "data:image/png;base64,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",
      },
      {
        id: "via_ferrata_harness",
        name: "Via Ferrata Harness",
        image: "data:image/png;base64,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",
      },
    ],
    legendary: [
      {
        id: "petzl_astro_bod",
        name: "Petzl Astro Bod",
        image: "data:image/png;base64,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",
      },
    ],
  },
  chalk: {
    common: [
      {
        id: "temu_chalk_bag",
        name: "Chalk Bag From Temu",
        image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAAuCAYAAABjwOorAAAAAXNSR0IArs4c6QAACyVJREFUaIHtmU2PJUdWhp8TEZl5q+qW+7Oqq8rtaTxiWnIbjDzSWEIWbBAba9jD30Biyw8YseQnoJEGxAKJWZgFbGblkaalsWikskxjd1PdXYXL1fV18yNOHBaRmffe/hjs7kICySGVSnkjMzJOvOe85z0n4bvx3fhu/G8OucjFbu780M7rU7yU4BNePI+ffPrSd2xt3jHxgUePfn2h+wAIF7XQ1au3rSgqNqdTipCXffxk/4X33vrehwYwq48J4rmx9Y49efxvF2rchRkGcOPGderzGk0KgHhh5+b7NsybtoCn7U4wjRRhjWQNli50G/ndL5vYufGBiTcmK1XelKX+fwQg2vL9kowUs0EJA9dPpOX7NCmFCxi+34ASIzze/9WFIvbCxba337Wm6Xhz6yYA3nk0KStV9dy9iWzoV4dPqSZriCSC88zqmpXJBO/8klEAXx8dURQVs9lTHu/fk43NO7Y6DXzx7xcXay/0gVCt0cYTuhgRJ9Rtw6SsOD47W7pPNYFk6IqyIqWIE+F0dkoIJXXTjveKE7o2H8J0OuW8no1zB/v35Nbq+8/4wOsN99IJWT68OMSNE5qmpmnqca5p5wbEGPE+oJZG90UMS/N9q6bstrKAZnuxxPhCxNr6BBC+Pj7C/ab3tdk4Ec95zGgmDIfkOAPM+rjr7RIzkoETaLtmXKooKnZuvm97D+9eiIUvpSONken6JULwmCWc9yRVVLM7hVAym50zmUzy/f3vwxAfcGTuOD874cqlK/3vnth2IMbJyTFbm3fs8f49iekMf4GgPeeKb731npXFhNXJFO8FxBBxo3EAVTVBnDCdTsfnQlEA4H0APF5cfk4jybILtzHSNT1KJhRlIIR8MA8eXGySfs6wGJVJtTpeV9UK1WRCVa1glqgma4SiHONnZZKNFHGEoiAUFdVkglkikZE1FO8LVldWEcmvNEsEV4wuC+C859ZvXQyJLBm2vf2uXb50nRACyRlt7GiaGWfnx7RtQyhKUoo0TWa0NkZmdQ2WDzsUJZiiscN5jyMjBfDkYI+Dr/bHaxFHNVkjxYYbW+8YwBf/cVeS6kXYtRxjyXqWEkdwgbapaXv2mzEjGZga0geDIzNb8AXrb6yjMVKWFZpmOHGk/tiuXb4OwNfHR5glfCjz+1Jkff0qJyeH4x401rx96wO7/8Unr+WaLyWPqiyp65q/+Ms/z5uYneN8jqPg50BHTfzVT/4a1YQTIUalqlZomllOzj2la+wAeHp8zNXLV1BNiBMSmWgWx82d73P/i09ex65lVxQzYoxgaVQMTT3j73/6D5zOTvnHn3/M3pMn/OxvPyamlo//6V8AsGSYJVQTXexo6ppJWSE92ai2+FBw5Y3L+ZDMiKnFiWQEJbB143cNYO/Rrnz2+e5rGfWcYcOInaJJMc1x3EWhix4WxGpwJbO6XkIvFB7vBO8dXYx45wnBE0Igds2I0tOTp1TFhGSGA4oigM1jS3We8C/EsCGwB5kkXmjOT/jTP/tjrl1Z5aOP/pCdrWv8yUcf0rYNP/7xH9G28yRrydBkiBM06TgXO6UoCxBjbXVKSpFkRlKleIH+VGnZ2b79Wuw4QrC1ecema+tLk94Lf/c3P8+a8Jkx0L2IQ5zgnSfGSFFULEp6TYr3DsRlw6P0azt8CLRtjr3FOBPx6GuS/gJik7me6+l7uvoGbcyKIrFcgUifgGNU3piuo0kRJ8SuIcZIKEqcC2iMIB6NkaIsWF3LjHh4tI8lKEJBKIolLVlVE5wUF2PY4NeWcmBbMhLge+YCcJLnvO9RCgUuZIJIJiN6oSiJbUcXO5wLdD0jel+AJa5cukZK+fAGtlyMsb2HdyVZx87Oqyfr0bBQOhKgFplUK5g4HKD9SbpeoYee8pMqsWsoQkEyoQgFPgRCUdK2HWlhcSeGcyGnAF/QtQ3hGYpPeN7c+dGSIWavnqwFsj4ET1GsYBbxEnDeo8kovKONEb+gGJJmt0smFN4hPruac3mzqi3e+cx6/W8pzUWyJuP8/JhJuUZRBswST4+PMRTnQl9RKDF2TCaTV9KR/aF6QigwzWglMjk4MTQpwc/rJicyasOip/rY5ZzUxY6UIt6XdM8QzlDfORGkJ57BjUUcDkVjpIs1beyIanjJgvpVhoMsfCEzU9N2eCdoMkIIiDi8d2gykgmdJkTytWoimWWNOCzolnNSShHVFvEeH0JG0Xss2ejeZgnxgcPDXTn8r11ZKVYAUKBrGjY273zrWHOQCWNgCNOIJsM7oe2UqJqrYic5VsSIqrg+1/kQ+voqJ2dM6TSNaFqvYjTOXdGSYT2C4oTTsxOAUX083PuV0DeNlIzZ1evfLq9lw/qXmMZceiycaPA+yysTsB7Jfl6cYKqEwiOST0Z7o5LlfYS+x+hDpv7BJb3zYwkj3pOsA1Nu/+APDODgYFeGNdQiK+Ulrm28Yze2vxlTuuEls3qWexUpKwLr8xRAp2nMY0O82cKcmSPGmGussshyzFI2RtNILjDvVMUFBIfKOeE5nZ3yg9/+cNy84Dk42JW2e4qXgPd8o5rNAezt3RVzAbV5Mh5czizh+msn2Wjt0dRB/MZufghNk9EUR2w7LBlN0+BDwLmQkXqmkaIGJsr+/qfiBaJ23Nh6x4IvMPJBHBzsShEmaFTqumZj845tb79nL5NeYx7rujPq+mz8wZKN8aY2J4whaQ/5LXjfH4SM86E3AnIMlUWFxrgkAuifye9pR2334MFdQRu6qCStcc7Y2Mib/8+9X0oXa6LmCqFparo4j83FMR7d5vZtE9ZYLSeIF2LsKEORqb9v1Hgfcv0kLqNnA4XbGHtRc3oYDPdOSKq5ohYZY+/o6RFXr1xHY0fdHj+Xqzau/Y4NBa2hePGsTy/x2ee/WLpva/OHFgI0MRfEB/v3BBZE8P6jXdneftdwBXXbMSlXlrRhKIqs3PvGjjiPJR1dsOypHCCqLvc2+lhLLqN0ePQ1V69cX1j9BbnKtZjmNCLeo6Ycn58tfQvIG7Rnu+j58cULpaNtDEmBOGg4cn4bEBhU/bD54VqTknq0gvekqKMk06S5aWqJk9PcLxk04mx2nt3vmXFwsCuTtYbklDIUHOzfk80ruYXnw1wgN11Gqgi5/Bly3pJh+492pawEQfGSjRtYMPYEkRV9t2TkgGQix09SxXtBLY1uOfx1sR7Ril1DtbLKy8aDLz8TL4Gul2Of3vtn2Xt4V9q6pmvOcn6VQBfnNeHl9avPIwZw//4n4oKn68uPpIpZpCpzy80sUZXl0jNDHC32H9Uirjfe9fecnp6MaJkl1CKfPxMzzw7vBSfw9q0PRhd88vjXcnCwK1UVcBTPOfLG5h17YWvgyy9/KcllSXVezxAJNG3bN0AN+hJlQHNgQ4BQVL2bhpzrLCuL494ocbkJe97OuH//f+5E5b6JMqtnvLnzI1usAAYXflEN8BsX3rl5x0wD4j2VL1DLwjQET4z5I97AXMHnVvjAlGaJ87MT1JRL08scn57kQlQ7qkrYe3jvGyv29cs7trpyA4AYa8rgEJ+9JraREObueHn9Kkcnh9/sG/Tbt37fZvUpGo3pdB4T2dC8xKyesTKZ0i18aEjOcCkbkwxibDg83H2lfuHOzTvWNJY/GvbvjNpRFblF/kqGDWNj47aRyhEl4KVfY9R0oZhUQvCv3Z9/+3u/Z0pJGYp5QWyOr75+MpIGwGef/0K+9Yu2t9+1Ie+ILH+tXPx6mTQiLvHo0b9e6MeGt95630yF1bW1pT4JwFHfUT7Yv/ftDfu/Mm59/z1LHbRdTj1DD2VQHt+N/2/jvwHbnVCFb7H+ogAAAABJRU5ErkJggg==",
      },
      {
        id: "black_diamond_mojo",
        name: "Black Diamond Mojo",
        image: "data:image/png;base64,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",
      },
      {
        id: "mammut_basic_chalk_bag",
        name: "Mammut Basic Chalk Bag",
        image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEQAAABECAYAAAA4E5OyAAAAAXNSR0IArs4c6QAACUFJREFUeJztnM+PHEcVxz+vqmZ21rtrO05sb7zedewkWBaEJHKkhBzghAQnxB2uXDggISEkTogTdyT+AU5cOUUgcUki5ZBAQqKEKCSx1/GvZO2sze7Or6p+HKpnpufHznRPz4yN5K/Umu6u6vrx7fdevap6PfAIjzAOMs/CN7cuaBAL6kEcVgMB7aZrCIi1ox82AolirYMQn7MIWAhBubH9+VzaXrrQra0t9Vis7S9KgkdxAF0SbFpdt3MpsiRlYZG+tL5rI1iJZAYNMV0gKGjwVAS2t7cL968UIZvnLygBfPC9N502NCRg04Z2kZWGBDBAiHl6EjAsMUNlpXlCQpS+QXhBxSPquXHjRqE+uiKZhxrabHB646mxeXZu3xrZSUz6m6Ydoji9NBkm8/Tjj4/IHAtu79e5u3t7bNtGoRQhzjl273yF4hD635RXWF05whNPnJq+AmtS8UjZy55Dt24AwQ+1w7ni3StFiEqAtkTNrqT2Qj0QIICprLFz53OCVqORVNtvWI1wbHWNvf2DaAcS7RrT2EvHE2s1du7vxftEO9GTp5AenWvflR43pTEoZUP0kx/pme9t4yp7ADgLwTdRCYha2gGcdQQU1YCIBd9EZeA9pC9dxKIDdkfEosEiNvQbZWkRtNoztGmZkZoDjljlIAjXrl4v1MdShCR/qWqS6ZvZOBoL9W0Ajv/gGCsVhxUP1kGI4uwBpxZRi5cEpyZKG3RHqyBgNf467VWieELIjEoSYnkZ4q//eRf1KUHfvbs4owpgfNrBTvtSMsCz+9o91FUQX89VlrrlvrzqltMyR9/rnA9fV5Gd+9N0pxwhrYZiUvX1QMXX0yI7hs0j3kNiuzYA6NkI6LMZ0mqBcb3rLrm9ZvbIcZn0wTQO8Wwmw0zOMgUSS68TrtfpztGXd8x19pnuYdNj4D4uHp10n5A0ofXXmq6tn8vNz9SE/PD7G9putCfkKq2R+ZEl2wSSYDA2walnRfOpLExJyFPPnNG3PzCc/NUp9lVIugPDBAKMjL+ehEn5jQzl8eIwNv+LKUzImXPP6v6+xTnhaKaiLimDKjAORfJOA2cQt4wdHObHoBAhm+ef1dOnTnL27CYA1jqe/+U6ifUkhMMf7HR83gQMeMtaWQVA2nu5Syik5BKa7OzcotN3ZwJBW9FZ6DQoM0rMnIBc5fVIae7e5/TPNjhbE+BurioKScj29rYcJgiG7MjCbMgoamOS3gQw8VB1BnGTDP9AlcVqjFN9xPLUuW+TaItG0owNGKcys8JEo1q+DVONMtY6jh+t4ZuBm39sRB/bjpCIom94EJN8liH0fB+TEdaPtq/kbkhhR6Fi4cpnH0mrcU+v/ekA/qu9iUefE88CjOgAEgUsGGhPWXUhCdna2tLOspwHjE9iwmHSUVZCHgAKSYhmsn9544a06qJxhBnR8c7axqKR2hGbmpP7XxRbQiw3lwlj6nogZJSvs5CE7B0cDN9M1cWEtKiFOWE5MIUhyS0h5y88q1/v3Hq4jULmJXiSqYrITUij2Rzx8OBa+QJnt91GZHyPGahMbkLciBljYntucnTMRuyRzB2zfQn5jeqovZVxRnURyK7Qz6rI/FkX4Jo/BMhNiITx6jBsT/4/MbM11YVM7oYqnf3QXoqQh1Mq0q1NazJLm/lRipCsVDw85ETV1pB0t0iKIDch9bZy7OTWBBmdgx+y4ClAIQkx2jo0bW42pJCdKO8H5Sbkq5vXpLZc7b85NO33D3jK3y+hc7chMuCtukwDujbkYZjUpZirDQHwrQanzpwZ7nGQnspMISHaHn2UgdjpxotSVtBPo7Mdd9sInSVHefkm6ptIJZ2htmuo7sD7z5Vp3lSY8bDgxquMCXQ2v7WpyEv/hPpNkjfPAtC2BwR/FNnbxS2vYF99H/7xHFLpPD9m7jIj25VbrjbPX1ATPF9movq6NsRqAT8klaqVKoTTJO/9GHEecZ6KVFl+8V2WXv03thbg48vIS29H9elK1CHIEJWNGymKAoo2C8crhixoU+HSdfhgE7OcOlLewaV3Y7bqOvLiNbh0ncbfvoW+8GkvFCIH8gboHNbCXLA+EMbsovcZ1bEjjUf9EiaNL03qjnD5CjZpocRAFwF84iDxuOUVxJ1A2/RUZ47ILSFXrn0myZgZb1SZCUY2fcviPCr7tFot5PIX2KTn8GVDvZ0NuLXFLjwVGptu3f4yh+VKGz/RyB3rnom1iDmCVC2Y++g7Z3E1of7pOvr81+Dj4nbZoTgP5hNSlQuOymoariAG/+YJRL4Cs05iv4EGS+3MB/D6MpqGfxdVGVcpPvKUImQqPwS6IZPtvT3kw3XUNhG3TOPqb/GvreFe+TvhjXX46AXaNYMsPTZl+4pj9hKSTHbhzbJH3nuM6neu02q1CG9cJFmqU3v6D9jjq7TeOoFJQ5Grr9yFtx8rIB1p8B3Md19mLnjnfOwwIPtQf/0STXW4cCSmX74K7z5ZUFU8HdmYRoJn5qlONf03gdZbJ6i8fBcJu1hXwUgVTSID8q/1ggX2CNCQpI5jMUu82J2lIR/FUa1a+DB2vCOus3DCxU4XE/FgVabsUsHQ0L7g9ZBDkd2wMoecj7s3Kr0TX5I3/wA0zHlvdyqMlADf3+m+1kgm3feOw0gZFSqewmHmv0A0EoPbmYOB/RNbkM2THRUysfJ5VGvEbHjhKtNoDZIx5qsHIPuVxFCecVKQA9oczpfdjM+LUoRs/nwZaubwKMSpkAm8yTndB5AlQZsWf6+Kv1clWLj4i9XCtZdWmXv+RPdc26C7OdYiRnmznU88ph15EkUqoL6O1f14y9QKF1N+yD+xrp/9/hYnM3XblV6xrlLBt9u4SnS2HMBKjEPvLA6NQ2eGO+itdme+9Ub8NiYYzFK89c2fHOVabY2NquHjjz9d3Dd3HWw9+YweqcWPDxt2ibd+c4VjR/vzdAlZSmD9OOFOQH0d10j6TGFlo0K4HXtrbILPfMngbNLfed8bWr04tn4aK20Gw7ThX3PZVbp48Wm1rtG9rrdavPO7O6yuxM6ZQ/xjY2NnO+cdeHE49ZEID4mDZ359Gm04KhnJ+c+H5f8PYGHbbE9ubOnS0grBx1g1n3bc0YpfbBI/P/VpurUOMUu0Ww1EAlYcYuN/DBinXP1kPn+G8AiP8AiPUAb/AwrZyQhisf7bAAAAAElFTkSuQmCC",
      },
      {
        id: "ocun_push",
        name: "Ocun Push",
        image: "data:image/png;base64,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",
      },
    ],
    rare: [
      {
        id: "shark_chalk_bag",
        name: "Shark",
        image: "data:image/png;base64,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",
      },
      {
        id: "evolv_corduroy_chalk_bag",
        name: "Evolv Corduroy Chalk Bag",
        image: "data:image/png;base64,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",
      },
      {
        id: "sierra_climbing_tube",
        name: "Sierra Climbing Tube",
        image: "data:image/png;base64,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",
      },
    ],
    epic: [
      {
        id: "fancy_chalk_bag",
        name: "Fancy Chalk Bag",
        image: "data:image/png;base64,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",
      },
      {
        id: "rugne_chalk_bucket",
        name: "Rugne Chalk Bucket",
        image: "data:image/png;base64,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",
      },
      {
        id: "rugne_prism_bucket",
        name: "Rugne Prism Chalk Bucket",
        image: "data:image/png;base64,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",
      },
      {
        id: "sloth_chalk_bag",
        name: "Sloth",
        image: "data:image/png;base64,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",
      },
      {
        id: "sierra_chalk_bucket",
        name: "Sierra Chalk Bucket",
        image: "data:image/png;base64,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",
      },
    ],
    legendary: [
      {
        id: "moritz_chalk_bag",
        name: "Moritz",
        image: "data:image/png;base64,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",
      },
    ],
  },
  trainingTool: {
    common: [
      {
        id: "resistance_band",
        name: "Resistance Band",
        image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEQAAAAdCAYAAAATksqNAAAAAXNSR0IArs4c6QAACg1JREFUWIXtmXmsXFUdxz/n3HPnzkxn3kaRttgSQYNLwRoWERd8xCgWrQIa3BLjQvQPqoCJCIZaq9ZK1CgBV1yioIa4lliwLiSiYGoVVBQiEdxA+0rmzXvzZubO3HPOzz/OfTO9b2uJGIzx99e995zzW77nt51z4f9UIPVoF+iJC0XsNBhQkTmEUwSASA/pZSgTD4bEZjB726OW9XiQOfwUYGRS8Cn4GJ+USd6yFR3nAJSHhvddDwWUM43PHH66hU57uHaE+3EsAOJbYfLcnf+VAK0IiD56szA2QXzOhRAJfm4uDKTgMxueMzeYH2cCscLNNcP68TruwRbEdaCLPvU8zDOegr3vIdydiB7dAIDqthAewTf2Pe4gLauAHj9T4nMvovbCTczd8zekK9RP24C1hvRn+5FVE6iSHsyXvkdcG12rUdu4HluN6dywF2lr5O/3UrrwFfQ+fy1qZD1m88uorBtj7uafwTHHonqP4FPgd9/Bm7BHqtd+XABaUqCaeLHot2+jNOFwf3qIyjNPghFFeteDkAm6agahotJssM5nrhBKqloKA402ANXj1zL9vl2QdRi/dDvT6T/gmp2Iq6GNwWx+NYyvBiDqVeh+8+qQfyDkpAhQFsRAD2R272MO2GKG8YmSXPJRys96ErPfu5WJV26h9dP9waAN6wFIs5T0Ex9ARWVwBEUBelC77oPoqIr6yzRplhI/aZRVq8pILWL6O78Z8Jj58JWUtrwZveEYup/ZBTZnYh3oDB0rogsuRtdqBfV01eBbDt/IsLt3IjKfw9ow99t/G6BCDlEjL5Zo4+RglwFW1ROaszOMTZ7B9Ec+Bu0WknYxT31pDmClwLB92XaIY5LLLiM5bi3tb/+c0gWTtH5wLxMv2cj0t39F6YynQVKhv/vrKDNO9Pad6Lv34X/xIzh6/YCX3X09iEHFi1OdSJf4dVdhZBUAWXsW/bsfS/bIg/mMGLEtZOonjwqkBZK6qLEEnzmMCu7ebvXQlVFsNYbXvSYA963bsPfsRZkYVRkfLs86RKe9CAB/YJb2L+4bDKmSJms4fDlBm1XgQBuD3nAC9vM7SM57N703bES+uh01cRIA+pgzC9oVyjxgb/4slhgIYeUyGL/sA+GZDgCzV6eCShBiFM3D5qXCoKqfKtFLLkIfXSd5xvF07rwLgLHJM5i5dV+YM1ZHxeBmZwCQW24arI/Ovygo09eYSoXKWSeQ7vklLu0zes7pzNz4XVRllNIpp9C57kPB6E3nQFRFfn8LkDGy9QpaH78yMFxzVpgT+SCL0rKGiAtVzx+4I+QYQKmEkUvfTbfRxJRH6N/8A+wDt6NNHdfYs3T+PPRFj58pYvtMfO5ruD8foHziKI0f3oObncGoMnrT8SSZpntgGv3EUfyBWfQxI5hyUmCqJ0Lc9+/5K2bdBKVywsyt+4jKJUpnPI25HVeipIw4i950DqpaHaz1v97NyNYriKjS2Pk2lCkRHffCoeELQJkHYmBQZFD0EUr4g/ei+g8P9TrtPKS2BhWXcXs+GuRN31F0igK32nPkqPdeS+Nz2xi5fBdquomrx6R3P4A0W/jqKLozw+gFk3AwIz34COWnrw1r222sDTtjjKXTnA3gNZqQ9yc6juhd/2nUxkm4+0dh3aYXIeVRVJYhcYxuTuH/fDsQM/6endBOaXz8CpRrwrrno1QxZy2khWElzqIigzg78B7tDLzhEuSWr+Dvv2F5QNTI86X6zg+SzvSQb34CMlCvvQRpNoh9F8ZX47stpBm6TUk80cjossrFq48FwLZmyG76Aqgy6umT4DoFQLxN0EmExHnFUAbEwv23QSdj/PJt2NXC7CXvOMRSg15z+mEBWYrcX+8AC9ELzsfv+z5+6uYBDsUqY3qkLlQY8/K3AdD/4vtQlTrurAuIAP+EDZTXOg5H3rXpXnsFqARMDTaeCxJyAdEwRJTTqEgFMCyQVxQVGfTp5wPQ+PDFUK4yeun7iaiSdkLH3L7uKqJIcE4Rb3hewGkFnebDS5kEhSN68jr8XdXCnAIgnjIRRUredCVWJbhv7MLawLBjBZJKLiRF56skikFZxFo0KTzrzSAeyTLUPBhLkdLBrbHBM1Rxl83ZW3FRn5lrtg0/OsVRV3+Sftqj5OtMb38TYmqhTLP40Jkri3Kwasc2bNrDH5hdpEpBsl4ER2jJI7rIc99KxDCB+V7eQVpQknerueMU41Cj4kNOvnGMSkOF8tjQfEZA2oV8nspPBK6TElXLAESuBGdvHfLJ0tAXAe12i/HtXxrKbKcAdOI5qmMj9NPe0EazCtPXzH1kG7jgLcsCshLpHAyxQ6dUWYaoGHHFjVARyHxUreAZigz/h72w/ixYuwYkT4A9i0oMymZAeem1cZkoDymZmWJ6VyjVknXDuEqo79iJtaHfmafWjssRm6JPehlq9Rr8bTcU+BYAEaOWPNz4qXxHe9kwaXV7YDRkPVB6CAAUnoN2YctVNIxxZ7uDOxKVToni1XDcerAZmGF1OCKqjhBNvjHwffifaN8HYPaqdw3CR7AoDPrZW/A+hshAZhexWlCjVlZA1yr4ue5A0UWGL0VKBy/JQdO1GEkhHG9zsa39Sv+tIqq8GT/2hCNgukBEHLxIsnQABgAnnouOhh7tdd7D5DlKrKAW2FCsMqXxwqCfbgcUY4Of66JjA90eQu+QRXoYFkqzEqmIQRVZSO7g7aqSzUg/HoVNrw8KqyMooZ0UNTdMjpLUg9fm6jgnuWyF9n2k46EcD0z3tuglCzykBXOdwasvayiX0K0+JBV8RhGAw1HuGYcCpeIyfuqhJW/Mus1wWtX7nchJr0e5LozVl2Xvp6ZQgNRGQr5Ju4vmqEghOShel9Cuj7B8SBa21D+8R8ktXwmMSuE8AoRd7WfQbBbBEL/y+/w38vyhYvj9fpj++7JGQt5O3/s9pN9DsnTRuGu2cM0WUhuB8nz5t4hdeqNUtERmXMb7Fn3199+gdLsh7tmvwddDzPm5bkiiR0rznjH/ah1iQX79KSiVj+gmTA7uVQrE/aaB2RIqiJ9tDcvzAoNCxSuG7LxnDOYsBcwCWhIm//AeJT9PRZk6bNyySMhyjMUJ+DwmtUGZCLEOdd+tiO3B3G/VEQZb4Hcw3IjZ3Ttl/pDn1p1QAEMZtag7XQjE4HuW4UfH8+piITGILXrgYSGrjJ0sqR+Fk18F2gwNXkDzLfSAtEHuvAaS5DG5yQKg9hzBh+ZNl9einrsZyKOy00acoJMI38tLh7eLdNaVJIQuoO76Mu7g7Sucdlei6gtEmYC8HOJYCotgwmURGSqyiDN4HDR++p+7JFbPlGj8WCQC6bXg5Feh4hhldABkmY1TpQT55fWouI5vLP5X9Lhf+z9WpOqnCvnVgORgmFMuhLxz9anG//FG9GFy2P8MIEtS7WTRpaMQYoT0P+ux/6v0L1JEZ4vDekrUAAAAAElFTkSuQmCC",
      },
      {
        id: "resistance_rings",
        name: "Resistance Rings",
        image: "data:image/png;base64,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",
      },
      {
        id: "grip_trainer",
        name: "Grip Trainer",
        image: "data:image/png;base64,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",
      },
    ],
    rare: [
      {
        id: "beastmaker_1000",
        name: "BeastMaker 1000",
        image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAAAgCAYAAACM2F8WAAAAAXNSR0IArs4c6QAADaJJREFUaIHtmXuUVMWdxz91q27f7p4eHoISxRABEXFdQVTMiq8ouo67cjQsqEfECIrCoPiaAOFNQMxKFkVGiCgGxATcTYhGjXqQmOTIqrhGJFEM0TUKDDDgwLz6catu7R+3+3b3zDAa/1rP4XtOn1N9f7/61e9R9atfVcFRHMVRHMVRfFWIL8M08+qh1otVAlCR6oIbD7vFPEGQ8clmstz95KtfStb/VyybPNJCaFMpgoxPVvsY08J9q7d8oY2qM+KCMRfZA80ZZi65BxHoI/Lt2rmdfYcy9oGNr38tnXrZ6SfYwYNP5J+qLgVt0IGNaCLQODJs9z7hWJs+dIjxy393RDuP6NDJVUNszcKJSJVABz7WKWctONiRoNwYjZmWiLZm+tgw2vFYp4akHM3nrcER6bF4DIdQRkCuU1kAbsxEbT8nv5D/+nmrBUBTBiorwxWIkqFTdF6W4wKgA8uoieMQUjBy3Ci7cePL3Lr4hXaO7dChk6uG2KXLawAwOg2OQjkuOvAjHusoRKARwsWRkuZWzfgLTrFKWL5z2SCUA36gcdsEIpAC4/sc3NfKho2/paZmLEZrpCryGR0GSyoVtdv+74jf1xkcY3n40WeZMK4K17N4rhfxleqTDVxmXHWa3bU/y96WNKnKeMikTd4t5XorB9AaLHTp1ZObJo1h+7YDdtmLb5Y5tZ2Hb7r4HLtyxa3EuvRg0d3L6NazK0KG0UokijOuX59enD/yMgB279hGMtUtomXSTQgUjnvkDGB8n48+qOOci4cBsPW1tzrkO+fiYWRbmyOnufGuvLtlK9J12vGe+o+nA7By1dOMu/5SHClxHYUOaKeLq+JlQWltauIbfQcAIJVk47rnIloum43awqQZc8c40HB43yFe/uVzXL/w2Uh42SjTRg+zE8ZVsXnzu7y342/cNfVa4m6A1JKcKjHANPPqpu3069OLnr2SnHrucCQQ2NDxgfbpDMqNR23tZxj1r98nXaJ0KRKex7OblmHyK7Dq4tva0Qt9f/1KbSjfCc2y1kcIF6N9pHLL+gkJjpAE1mBN+N8axRuv/ZZnXnmDxbMm4efCXOpnQvlSaYzWTPnBOv7ln0+h6qIL2fziyx07dM30sfa7Yy+hqb6OJ9f+ntHf/TbH9/0WXpeu1H+wk7sWP8Mp3WDOj+8lyBv336/8gQuuuRzHWAwgJehMJlLaiScIMmmEcLHWx63sis0rZ7RBSKi5fQGnntof5TokE+Hy9LPFmfM/7+1kyfJ7KSzBu6oXMOjk3uhMjkQqSZcuCf730wYAPvx4N0+snRM6s+AkIdG5cHZ7MYXJ50apynOs0QLQvL31Tc48YyDIijDguSxTpqwAYNWau2k+mCbQLWxY9QoTZ43Doln5o/Xc+ehzAiCadsckHWIJjx59TsK0ZBBOFiU1UkLPk7/J+qdnsqB2Jo5ycSR89vGnDK+6ALQOldSC625YxKTvzSfItXDj6FnoxgPcPXEhOrBMuvkx/KbDjL52Nrm8062Bf1/5A/xsuKFt2vwOQiR5afMW0tkmGlsaePCRO5FKIpUFZZk7exyYLLmc5nevb6exMc3uvfvYvXcfjz9VgxUSR0ikJ1kweQ7QzNJFqwEYfe1s7rp1LtaLM/ra2RzYtY+bb5ybX1kaIeHMM4eyf08djgSpXLxkilWrZ/D4mhqEihPoUNdjekmsAastyhbzvAB4cOz5tnreHZhMC/HKFIf37aWlqQHpusTjKY6E7t/oTWANjpAYbZhz78PMvf8mpt37BEtWTmbO1MdYtPIeauev4fbpo1j5wC+4ffoo5kx9jPlLJofBUZJAF3dna8BoH0cS0vPLEsLZJqVCCIXNG2GMpjDXCnwF3p1vb2Ptz1+ipmYsT9Ru5K7772ZB9TymL5xCvDLFyiVr+OCvu1m6vAYhXKSSGGD/Jx/iqmJa6mgDrDyuN64rovS26M5HWPDCG6LMoSLQSE8glQcoMEeuPdtBgtHFPGi1RcXj7diMzqLcrlirCXQWa4rLr+AOKSFARKmkbBip0PlM5ehMO4cDiPx/R0mgPACRTZIokI4oLn8TkiJ7Il+gQ52UBa0wBTk2i9WWufc9ygMbXxeR602mBRmvYG3t+jIDtN++TlSuw7jq0SC8aDNa+cCakD8T1ouZlgzTHpqG9bMIEWf5wp+QTMl2cv1sC7dNG4/MyxJxj+XzHosqi1K4+Znia43O5KiedTOBDR1ibJbaH64ikUqW6QlQEQsYNf6GKHBCxVk8cxk9usXxtUZqy20zJoBUSEJH1S5aQ8wT+FpH45bC15qLLhzIwKFnIVxN0g15BMCS8efZ2+65herq/2DAcam8MsVdUfvlu7bjQWtzjnkPT8eiuW/Sw3zzmJA/kw0VinuKbCbGjNpq7p/yIKluYeGcy2kc4+fH8EA57D10mIVL7sMamDV1JT2OscQch0y2vJhXTvEEk0NHOgAsrqnFVcER+ZsaNLMevROAW29ayuknFutTHQjqDuVYsnIyALOq19C90u/Q9lJk/FC/ucum8tDM9Xz/qd8UZ6ifszz+5AImXF/D3pY0ngmXlZsvl1y3GCXPdahMxcKlIsOob31/d7sBz+jXN5TdCn/atYumbKYdD0Cqohi8vY37aW411O1vxtcByZLa1/cLBXyAqxyOzwffCklTcxO7DhzCaBvxleL4VByRrxTSjQfY8VGcz5vDMQCy0oIN9Th4oI7P9mWPKKvQZ1DfXjywYQmm4bOI5gB48eIymT3/ltCByiGZiNG9W4Lu3RJ4roPnCVIVLgnP4ccrZhFYQ6ANS1ZMBUAqgVQi5HUdZtRWAzB3dQ1N2UwZrfDrfUwlP1m3kMJ+8vhT82nWku7dEhzXs4JUhRvxppKx4veUy0OrZ4fjAouWzwIIdUy5pJIx4gmXeMIllXL50aoZkY3rfjWPVpMlnnCprPSorPT4+erpYdoRHis2TMdoG46ZystIxiK5hT5VVw7DNHxG3c5PMCYB5Jf8I5NH2EtGnIfrCvoPOwNh4qDyy0UXimRNgMEai1JxtM60Sf5FCNfD+gZUMbomC0LmNxotsF5xxju6pHZVXvkmAghXYvwc1liEFEg3hk43IpVHoA2OkgjXw/i5aNMIMFidQSqvqA8QYJBuDD+fw918ng3pOtLf+MV0E7Q5hkZ9bJbXX3iNficfz0+XbWLWf20WUWE//ZrhtuqKwaxZt4mRV55Jl8ruSNdBuBIlJfGSM3FH8OKd0zuCMc1ImSKbKVYHX0VOAa4ryGSakDJV9s33bSe9/j6U6rp8xUZGXDKUra+/z9JN7wkouQGwKky+E2+o4lcvvw3sKhOUdDu96SvbEHxdfs72EuX/A1/juIpsOmjX18mPE3McUA4qHqO1sTWix2IleuggvLXI57RcEESyY077s35bxFQiaou8DlY7UbstSp2ZCwIm3lDF5y0NqBKdys7yi8Z+2465/uLov3LDDcGRkvnznsYvuflxlUIJi3IVOp+4C21tBbdMuIRjj+1G497dPPGzt0P72yT4KXdcRSIZI92aY+HijXiug7YWo/NnaF9zep8Kxk2+OupTu/x5GpvD5aiERVsRtWumjSLdmiORjFG7/HlyOUMsVkxHCRUw/vaRANTXH+Knq18t00e5Ck+EG5N1i07N5QyDBvbmmusuib4Z36f5sOHjP33CVXPWRn4sm3b1B5tJt+ao7Fp+Olq3bgtnDhlA/5N6kMsVo/Tmlu0E8RRXjjg7/CCy7Pn0ALv31LPxmbeYNu97LF3+EpePOIOtb+7knHMHkEzG2br1Q+oPNlPZNYUjJY/VvsLg03qxY2c9N157PrlclnRLhkRFnDe3bI+C+4v1mzi2R4rLR5xSpsdne5rZvu0vePFKlJvl4aW/5MorzkJri1ICrS319QE7/vxOJOu5Z7fzb6POA6C1tZjDX/zNO1w35lK0SZfRnnvxj4wc5UeVAoCbTLDjLx+X+ard/drMq4famyZcheuFs0RKj3feeo8DDTmGndO3LXuH2LvnIK2tGc4ePpj3tu6gW48kqYpiJdHQcBjt+5x8an8A/vjW+/Q7uXc7OfX7D5DNwD8M6U9gDHV79pfJaSuv34CTcKTkow/qsKKVPiedAEC6NRfpNPisgQC88fttnNCnJ927d/1Ce/687SOOO74rg04biJ+/WA9IsP6JXzPjZ3/o/D4U4M4rz7VTJl0BgO9bep3Yk21b30a5Lm7M7ahLGf721zrO+85Qgvyd28c7PwGKh4VSZ0ZKv/sRXrz8QJFNawYM+lYZ36eftK93Gw42c/bwwRjfJzAGKT127viwTFbDwebImaWyvow9++saOP/S4TQdOhBdWG9Yu7nDd7Qj3gBPv2a4vfD8/tGSOX1IqIzjhjfuBRSc5sjy0qnwHcJZXoCl8/uBtvJymXREK+T0Al2gsGgCY3CkLBuz0L/0W1u01bktf4HuOoqsn8XPCv5zw8uYnMecZzp+V+r0UW1y1RAL0Nyq6VZRQd9eKQaflb/Vztdiwv3it5tSqDZG+Pmzv1vy/qQ7ccJXHadUrvXNl9bb6la2vVvPnrqDmGyaB198p1Of/V2vlAvGXGTjXrKgcUHL9oxKIoXA2PL6T4ovP1zbvm1lRHRtovGO1LcjXcpQYoMsKQ+NtVQoqF71/NfyNfcojuIojuLrhv8Dej76IMvlJ84AAAAASUVORK5CYII=",
      },
      {
        id: "hex_finger_board",
        name: "Hex Finger Board",
        image: "data:image/png;base64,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",
      },
    ],
    epic: [
      {
        id: "beastmaker_2000",
        name: "BeastMaker 2000",
        image: "data:image/png;base64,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",
      },
      {
        id: "crimp_battle",
        name: "Crimp Battle",
        image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEwAAAAmCAYAAABu+H0XAAAAAXNSR0IArs4c6QAADDJJREFUaIHtmX+MXNdVxz/3x/sxu7PeMbZjxyaV2zhNUxIF1CRKoRGoVBEYJSB+iCJRQDShfxTRKvQHIrTUEilEpWppiqAi/QfUqgWBYpAiSisEFeVHW4lCpCSicRzHtmJ7t95Z747nvbn3vsMf983Mezuzawf+gz3SaObNvefcc7/3nO899z7YlV3ZlV3Zlf83oq6340cfuFUIAsCmt/g5fWz97bc0OpkOkyiZ9rfTPmMda+NvQ0kgQ8ShVAIw+T22lyhp2W7ad6JaY22VcfvYh7Qo+chXT10Tj+sC7OMP3iIYS8cq0jQH4MylK/QW4kSsqScd4u+icCijAdgYePb3MmztfNDxfwtsDEbkeYIXCD7gw3gy8MJqxe0HwCYJFzcUR3oysTEzidomgAckCMoonBeoAJmu4IVVx01HFpAgJEZNdAAuX7w2aHanxqYkVvHSaoHgopNJyqlLBZmN9q3VKJVwcEmwScLZy4LCYa3h9IqQJnrGpohCFWP/LL3FAEFIFASBgCa4gLWW1Q1HGdKJ7shVDUsVsyKoeiVv7CqMEoIo9vZSVr5TUAosNnzqdROC3T4ix3JNwB4/fkxQNq5WkpOI42xfSNSQ51ZHLGYp33fIkluhk3gQIWiLK67yjUuOPTpBa48Yi4inCs3REwxlA0DPSGnwmlx5vnIlRrChACDgwDt8DVBqNKNQYdFYBZWGKoCnYjFLuHX/IokNYCwIGANfeXadvhfuPJxx5rLnziMxY5S5Pna6JmCFh24SV1ycI8sVifIYI2gZcfv+JVSi2d8VLvRHuMzQzeHlTeHPHj2OlxiRhDrwjcWqBO+HcSJNqftY2+Hh3/syf/K+t806ZAKZNqSu4t1PfpPf/rm7+cRf/ht+fZPfef/9cfKh4hd+90t1VGvWrpTYGpAfu3OZk99aByAzin5h6eUe54UD+3I+evz18ptP/9e26M3myRwJCjYGjgPL0wkmDVVbg2IRCBUn/2MAEEEJfgpWDYr3wylAzU8tsX2E90O8H6Iop5/gGbmSt3/yH/nDh+7iQ3/6D5x457089sjb+JEP/y0bZ85GXHF8+8KAI72aO1HsX6o5V0EIERMRx0YRw16CYMaEvI3sGGGf+pk3ihsJgchR0qCK578TB7nlBli9qiir2CexmtR4HnvoXtbXBi17KkQD13IK4MQ73sz62gCrZhc7z+JinVtd45EH7+S9n/g7FtKMP/7Fu3joya/y5x85QtekeKkoPOzdk7K6XmJVHDcxhpUNjwe+57sthQtsDhy9bgLe7ejXjoANByNskjAsA6UXujmcueDIjUKL4wduOcD60JNYxbAMdBcTyjKAt5hOznLnmrjMSGIjGIPzA5b3L7fb1HTFvvjBe/jZx7/Op9/5vfz+L72JxX05n3vqxUn7Yw/dzXs+8zVeWRMO71PYxiK99bYuJ59Z4/aDC4RxFNS7Ojbh4w/eIr/+19+em5Y7AlZ46OVxh+xk7agYKc3BRaG/WdEx07axX5fOrwCwuLg4Yzf4KfMba0DF3S+4mKpiNC9ujMgvekwyH/U+8KmHf4h3PfElwjhyjebz77mPwXCI6eSMXMXIj4AMg3DhiufQnumUiyA8f77gDUdyhkXAB4PS4KvtYdm25Q9+8jYpPHgB54XMxjpLJHC6L6RSUZaBuqogsYr+esm3XnGMlOKGIwfiAHb7MFONHTJKWgNmuY01vuvQXryvajtTzlQ13zlf8OT7frA1RjCBJHiEbPLfxsBxoJdyoe/wovASd9ixZFqTdTX9zZiWYQdm3xaw/jDQzc0EkNJXZKois4IFvLIs5ob+Zj0howk2pxwVfPrd9xKGBUVZAVe3H30b8SJcvty/bs7zErmyzXebk19BTeu3C/0RvW58HpSBbGs5ETxoy+PHj8kHn35hJi23BSypkRoUYZKOF9YrOjbFM+ItN+esbjg6iWazNBzsCpnxFFLx0ulVlpYzbnjNjTtOtLV7NsVYfuWJr/HFD9+/ve64JNlqw9j4n7H80a/ex6NPfoPeUs7ZVcehnuVivyRIxQN3LPM3z6xzeCnh6y8NeOPhfKJvgJAmc4edC9iJ+49JZjWJVZQlSAVKgw4BUDgfNwFDPMZATFdCRWo0d9xzKwAr51a2n3BDvEgrOrwIT7zrvuku2YiQhtZ21ibfeQpWaTLj8S4QxLbIP6gATIEZZ5OtTxrv//6j8rF/fqkVZTuTvhOGrmIpjYM8u+JYSBWjUJFZxaAIHOiluNJROkViNYk1uCKS9+K+PTuZnytjrvrXfznHXXcf/h/rA5z8wj9RSEW/SLhx2dAfeAzCsAjcdMN+BuUl6E51N51iMFAcXIxRcNXNHrlm6O3Ej75ekswQfGB1PZLy2pURGwPH3o7mykjAWhIVz2KbRSDoiHt/6DnxjjfhfNUi3Vcj3ld4X6FlS3Hb/L31eY4+wI+//S1YIFcFvl5kazXWas6+ssJTjz7Iub4jM4qLfc/erqaXTXfwNJ9Ny5kI876iYzX9Ip4dO9Zjc3j+osNajQ/CDx/N+PvT9SE8jAgo8I4hip8GBv2rXBfZl+0VDGZ6+H3m7Bo3v259QvxjmWwAKp2UIfM2BS+CChWDoPnmOQdMC1IRz5WR8FM/oSdpOBZXBlwZ6Cwk5Akz5N8C7PHjxySgMdaQ2cCwUGDB17dAxgjWCEcO7OG9dyzx2puPjGcxWenEapzoVpEJ4HyFtR2yetFGrpxpH+uLsfz8fQ6zpXCdOG01BANmofW/Cp4kb5cxn/2tQ9F+MYw+ZJEPYyQOJ/2KMF0s7yukgkO9lGILVbYAs1YxvnLqZIZ+AYzvjHzFy2uOfQuWk//Z55Gj+zh96vzcCaVmfhkwCqH1XJWz1yk6i+N98umX+cADo5n2JLn2sWonyRamIP/GZ/+d5cxwau0qN+9d4IWLI44dTEkyQ+ECds48WoB5L4BMyvWjeyv6Q6GTGTYKWEoSNkax7WN/daplSIUY8iMUAYVBJgWmF9BiqZTHqliYTvU8lYZMGbSBNHhGxlIFzWeeeo5iC2ukdraq9FK1ro20idc8up5vqHfCTMVOpRhUcCxnUI4CRl3/Ikxy80NvfZ30ljOCD6wNouFDvRQfoL9RYrPoeNJIekuMEB8Ao9rPW8W09UQZlMRbVkNFqPefF89vcNPhJRI1q+O3XhAHAaMwStePdaFbPysJYAzbXnU1WMMLnFkpOXowQyrYHDoIFb3ljLDp+MCXI49Nlm9l6Oh1o3FrFJuFxImLZ+Sh1x2nz5xbSaMwDc6a1JQSbzpbehO+86DGfadgAyQqgqjQDX0wW8e2Y7v1aUPR4lMUzAnIht81WN5jgc0y4EPFcOBYWrSsblbxyNfYeCaAdWxKfyiUNfl2csPqxogggrGK1foIFERqjFRsU3MibgsAowZxVjtcn3hjyNKE9U1PaqGUCjUvWoF02woyTMaP40YDenyV3gTdxF3yalGhreINhzL6mw7BQFGxmGjOrRZkzXMsxDdCzgveVxReoepBmmAsLdo4WE2EPlQYpVESYglSi9SroYxmORGU0QzLilIUvXz7a+BxGq/1Rxw62OFiv2R/12JqIgoKCDHFxieP4dUp+H5y4pDJ+PsWLKEmN6l5qijcpC/EqGw9W01RRh1rFD4IS7mhu2j5tb94VlmAl1ev8pr9CyTWsGQ0RuYvX9NpazRGIGhDLw/TiTXY12gL4unmim4cqtXeFGvAaEOea4LElxIgsb8xGCGyuCJ+BLq5AtX2NVShlcZjURJ9TKwmAbLEYM18vu2mZlrSBw/GxHca1CnZsSnPXQg1hwbCHJpqy+yRwah5b27GaQzjwnFMwDVfN9rH/TVmo522UzJny/9glGvZaPfZmv7tN01NH+aJCg4xCeBYsnXmjBt/+Z7XCsT7rlcrqrEtj/Wt1ZMjyv/W1k4yvpsfnyG301HKTNrUdZYRY/+Dg889c6a9SxaV4dIgUIXrfhkOgNZCVU2B0a1iz0BjAlWl6v6xTgvE58mkKhDdmHBjYqouekU3bBkd7astYzZFAlWlgGrqW1NnDGI1tQ3Tt+qjqmK5EYYtdB5+81FpRkU258VmwGAIlF6RWSFsdXDi9nVER63rfdW6ZWjesjb9ebVRm1mh9I1dfMcaI/qs6yLXUZGgOX+x5OSL519dFO3KruzKruzK/w35b6N7yFCneo2DAAAAAElFTkSuQmCC",
      },
      {
        id: "quad_block",
        name: "Quad Block",
        image: "data:image/png;base64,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",
      },
    ],
    legendary: [
      {
        id: "woodclimb_v2",
        name: "WoodClimb Change V2",
        image: "data:image/png;base64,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",
      },
      {
        id: "granite_finger_board",
        name: "Granite Finger Board",
        image: "data:image/png;base64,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",
      },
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

/* Every 3D hold by its catalog id. Filled in by modelledSet below. */
const HOLD_MODELS = {};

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
    const width = Math.max(...hold.outline.map((p) => p[0])) - Math.min(...hold.outline.map((p) => p[0]));
    let mesh = null;
    HOLD_MODELS[`${setId}_${texts.number || i + 1}`] = {
      ...paint,
      cm: width * set.cmPerPixel,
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
    desc: "Log at least one entry in all four benchmarks.",
    rarity: "rare",
    check: (d) => SCALE_ORDER.every((k) => d.entries.some((e) => e.scale === k)),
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

/* How many of your weekly quest draws had all 5 quests completed —
   this is the earn-rate bonus feeding Standard Chests, on top of
   Training Level ups. */
const fullyCompletedQuestWeeks = (data, bw) => {
  const records = data.quests || [];
  let count = 0;
  records.forEach((rec) => {
    const defs = rec.questIds.map((id) => QUEST_POOL.find((q) => q.id === id)).filter(Boolean);
    if (defs.length > 0 && defs.every((q) => q.check(data, bw, rec.weekKey))) count += 1;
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

/* --------------------------- WEEKLY QUESTS -------------------------- */
/* 5 quests drawn per calendar week. Timing within the week is free —
   no rest-day conflicts to worry about. Completion is checked live
   against that week's real logged data (same "nothing stored as a
   flag" approach as titles) — only WHICH 5 quests got offered needs
   to be persisted, since that draw is random and has to stay stable
   once assigned.

   "gym" quests stay locked until profile.gymAccess is turned on —
   right now only hangboard/weighted training exists, so the pool is
   home-only by default. */

const QUEST_POOL = [
  { id: "q_onearm", text: "Log a one-arm max attempt, either hand", context: "home", xp: 25,
    check: (d, bw, wk) => weekEntries(d.entries, wk).some((e) => e.scale === "oneArm") },
  { id: "q_twoarm", text: "Log a two-arm max attempt", context: "home", xp: 25,
    check: (d, bw, wk) => weekEntries(d.entries, wk).some((e) => e.scale === "twoArm") },
  { id: "q_pinch", text: "Log a pinch block attempt", context: "home", xp: 25,
    check: (d, bw, wk) => weekEntries(d.entries, wk).some((e) => e.scale === "pinch") },
  { id: "q_repeaters", text: "Run a repeater benchmark or training set", context: "home", xp: 25,
    check: (d, bw, wk) =>
      weekEntries(d.entries, wk).some((e) => e.scale === "repeaters") ||
      weekSessions(d.sessions, wk).some((s) => s.type === "REPEATERS") },
  { id: "q_three_sessions", text: "Log 3 training sessions this week", context: "home", xp: 35,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).length >= 3 },
  { id: "q_fresh", text: "Log a session with readiness 8 or higher", context: "home", xp: 20,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => Number(s.readiness) >= 8) },
  { id: "q_rest", text: "Log a REST session — recovery counts", context: "home", xp: 20,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "REST") },
  { id: "q_three_benchmarks", text: "Log entries across 3 different benchmark types", context: "home", xp: 35,
    check: (d, bw, wk) => new Set(weekEntries(d.entries, wk).map((e) => e.scale)).size >= 3 },
  { id: "q_two_types", text: "Do a MAX HANGS session and a REPEATERS session on different days", context: "home", xp: 30,
    check: (d, bw, wk) => {
      const s = weekSessions(d.sessions, wk);
      const hangDates = new Set(s.filter((x) => x.type === "MAX HANGS").map((x) => x.date));
      const repDates = new Set(s.filter((x) => x.type === "REPEATERS").map((x) => x.date));
      return [...hangDates].some((dt) => !repDates.has(dt)) && hangDates.size > 0 && repDates.size > 0;
    } },
  { id: "q_note", text: "Write a real note on a session (15+ characters)", context: "home", xp: 15,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => (s.note || "").trim().length >= 15) },
  { id: "q_both_hands", text: "Log both a right-hand and left-hand entry this week", context: "home", xp: 25,
    check: (d, bw, wk) => {
      const we = weekEntries(d.entries, wk);
      return we.some((e) => e.hand === "R") && we.some((e) => e.hand === "L");
    } },
  { id: "q_pinch_session", text: "Log a PINCH BLOCK training session", context: "home", xp: 20,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "PINCH BLOCK") },
  { id: "q_bw_pr", text: "Set a new all-time best on any benchmark this week", context: "home", xp: 40,
    check: (d, bw, wk) => {
      const we = weekEntries(d.entries, wk);
      return SCALE_ORDER.some((k) => {
        const scale = SCALES[k];
        const hands = scale.splitByHand ? ["R", "L"] : [""];
        return hands.some((hand) => {
          const priorEntries = d.entries.filter(
            (e) => e.scale === k && (!scale.splitByHand || e.hand === hand) && weekOrder(weekKeyOf(e.date)) < weekOrder(wk)
          );
          // Compares the actual number, not the tier — a PR inside the
          // same tier is still a PR.
          const priorBest = Math.max(-Infinity, ...priorEntries.map((e) => scale.metric(e, bw)));
          return we.some(
            (e) =>
              e.scale === k &&
              (!scale.splitByHand || e.hand === hand) &&
              scale.metric(e, bw) > priorBest
          );
        });
      });
    } },
  { id: "q_readiness_log", text: "Log readiness on every session this week", context: "home", xp: 20,
    check: (d, bw, wk) => {
      const s = weekSessions(d.sessions, wk);
      return s.length > 0 && s.every((x) => x.readiness != null && x.readiness !== "");
    } },
  { id: "g_climb", text: "Log a CLIMBING session", context: "gym", xp: 30,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "CLIMBING") },
  { id: "g_board", text: "Log a BOARD / SPRAY session", context: "gym", xp: 30,
    check: (d, bw, wk) => weekSessions(d.sessions, wk).some((s) => s.type === "BOARD / SPRAY") },
  { id: "g_two_gym", text: "Log 2 gym sessions (climbing or board) this week", context: "gym", xp: 40,
    check: (d, bw, wk) =>
      weekSessions(d.sessions, wk).filter((s) => s.type === "CLIMBING" || s.type === "BOARD / SPRAY").length >= 2 },
  { id: "g_note", text: "Log a detailed note (15+ chars) on a gym session", context: "gym", xp: 20,
    check: (d, bw, wk) =>
      weekSessions(d.sessions, wk).some(
        (s) => (s.type === "CLIMBING" || s.type === "BOARD / SPRAY") && (s.note || "").trim().length >= 15
      ) },
  { id: "g_both", text: "Log both a CLIMBING and a BOARD/SPRAY session this week", context: "gym", xp: 35,
    check: (d, bw, wk) => {
      const s = weekSessions(d.sessions, wk);
      return s.some((x) => x.type === "CLIMBING") && s.some((x) => x.type === "BOARD / SPRAY");
    } },
];

const QUEST_XP_PER_WEEK_CAP = 5; // matches "5 quests per week" — safety ceiling if pool ever changes

/* Deterministically-random draw of 5 quests for a given week, respecting
   gym-lock. Uses the week key as a seed so re-generating (e.g. after a
   reload before persistence lands) produces the same draw. */
const drawWeeklyQuests = (weekKey, gymAccess) => {
  const pool = QUEST_POOL.filter((q) => q.context === "home" || (q.context === "gym" && gymAccess));
  // Seeded shuffle so the same week always draws the same set. The hash is
  // order-sensitive (FNV-1a): just summing the characters gave weeks like
  // 19, 28 and 37 the same seed, and so the same quests.
  let state = [...weekKey].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffled = pool
    .map((q) => ({ q, r: rand() }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.q);
  return shuffled.slice(0, Math.min(QUEST_XP_PER_WEEK_CAP, shuffled.length)).map((q) => q.id);
};

/* Sum of XP from every quest ever completed, across every week a draw
   exists for — evaluated against that week's real data, not a stored
   completion flag. */
const questXPEarned = (data, bw) => {
  const records = data.quests || [];
  let total = 0;
  records.forEach((rec) => {
    rec.questIds.forEach((id) => {
      const q = QUEST_POOL.find((x) => x.id === id);
      if (q && q.check(data, bw, rec.weekKey)) total += q.xp;
    });
  });
  return total;
};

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
    // No gym access right now — quest pool stays home-only until this
    // is flipped on. Toggle lives on the Profile tab.
    gymAccess: false,
  },
  entries: [],
  sessions: [],
  quests: [], // weekly quest draws: [{ weekKey, questIds: [...5] }]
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

const isValidSave = (d) => !!d && typeof d === "object" && !!d.profile && Array.isArray(d.entries);

/* Everything a stored or imported save goes through before use. */
const migrateSave = (data) =>
  [migrateStarterLootTier, migrateOpenedChests, migrateRetiredHolds, migrateSetPictures].reduce(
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
  charts: "CHARTS",
  items: "SETTINGS",
};

export default function CrimpQuest() {
  const [page, setPage] = useState("home");
  /* The menu is one step back in the browser's history, so the phone's own
     back gesture leads there too. */
  const openPage = (id) => {
    window.history.pushState({ page: id }, "");
    setPage(id);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    const onPop = () => setPage("home");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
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

  /* -------- weekly quest draw — lives here (not in ProfileTab) so it
     fires on load regardless of which tab is open, and Training Level
     in the header is correct from the first render. -------- */
  useEffect(() => {
    if (!data) return;
    const wk = weekKeyOf(today());
    const records = data.quests || [];
    if (!records.some((r) => r.weekKey === wk)) {
      const questIds = drawWeeklyQuests(wk, !!data.profile.gymAccess);
      persist((prev) => ({ ...prev, quests: [...(prev.quests || []), { weekKey: wk, questIds }] }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data && (data.quests || []).some((r) => r.weekKey === weekKeyOf(today()))]);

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

  const bw = data?.profile?.bodyweight || 64;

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
            padding: 60,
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
        <LoadError rawSave={loadError.rawSave} onRetry={load} onStartFresh={startFresh} />
      </Shell>
    );
  }

  if (page === "home") {
    return (
      <Shell>
        <MainMenu {...{ data, bw, persist, trainingLevel, trainingPct, err }} onGo={openPage} />
        {xpToast && <XPToast toast={xpToast} onDone={() => setXpToast(null)} />}
        <LevelUpReveal info={levelUp} onClose={() => setLevelUp(null)} />
      </Shell>
    );
  }

  const back = () => window.history.back();
  return (
    <Shell>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
        <button
          className="cq-btn"
          onClick={back}
          style={{ ...pixelFont(9, C.bone), padding: "11px 12px 10px 9px", background: C.panel, border: `2px solid ${C.panelHi}`, cursor: "pointer" }}
        >
          ◀ MENU
        </button>
        <h1 style={{ ...pixelFont(13, C.bone), flex: 1, margin: 0 }}>{PAGE_NAMES[page]}</h1>
        <span style={{ ...pixelFont(10, C.gold), whiteSpace: "nowrap" }}>
          <CoinIcon /> {data.coins ?? 50}
        </span>
      </div>

      {err && (
        <div
          style={{
            fontFamily: "'VT323', monospace",
            fontSize: 17,
            color: C.red,
            background: C.bgDeep,
            border: `2px solid ${C.red}`,
            padding: 10,
            marginBottom: 12,
          }}
        >
          {err}
        </div>
      )}

      {page === "items" && <ItemsPage data={data} persist={persist} onBack={back} />}
      {page === "profile" && <ProfileTab data={data} bw={bw} persist={persist} />}
      {page === "stats" && (
        <>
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
              Rank Level = sum of your best-ever ranks across all four benchmarks. Max {maxLevel}.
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
          <StatsTab data={data} bw={bw} persist={persist} />
          <div
            style={{
              fontFamily: "'VT323', monospace",
              fontSize: 15,
              color: C.boneDim,
              marginTop: 24,
              borderTop: `2px solid ${C.panel}`,
              paddingTop: 12,
              lineHeight: 1.5,
            }}
          >
            Ranks marked YOUR OWN SCALE are invented for motivation — they're not
            population data. The V-grade ladder is derived from a third-party
            reconstruction of Lattice's chart, converted with your assumed 0.90
            edge coefficient. Treat all of it as a training signal, not a ranking.
          </div>
        </>
      )}
      {page === "wall" && <WallTab data={data} persist={persist} trainingLevel={trainingLevel} />}
      {page === "shop" && <ShopTab data={data} persist={persist} />}
      {page === "timer" && <TimerTab />}
      {page === "log" && <LogTab data={data} persist={persist} />}
      {page === "charts" && <ChartsTab data={data} bw={bw} />}

      {xpToast && <XPToast toast={xpToast} onDone={() => setXpToast(null)} />}
      <LevelUpReveal info={levelUp} onClose={() => setLevelUp(null)} />
    </Shell>
  );
}

/* --------------------------- SHELL -------------------------------- */

function Shell({ children }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: C.bg,
        padding: "20px 14px 40px",
        position: "relative",
      }}
    >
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
        @media (prefers-reduced-motion: reduce) {
          .cq-blink { animation: none; }
          .cq-rays { animation: none; }
          .cq-pop, .cq-loot, .cq-loot-text { animation: none; }
          .cq-toast-in { animation: none; }
          .cq-toast-out { animation: none; }
        }
      `}</style>
      <div className="cq-scan" />
      <div style={{ maxWidth: 560, margin: "0 auto", position: "relative", zIndex: 1 }}>
        {children}
      </div>
    </div>
  );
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
       or two passes a frame. */
    addLight: (fn) => {
      const [pos, nrm, own] = surface;
      for (let o = 0; o < W * H; o++) {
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
      const [dx, dy, dz] = [x - a[0], y - a[1], z - a[2]];
      const t = clamp((dx * ux + dy * uy + dz * uz) / uu);
      return Math.hypot(dx - ux * t, dy - uy * t, dz - uz * t) - ra - (rb - ra) * t;
    },
  };
};

/* Six shades of a color, with cool shadows and warm lights. */
const FIGURE_SHADES = [0.2, 0.36, 0.56, 0.82, 1];
const figureRamps = {};
const figureRamp = (hex) => {
  if (!figureRamps[hex]) {
    const c = hexColor(hex);
    const dark = [0.15, 0.08, 0.24];
    const bright = [1, 0.96, 0.84];
    const b = 0.35 + 0.65 * Math.min(1, Math.max(...c) * 1.275);
    figureRamps[hex] = [
      ...[0.72, 0.5, 0.26].map((k) => mix3(c, dark, k)),
      c,
      mix3(c, bright, 0.2 * b),
      mix3(c, bright, 0.42 * b * b),
    ];
  }
  return figureRamps[hex];
};
const FIGURE_LINE = [0.07, 0.05, 0.13];

/* Draws groups of shapes at `scale` pixels per metre, with the point (0, 0, 0)
   at pixel `origin`. `turn` and `nod` are the angles they're seen from: below zero, `nod` shows
   them from above, or a head looking down.
   `casters` are shapes that only throw shadow. Returns colors (0-1, one
   [r, g, b] or null per pixel) and `spot(point)`: the pixel a point on the
   surface lands on, or null if something is in front of it. */
const FIGURE_REACH = 2; // everything is within this many metres of the origin
const drawFigure = (groups, { w, h, scale, origin, turn = 0, nod = 0.13, light, casters = [] }) => {
  const [ct, st, cn, sn] = [Math.cos(turn), Math.sin(turn), Math.cos(nod), Math.sin(nod)];
  const toModel = ([x, y, z]) => {
    const back = y * sn + z * cn;
    return [x * ct - back * st, y * cn - z * sn, x * st + back * ct];
  };
  const toView = ([x, y, z]) => {
    const back = z * ct - x * st;
    return [x * ct + z * st, y * cn + back * sn, back * cn - y * sn];
  };
  const [ax, ay, az] = toModel([0, 0, -1]);
  const [lx, ly, lz] = toModel(normalize(light));
  const bounded = groups.map(({ blend = 0, parts }, id) => {
    const c = [0, 1, 2].map((i) => parts.reduce((sum, [s]) => sum + s.c[i], 0) / parts.length);
    const r = Math.max(...parts.map(([s]) => Math.hypot(...sub(s.c, c)) + s.r)) + blend / 4;
    return { id, c, r, blend, shapes: parts.map(([s]) => s), parts };
  });
  const shading = [...bounded, ...casters.map((s) => ({ c: s.c, r: s.r, blend: 0, shapes: [s] }))];
  // The surface nearest to a point: how far, and which shape of which group.
  let hitGroup = null;
  let hitShape = 0;
  const groupDistance = (g, x, y, z) => {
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
    for (const g of list) {
      const away = Math.hypot(x - g.c[0], y - g.c[1], z - g.c[2]) - g.r;
      if (away >= best) continue;
      const d = away > 0.12 ? away : groupDistance(g, x, y, z);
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
    const here = [g];
    const e = 0.004;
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
    const ramp = figureRamp(color);
    const around = beside(o);
    if (around.some((n) => n < 0 || !paint[n])) return mix3(ramp[0], FIGURE_LINE, 0.55);
    // Where something stands in front, what's behind darkens at its edge.
    return ramp[around.some((n) => depth[n] - depth[o] > 0.045) ? Math.max(0, shade[o] - 2) : shade[o]];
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
  rental: { upper: "#d3cad3", rand: "#efe6d8", heel: "#b9aebd", patch: "#39404f", tie: "velcro", strap: "#39404f", loop: "#efe6d8" },
  bd_focus: { upper: "#cf4d43", rand: "#35323f", patch: "#a83a38", tie: "velcro", strap: "#ee7a6c", loop: "#cf4d43" },
  la_sportiva_stick_kit: { upper: "#2f9a4e", rand: "#f0b429", heel: "#24803f", tie: "laces", strap: "#ffd95c", loop: "#2f9a4e" },
  wild_climb_pantera_v2: { upper: "#2a9bea", rand: "#1d2130", patch: "#f3e27a", tie: "strap", strap: "#d23a3a", loop: "#d23a3a" },
  drago: { upper: "#ffc830", rand: "#24212c", patch: "#24212c", tie: "strap", strap: "#dc3a2a", loop: "#2f6f78" },
  scarpa_drago_lv: { upper: "#23222b", rand: "#17161e", heel: "#f2efe6", patch: "#f2efe6", tie: "strap", strap: "#f2efe6", loop: "#2fa39a" },
  ocun_sigma: { upper: "#1e4766", rand: "#2c2b33", heel: "#ff7a1c", tie: "laces", strap: "#ff8f3a", loop: "#d42b46" },
  la_sportiva_miura: { upper: "#3b3942", rand: "#24232b", patch: "#f0a531", tie: "velcro", strap: "#f0a531", loop: "#8d8a99" },
  la_sportiva_tarantula: { upper: "#2467b4", rand: "#2b2b34", heel: "#2b2b34", tie: "velcro", strap: "#f08a2c", loop: "#f08a2c" },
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
/* main color, rim, and what's printed on it: `print(x, y, angle)` gets the
   height over the bag's middle and the way it faces, 0 being the front. */
const label = (x, y, cy, w, h) => Math.abs(x) < w && Math.abs(y - cy) < h;
const zigzag = (x, y, colors) => colors[Math.floor((y + 9) / 0.014 + (((x + 9) / 0.022) % 2 < 1 ? 0.5 : 0)) % colors.length];
const BAG_STYLES = {
  temu_chalk_bag: { main: "#454356", rim: "#33313f", print: (x, y) => label(x, y, 0.02, 0.026, 0.012) && "#a6a3b4" },
  black_diamond_mojo: {
    main: "#8fc9b8",
    rim: "#6da394",
    print: (x, y) => (Math.abs(x) + Math.abs(y - 0.015) < 0.028 ? "#1f4f57" : y < -0.045 && "#7db5a5"),
  },
  mammut_basic_chalk_bag: { main: "#ffcc14", rim: "#2b2a33", print: (x, y) => Math.hypot(x, y + 0.03) < 0.022 && "#fff6cf" },
  ocun_push: {
    main: "#2167dd",
    rim: "#171a24",
    print: (x, y) => (label(x, y, 0.035, 0.014, 0.014) ? "#e5343a" : label(x, y, -0.02, 0.01, 0.032) && "#f2efe6"),
  },
  evolv_corduroy_chalk_bag: {
    main: "#cb5a20",
    rim: "#a84718",
    print: (x, y, a) => (label(x, y, -0.02, 0.028, 0.02) ? "#f2e6cf" : ((a + 9) / 0.3) % 2 < 0.7 && "#b04b18"),
  },
  sierra_climbing_tube: {
    main: "#dc2f24",
    rim: "#1f1d26",
    print: (x, y) =>
      y > 0.012 ? zigzag(x, y, ["#f2e6cf", "#2f8f9e", "#f2e6cf", "#ff8a3c"]) : label(x, y, -0.035, 0.022, 0.022) && "#f7ddb0",
  },
  fancy_chalk_bag: {
    main: "#6a4522",
    rim: "#d0902a",
    print: (x, y) => (Math.abs(x) < 0.01 && y > -0.03 ? "#1f1a1c" : y > 0.02 ? "#d0902a" : label(x, y, -0.055, 0.026, 0.012) && "#e6c79a"),
  },
  rugne_chalk_bucket: { bucket: true, main: "#dfb57c", rim: "#c79c62", print: (x, y) => label(x, y, -0.03, 0.026, 0.008) && "#3a2c22" },
  rugne_prism_bucket: {
    bucket: true,
    main: "#8f9ad0",
    rim: "#6f7ab4",
    print: (x, y) => {
      const [u, v] = [x + y * 0.7, y - x * 0.6];
      return ["#ffd23c", "#ff5f86", "#f4f1ea", "#25b8d9", "#ff8a3c", "#8f9ad0"][
        (Math.floor((u + 9) / 0.045) * 2 + Math.floor((v + 9) / 0.052) * 3) % 6
      ];
    },
  },
  sierra_chalk_bucket: {
    bucket: true,
    main: "#22212c",
    rim: "#121118",
    print: (x, y) => (y > 0.018 && y < 0.055 ? zigzag(x, y, ["#e0342a", "#ffc53d", "#e0342a"]) : label(x + 0.02, y, -0.03, 0.022, 0.026) && "#f2ddb8"),
  },
};
const BAG_HALF = 0.082; // half its height
const FUR_BUMPS = (x, y, z) => Math.sin(x * 95 + Math.sin(y * 40) * 1.5) * Math.sin(y * 70 + z * 50);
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
      { parts: [[egg([0, 0.1, -0.01], [0.055, 0.02, 0.05]), CHALK]] },
    ];
  },
  shark_chalk_bag: () => {
    const [skin, belly, gum] = ["#8d8f9c", "#e9e9ee", "#d9566a"];
    // A shark standing on its tail, mouth open for the chalk.
    const paint = (x, y, z) => {
      if (y > 0.068) return ((Math.atan2(x, z) + 9) / 0.42) % 1 < 0.6 ? "#ffffff" : gum;
      if (Math.hypot(x + 0.035, y - 0.03, z - 0.062) < 0.022) return Math.hypot(x + 0.037, y - 0.03) < 0.011 ? "#23202c" : "#ffffff";
      if (Math.abs(y + 0.01) < 0.03 && x > 0.02 && ((x + 9) / 0.018) % 2 < 0.8 && z > 0) return "#6a6c7a";
      return x < -0.045 || (x < -0.01 && y < -0.02) ? belly : skin;
    };
    const fin = (a, b, ra, rb) => {
      const s = bone(a, b, ra, rb);
      return solid(s.c, s.r, (x, y, z) => Math.max(s.d(x, y, z), Math.abs(z - 0.01) - 0.014) * 0.9);
    };
    return [
      {
        blend: 0.02,
        parts: [
          [bone([0, 0.045, 0], [0.015, -0.085, 0], 0.076, 0.032), paint],
          [fin([0.05, 0.0, 0.01], [0.12, -0.035, 0.01], 0.034, 0.008), skin],
          [fin([0.015, -0.1, 0.01], [0.075, -0.15, 0.01], 0.024, 0.008), skin],
          [fin([0.015, -0.1, 0.01], [-0.045, -0.145, 0.01], 0.024, 0.008), skin],
        ],
      },
      { parts: [[egg([0, 0.112, 0], [0.05, 0.026, 0.05]), CHALK]] },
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
    return [{ blend: 0.01, parts: [[body, paint], ear(-1), ear(1)] }, { parts: [[egg([0, 0.085, 0], [0.066, 0.026, 0.066]), CHALK]] }];
  },
};
/* A chalk bag around its own middle, its front toward +z. */
const bagShape = ({ main, rim, bucket, print }) => {
  const wide = bucket ? 0.098 : 0.078;
  const body = solid([0, 0, 0], 0.15, (x, y, z) => {
    const taper = wide - (bucket ? 0.1 : 0.06) * (y < 0 ? -y * 0.4 : 0);
    const [u, w] = [Math.hypot(x, z * (bucket ? 1.15 : 1)) - taper + 0.018, Math.abs(y) - BAG_HALF + 0.018];
    return (Math.hypot(Math.max(u, 0), Math.max(w, 0)) + Math.min(Math.max(u, w), 0) - 0.018) * 0.9;
  });
  const paint = (x, y, z) => (y > BAG_HALF - 0.022 ? rim : (print && z > -0.03 && print(x, y, Math.atan2(x, z))) || main);
  return [{ parts: [[body, paint]] }, { parts: [[egg([0, BAG_HALF, 0], [wide * 0.8, 0.026, wide * 0.75]), CHALK]] }];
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
  const known = { shoes: SHOE_STYLES, chalk: { ...BAG_STYLES, ...ANIMAL_BAGS }, harness: HARNESS_STYLES }[item.slot]?.[item.itemId];
  if (known) return known;
  const [a, b, c] = sprite ? pictureColors(sprite) : ["#8d8a99", RUBBER, "#ede6d6"];
  return {
    shoes: { upper: a, rand: b, tie: "velcro", strap: c, loop: c },
    chalk: { main: a, rim: b, print: (x, y) => label(x, y, -0.01, 0.026, 0.02) && c },
    harness: { belt: a, trim: b, legs: a, legTrim: b, belay: c, gear: c },
  }[item.slot];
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
const SCENES_KEPT = 2;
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

const CHEST = { half: 0.31, deep: 0.21, tall: 0.27, lid: 0.165 };
/* wood and its seams, metal with its rivets, and what hangs on the front. */
const CHEST_STYLES = {
  daily: { wood: ["#8a5230", "#7a4628"], seam: "#4a2a1c", metal: "#b9c6d8", rivet: "#eef4fb", dark: "#74839c", clip: "#3a8fe0" },
  standard: { wood: ["#5b3524", "#4d2c1f"], seam: "#2c1814", metal: "#f2b51f", rivet: "#fff0a0", dark: "#b0720f", clip: "#e5343a", studs: true },
  rankup: { wood: ["#7a3fc0", "#6a33ab"], seam: "#3d1b6e", metal: "#e08a2c", rivet: "#ffe08a", dark: "#94501a", clip: "#ff4d8d", gems: true },
};
const chestShape = (style, open, inner) => {
  const { wood, seam, metal, rivet, dark, clip, studs, gems } = style;
  const { half, deep, tall, lid } = CHEST;
  // Metal along the edges and in two bands round the chest, planks between.
  const bands = (x, along) => {
    const edge = half - Math.abs(x);
    const band = Math.abs(Math.abs(x) - 0.125);
    if (edge < 0.045 || band < 0.022) {
      const rivets = (((along + 9) / 0.068) % 1) - 0.5;
      const off = edge < 0.045 ? edge - 0.022 : band;
      return Math.hypot(rivets * 0.068, off) < 0.011 ? rivet : metal;
    }
    return null;
  };
  const planks = (x, along, width) => {
    const plank = (along + 9) / width;
    if (plank % 1 < 0.13) return seam;
    return noise(x * 9 + Math.floor(plank) * 5, along * 40) > 0.55 ? wood[1] : wood[0];
  };
  const base = roundBox([0, tall / 2, 0], [half, tall / 2, deep], 0.014);
  const hollow = roundBox([0, tall / 2 + 0.06, 0], [half - 0.035, tall / 2 + 0.03, deep - 0.035], 0.01);
  const box = solid(base.c, base.r, (x, y, z) => Math.max(base.d(x, y, z), -hollow.d(x, y, z)));
  const boxPaint = (x, y, z) => {
    if (hollow.d(x, y, z) < 0.006) return inner;
    if (y > tall - 0.045 || y < 0.04) return Math.abs(y - (y < 0.04 ? 0.04 : tall - 0.045)) < 0.006 ? dark : metal;
    if (Math.abs(x) > half - 0.004) return Math.abs(z) > deep - 0.04 ? metal : planks(z, y, 0.066);
    return bands(x, y) || planks(x, y, 0.066);
  };
  // The lid: half a barrel, hollow underneath, hinged at the back.
  const barrel = (x, y, z, k) => (Math.hypot(z / (deep - k), (y - tall) / (lid - k)) - 1) * (lid - k);
  const shut = solid([0, tall + lid / 2, 0], half + 0.12, (x, y, z) =>
    Math.max(Math.max(barrel(x, y, z, 0), -barrel(x, y, z, 0.03), Math.abs(x) - half, tall + 0.004 - y), Math.min(0, Math.abs(x) - half + 0.03)) * 0.85
  );
  const ends = solid([0, tall + lid / 2, 0], half + 0.12, (x, y, z) => Math.max(barrel(x, y, z, 0), half - 0.03 - Math.abs(x), Math.abs(x) - half, tall + 0.004 - y) * 0.85);
  const hinge = [0, tall, -deep];
  const angle = -open * 1.75;
  const top = hinged(shut, hinge, angle);
  const sides = hinged(ends, hinge, angle);
  const lidPaint = (px, py, pz) => {
    const [x, y, z] = top.inside(px, py, pz);
    if (barrel(x, y, z, 0.03) < 0.012 && Math.abs(x) < half - 0.028) return inner;
    if (y < tall + 0.036) return y > tall + 0.03 ? dark : metal;
    if (Math.abs(x) > half - 0.004) return barrel(x, y, z, 0) > -0.032 ? metal : planks(z, y, 0.06);
    const round = Math.atan2(z / deep, (y - tall) / lid) * 0.19;
    return bands(x, round) || planks(x, round, 0.075);
  };
  const groups = [
    { parts: [[box, boxPaint]] },
    { parts: [[top.shape, lidPaint], [sides.shape, lidPaint]] },
  ];
  // the lock plate, and a carabiner through it that drops off when it opens
  const plate = roundBox([0, tall - 0.035, deep + 0.008], [0.042, 0.048, 0.012], 0.008);
  groups.push({ parts: [[plate, (x, y) => (Math.hypot(x, y - tall + 0.03) < 0.011 ? "#1b1730" : metal)]] });
  if (open < 0.05) {
    const c = [0, tall - 0.075, deep + 0.034];
    const ring = solid(c, 0.08, (x, y, z) => {
      const [u, v] = [x - c[0], y - c[1]];
      const oval = Math.hypot(u, Math.max(0, Math.abs(v) - 0.026)) - 0.03;
      return Math.hypot(oval, z - c[2]) - 0.0095;
    });
    groups.push({ parts: [[ring, (x, y) => (x > 0.015 && Math.abs(y - c[1]) < 0.024 ? "#f4f6fb" : clip)]] });
  }
  for (const s of [-1, 1]) for (const e of [-1, 1]) groups.push({ parts: [[egg([s * (half - 0.03), 0.004, e * (deep - 0.03)], [0.036, 0.026, 0.036]), studs || gems ? metal : dark]] });
  const onLid = (at, r, color) => {
    const piece = hinged(egg(at, r), hinge, angle);
    groups.push({ parts: [[piece.shape, color]] });
  };
  if (studs) onLid([0, tall + 0.075, deep * 0.93], [0.03, 0.03, 0.014], "#e5343a");
  if (gems) {
    onLid([0, tall + 0.08, deep * 0.93], [0.036, 0.044, 0.018], "#ff4d9a");
    for (const s of [-1, 1]) {
      onLid([s * 0.218, tall + 0.1, deep * 0.84], [0.022, 0.022, 0.014], "#3de0e0");
      onLid([s * 0.125, tall + lid, 0], [0.026, 0.03, 0.026], "#ffc53d");
      groups.push({ parts: [[egg([s * 0.218, 0.13, deep + 0.004], [0.024, 0.03, 0.012]), "#ff4d9a"]] });
    }
  }
  return groups;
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

const CHEST_LOOK = { turn: -0.55, nod: -0.42, light: [-0.5, 0.75, 0.62] };
/* A chest drawn at `scale` pixels per metre, its foot at the bottom middle.
   `glow` colors the inside. */
const drawChestModel = (key, { w, h, scale, open = 0, glow = "#2a1a2e" }) => {
  const groups = key === "holdbox" ? holdBoxShape(open, glow) : chestShape(CHEST_STYLES[key], open, glow);
  return drawFigure(groups, { w, h, scale, origin: [w / 2, h - Math.round(0.14 * scale)], ...CHEST_LOOK });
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

/* ---------------------------- LIVING SHOP --------------------------- */
/* Billy's shop: the featured set hangs on the pegboard, the day's holds sit
   in the counter, and Billy stands in between. Runs on the same engine as the
   walls, with the pegboard as its board. */
const SHOP_VIEW = {
  width: 240,
  height: 308,
  camera: { y: 1.5, z: 6.4, f: 500, horizon: 150 },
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
/* World to shop pixels. */
const shopPixel = ([x, y, z]) => {
  const { width, camera } = SHOP_VIEW;
  const k = camera.f / (camera.z - z);
  return [width / 2 + x * k, camera.horizon - (y - camera.y) * k];
};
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
/* 3x5 characters for price tags and notes. */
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
      beam([LAMP.x, 3.4, LAMP.z], [LAMP.x, 2.86, LAMP.z], 0.008, "black");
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
  create: createShop,
  grid: [SHOP_VIEW.width, SHOP_VIEW.height],
  aspect: `${SHOP_VIEW.width} / ${SHOP_VIEW.height}`,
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
   draws them: `tint` is the light on them, white if left out. */
const stageClimber = ({ at, scale }) => {
  const [standX, standY] = at.map(Math.round);
  const u = scale / 95;
  const size = { w: 2 * Math.round(62 * u), h: Math.round(170 * u) };
  const climber = createClimber({ ...size, scale, feet: size.h - 8, light: [-0.45, 0.8, 0.62] });
  return (f, { look, gear, mood, since }, t, wind, tint) => {
    climber.dress(look, gear);
    for (let y = Math.floor(-4 * u); y <= 5 * u; y++)
      for (let x = Math.floor(-30 * u); x <= 34 * u; x++)
        if (Math.hypot((x / u - 2) / 31, y / u / 4.6) < 1) f.pixel(standX + x, standY + y, SHADE, 0.38);
    const busy = mood && since < CLIMBER_MOODS[mood].seconds;
    const doing = busy ? CLIMBER_MOODS[mood] : {};
    const glance = t % 17;
    const idle = !wind || glance < 9 ? "ahead" : glance < 13 ? "front" : glance < 15 ? "right" : "ahead";
    const hop = wind && doing.hop ? Math.round(4 * u * Math.abs(Math.sin(since * 8))) : 0;
    climber.draw(
      {
        pose: doing.pose,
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
  height: 236,
  camera: { y: 1.3, z: 6, f: 500, horizon: 100 },
  board: { w: 1.02, len: 0.78, y: 1.13, lean: 0 },
};
const DEN = {
  climber: [0, 0.1, 0.9], // where they stand
  toolX: 0.87, // the middle of the training board
  shelf: { x0: -1.38, x1: -0.62, y: 0.86 },
  chest: [1.02, 0, 0.75],
  signY: 2.17,
};
/* World to den pixels. */
const denPixel = ([x, y, z]) => {
  const { width, camera } = DEN_VIEW;
  const k = camera.f / (camera.z - z);
  return [width / 2 + x * k, camera.horizon - (y - camera.y) * k];
};

/* Text as rows of true/false, in the app's own font. Anything it lacks
   letters for is drawn finer, so it stays readable. */
const signTexts = {};
const SIGN_FONT = "'Press Start 2P', monospace";
const textPixels = (text) => {
  const plain = /^[ -~]*$/.test(text);
  const ready = !document.fonts || document.fonts.check(`8px ${SIGN_FONT}`);
  const key = `${text}|${ready}`;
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
    const zoom = plain && w * 2 <= 212 ? 2 : 1;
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
  create: createDen,
  grid: [DEN_VIEW.width, DEN_VIEW.height],
  aspect: `${DEN_VIEW.width} / ${DEN_VIEW.height}`,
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
/* World to pixels, on the main menu. */
const homePixel = ([x, y, z]) => {
  const { width, camera } = HOME_VIEW;
  const k = camera.f / (camera.z - z);
  return [width / 2 + x * k, camera.horizon - (y - camera.y) * k];
};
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
const createSky = ({ W, H }, far) => {
  const sky = new Float32Array(W * H * 3);
  const cloud = new Float32Array(Math.ceil(W / SKY_CELL));
  let frame = 0;
  let lit = null;
  return (f, T, t, orb) => {
    const all = T !== lit;
    lit = T;
    frame++;
    const base = HOME_VIEW.camera.horizon;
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
const landscape = ({ tri, part }, height, rows, mat, cols = 40) => {
  part();
  const { z: eye } = HOME_VIEW.camera;
  const at = (row, col) => {
    const z = rows[row];
    const x = ((col / cols) * 2 - 1) * (eye - z) * 0.27;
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
  const m = HOME_VIEW.camera.f * near; // pixels per metre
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
    // The light board, tilted out over the mats on the right.
    const led = wallFacet([[0.66, 0.34, -2.35], [1.62, 0.34, -1.8], [1.62, 2.56, -1.15], [0.66, 2.56, -1.7]]);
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

/* `unlockLevel` is a training level, as with the walls. Scenes with a
   `rarity` instead turn up in chests, once (see findScene). */
const HOME_SCENES = Object.fromEntries(
  [
    ["bedroom", "BEDROOM", 0, createBedroom],
    ["hills", "GREEN HILLS", 12, createHills],
    ["beach", "BEACH", 27, createBeach],
    ["gym", "CLIMBING GYM", "epic", createGym],
  ].map(([key, label, unlock, create]) => [
    key,
    { key, label, create, ...(unlock in RARITY ? { rarity: unlock } : { unlockLevel: unlock }), grid: [HOME_VIEW.width, HOME_VIEW.height] },
  ])
);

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
const SCENE_FRAME_MS = 83; // 12 a second suits pixel art and spares the battery
const SCENE_MAX_REST_MS = 250;
const BUILD_STEP_MS = 24;
const RELIGHT_HOURS = 0.04;
const localHour = () => {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60;
};
function LivingWall({ def, renders, outline = {}, floating, show }) {
  const canvasRef = useRef(null);
  const state = useRef({ holds: null, time: null, job: null, latest: null });
  state.current.latest = { renders, outline, floating, show };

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
      if (!visible || ms < next) return;
      const start = performance.now();
      if (!refresh(true)) return;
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
  const hint =
    msg ||
    (drag
      ? drag.overTray
        ? drag.holdId
          ? "Let go to take it off the wall."
          : "Drag it up onto the wall."
        : "Green fits. Red gets nudged to the nearest gap."
      : armedId
      ? "Tap the wall to place it."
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
                width: 60,
                height: 60,
                flexShrink: 0,
                boxSizing: "border-box",
                padding: 6,
                // Sideways swipes scroll the tray; upward ones reach us as a drag.
                touchAction: "pan-x",
                cursor: "grab",
                background: C.bgDeep,
                border: `2px solid ${armedId === item.id ? C.bone : RARITY[item.rarity].color}`,
                opacity: drag?.item.id === item.id ? 0.35 : 1,
              }}
            >
              <img
                src={item.image}
                alt={item.name || item.rarity}
                draggable={false}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  imageRendering: "pixelated",
                  pointerEvents: "none",
                }}
              />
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

  const isUnlocked = (key) => trainingLevel >= WALL_DEFS[key].unlockLevel;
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
    <div>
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

        <div
          onClick={locked ? undefined : () => setEditing(true)}
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: wallDef.aspect,
            border: `2px solid ${C.panelHi}`,
            boxSizing: "border-box",
            cursor: locked ? "default" : "pointer",
            marginBottom: 12,
          }}
        >
          {/* The editor covers this one, so only one of them needs to run. */}
          {!editing && <LivingWall key={activeWall} def={wallDef} renders={renders} />}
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
    </div>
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

/* A single hold's picture, sized to fit its place in the counter. */
const goodsPicture = (listing, [w, h]) => {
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
  // The shop wants the whole screen, so bring it up to just below the tabs.
  const panelRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    const top = panelRef.current.getBoundingClientRect().top + window.scrollY - 56;
    window.scrollTo({ top, behavior: isCalm() ? "auto" : "smooth" });
  }, [open]);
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

  if (!shop) {
    return (
      <Panel style={{ padding: 14 }}>
        <div style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: C.boneDim }}>
          Loading today's shop…
        </div>
      </Panel>
    );
  }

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
          note: RARITY[listing.rarity].label,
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
    <div ref={panelRef}>
      <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.gold}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 12, color: C.gold }}>SHOP</span>
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 12, color: C.gold }}>
            <CoinIcon /> {coins}
          </span>
        </div>

        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: SHOP_DEF.aspect,
            border: `2px solid ${C.panelHi}`,
            boxSizing: "border-box",
            background: C.bgDeep,
            marginBottom: 12,
          }}
        >
          {open && (
            <>
              <LivingWall def={SHOP_DEF} renders={renders} show={show} />
              <SceneSpot grid={SHOP_DEF.grid}
                label={set ? `Featured set: ${set.name}${setSold ? ", sold" : ""}` : "Pegboard"}
                box={boardBox}
                onTap={pickSet}
              />
              <SceneSpot grid={SHOP_DEF.grid} label="Talk to Billy" box={[14, 112, 100, 196]} onTap={chat} />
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
          )}
        </div>

        <BillySpeech text={speech?.text || ""} at={speech?.at || 0} onTap={chat} />

        {offer ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 8 }}>
              <span style={{ fontFamily: "'VT323', monospace", fontSize: 22, lineHeight: 1, color: C.bone }}>{offer.name}</span>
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
      </Panel>
    </div>
  );
}

/* ------------------------- ITEM MANAGER ----------------------------- */
/* Lets the user add their own catalog items directly — no round trip
   needed for plain, already-transparent single images. Sheets that need
   segmenting still go through chat; this just handles the simple case
   entirely client-side via FileReader, merged into the effective catalog
   by getEffectiveCatalog(). */

/* An item's picture, drawn only once it's about to scroll into view: there
   are hundreds of them, and most are made on the spot from a 3D hold. */
function ItemPicture({ item }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin: "100px" }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <span ref={ref} style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      {seen && (
        <img
          src={item.image}
          alt={item.name}
          style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", imageRendering: "pixelated" }}
        />
      )}
    </span>
  );
}

function ItemsPage({ data, persist, onBack }) {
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

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <Btn onClick={onBack} color={C.panelHi} small>
          ← Back
        </Btn>
        <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 12, color: C.bone }}>
          ITEMS
        </span>
      </div>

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
    </div>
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
    frames.push(drawChestModel(key, { w: 92, h: 98, scale: REVEAL_CHEST_PX, open: LID_STEPS[frames.length], glow: "#fff0b8" }));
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
const SCENE_CHANCE = { daily: 0.02, standard: 0.06, rankup: 0.12, holdbox: 0 };
const findScene = (tier, data) => {
  const missing = Object.values(HOME_SCENES).filter((s) => s.rarity && !(data.foundScenes || []).includes(s.key));
  if (!missing.length || Math.random() >= SCENE_CHANCE[tier]) return null;
  const { key, label, rarity } = missing[Math.floor(Math.random() * missing.length)];
  return { id: uid(), slot: "scene", scene: key, name: label, rarity, image: SCENE_PICTURES[key] };
};
/* What's shown when one is found: too slow to render on the spot. */
const SCENE_PICTURES = {
  gym: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFgAAABYCAYAAABxlTA0AAAQAElEQVR4Aeyc65nrtrKm6zkZIAWkwB0CHQIdglYI6hCkEFohtEJohWCGsBXCYQgz71sgKerSq5fH3nv+eJlFAIVCofChcKXa//O///vv//MP/ecw+J/4599/FIF/AP6PwhvxD8D/bYB///1HLPTbbz/iX//a0G9v8S/ot9+O8Rvhv/71e8r++HGMt7dTUoub/jPUyqrjdDrH8SidCP8MnWMpq55Gf8IG2zCTbdjS77+/0U5pwcb4ln6AR6PH/nry4Ol6jZWm6VE+Cv81ZiEocUVemibKIV9KjdoNUftGQTzqEI16wq5R8vuYosREuanWiM50zXQpXRTSC9XaRRfXpIm8qair0USd6riqizwMSB2puzYZeY1MD9iwJeqlLvVcbRXxkvZ1qad0XVTqprEzNiPhlihF+2FS+v55AriUci+xpLbsOd5kaxoBRtgPKAAl2IpU4l2tUWaqGkq8lhJVAYwqgFOHXVSASPm+p08G2oLR1wm5Sl7T22U5yqKj62p0Fd1WjFwBkIKO0iFPPd2wpxzxrIMyWRb52kWxHFSVJbQdBT3yLdd1XXTmAbRpGhiCn3IRoenPVKKUSu798wSwnqBgqR2SqiGYH1QQw6t5iOB9vIsyzZPHywUefpNlI8bzmU4FqFlMSY29jsjZIBpQATQNz8yIK3w0RIE/oftyOYd6Gx9F+UxxHccY0RMVq5AthujggVUC3KKDr/7AKuVb2wAIIR4qY9SN5zBeAVWiSqQt0eRqV6IbhtCDtScVx+1fQlEAFiXqv+W02BPANjbV09AUscYWyXekOURRqGySjbNFmDbR8Ok6pgda+QhAcQVQwLgSv9IJRYPUjxxI0dAxaULG8vKKnoe+ql7ioMkgpSODiqmDnksg0/PMR5dlJTvQTpEE1k7VztSPDRlik7ZpoyNOm5OPDdafRHzCXnXabmpOaKLifLYBbIpx4PAhaXBHTwDrPY02cql5Ti9xAbJhSZYwv9CWKT0uG6dxyBlPAhg9cSTMNPkXvHyhxjvHkl5C5S+UOV2uIRmXd6astMoBnqCZbrouqy3KP9atx9kB97LWf8IG6RKrfgYiMxFdDsa0aSK2ds4SF4IHegI4PWcGjUnlQRyVPDqRGcKaBO9K7TbABQ8TFhHmsi52+92Ndn0MXY2B4Xs47GO/37e83RA7aSu7xBmiQ9/Fx1DiY1cos4uqZ0fkPLzoV5c6JfVLq07q3SUNrT51L/UR3soe4nA4YMsO7dPN/o44QNaZ2sih9YBtHM+KDCm1fZ4AXjIpukTXEByJ8+YhMj8TYAUNDkAt9AkmkC/YCugh0+UUBQqoMOycz+rEtHE5RozHzKvXcySNpww70ivFJfoyortZpdx1xKWoZyQszKPKlusprCPQq37JPOsuTAnWzcKQMtP5FNo1nY8ZXgmlkVA6n86aH9p/PqHX1hXbmGxssa0wWpLcOfIQfAnwvdxN0T1/SnBxxDgMcw6iznc5HxGXe51qXCA3WWN0wEWacIw+rmUIw8sEf+rJk9fHWG50zrwO3ylQxHm0cTQW/dZzmZiba9MzUo7uSJ3qla7kTfCvxY0e+qnX9ETdC7GSRRn27Cb3Ubpd1pOoFVowhQ5KhIc0z5pVMICHjNfPS4DTT35WCl3USa0RjN5giQ1sp1dpNHntAQTMUM65Tt4yb6UUGZPTCvvohZ8hQ06vvI7uFCBkbq1VC9Ui02LtrTdnHfBb2PjL23qkpofyZDjCxrlukgBI7VkXdTLfy2stKGku40VWFsb0VGXYmMi0yNP7JcCp8Un0xsAUKmrq9StrK7UE02QK2Tcd6TpT19XY4+J9X5HRGM2FCpoAJfgnMFsSgCQajRRVTDFOeCrVml50G1KcxYydiJGfkiUBEGBdK6zPzpRrMXm5lpBfaYS6k4hjgCJfUkFGehR4AjiFxGAjuU3Svk3OjDMgFGjXT7HvIjRuK2QjqD96eqAfujjsBxaqgXCXoYvPft+H4UB+NqoGXsU+lQU3t1F0hABfrmRslc9xO7h1yDUMtfNGgIoewdMWgZ2LZSA/I76oRwy016RUWFDxFfyumGRcZrC+5C60MufIE8Dop7MUnyUINJSA5xYjkY9rwfk8xeVCIwBZcPvaRSeYkKv/gOcikPLLS0C0tIFZWCQrK3bNTtjPHfDxsQ9pz4rfcxDoGAmW6Yj3Qx9JfZ/lgn9aLTh0TduHJ6hXttB2lH76bD/F6EhGB4ulHuy0Ia/D9oW00aoRNAt8CFQ10xw0Plnb5wlgG7AV+C4OpoFtLDwTe0akxxI9Q7ljmPU0MIkjAi3mMIEpPLgCgpvHXt0kH6M2cAFTsHds7XruOiRPX7mBQq+eK7iWb0CXXBcsX0qFTRfwEHl69Grn6QzJHVkDtqQ+iaz2qGchOdRv8EjPAD9KbNKYu0m16OVaQhoJizsFQM1TFlNs63Fq5sm4i0cala+m4NX7FeB3vFRISbySKA/q1ckuIW1wrjbPHMR4Msa4rwBdHfKM+Q7MHVxDZTcE9RLrQleW/Y7hlS0ijaF+a0AF2m5P6jVppuEDPQGcO4gHIZOW3+2CeRMJEzIlaqBu5r1ga8RQI+EwG3FtspTgoqRAtIa8SXcnBJHMy5dWX1ikzJNh2nBLWeei0YwWt64gykMgqOYpXEmz42Y0TVJgA1kTAC5eTkuwi84A9PUyh7qxNObShFdI7cHawtgrQdhcraDvkWDdPb8McOUkMwz09BDxvp+i0tuLplY9ZhNxmJ70YhqSTQLMPB0yZThNGM9xOxd2WMbbMeLIZt5QkCkzZ78IqAToaGrLIwmsGSfa2EurEymswFu9qBHEKT1c4NuMpVlWhz+wVy84Sdujn1hMj4zKlZj6jjjyaHlqS32GEGz28+jrrRjG5nkCeJO3iU4sPtg+l68YPgBwB22EnGkxECEfABYHjTdc5bJFayoCgfTqhSXQpwunrTFycl/4j6GdCKVHUl+C+yiTLYe5hHdCNCJ9U7ArZpQkdxQudlsnoOUkC55bMyzFkPK1I4vQ9IAO7IiHf78IcERfbyXRFz33AsnbKiXuxflUe4wVO1rEcytJzLTAEMU63jSM91yA6Rs0uARaPZoOMPuJGMq0lkqolCLZiakbySUkentk3lKPsZwuQlsAilOmC9phd+XeRBrZv4/sViTm5e7KlMjOBGehdszgjbdXvP5R7y8BzAij9yg6zURQuxIDFy9E87m9mJ8SQLZtCY6FbrkgMifkL8jgsMheoBFyJVfI6eZ6xpsVlbESDXriPTGAK7Bb6OxK7KL8UMfkE717CqmVjOBQTicFb8pdCqBPHOUnju1XqOK9tSJkR1M2h++zCfE9wDSYbacqGjYqERcmLeqOgXlHe5qAbwUICSiajkXq9sBPRRnCxsbr0MXYMfdh8Mj+c8RowbYaJEBH4YXm2pAhI7Pba+a3xPp+787x0Z+4iYMI+VaCx82gU6QwlVXIcCWsnpihzpfK9rMyU5UkmoznMtcS0QluhEfjzVfupNeK58j3ACPoNVwuRijOGkCOh+FMo40EliK3NNiKM8lrGyf59DgUOw4NAzdGAweKYTfEJMgAPsEPwixEVewHaZ2R5PzSyy0keFEOcXrM02CanKuFQKvvkRj+jMKrxNbSu+RG3C9zG+gNWxKgLqdMtPMsOBCdn28BdoV2y+Xly2Wc6EmGPr3rYjByejsTxyWAWOUT91TX2LGPhJF4e7Kb6wouExr94PrSHYOLGW0TZA8DHZN6BdDee1vANjTt7iP4stvm5Tfmk1fTxlrLXeR07eM4dlCJH2MfJ4Z5JOK8BRCQrnjemEBeOHBy4c4akACyo0kHsUeSgkLQ3WO7pTvmmvgW4EVycV7qjAR6DL4uLIpFKQC2xqH2YNvmOz9SCp46NNT5VXJudURcOWf7Cck8ZbbkUTrLAkC8sYVbMm0oO40p72gX5nOoZZYvzGPXwhVl2QFrhXAZdcxF2hd07J95Wi7N2T8PSvoQC2CNPU6Rs9ZDiV8C+MpG3XNAA5YjseBCDjcsTpVdlNgx8RfCih+3xmFBtH+m2UKGHukUwKLLnW9zCMssepTOtBHIdjeaQSBhh/iZR3AcWeQoCbXHWq1PPWyoQmKaxbIGiPNFyjTxZFbmf0khgToMhTvuErDDf+p7/zjE/rCLnilMOQvuuDfpupr3Hds2WEb6RYCDyR6zQMjbLAH3dLQo1NhdZ3XGDCMqslawpR5rC7uPDqO4OovKNOBdQoMZmAAvt2sqnuNw41yC2WXiIEDnwj9Dk1sb5JwnsYxqlGSShYd4tp+qcgoXYKcqQeqZhoa8xKaID8Jd17VbvaGHU9iaFco1GqhHwPF71hy2aLRBQCNroGamlhM7nQtDWwtQcPf8EsDYnIUS1FlxMnxhYF+n9JIE51Utyi2Egc7ZOed2NJ3yS9arUFAqDR8BIU9PNDgXP7zIhvfM9x/DGJ8zffQXtmaR9tQqINhWgQNh69yhq2oDlWmq8T0Lq3OwQMFmLaUzWW/OgHZhblQODeml/nro5NqhIHTmQyz9Tez182sAZ9mS7/vXFL3gMv4ctltPxK6Gd7NuLTZVXN0UDTb4jhTrusrBpg+BnQC6ApDXl/4cYN+5r71VonzPXjf4N44Vr4voALpiozsgFy+nFrIxF78EHUE7n/2pgXpYxBkIRwA+jY4cJVvbL8yTeZ8s6xfp5wBTeepRv5QJjchI8xQMF8zCPC3IEpscnJ4tEGVssNKWmjqGIDwydQjIhLn3pI57TuTc7d2yHugcWFTiArgKZg2k8FhsAjol2PUUvnaAGG0Z2S34m7UzQCGYD2wWbS3OJK8C+RTGqnFD05H6rKWl7t9LO++53/660gq2RW7qVdh3rbfdazovXtj2nNmhG5KDw9zk9bMfLH7AjsL2JtJAVtmGnBYyb37ZxMxmeijSzM8hYtxqFgJLcXenovXWxESRw/6KbaZx6QTLoj8jVTJlt8VOZbNwTjXsGuZkBu/s499ZADOxef3cgzdm2OjdjqYyn9G1OTWYzTSV7TwD7gh5AjvXLq8Bl3oYaXEsu/DjpPIL/+tw0xqFHpLWT8/Qgfixw0ckoNybA7A3YRbTnhFQ7fD0UXtpoAHo40EF7VEQMp0jhPnYToQV+y5inyfVKdqnsGBXUbiyHegjyhalZmIoCPycWoOfA6xBiKIqpwM77X0fscNzMTOHX/6iERmfnmW7kqH3HEsfx7qLt7onpBC6uHmNjuEbf8c/Glf6Ic7s904ceCTjRw4SYMzVgGPIiUIcmTZcK9zqMALomei6Ggc8bg+hKjoWzT27G0F2flcs+OdCdx5Z9OxI0jsWSTuSKGu1JY1x9nE3wb6+pW7vnwN8k0MZhtJLWJ4rdB9D7AGRfUA6VJ91eS2CHK7tPDqWLg+kNnhi/rMDwHnWmgUC0Tm9DXDHbfKLuJ52Zto5Y4t0Adzc6bAe5LDCXu3wC8XAbmN35QSILmuW7zFXOUeno+vCCe50Pudu5wpy3QAAEABJREFUwXxPsKhQBGdiS4ZZb8czB8ozn8fGO9td/Nyqof7u+RZgvdcSGmVoxfJqqdHVGh+1i4HMAlIaQzQ6pooCoP56xh/8+QO6ylDd0QuF7lCOQHXPZOZ0z7bOLcdT4C1tjdKNcxcjyynrSIUnbDVP9Y6yS+4crmFcejtyVJ55msHAYP8dSY5Uy0qZx1xnGdPS0hnGt/QtwFthDdM/w0OEtUBngARbnyZKgwaG344bss9DF4c+mFIiPt4HRgGZPE1w80ZPuomh7AcZPUz2Qnqucb9kGzaykNRSVIapdKerVN/FtNvF1M02zCIO9e2OQnZrozGJSQ0GTyz2Fdgd7fPgQjQfebeRmaz19csAg1fanDscatSrpB4vVjmsqMxPHV98O05o/uiukjfA8zcPa41PEUs+Mf8WRpnBLYy2RglFAm9f6oGGT5XRIJ50jJyLZxMriQOLkLuFw2FgXSqRPOZxeb31xf2/XwLY7VjHIsHIx1NLdqbGSarL+rGo4CmlY1bGkLAtZi6h8VdEuVfsv8SzTuzgFoZFNWLP9IT5CWyh04mk+qXqAe/5+DjE5+c7I22fwNkmm9GpC2lHkVep8pxv7Rj342Sl4wFMTpmmt/QCYFVLTUwjeqxrw2liUz4xJ125F7iGW7MLxjN+0ihlWqn2bmt4iy/vnD9no+Vl2t6wIknmAzlSHlgvktoskYX+4nxPWEGCjU2wSWRtIG9++r5nu7XnDmKXtrsIe8oLkOp6SqDKk1wHootZngDP3jswjJfQNr+9nbnw849w2iIam39PAOPtoX4rKlbGMdOV+Y3b/beLHHPQUNiyszIHoR5BCub9Y6/fc5DEYNSu7JxPAeLGIGGLNlQKDd6kwQxx5QjWh3RAig6+iJNmreeiaso9eGEr1cpGuKNp98AsbNwneAwWNCmHKHodoS5eRGFx0QS4dvaIHn8Ebr55hn4oNc/0lp4AHnYRhwMLUx/cKtGNSLu/nLeBmAwDYG1vJtwSMey8FXM+Ivfvf8Rqo/WpU8xTRsJzNUmWI8iPsH6OcliPdu7cu0f2rNIFcP1tRYbjlQv3RpZX9EwPLZ1i6KKo15o3u1qKfvV6AlhB7dwPwZwy8TGhraQqlN8RMczeAv/c44K2Kyv+afH/PmmQtbpfTBBNYByIaKe/hxi5ovQ2DlcEF9sF/IgoKRldyPSWUuVSBxn90HNQ6aLiWI1NSR4PKmTfPc8AI9gkmGs5JaXnzrwF3JaPnbiwe0WHx5lNuo1Z8ugHbrIoyGP8jlYhIuYT/OXnDly0AW6CScXAKYPZLN0Bw1ulguPJDP8gvz1uLz3htRQug5D7d++F5Tntedp7z93EPrxwL+BgXqsvY+vrNcAY546hSVEDkZpzLZH1KSx02Dqn7eWU1HbK33KSgVQL105QBtaaRiIfeHeGkr6TMW2vE6a8L6aFbKM6TUP4J9ACaN78XGN/OcX+DI3+2RYrBsYKpDsIPZEizMs1BryTrKhdlcUCGElsNPDYZDGqr5F/aMNc7MIntwDAUsb0Qk8AT5y7Bdc2SAq6VeGep21HYGBegov5pHzKBpNby7eeoZTUeIsMmorcLc15giUBU4oYl0w3Bg2lnMZJKpZgtUch7GoJ7J045VOf6tGjJypu2AOm8Z7V3SOzRTxI2Englouki539KKBezJ/HkSP1SLuVUilH6QUwFcz0BLDf3RbKX0xi54D3EoR9qiHG16MjupPnC6V6m4uA5BbMdBKVm5a/kHzwwtlRwoO1aPi1B4wSsLDVd0VSERxChSRSF+6iT5xAj9phFuEPPqZ62U52TmfeM7zxQdXpblmwBdbLniNz4ZkyFKVjryyGYyMWRtth21w01bWllwC7cvqHJtq2gGshvxJHjkWhNgbU7WFBrJljGRBDvPWsFSeRoSEJInGKMSJ48yDMo+lzMEdJLapuYTLnl547R5sACctKRKkgCgsRr2BVimm/56vILqJ2GF8wZQo//+iRwT/MynsJ0xKsYEA3HyABvrxvz7I9k5OtVYGJDT0BPNLLeq57X50DUzbi2FZq7DFwp+HkOMRKxVjMsEKsbm2lkQKLyPrAavFSwjImnmwqcCWCfIxvCea2jFmweOZYIZTobswCY+oiXUMHII7tMBPgQlsoiEcKj7Eb6QxOEz1KBjrSuLnZXvVBpiXz/Ns8v+2Z3tITwIvxQtYzNWyF/SpR0tDI30D0VEJz0nutxHhs/mnMJhlLvrILHxVL9CehJbGIHrLhK+FSxrNTH0pbYlfGGLgwFVBv+PpsHCBTqV+S3Qm4tSIZyguQdyjabXrXldgzL++Yo41r97tfLt4P4Z3EB6GyHfnO4+4uHsyIJ4AXAb13iRtOmHCmgW2awAFgdpBzlRUQ/fVH639JGlCRE0QXlwQSG+6KC5rkbsGQfIpEZURJyhpe9VbzzYQEyzxtFyR9+DJe0lnaHYP7/ymnDOdhfzBDscg5+nSKE/fCzt/q8B7Y+JkjtDJbegmw4Nq02daUF1xsZvjz8QVDPf0INv6Q+b/6sjGte+5LJIjodVpxX+1CmKDipQnsvfjrFOVZrVzO8dwLLhFssa6Ajc0YX5ZSuKxH3SMLmsBYt1me9gTQY7Ntdy06ctI7sZC58Kteu/xUr+zITsJp0fIesZ3P1bOlJ4DtbUnrLKjwmbPnMtmf8JQTd8BnLnnM90y/AOAvfU5Tx+q+NsXid6ThApcgYrjbIklgk2wFlS8aUv5Ow/eJDjArdqpP25weLOUO2JBsHvbx1K/X2Y7k8zKeJhiH/JFN9jE2aQusfIxLmeBl3FFA9O55Aphp5+ZgtNLtmHPvUuqCaX7YtNI3NswqNs9w5OWftZ6uXfjhURnzFiKbETCbkQmSZuJRzpNJpn9CFlsAmEvfpM0k1dH5etzlfI0RskN7eLgzuTzWR2B9xanD+IZodkgLy1HKWvfACw4m3R1vkd+GTwCruBFvPFfvne3Ocg4JTtDr78qc3M1AunkunuMBZGRgnvhG5q7EfEkZw5Vo6DIXmpcEz3CRMS7dpVfGGmnZc9KRdKl9XGoXZ+w4szM6RwOjx0GoAmxLVHZCLmrLDsDpy/Qff7zn3+d1tYb/BPfAvNmRbGWDa84h3t938fnxzg6QDAQ9BRLcPU8A2yVuobgbaX/YgUGPniLgCwm4GjPtS/kMC7ESbu6dNpT5O8kq5rHwpHYEWBe1Rh37CG2J6Ol8/24PwxilJY/F7ia6WhOkpbOdJhrYPbqtiYDHT/juJrra5J2PncuLoJGfUxLh9mkAbznow74oXdDDZJBOg4iujzwSLnJWQjSf1gyjNn0mZFkn4u1aVzVFEV48xv5r5NTmaSwdBrtcmPwfbrjY5VyMJR4w5LtgGcKiM4KvyhxKOM25Y3Bx8xdCLojKuOAp58JvuKUngEuNoINSxuEgTJlYXjKXeIZYakjg3GjvO+dNI7M1Fyz+PxliPIVzoHmKNioJ+DICGo8NAEpQtSRT5sv0NsMSL9Mzk/XCqeuC/XL8ZO9CqwcKUO4c8HBt9Mjr53vzUi02nVhg7ByCtEkwLWe4YGRZ5bf0BHDHXFPSiMIlx01UJVJySr7pCCMSacrw5iHNLsMf5vmnB32d4sAXho7Vs2bPkY8s7xxY1kWh9TFt3sqYIwnKHF+DR8Gv0gCUjZ/zdYDczqHIYW27zLcOWE+Pi/VXeYuw04S2L+klfAmwLXfo06GL3BqqaJNoIAsYxhMw+vSTKysspyCA3Q8dMpUF/K7kVsUaN4Ka9BAbZKPdZn1JFvgl4piEBw+MKs7FaaO6E+is7abE09z2RKY9nuYOnOg8NguiB5EP7oMl45b2wHXga7rxLT0B7NbGX42fz02sE22iwiMRhVMaYCC68HASLrRHvudN8/Gyy4VDgzQy/n//00A8pr8ydRHqwZgfXrhvgREwQfYIrcmCCra0N6diWXxKa05j27pac0eSHWYdKXF7PQHsb7x+HKecHnalxjsrnr/ecatyK2as4KUonzM0Vm+1tzXSnYhSW5q2iS/iytghEpbTKmIqf0Vf6HjF9nPRGTBGQBCYoG3uGpxHnXOXMv5vHc8ceXUyas7bNK8r/Y2aZQXShU45F0LTlnUtWeZs0ws9AeyfCHiblgIYY+jP9OcoWxt8upTAVqjG8m+pSOM1LPmilZH2WmRaipFKRMMI1sc5cUmknrli41KO6EXvHO45RHxO53ifLrEj3pZP9Dt5LsoI/TZ37Qc6DcdgHHqIUmRrlyAJuHfCqtc+AXYnpCxqwjwXN0mwcwojw4WS4O55AnjNpWGe4I8sWG/Ercw8h0/XCWzhIiTYvtAQMu6ANS0lIkTmR4+hXXOKdhJLHuHyOJctccMnveikf81KBRXbCkO+XYhHDBOfh7BZgbtRVLAZKpLeQZgKUh8vCzyR/BK2XdpmuwNZ6DFvK/cFwK6rEWeMP6f6VsT/HYw9morZKL+NNY7sb39cKkOpbCSb/H/jbeOEoas1/ESvN06Lq60GKAGc9ExbM3jjJK0DahTKVsjORCrIjZZuCuTrCO77jTfuItl0L7zH8AuA7ws1uKfwly/+b1/dYUTtqAG50ug4cnnCBsIGP1Zyl/5W4E76ywR9nx06AQf7fw7C1/Dnqcb9NeXrgkBHwQ5n3kFdBVzsd1TmB1B/+jUX7Ls2FWYSmz3BeZLbu92kDI0P1xoXQ8E33cIssb6+AHjNXyPUwXQAyBho3J8agTgnA1BlSHqwWOYiC6WMkZkyTdlMmiBico6Sao+8Fmtv01sZ41LmGqF/BfSNCxL/3w5nRpZH5DU/I74QpEuuLMpYzIizsPxo39bOXGklcI03chXZ2RMklfSQkaNXg+D55GLI9OT9helX9A3AGKX2p5JT+Hvf63gB4zPERXW5xmzPk/TKWBqAkW0Yo9z4hpzRc5gDBrk6xlr8KYJ5ycMTr1yeuID5V0g4dURkzvzCz5WFHOLq90Qm0I5OFyoXLo/J1ikJ5shuYlaAc0XkPE/B7Qx0Oo/5g2zlLGO4pdcAY0jbIiFqnMCHAWbAnrDEjs0h54j8qJtDx+EFgIu4oZQFeBkvWFbOXIRLJ25nMS4tJ//psZUAn6OC0KQyqcfIKzJzy1/TRtBA4BGZCTa4KGQrLMQUYGEUdKoh0R7jmNsS85tuotvnxCawrI6xYa3R1wDP2diDMwhrI9nGDF3tPfEcdl0YFoae8uY9Ek2LyT/eE1SGlEdoZQvDUMBj4ymPZbdp9WzTvxynMj21gaAWgYVKg8ypwDlXffgI+BfafRs8FOcAFeE87Dxreks3STXc0xPAFlSEKT76rMbUPe135GCJIDvkljJbKZuxEq6Q/w9e3MLeXmkuMAFwO7bOjFcBZfXmpWyCZQVb2cf0koeB2pll8MH0YkLT/tjEhcp51PZYxP9xnv+/NhcxmsnJjRHL4sagTaCV8RdBn5+HOBx2jGg5hY6p8fjvCWB7A3tC0a74fiwStpNX49umJAForOc3AKrzMadKjqYAAAUbSURBVCPLwXTuEjii2WzDv4Ws4FHRbOdSn9n+stLbM3lme7qTr2c3X8b/0eXHT/PNE6fcTWmxvQDT8gR3zwuALRpxqB299QJglLEjC070edCg3lTo0MnI/CqEEkHOd97FMig1546Sj87KtkjZpYzxb+lR+Ks0Rq6NJ54eQijP+1w/fHoKW8Az7lHYE52d798rn5na2okOsDHMRdF75CNTX1uw8Tl0knX3vACYy5rCBGGjEfW3DwSbh60aKQ8hRxaHIxX7c6QT1uVZnTzrWYhkVBZAF03BVCaNRl4dIwIdUw7B+ixlvwzJUMddT8HL9KplE6EuUwIhqEnYrYeYZdr8hfRMj8HmyfPDZx6VSThrE2QfKaOsVct7RU8AOyTqxhOefBjgzeaal60a3q52LHH4uFc8+qUW4y+QvDRAmaGPa614fvCdjL0n1ngB0+8GsK9psGISWS8f603ilQ0lfBJEAeY0fXNc4P1Ro4AmsdVifcPlKK0wgQ9Ny1Wn+Wjk/2SjrTfm0lYCZeaCpBrvlqbC5N5eTwALaJfVaH0Jj4ePCjRgxGqHPPv7/Han6iXuXyr4O4oTMt56XlQFuD0gd7sh/H/09OxbDSubZ42W0iwUKb4QKlZrzCfbADYxnjXTApkTdNhMpJPN66afQoA6wGPdQqI9TnE77FvkjLs7cqFzh4F4+AsfP366m2ilIj9+7ve7qLRv4W3DJ4AHa5BsAlNADsVsxVyMmhxqZNOKmfcqQE62F0ZODd5p+D+GcUrwf6ZRaF3XcVRVaCaLZNVz2mCbBprQNR2aYPRcfyqw1EyP6WTL9ACa2pJjj/intN6ktfaimoodfS54yxSiYy3x7Sjvas17ZUd/U3h7vwDY4TqFQ/zIEdi59SZeqJmUAQYQuz3wbokvYshcKcdRIwT7CEon2qnHE7wsJN9G29i8ZKJMChLa0UnEk/cnXs6pzBS0B1iwy/ZaT+65sNEFzpOdi6AnPe1wkctvcxRk55m1KXc8ndjKO6aVSvb6egLY/+/kD2793wBXr7PXmjRWEGn7SeI8JP/8YzmJkpqjWS52XokKuJc1Gm9j9VRB1WtudlBwfdQAAXACTUGiePkq8HUEGyip80YDFVHcMttXmgo9WhscNeTmoKWKDE1L2qaXS6Yf6QlggXVIO79qgNQKzTF6N41ozIf3n0zOKrU4DcV6f5b1xgLpzsR53F3HIqb2BNCIZIZkXCUSZdV1A3wVaFKzAv/+TQqmKVEeXBO6Do/OJ2XXF4CD/XaiXLOWiHUu8W34BPCaidI1vkRm3itveqrAdklLWeMbUj4pAaE7s+EKWMAa3A4yVZF0mnIqYWRm6xepbPFsE2LtybQSM9FpnhIFPD2RtIKFbcRygz0ArOTCVplP3ZN7hSl11WU/OBOUeOfyxevKrAIltdToKOsCSfLl8zXAimujoZ5ha/Bee/uVBz/yLJoEcDYuwSTuV908qhpPvVnBty8h93Aj2Itnf1tIgQUN6tIGmyDb365lh5FwGjgzLZ78S6mUu+acKt87FkTY3dHZdg76FkB7zs52isdsZV7RE8D//vdnJP3xQQgR/pH0Hn/497wMpY9+iO/oE7lGu/jc3ehjvyf91+hDff+Pej4+3kP6/PyMz4+P+Nwf4n23j10d4tDv4mN3iI/De7wfDtwzNPrjj884fHzG7v0jhsNHvH9+hLwdNnR9H245TUvx8O8J4If8f5J/EYF/AP6LAH5X/B+Av0PoL+b/XwAAAP//5674NQAAAAZJREFUAwAJqhY7shagoQAAAABJRU5ErkJggg==",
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
        bottom: 20,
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
   wear, their cups, the training tool on the wall and the chests waiting.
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
  const toolPicture = useMemo(() => fitPicture(worn.trainingTool?.image, toolSize), [worn.trainingTool, pictures]); // eslint-disable-line react-hooks/exhaustive-deps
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
function ClimberCard({ data, persist, cups, title, onTitle, chest, onChest }) {
  const { name } = data.profile;
  const [open, setOpen] = useState(null); // "name", "look", a gear slot, or nothing
  const [draftName, setDraftName] = useState(name || "CLIMBER");
  const toggle = (what) => setOpen(open === what ? null : what);

  const { look, worn, show, act, tapClimber } = useClimber(data, { cups, chest, toolSize: [74, 52] });

  // The scene takes a moment to build, so the page gets to appear before it.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.fonts?.load(`8px ${SIGN_FONT}`).catch(() => {});
    const timer = setTimeout(() => {
      setReady(true);
      act("wave");
    }, 50);
    return () => clearTimeout(timer);
  }, []);
  const cardRef = useRef(null);
  useEffect(() => {
    if (!ready) return;
    const top = cardRef.current.getBoundingClientRect().top + window.scrollY - 56;
    window.scrollTo({ top, behavior: isCalm() ? "auto" : "smooth" });
  }, [ready]);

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
    <div ref={cardRef}>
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

        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: DEN_DEF.aspect,
            border: `2px solid ${C.panelHi}`,
            boxSizing: "border-box",
            background: C.bgDeep,
            marginBottom: 10,
          }}
        >
          {ready && (
            <>
              <LivingWall def={DEN_DEF} renders={NO_HOLDS} show={show} />
              <SceneSpot {...spot} label="Training tool" box={toolBox} onTap={() => toggle("trainingTool")} />
              <SceneSpot {...spot} label={`Titles: ${cups.length} cups`} box={shelfBox} onTap={onTitle} />
              <SceneSpot {...spot} label="Your climber" box={[standX - 38, standY - 150, standX + 40, standY + 4]} onTap={tapClimber} />
              {chest && (
                <SceneSpot
                  {...spot}
                  label={`${chest.count} chests to open`}
                  box={[chestX - 24, chestY - 48, chestX + 26, chestY + 4]}
                  onTap={onChest}
                />
              )}
            </>
          )}
        </div>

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
    </div>
  );
}
const NO_HOLDS = [];

/* ----------------------------- MAIN MENU ---------------------------- */
/* The first screen: the climber somewhere nice, and the way to every page. */

/* Small pictures for the buttons. "w" is light, "a" the button's own color,
   "d" a dark detail. */
const MENU_ICONS = {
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
  const own = data.homeScene in HOME_SCENES && isUnlocked(data.homeScene) ? data.homeScene : HOME_ORDER[0];
  // A locked scene being looked at. It isn't saved.
  const [preview, setPreview] = useState(null);
  const key = preview || own;
  const scene = HOME_SCENES[key];
  const step = (by) => {
    const next = HOME_ORDER[(HOME_ORDER.indexOf(key) + by + HOME_ORDER.length) % HOME_ORDER.length];
    setPreview(isUnlocked(next) ? null : next);
    if (isUnlocked(next)) persist((prev) => ({ ...prev, homeScene: next }));
  };

  const chests = chestsWaiting(data, bw);
  const quests = questsThisWeek(data, bw);
  const nextQuest = quests.all.find((q) => !quests.done.includes(q));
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
            <>
              <LivingWall key={key} def={scene} renders={NO_HOLDS} show={show} />
              <SceneSpot grid={scene.grid} label="Your climber" box={[feetX - 48, feetY - 190, feetX + 50, feetY + 4]} onTap={tapClimber} />
              {chests.best && (
                <SceneSpot grid={scene.grid} label={`${chests.best.count} chests to open`} box={[chestX - 24, chestY - 48, chestX + 26, chestY + 6]} onTap={() => onGo("profile")} />
              )}
            </>
          )}
        </div>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(rgba(12,10,28,0.55), rgba(12,10,28,0) 24%, rgba(12,10,28,0) 62%, rgba(12,10,28,0.6))" }} />

        {/* ---- who you are ---- */}
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, padding: "max(12px, env(safe-area-inset-top)) 12px 0" }}>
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
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "0 12px max(14px, env(safe-area-inset-bottom))", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", pointerEvents: "none" }}>
            <span style={{ pointerEvents: "auto" }}>{arrow(-1, "Previous scene")}</span>
            <span style={{ ...(preview ? { ...menuPanel, padding: "8px 10px" } : {}), ...pixelFont(8, C.gold) }}>
              {preview && `${scene.label} · ${scene.rarity ? "IN CHESTS" : `LEVEL ${scene.unlockLevel}`}`}
            </span>
            <span style={{ pointerEvents: "auto" }}>{arrow(1, "Next scene")}</span>
          </div>
          {err && <div style={{ ...menuPanel, ...textFont(17, C.red), borderColor: C.red, padding: 10 }}>{err}</div>}
          {nextQuest && (
            <button onClick={() => onGo("profile")} style={{ ...menuPanel, display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", cursor: "pointer", textAlign: "left" }}>
              <span style={{ ...pixelFont(8, C.green), whiteSpace: "nowrap" }}>
                QUEST {quests.done.length}/{quests.all.length}
              </span>
              <span style={{ ...textFont(17, C.bone), flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", lineHeight: 1 }}>{nextQuest.text}</span>
              <span style={pixelFont(8, C.gold)}>+{nextQuest.xp}</span>
            </button>
          )}
          <button
            className="cq-btn"
            onClick={() => onGo("log")}
            style={{ ...pixelFont(14, C.bgDeep), padding: "17px 8px 15px", background: C.magenta, border: "none", borderTop: "4px solid #ff86ae", borderBottom: "4px solid #a81f51", cursor: "pointer" }}
          >
            LOG A SESSION
          </button>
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

/* --------------------------- PROFILE ------------------------------- */
const CHEST_NOTES = {
  daily: "First session of the day. Never legendary.",
  standard: "One per Training Level and full quest week.",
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
    standard: trainingLevelFromXP(trainingXPBreakdown(data, bw).total) - 1 + fullyCompletedQuestWeeks(data, bw),
    rankup: totalRankUpEvents(data, bw),
    holdbox: (data.loginDates || []).length,
  };
  const byTier = Object.fromEntries(Object.keys(earned).map((key) => [key, Math.max(0, earned[key] - data.openedChests[key])]));
  const count = Object.values(byTier).reduce((a, b) => a + b);
  const bestTier = ["rankup", "standard", "holdbox", "daily"].find((key) => byTier[key] > 0);
  return { byTier, bestTier, best: bestTier ? { tier: CHEST_TIERS[bestTier], count } : null };
};
/* This week's quests, and which of them are done. */
const questsThisWeek = (data, bw) => {
  const week = weekKeyOf(today());
  const record = (data.quests || []).find((r) => r.weekKey === week);
  const all = (record?.questIds || []).map((id) => QUEST_POOL.find((q) => q.id === id)).filter(Boolean);
  return { all, done: all.filter((q) => q.check(data, bw, week)) };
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

  const toggleGymAccess = () => {
    persist((prev) => ({ ...prev, profile: { ...prev.profile, gymAccess: !prev.profile.gymAccess } }));
  };

  const currentWeek = weekKeyOf(today());
  const questRecords = data.quests || [];

  const { all: thisWeekQuests, done: completedThisWeek } = questsThisWeek(data, bw);

  const pastWeeks = questRecords
    .filter((r) => r.weekKey !== currentWeek)
    .sort((a, b) => weekOrder(b.weekKey) - weekOrder(a.weekKey))
    .slice(0, 4)
    .map((r) => {
      const defs = r.questIds.map((id) => QUEST_POOL.find((q) => q.id === id)).filter(Boolean);
      const done = defs.filter((q) => q.check(data, bw, r.weekKey)).length;
      return { weekKey: r.weekKey, done, total: defs.length };
    });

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
    <div>
      <ClimberCard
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
      />

      <Panel style={{ padding: 14, marginBottom: 14 }} accent={C.green}>
        <PanelHead title="WEEKLY QUESTS" note={`${completedThisWeek.length}/${thisWeekQuests.length}`} color={C.green} />
        <XPBar
          pct={thisWeekQuests.length ? completedThisWeek.length / thisWeekQuests.length : 0}
          color={C.green}
          segments={5}
        />
        <div style={{ marginTop: 12, display: "grid", gap: 6 }}>
          {thisWeekQuests.map((q) => {
            const done = completedThisWeek.includes(q);
            return (
              <div
                key={q.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 10px",
                  background: C.bgDeep,
                  borderLeft: `4px solid ${done ? C.green : C.panelHi}`,
                }}
              >
                <span
                  aria-label={done ? "Done" : "To do"}
                  style={{
                    ...pixelFont(9, C.bgDeep),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 16,
                    height: 16,
                    flexShrink: 0,
                    background: done ? C.green : "transparent",
                    border: `2px solid ${done ? C.green : C.boneDim}`,
                  }}
                >
                  {done ? "✓" : ""}
                </span>
                <span style={{ ...textFont(18, done ? C.boneDim : C.bone), lineHeight: 1.05, flex: 1 }}>{q.text}</span>
                <span style={{ ...pixelFont(8, done ? C.green : C.gold), whiteSpace: "nowrap" }}>+{q.xp}</span>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 12 }}>
          <span style={{ ...textFont(16, C.boneDim), lineHeight: 1.05 }}>
            {data.profile.gymAccess ? "Gym quests are on." : "Gym quests are off: hangboard and weights only."}
          </span>
          <Btn onClick={toggleGymAccess} color={data.profile.gymAccess ? C.panelHi : C.green} small>
            {data.profile.gymAccess ? "No gym for now" : "I'm back in the gym"}
          </Btn>
        </div>
        {pastWeeks.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 14px", marginTop: 10, ...textFont(16, C.boneDim) }}>
            {pastWeeks.map((w) => (
              <span key={w.weekKey}>
                Week {w.weekKey.split("-")[1]}: {w.done}/{w.total}
              </span>
            ))}
          </div>
        )}
      </Panel>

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
                      <img
                        src={item.image}
                        alt={item.name}
                        style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", imageRendering: "pixelated" }}
                      />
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
                width: 76,
                height: 76,
                flexShrink: 0,
                boxSizing: "border-box",
                padding: 5,
                background: C.bgDeep,
                border: `2px solid ${RARITY[selected.rarity].color}`,
              }}
            >
              {selected.image && (
                <img
                  src={selected.image}
                  alt={selected.name}
                  style={{ width: "100%", height: "100%", objectFit: "contain", imageRendering: "pixelated" }}
                />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ ...textFont(20, C.bone), lineHeight: 1 }}>
                {selected.name || `${selectedSlot?.label || selected.slot.toUpperCase()} TOKEN`}
              </div>
              <div style={{ ...pixelFont(8, RARITY[selected.rarity].color), margin: "6px 0 8px" }}>{RARITY[selected.rarity].label}</div>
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
    </div>
  );
}

/* --------------------------- STATS -------------------------------- */

function StatsTab({ data, bw, persist }) {
  const [open, setOpen] = useState(null);
  const [bwEdit, setBwEdit] = useState(String(bw));

  const saveBw = () => {
    const v = parseFloat(bwEdit);
    if (!isNaN(v) && v > 0) {
      persist((prev) => ({ ...prev, profile: { ...prev.profile, bodyweight: v } }));
    }
  };

  const addEntry = (scaleKey, vals, hand, date, note) => {
    const entry = { id: uid(), scale: scaleKey, date, hand: hand || "", note: note || "", ...vals };
    persist((prev) => ({ ...prev, entries: [...prev.entries, entry] }));
  };

  const delEntry = (id) => {
    persist((prev) => ({ ...prev, entries: prev.entries.filter((e) => e.id !== id) }));
  };

  return (
    <div>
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

      {SCALE_ORDER.map((k) => (
        <ScaleCard
          key={k}
          scale={SCALES[k]}
          entries={data.entries}
          bw={bw}
          open={open === k}
          onToggle={() => setOpen(open === k ? null : k)}
          onAdd={addEntry}
          onDelete={delEntry}
        />
      ))}
    </div>
  );
}

function ScaleCard({ scale, entries, bw, open, onToggle, onAdd, onDelete }) {
  const [adding, setAdding] = useState(false);
  const [vals, setVals] = useState({});
  const [hand, setHand] = useState("R");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");

  const mine = entries
    .filter((e) => e.scale === scale.key)
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const isSplit = !!scale.splitByHand;

  const best = bestFor(entries, scale, bw);
  const bestMetric = best ? scale.metric(best, bw) : null;
  const ti = bestMetric != null ? tierIndex(scale, bestMetric) : 0;
  const tier = scale.tiers[ti];
  const next = scale.tiers[ti + 1];

  const pct = next && bestMetric != null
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

  const submit = () => {
    const parsed = {};
    let ok = true;
    scale.fields.forEach((f) => {
      const v = parseFloat(vals[f.id]);
      if (isNaN(v)) ok = false;
      parsed[f.id] = v;
    });
    if (!ok) return;
    onAdd(scale.key, parsed, scale.hasHand ? hand : "", date, note);
    setVals({});
    setNote("");
    setAdding(false);
  };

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
              <span style={{ fontFamily: "'VT323', monospace", fontSize: 26, color: C.bone }}>
                {scale.fmt(bestMetric)}
              </span>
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
                  ? `${scale.fmt(next.min - bestMetric)} to ${next.name}`
                  : "Ladder maxed. Nothing above this."}
              </div>
            </div>
          </>
        )}
      </div>

      {open && (
        <div style={{ marginTop: 18 }}>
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
            <Panel style={{ padding: 12, background: C.bgDeep }}>
              {scale.fields.map((f) => (
                <Field key={f.id} label={f.label}>
                  <input
                    style={inputStyle}
                    inputMode="decimal"
                    step={f.step}
                    value={vals[f.id] ?? ""}
                    onChange={(e) => setVals({ ...vals, [f.id]: e.target.value })}
                  />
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
                <Btn onClick={() => setAdding(false)} color={C.panelHi} small>
                  Cancel
                </Btn>
              </div>
            </Panel>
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

function TimerTab() {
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

  // Tracks whether `phase` just changed this render — lets the swipe-fill
  // below skip its transition for exactly one render, so it teleports back
  // to the start instead of animating backward across the whole card.
  const prevPhaseRef = useRef(phase);
  const phaseJustChanged = phase !== prevPhaseRef.current;
  useEffect(() => {
    prevPhaseRef.current = phase;
  }, [phase]);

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

  // Keeps the screen on while the timer runs. The browser drops the lock
  // whenever the app is hidden, so it's requested again on return. Where
  // wake lock is missing or refused (old browsers, low battery) the timer
  // just runs without it.
  useEffect(() => {
    if (!running || !navigator.wakeLock) return;
    let lock = null;
    let stopped = false;
    const acquire = async () => {
      if (document.hidden || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        // The timer may have stopped while the request was pending.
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
  }, [running]);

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

  return (
    <div>
      <Panel
        style={{ padding: 20, marginBottom: 14, textAlign: "center", position: "relative", overflow: "hidden" }}
        accent={phaseColor}
      >
        {phaseTotal > 0 && (
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              bottom: 0,
              width: `${fillPct}%`,
              background: `${phaseColor}33`,
              // Skip the transition for the one render where the phase just
              // changed, so the bar teleports back to empty instead of
              // sliding backward across the whole card.
              transition: phaseJustChanged ? "none" : "width 1s linear",
              pointerEvents: "none",
            }}
          />
        )}
        <div style={{ position: "relative" }}>
          <div
            style={{
              fontFamily: "'Press Start 2P', monospace",
              fontSize: 14,
              color: phaseColor,
              marginBottom: 16,
            }}
          >
            {phaseLabel}
          </div>
          <div
            style={{
              fontFamily: "'Press Start 2P', monospace",
              fontSize: 52,
              color: C.bone,
              lineHeight: 1.1,
              textShadow: `4px 4px 0 ${phaseColor}`,
              marginBottom: 18,
            }}
          >
            {phase === "idle" ? work : phase === "done" ? "★" : left}
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: 24, marginBottom: 18 }}>
            <div>
              <div style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: C.boneDim }}>REP</div>
              <div style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 14, color: C.bone }}>
                {rep}/{reps}
              </div>
            </div>
            <div>
              <div style={{ fontFamily: "'VT323', monospace", fontSize: 16, color: C.boneDim }}>SET</div>
              <div style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 14, color: C.bone }}>
                {set}/{sets}
              </div>
            </div>
          </div>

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
    </div>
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

function LogTab({ data, persist }) {
  const [form, setForm] = useState({
    date: today(),
    type: "MAX HANGS",
    sets: "",
    reps: "",
    load: "",
    readiness: 7,
    note: "",
  });
  const [page, setPage] = useState(0);

  const add = () => {
    const s = { id: uid(), ...form };
    persist((prev) => ({ ...prev, sessions: [s, ...prev.sessions] }));
    setForm({ ...form, sets: "", reps: "", load: "", note: "" });
    setPage(0);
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
    <div>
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

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="SETS">
            <input
              style={inputStyle}
              inputMode="numeric"
              value={form.sets}
              onChange={(e) => setForm({ ...form, sets: e.target.value })}
            />
          </Field>
          <Field label="REPS / SET">
            <input
              style={inputStyle}
              inputMode="numeric"
              value={form.reps}
              onChange={(e) => setForm({ ...form, reps: e.target.value })}
            />
          </Field>
        </div>

        <Field label="LOAD">
          <input
            style={inputStyle}
            value={form.load}
            onChange={(e) => setForm({ ...form, load: e.target.value })}
            placeholder="e.g. bodyweight, +20kg, 13kg assist"
          />
        </Field>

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
              const parts = [];
              if (s.sets && s.reps) parts.push(`${s.sets}×${s.reps}`);
              if (s.load) parts.push(s.load);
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
    </div>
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
