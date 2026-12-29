/* The wall scanner, as the app sees it. All of it runs on this device: photos never leave it.

   scanSurfaces() turns a photo and its corners into holds, and hands over a tapper that outlines single holds.
   openTapper() makes one for a wall that was scanned before. */
import { aspectOf } from "./flatten.js";
export { aspectOf };
export { maskOf } from "./shapes.js";
export { middleOf, overlapOf, cutUp, joined, tidied } from "./edit.js";

/* The model: 40 MB, downloaded once and kept. */
const MODEL = {
  wasm: ["ort.wasm", 14848852],
  strips: ["read-a.onnx", 247110],
  read: ["read-b.onnx", 4203216],
  readOn: ["read-c.onnx", 9887454],
  tap: ["tap.onnx", 10437741],
};
const MODEL_BYTES = Object.values(MODEL).reduce((s, m) => s + m[1], 0);
const SHELF = "crimp-quest-scan-1";
let files = null;

export const loadModel = async (tell = () => {}) => {
  if (files) return files;
  const shelf = await globalThis.caches?.open(SHELF).catch(() => null);
  const got = {};
  let done = 0;
  for (const [part, [name, bytes]] of Object.entries(MODEL)) {
    const url = new URL(`model/${name}`, import.meta.url).href;
    const kept = await shelf?.match(url).catch(() => null);
    let blob = kept && (await kept.blob());
    if (blob?.size !== bytes) {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`The scanner's files didn't download (${r.status}).`);
      const reader = r.body.getReader();
      const bits = [];
      let here = 0;
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        bits.push(value);
        here += value.length;
        tell((done + here) / MODEL_BYTES);
      }
      blob = new Blob(bits);
      if (blob.size !== bytes) throw new Error("The scanner's files didn't download completely.");
      // no room to keep it only means downloading it again next time
      await shelf?.put(url, new Response(blob)).catch(() => {});
    }
    done += bytes;
    tell(done / MODEL_BYTES);
    got[part] = blob;
  }
  return (files = got);
};
export const modelIsHere = async () => {
  if (files) return true;
  try {
    const shelf = await caches.open(SHELF);
    const found = await Promise.all(
      Object.values(MODEL).map(([name]) => shelf.match(new URL(`model/${name}`, import.meta.url).href))
    );
    return found.every(Boolean);
  } catch {
    return false;
  }
};

const worker = () => {
  const w = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
  const waiting = new Map();
  let keys = 0;
  const fail = (text) => {
    for (const p of waiting.values()) p.no(new Error(text));
    waiting.clear();
  };
  w.onmessage = ({ data }) => {
    const p = waiting.get(data.key);
    waiting.delete(data.key);
    if (data.error) p?.no(new Error(data.error));
    else p?.ok(data.out);
  };
  w.onerror = (e) => fail(e.message || "The scanner stopped.");
  return {
    ask: (job, data = {}, move = []) =>
      new Promise((ok, no) => {
        waiting.set(++keys, { ok, no });
        w.postMessage({ job, key: keys, ...data }, move);
      }),
    stop: () => {
      w.terminate();
      fail("stopped");
    },
  };
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* The photo is read in overlapping tiles, so that small holds are big enough for the model. */
const TILE = 825; // px a tile moves on by
const OVERLAP = 1.4;
const tilesOf = ({ width: W, height: H }, w) => {
  const count = (n) => Math.max(1, Math.round(n / TILE));
  const [nx, ny] = [count(W), count(H)];
  const [tw, th] = [nx > 1 ? Math.round((W / nx) * OVERLAP) : W, ny > 1 ? Math.round((H / ny) * OVERLAP) : H];
  const s = W / w;
  return Array.from({ length: nx * ny }, (_, i) => {
    const x = Math.round(((W - tw) * (i % nx)) / Math.max(1, nx - 1));
    const y = Math.round(((H - th) * Math.floor(i / nx)) / Math.max(1, ny - 1));
    // x, y, w, h and size in the units holds are measured in; `cut` in the photo's pixels
    return { x: x / s, y: y / s, w: tw / s, h: th / s, size: Math.max(tw, th) / s, cut: [x, y, tw, th] };
  });
};
const tileFor = (tiles, x, y) => {
  const off = (t) => Math.max(Math.abs(t.x + t.w / 2 - x) / t.w, Math.abs(t.y + t.h / 2 - y) / t.h);
  return tiles.reduce((a, b) => (off(b) < off(a) ? b : a));
};
const inTile = (t, x, y, on = 1) => [((x - t.x) / t.size) * 1024, ((y - t.y) / t.size) * 1024, on];

const canvasOf = ({ data, width, height }) => {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);
  return c;
};
const pixelsOf = (canvas) => {
  const { data, width, height } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
};
/* Reads every tile of every surface. This needs the most memory of all, so it's done in two halves, one after the other,
   and nothing else of the model is loaded meanwhile. */
const readTiles = async (surfaces, tell) => {
  const { wasm, strips, read, readOn } = await loadModel();
  const all = surfaces.flatMap(({ canvas, tiles }) => tiles.map((tile) => [canvas, tile]));
  let reader = worker();
  try {
    await reader.ask("start", { wasm, strips, model: read });
    for (const [n, [photo, tile]] of all.entries()) {
      tell((0.6 * n) / all.length);
      const [x, y, w, h] = tile.cut;
      const k = 1024 / Math.max(w, h);
      const c = document.createElement("canvas");
      c.width = Math.round(w * k);
      c.height = Math.round(h * k);
      const g = c.getContext("2d", { willReadFrequently: true });
      g.imageSmoothingQuality = "high";
      g.drawImage(photo, x, y, w, h, 0, 0, c.width, c.height);
      const { data: rgba } = g.getImageData(0, 0, c.width, c.height);
      tile.half = (await reader.ask("read", { rgba, w: c.width, h: c.height }, [rgba.buffer])).half;
      c.width = c.height = 0;
    }
    reader.stop();
    await pause(120); // the memory comes back a moment later
    reader = worker();
    await reader.ask("start", { wasm, model: readOn });
    for (const [n, [, tile]] of all.entries()) {
      tell(0.6 + (0.4 * n) / all.length);
      const { half } = tile;
      delete tile.half;
      tile.view = (await reader.ask("readOn", { half }, [half.buffer])).view;
    }
  } finally {
    reader.stop();
  }
  await pause(120);
};
const startTapper = async () => {
  const { wasm, tap } = await loadModel();
  const w = worker();
  await w.ask("start", { wasm, model: tap });
  let facing = null;
  let line = Promise.resolve(); // one tap at a time, or two on different tiles would get each other's view
  const ask = async (tile, taps) => {
    if (facing !== tile) await w.ask("look", { view: tile.view });
    facing = tile;
    return w.ask("tap", { taps });
  };
  return {
    stop: w.stop,
    tap: (tile, taps) => {
      const answer = line.then(() => ask(tile, taps));
      line = answer.catch(() => {});
      return answer;
    },
  };
};

const FINER = 1.5; // the kept photo's pixels per pixel the holds are measured in
/* The part of the photo a surface is in, and its corners there. */
const around = ({ data, width, height }, corners) => {
  const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
  const x = Math.max(0, Math.floor(Math.min(...xs)) - 2);
  const y = Math.max(0, Math.floor(Math.min(...ys)) - 2);
  const w = Math.min(width, Math.ceil(Math.max(...xs)) + 3) - x;
  const h = Math.min(height, Math.ceil(Math.max(...ys)) + 3) - y;
  const part = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) part.set(data.subarray(((y + j) * width + x) * 4, ((y + j) * width + x + w) * 4), j * w * 4);
  return { photo: { data: part, width: w, height: h }, corners: corners.map((c) => [c[0] - x, c[1] - y]) };
};
const placeOf = ({ x, y, w, h, size }) => ({ x, y, w, h, size });

/* Scans a wall and, if it has one, its foot panel. `photo` is { data, width, height }, and its data is let go of once
   it's been used. Each of `surfaces` has four corners in the photo, `w`, how many px wide to look at it, and `aspect`, its width over its height. tell(step, share) reports progress; steps are
   "find", "read", "outline" and "check". `stopped()` can end it early, and `gentle` takes longer but needs less memory. */
export const scanSurfaces = async ({ photo, surfaces, stopped = () => false, gentle }, tell) => {
  const finders = [];
  const tappers = [];
  const halt = () => {
    if (stopped()) throw new Error("stopped");
  };
  const quit = () => [...finders, ...tappers].forEach((w) => w.stop());
  try {
    tell("find", 0);
    const found = [];
    for (const { corners, w, aspect } of surfaces) {
      const h = Math.max(40, Math.round(w / aspect));
      const part = around(photo, corners);
      finders[0] = worker();
      const { fine, flat, rough, taps } = await finders[0].ask("find", { ...part, w, h, finer: FINER }, [part.photo.data.buffer]);
      finders.pop().stop();
      halt();
      found.push({ w, h, canvas: canvasOf(fine), taps, flat, rough, tiles: tilesOf(fine, w) });
    }
    photo.data = null; // not needed any more, and big
    await pause(120);
    await readTiles(found, (share) => {
      halt();
      tell("read", share);
    });
    halt();
    for (const { canvas, flat, rough } of found) {
      const finder = worker();
      finders.push(finder);
      const fine = pixelsOf(canvas);
      await finder.ask("resume", { photo: fine, flat, rough }, [
        fine.data.buffer,
        flat.data.buffer,
        ...rough.map((r) => r.px.buffer),
      ]);
    }
    // two at once take half as long
    for (let i = 0; i < (gentle ? 1 : 2); i++) tappers.push(await startTapper());
    const round = async (lists, from, to) => {
      const jobs = lists.flatMap((taps, n) => {
        const { tiles } = found[n];
        const near = taps.map((t) => ({ n, t, tile: tileFor(tiles, t.x, t.y) }));
        return near.sort((a, b) => tiles.indexOf(a.tile) - tiles.indexOf(b.tile));
      });
      const all = jobs.length;
      const work = async (tapper, next) => {
        for (let job = next(); job; job = next()) {
          halt();
          tell("outline", from + (to - from) * (1 - jobs.length / all));
          const { n, t, tile } = job;
          const { masks, score } = await tapper.tap(tile, [inTile(tile, t.x, t.y)]);
          await finders[n].ask("answer", { tap: t, masks, score, tile: placeOf(tile) }, [masks.buffer]);
        }
      };
      // one from each end, so they rarely have to change tiles
      await Promise.all(tappers.map((t, i) => work(t, () => (i ? jobs.pop() : jobs.shift()))));
    };
    await round(
      found.map((f) => f.taps),
      0,
      0.6
    );
    await round(await Promise.all(finders.map(async (f) => (await f.ask("more")).taps)), 0.6, 1);
    if (tappers[1]) tappers.pop().stop();
    halt();
    tell("check", 0);
    const holds = await Promise.all(finders.map((f) => f.ask("finish")));
    halt();
    return {
      surfaces: found.map(({ w, h, canvas }, n) => ({ w, h, canvas, holds: holds[n].holds })),
      tapper: tapperOn(
        finders,
        tappers[0],
        found.map((f) => f.tiles)
      ),
    };
  } catch (e) {
    quit();
    throw e;
  }
};

/* Outlines single holds. `n` says on which surface. */
const tapperOn = (finders, tapper, tiles) => ({
  /* The hold under one or more taps ([x, y, on]), and the other sizes it could be. */
  outline: async (n, taps) => {
    const on = taps.filter((t) => t[2]);
    const tile = tileFor(tiles[n], ...[0, 1].map((q) => on.reduce((s, t) => s + t[q], 0) / on.length));
    const { masks, score } = await tapper.tap(
      tile,
      taps.map(([x, y, v]) => inTile(tile, x, y, v))
    );
    return (await finders[n].ask("outline", { taps, masks, score, tile: placeOf(tile) }, [masks.buffer])).holds;
  },
  /* The color of a shape drawn by hand, as a hold. */
  describe: async (n, line) => (await finders[n].ask("describe", { line })).hold,
  /* Looks for face edges on the holds marked `fresh`. */
  edges: async (n, holds) => (await finders[n].ask("edges", { holds })).holds,
  stop: () => [...finders, tapper].forEach((w) => w.stop()),
});
/* For a wall scanned earlier, or a photo of a single boulder. Each surface has its photo on a `canvas`, and maybe `most`:
   how much of it one hold can fill. */
export const openTapper = async (surfaces, tell = () => {}) => {
  const finders = surfaces.map(worker);
  try {
    const seen = [];
    for (const [n, { w, h, canvas, most }] of surfaces.entries()) {
      const photo = pixelsOf(canvas);
      await finders[n].ask("reopen", { photo, w, h, most }, [photo.data.buffer]);
      seen.push({ canvas, tiles: tilesOf(canvas, w) });
    }
    await readTiles(seen, tell);
    return tapperOn(
      finders,
      await startTapper(),
      seen.map((s) => s.tiles)
    );
  } catch (e) {
    finders.forEach((f) => f.stop());
    throw e;
  }
};
