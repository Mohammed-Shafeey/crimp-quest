/* Everything heavy happens in workers made from this file, so the app never freezes.
   Each does one job: "find" looks for holds, the others each hold one part of the outline model.
   They're thrown away after use, because on a phone that's the only sure way to get the memory back. */
import { flatten, shrink } from "./flatten.js";
import { findHolds, groupHolds } from "./rules.js";
import { createPicker } from "./picker.js";
import { edgesIn } from "./edges.js";
import { maskOf } from "./shapes.js";

/* ------------------------------- the model ------------------------------ */
let ort, first, run, seen;

const start = async ({ wasm, model, strips }) => {
  ort = await import("./model/ort.mjs");
  ort.env.logLevel = "error";
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await wasm.arrayBuffer();
  const open = async (blob) =>
    ort.InferenceSession.create(new Uint8Array(await blob.arrayBuffer()), {
      executionProviders: ["wasm"],
      enableCpuMemArena: false,
      enableMemPattern: false,
    });
  if (strips) first = await open(strips);
  run = await open(model);
  ort.env.wasm.wasmBinary = undefined;
  return {};
};

const SIDE = 1024; // px the model looks at
const STRIP = 192;
const MEAN = [123.675, 116.28, 103.53];
const SPREAD = [58.395, 57.12, 57.375];
/* Looks at a picture whose longer side is 1024, up to the point where `readOn` takes over. The first layers need the most memory, so they see it in 8 strips,
   each with a margin of 32 rows. */
const read = async ({ rgba, w, h }) => {
  const parts = new Float32Array(128 * 128 * 128);
  for (let k = 0; k < 8; k++) {
    const top = Math.min(Math.max(k * 128 - 32, 0), SIDE - STRIP);
    const skip = (k * 128 - top) / 8;
    const x = new Float32Array(3 * STRIP * SIDE);
    for (let c = 0; c < 3; c++)
      for (let j = 0; j < STRIP && top + j < h; j++)
        for (let i = 0; i < w; i++) x[(c * STRIP + j) * SIDE + i] = (rgba[((top + j) * w + i) * 4 + c] - MEAN[c]) / SPREAD[c];
    const strip = new ort.Tensor("float32", x, [1, 3, STRIP, SIDE]);
    const r = await first.run({ strip });
    const d = await r.part.getData(); // 128 x 24 x 128
    for (let c = 0; c < 128; c++)
      parts.set(d.subarray((c * 24 + skip) * 128, (c * 24 + skip + 16) * 128), (c * 128 + k * 16) * 128);
    strip.dispose();
    r.part.dispose();
  }
  const all = new ort.Tensor("float32", parts, [1, 128, 128, 128]);
  const r = await run.run({ parts: all });
  const half = Float32Array.from(await r.mid.getData());
  all.dispose();
  r.mid.dispose();
  return { half, move: [half.buffer] };
};
const readOn = async ({ half }) => {
  const mid = new ort.Tensor("float32", half, [1, 4096, 160]);
  const r = await run.run({ mid });
  const view = Float32Array.from(await r.emb.getData());
  mid.dispose();
  r.emb.dispose();
  return { view, move: [view.buffer] };
};
const look = ({ view }) => {
  seen?.dispose();
  seen = new ort.Tensor("float32", view, [1, 256, 64, 64]);
  return {};
};
/* Each tap is [x, y, on] in the 1024 picture: 1 is on the hold, 0 isn't. */
const tap = async ({ taps }) => {
  const all = [...taps, [0, 0, -1]];
  const xy = new ort.Tensor("float32", Float32Array.from(all.flatMap((t) => [t[0], t[1]])), [1, all.length, 2]);
  const lab = new ort.Tensor("float32", Float32Array.from(all.map((t) => t[2])), [1, all.length]);
  const r = await run.run({ emb: seen, xy, lab });
  const masks = Float32Array.from(await r.masks.getData());
  const score = Array.from(await r.score.getData());
  for (const t of [xy, lab, r.masks, r.score]) t.dispose();
  return { masks, score, move: [masks.buffer] };
};

/* ------------------------------ the finder ------------------------------ */
let fine = null; // the flattened photo, for edges
let picker = null;
let size = null; // [w, h] the holds are measured in

const NEUTRAL = ["grey", "white", "black"];
/* Adds the lines where a hold's faces meet. `under` lists the holds it may lie under. */
const withEdges = (hold, holds) => {
  const [W, H] = size;
  const s = maskOf(hold.line, W, H);
  let area = 0;
  for (const v of s.m) area += v;
  const { line, k, rgb, sure } = hold;
  if (area < 700 * (W / 1100) ** 2) return { line, k, rgb, sure };
  const f = fine.width / W;
  const [x, y] = [Math.round(s.x * f), Math.round(s.y * f)];
  const [w, h] = [Math.min(fine.width - x, Math.round(s.w * f)), Math.min(fine.height - y, Math.round(s.h * f))];
  const im = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    im.set(fine.data.subarray(((y + j) * fine.width + x) * 4, ((y + j) * fine.width + x + w) * 4), j * w * 4);
  const moved = (l) => l.map(([u, v]) => [u * f - x, v * f - y]);
  const raster = (l) => {
    const c = maskOf(moved(l), w, h);
    const m = new Uint8Array(w * h);
    for (let j = 0; j < c.h; j++) m.set(c.m.subarray(j * c.w, (j + 1) * c.w), (c.y + j) * w + c.x);
    return m;
  };
  const top = new Uint8Array(w * h);
  const at = holds.indexOf(hold);
  holds.forEach((o, n) => {
    if (n <= at || !o.line.some(([u, v]) => u >= s.x && v >= s.y && u < s.x + s.w && v < s.y + s.h)) return;
    raster(o.line).forEach((v, i) => v && (top[i] = 1));
  });
  const edges = edgesIn(im, raster(line), top, w, h)
    .filter((e) => e.val > (NEUTRAL.includes(k) ? 0.27 : 0.12))
    .map((e) => ({
      kind: e.kind,
      p: e.p.map(([u, v]) => [Math.round(((u + x) / f) * 10) / 10, Math.round(((v + y) / f) * 10) / 10]),
    }));
  return edges.length ? { line, k, rgb, sure, edges } : { line, k, rgb, sure };
};

const jobs = {
  start,
  read,
  readOn,
  look,
  tap,
  /* Straightens the photo and makes the first guess: the straight photo, its small copy, the rough holds and where to tap.
     This leaves a lot of memory behind, so it gets a worker of its own, and another one carries on with `resume`. */
  find: ({ photo, corners, w, h, finer }) => {
    const flat = flatten(photo, corners, w, h);
    const { holds } = groupHolds(findHolds(flat), flat);
    const taps = createPicker(flat, holds).firstTaps();
    const rough = holds.map(({ k, box, px }) => ({ k, box, px: Int32Array.from(px) }));
    const straight = flatten(photo, corners, Math.round(w * finer), Math.round(h * finer));
    return {
      fine: straight,
      flat,
      rough,
      taps,
      move: [straight.data.buffer, flat.data.buffer, ...rough.map((r) => r.px.buffer)],
    };
  },
  resume: ({ photo, flat, rough }) => {
    size = [flat.width, flat.height];
    fine = photo;
    picker = createPicker(flat, rough);
    return {};
  },
  /* The same for a wall that was scanned before: no guessing, only what tapping needs. */
  reopen: ({ photo, w, h, most }) => {
    size = [w, h];
    fine = photo;
    picker = createPicker(shrink(photo, w, h), [], most);
    return {};
  },
  answer: ({ tap: t, masks, score, tile }) => {
    picker.add(t, picker.shapesFrom(masks, score, tile));
    return {};
  },
  more: () => ({ taps: picker.moreTaps() }),
  finish: () => {
    const holds = picker.finish();
    return { holds: holds.map((h) => withEdges(h, holds)) };
  },
  describe: ({ line }) => ({ hold: picker.fromShape(maskOf(line, ...size)) }),
  edges: ({ holds }) => ({ holds: holds.map((h) => (h.fresh ? withEdges(h, holds) : h)) }),
  outline: ({ taps, masks, score, tile }) => ({ holds: picker.fromTaps(picker.shapesFrom(masks, score, tile), taps) }),
};

let line = Promise.resolve();
onmessage = ({ data }) => {
  line = line.then(async () => {
    try {
      const { move, ...out } = await jobs[data.job](data);
      postMessage({ key: data.key, out }, move || []);
    } catch (e) {
      postMessage({ key: data.key, error: String(e?.message || e) });
    }
  });
};
