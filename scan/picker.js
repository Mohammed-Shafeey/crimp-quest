/* Turns the rules' rough holds and the model's outlines into the wall's holds.

   The rules say where the holds are, the model draws each one from a tap.
   First every bulge of a rough hold gets a tap, then whatever is still
   uncovered gets one. A rough hold that several taps see as separate, rounder
   shapes was several holds of one color touching. */
import { toLab, COLOR_NAMES } from "./rules.js";
import { distance, pieces, filled, grown, maskHull, areaOf, outlineOf, median, percentile } from "./shapes.js";

const FAMILY = { pink: 1, red: 1, orange: 2, yellow: 2, green: 3, teal: 4, blue: 4, purple: 5 }; // the rest have no color: 0
const familyOf = (k) => FAMILY[k] || 0;
const familyOfHue = (h) => (h < 42 || h >= 330 ? 1 : h < 103 ? 2 : h < 170 ? 3 : h < 287 ? 4 : 5);
const sum = (list, f) => list.reduce((s, v) => s + f(v), 0);

const MOST = 0.05; // of the picture: anything bigger is the wall itself
/* `flat` is the flattened wall ({ data, width, height }), `found` what groupHolds() found on it. In a photo of a single
   boulder a volume can fill more of the picture: `most` is how much. */
export const createPicker = (flat, found, most = MOST) => {
  const { data, width: W, height: H } = flat;
  const outside = (px) => sum(px, (i) => (data[i * 4 + 3] ? 0 : 1)) > 0.3 * px.length; // beyond the photo's edge
  const rough = found.filter((r) => !outside(r.px));
  const U = W / 1100; // the sizes below are for a wall 1100 px wide
  const A2 = U * U;
  const lab = [0, 1, 2].map(() => new Float32Array(W * H));
  const family = new Uint8Array(W * H);
  const between = new Uint8Array(W * H); // red-orange: counts as either
  for (let i = 0; i < W * H; i++) {
    const c = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    for (let q = 0; q < 3; q++) lab[q][i] = c[q];
    if (Math.hypot(c[1], c[2]) < 13) continue;
    const hue = ((Math.atan2(c[2], c[1]) * 180) / Math.PI + 360) % 360;
    family[i] = familyOfHue(hue);
    if (hue > 32 && hue < 52) between[i] = 1;
  }
  const rule = new Uint8Array(W * H); // the rules' color of each pixel
  for (const r of rough) for (const i of r.px) rule[i] = r.k;
  const cut = (px, [x0, y0, x1, y1], pad = 0) => {
    const x = Math.max(0, x0 - pad);
    const y = Math.max(0, y0 - pad);
    const w = Math.min(W, x1 + 1 + pad) - x;
    const h = Math.min(H, y1 + 1 + pad) - y;
    const m = new Uint8Array(w * h);
    for (const i of px) m[(((i / W) | 0) - y) * w + (i % W) - x] = 1;
    return { x, y, w, h, m };
  };

  const has = (s, [tx, ty]) => {
    const x = Math.floor(tx) - s.x;
    const y = Math.floor(ty) - s.y;
    return x >= 0 && y >= 0 && x < s.w && y < s.h && s.m[y * s.w + x] === 1;
  };
  const shared = (p, q) => {
    const [x0, y0] = [Math.max(p.x, q.x), Math.max(p.y, q.y)];
    const [x1, y1] = [Math.min(p.x + p.w, q.x + q.w), Math.min(p.y + p.h, q.y + q.h)];
    let n = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) n += p.m[(y - p.y) * p.w + x - p.x] & q.m[(y - q.y) * q.w + x - q.x];
    return n;
  };
  /* The pixels of a shape, thinned out when there are many. */
  const sample = (s, most = 1500) => {
    const step = Math.max(1, Math.floor(s.area / most));
    const out = [];
    let n = 0;
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) if (s.m[y * s.w + x] && n++ % step === 0) out.push((y + s.y) * W + x + s.x);
    return out;
  };

  /* One tap per bulge: every local middle, not only the thickest. */
  const firstTaps = () =>
    rough.flatMap((r, n) => {
      const c = cut(r.px, r.box, 1);
      const D = distance(c.m, c.w, c.h);
      const left = D.slice();
      const taps = [];
      let thickest = 0;
      for (let guard = 0; guard < 60 && taps.length < 7; guard++) {
        let i = 0;
        for (let k = 1; k < left.length; k++) if (left[k] > left[i]) i = k;
        const v = left[i];
        if (!taps.length) thickest = v;
        if (v <= 0 || (taps.length && (v < 0.45 * thickest || v < 3.2 * U))) break;
        const [x, y] = [i % c.w, (i / c.w) | 0];
        let middle = true;
        const r2 = Math.max(2, Math.floor(v * (taps.length ? 1.25 : 1)));
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++)
            if (x + a >= 0 && y + b >= 0 && x + a < c.w && y + b < c.h && D[(y + b) * c.w + x + a] > D[i]) middle = false;
        if (middle) taps.push({ n, first: !taps.length, x: x + c.x, y: y + c.y });
        for (let b = -r2; b <= r2; b++)
          for (let a = -r2; a <= r2; a++)
            if (a * a + b * b <= r2 * r2 && x + a >= 0 && y + b >= 0 && x + a < c.w && y + b < c.h)
              left[(y + b) * c.w + x + a] = 0;
      }
      return taps;
    });

  /* The model's three answers to a tap, as shapes. `masks` holds four 256 x 256 maps that cover a square of
     tile.size px from (tile.x, tile.y). Above 0 is hold. */
  const shapesFrom = (masks, score, tile) => {
    const k = tile.size / 256;
    const [cols, rows] = [Math.round(tile.w / k), Math.round(tile.h / k)];
    const out = [];
    for (let b = 1; b < 4; b++) {
      const M = masks.subarray(b * 65536, (b + 1) * 65536);
      let [x0, y0, x1, y1, sure, maybe, n] = [256, 256, -1, -1, 0, 0, 0];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const v = M[y * 256 + x];
          if (v > 1) sure++;
          if (v <= -1) continue;
          maybe++;
          if (v <= 0) continue;
          n++;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      if (!n || n * k * k > 1.2 * most * W * H) continue; // nothing, or the wall itself
      const X = Math.max(0, Math.floor(tile.x + (x0 - 1) * k));
      const Y = Math.max(0, Math.floor(tile.y + (y0 - 1) * k));
      const w = Math.min(W, Math.ceil(tile.x + (x1 + 2) * k)) - X;
      const h = Math.min(H, Math.ceil(tile.y + (y1 + 2) * k)) - Y;
      const m = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        const v = Math.max(0, Math.min(rows - 1.001, (y + Y + 0.5 - tile.y) / k - 0.5));
        const j = v | 0;
        const f = v - j;
        for (let x = 0; x < w; x++) {
          const u = Math.max(0, Math.min(cols - 1.001, (x + X + 0.5 - tile.x) / k - 0.5));
          const i = u | 0;
          const g = u - i;
          const o = j * 256 + i;
          if ((M[o] * (1 - g) + M[o + 1] * g) * (1 - f) + (M[o + 256] * (1 - g) + M[o + 257] * g) * f > 0) m[y * w + x] = 1;
        }
      }
      const shape = tidyShape({ x: X, y: Y, w, h, m });
      if (shape) out.push({ ...shape, score: score[b], q: (score[b] * sure) / Math.max(1, maybe) });
    }
    return out;
  };
  /* The biggest piece, without holes, cut to its own box. */
  const tidyShape = ({ x, y, w, h, m }, least = 25) => {
    const px = pieces(m, w, h, true).reduce((a, b) => (b.length > a.length ? b : a), []);
    if (px.length < least) return null;
    let [x0, y0, x1, y1] = [w, h, 0, 0];
    for (const i of px) {
      x0 = Math.min(x0, i % w);
      x1 = Math.max(x1, i % w);
      y0 = Math.min(y0, (i / w) | 0);
      y1 = Math.max(y1, (i / w) | 0);
    }
    const [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1];
    let c = new Uint8Array(cw * ch);
    for (const i of px) c[(((i / w) | 0) - y0) * cw + (i % w) - x0] = 1;
    c = filled(c, cw, ch);
    let area = 0;
    for (const v of c) area += v;
    return { x: x + x0, y: y + y0, w: cw, h: ch, m: c, area, solid: area / (areaOf(maskHull(c, cw, ch)) + 1) };
  };

  /* A small card with black print on pale paper: the grade tags beside holds. */
  const isTag = (area, light, colored, a) => {
    if (area >= 620 * A2 || colored >= 0.3) return false;
    const low = percentile(light, 0.12);
    return low < 34 && percentile(light, 0.85) - low > 30 && (a === undefined || a < 0);
  };
  /* How good a shape is as a hold of color family k, or null when it can't be one. `size` is the rough hold's. */
  const judge = (s, k0, size) => {
    if (s.area > 0.035 * W * H || s.q < 0.6 || s.solid < 0.5) return null;
    const px = sample(s);
    const count = new Array(6).fill(0);
    for (const i of px) count[family[i]]++;
    const n = px.length;
    let k = k0;
    if (!k && n - count[0] > 0.14 * n) k = 1 + count.slice(1).indexOf(Math.max(...count.slice(1))); // chalk hid its color
    let other = k ? (n - count[k] - count[0]) / n : 0;
    if (k === 1 || k === 2) other -= sum(px, (i) => (between[i] && family[i] !== k ? 1 : 0)) / n;
    if (k === 1 || k === 5) other -= (0.8 * count[6 - k]) / n; // pink and purple, purple and blue run into each other
    if (k === 4 || k === 5) other -= (0.8 * count[9 - k]) / n;
    if (other > 0.14) return null;
    if (
      isTag(
        s.area,
        px.map((i) => lab[0][i]),
        (n - count[0]) / n,
        median(px.map((i) => lab[1][i]))
      )
    )
      return null;
    if (k0 && s.area > 2.2 * size && count[k] < 0.4 * n) return null;
    // it has to look different from what's right around it
    const pad = 6;
    const [w, h] = [s.w + 2 * pad, s.h + 2 * pad];
    const m = new Uint8Array(w * h);
    for (let y = 0; y < s.h; y++) m.set(s.m.subarray(y * s.w, (y + 1) * s.w), (y + pad) * w + pad);
    const near = grown(m, w, h, 1);
    const ring = [];
    grown(m, w, h, 4).forEach((v, i) => {
      if (!v || near[i]) return;
      const [x, y] = [(i % w) + s.x - pad, ((i / w) | 0) + s.y - pad];
      if (x >= 0 && y >= 0 && x < W && y < H) ring.push(y * W + x);
    });
    const step = ring.length ? Math.hypot(...lab.map((L) => median(px.map((i) => L[i])) - median(ring.map((i) => L[i])))) : 0;
    if (step < (s.q < 0.93 ? 6 : 2.5)) return null;
    return s.q + 0.16 * Math.log10(s.area / (60 * A2)) + 0.25 * Math.min(s.solid, 0.9) - 1.2 * other;
  };
  /* Its color by what the rules saw there, and by its own pixels where they saw nothing. */
  const named = (s, fallback) => {
    const count = new Array(COLOR_NAMES.length).fill(0);
    const px = sample(s);
    for (const i of px) count[rule[i]]++;
    count[0] = count[COLOR_NAMES.indexOf("tag")] = 0;
    const best = count.indexOf(Math.max(...count));
    s.k = count[best] > 0.1 * px.length || (count[best] && fallback) ? COLOR_NAMES[best] : fallback || colorOf(px);
    s.f = familyOf(s.k);
    return s;
  };
  const colorOf = (px) => {
    const [L, a, b] = lab.map((q) => median(px.map((i) => q[i])));
    if (Math.hypot(a, b) < 13) return L > 62 ? "white" : L < 34 ? "black" : "grey";
    const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    return h >= 325 || h < 18
      ? "pink"
      : h < 40
        ? "red"
        : h < 66
          ? "orange"
          : h < 100
            ? "yellow"
            : h < 168
              ? "green"
              : h < 248
                ? "teal"
                : h < 289
                  ? "blue"
                  : "purple";
  };

  const groups = []; // { n, tap, first, shapes }
  const add = (tap, shapes) => shapes.length && groups.push({ n: tap.n, first: !!tap.first, tap: [tap.x, tap.y], shapes });
  const kindOf = (n) => familyOf(COLOR_NAMES[rough[n].k]);

  /* Several holds of one color that touch: does each tap see its own hold, and do those make better holds than the whole? */
  const pullApart = (M) => {
    if (M.area < 700 * A2) return [M];
    const seen = groups.filter((g) => has(M, g.tap) && kindOf(g.n) === M.f);
    if (seen.length < 2) return [M];
    const C = seen
      .flatMap((g) => g.shapes)
      .filter(
        (s) => s.q > 0.74 && s.area > 0.1 * M.area && s.area < 0.8 * M.area && s.solid > 0.7 && shared(s, M) > 0.88 * s.area
      )
      .map((s) => [s.q + 0.35 * s.solid + 0.1 * Math.log10(s.area), s])
      .sort((a, b) => b[0] - a[0])
      .map((v) => v[1]);
    let best = null;
    for (const first of C.slice(0, 10)) {
      const parts = [first];
      for (const c of C) if (parts.every((p) => shared(c, p) < 0.13 * Math.min(c.area, p.area))) parts.push(c);
      if (parts.length < 2) continue;
      const all = sum(parts, (p) => p.area);
      const cover = sum(parts, (p) => shared(p, M)) / M.area;
      const solid = sum(parts, (p) => p.solid * p.area) / all;
      const q = sum(parts, (p) => p.q * p.area) / all;
      const v = cover + 2 * (solid - M.solid) + 0.8 * (q - M.q);
      if (!best || v > best.v) best = { v, cover, solid, parts };
    }
    if (!best || best.cover <= 0.72 || best.solid <= M.solid + 0.035) return [M];
    return best.parts.map((p) => Object.assign(p, { k: M.k, f: M.f, part: true }));
  };

  /* Picks the wall's holds from every tap so far. */
  const choose = () => {
    let chosen = [];
    const lost = [];
    rough.forEach((r, n) => {
      const k = kindOf(n);
      let best = null;
      // the middle of the hold decides; its other taps only step in when that fails
      for (const first of [true, false]) {
        if (best) break;
        for (const g of groups)
          if (g.n === n && g.first === first)
            for (const s of g.shapes) {
              const v = judge(s, k, r.px.length);
              if (v !== null && (!best || v > best[0])) best = [v, s];
            }
      }
      if (best) chosen.push(Object.assign(named(best[1], COLOR_NAMES[r.k]), { n }));
      else lost.push(n);
    });
    chosen = [...new Set(chosen)].flatMap(pullApart);
    const worth = (s) => s.q + 0.12 * Math.log10(s.area) + (s.part ? 1 : 0);
    const order = () => chosen.sort((a, b) => worth(b) - worth(a));
    chosen = order().reduce((kept, s) => {
      const twin = (o) =>
        shared(s, o) / Math.min(s.area, o.area) > 0.7 &&
        (s.f === o.f || ((!s.f || !o.f) && s.area / o.area > 0.5 && s.area / o.area < 2));
      return kept.some(twin) ? kept : [...kept, s];
    }, []);

    // what nothing covers yet: the leftover taps bring their own holds
    const got = new Uint8Array(W * H);
    const paint = (s) => {
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.m[y * s.w + x]) got[(y + s.y) * W + x + s.x] = 1;
    };
    const free = (s) => 1 - sum(sample(s), (i) => got[i]) / sample(s).length;
    chosen.forEach(paint);
    const spare = [];
    for (const g of groups) {
      if (got[Math.min(H - 1, g.tap[1] | 0) * W + Math.min(W - 1, g.tap[0] | 0)]) continue;
      for (const s of g.shapes) {
        const v = judge(s, kindOf(g.n), rough[g.n].px.length);
        if (v !== null && free(s) > 0.85) spare.push([v, g.n, s]);
      }
    }
    for (const [, n, s] of spare.sort((a, b) => b[0] - a[0]))
      if (free(s) > 0.85) {
        chosen.push(Object.assign(named(s, COLOR_NAMES[rough[n].k]), { part: true }));
        paint(s);
      }
    const kept = [];
    for (const s of order()) {
      const twin = (o) => {
        const i = shared(s, o);
        return (
          i / Math.min(s.area, o.area) > 0.7 && (s.f === o.f || (!s.f && s.area < o.area) || i / (s.area + o.area - i) > 0.6)
        );
      };
      if (!kept.some(twin)) kept.push(s);
    }
    got.fill(0);
    kept.forEach(paint);
    return { kept, lost, got };
  };

  /* Dark spots on a hold, mostly its bolt and screw holes, the clearest first: [x, y]. */
  const spotsOn = (s) => {
    const D = distance(s.m, s.w, s.h);
    const reach = Math.round(5 * U);
    const L = (x, y) => lab[0][Math.max(0, Math.min(H - 1, y + s.y)) * W + Math.max(0, Math.min(W - 1, x + s.x))];
    const found = [];
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) {
        if (D[y * s.w + x] < 7 * U) continue;
        const v = (L(x, y) + L(x - 1, y) + L(x + 1, y) + L(x, y - 1) + L(x, y + 1)) / 5;
        // darker than what's on both sides of it, whichever way you look
        const around = Math.min(
          ...[
            [1, 0],
            [0, 1],
            [0.7, 0.7],
            [0.7, -0.7],
          ].map(([a, b]) =>
            Math.min(
              L(Math.round(x + a * reach), Math.round(y + b * reach)),
              L(Math.round(x - a * reach), Math.round(y - b * reach))
            )
          )
        );
        if (around - v > 7) found.push([around - v, x, y]);
      }
    const out = [];
    for (const [, x, y] of found.sort((a, b) => b[0] - a[0]))
      if (out.every((o) => Math.hypot(o[0] - x, o[1] - y) > 13 * U)) out.push([x, y]);
    return out.map(([x, y]) => [x + s.x, y + s.y]);
  };
  /* Small holds have one bolt. A shape with more dark spots may be two holds touching, so it's tapped beside them. */
  const besideBolts = (s) => {
    if (s.area < 900 * A2 || s.area > 9000 * A2) return [];
    const spots = spotsOn(s);
    if (spots.length < 2) return [];
    return spots
      .slice(0, 4)
      .flatMap(([x, y]) =>
        [
          [9 * U, 0],
          [-9 * U, 0],
        ].map(([a, b]) => ({ n: s.n, x: x + a, y: y + b }))
      )
      .filter((t) => has(s, [t.x, t.y]));
  };

  /* Taps for what no hold covers after the first round, and for shapes that may be more than one hold. */
  const moreTaps = () => {
    const { got, kept } = choose();
    const beside = kept.filter((s) => !s.part).flatMap(besideBolts);
    return rough
      .flatMap((r, n) => {
        const c = cut(r.px, r.box, 1);
        for (let i = 0; i < c.m.length; i++) if (got[(((i / c.w) | 0) + c.y) * W + (i % c.w) + c.x]) c.m[i] = 0;
        const inner = distance(c.m, c.w, c.h).map((v) => (v > 2.5 * U ? 1 : 0)); // slivers along the rim don't count
        const D = distance(grown(inner, c.w, c.h, Math.round(2 * U)), c.w, c.h);
        const taps = [];
        while (taps.length < 4) {
          let i = 0;
          for (let k = 1; k < D.length; k++) if (D[k] > D[i]) i = k;
          if (D[i] < 4.5 * U) break;
          const [x, y] = [i % c.w, (i / c.w) | 0];
          taps.push({ n, x: x + c.x, y: y + c.y });
          const r2 = Math.floor(D[i] * 1.6);
          for (let b = -r2; b <= r2; b++)
            for (let a = -r2; a <= r2; a++)
              if (a * a + b * b <= r2 * r2 && x + a >= 0 && y + b >= 0 && x + a < c.w && y + b < c.h)
                D[(y + b) * c.w + x + a] = 0;
        }
        return taps;
      })
      .concat(beside);
  };

  /* Grade stickers are black print on clear film with a pale, slightly green back. */
  const isPrint = (px) => {
    const [L, a, b] = lab.map((q) => px.map((i) => q[i]));
    const [low, high] = [percentile(L, 0.12), percentile(L, 0.85)];
    const dark = L.filter((v) => v < 38).length / L.length;
    return (
      low < 37 &&
      high > 60 &&
      high - low > 42 &&
      dark > 0.13 &&
      dark < 0.6 &&
      median(a) < -2.8 &&
      Math.hypot(median(a), median(b)) < 15
    );
  };
  /* Takes off one that got outlined with the hold beside it: a lump on its rim. */
  const withoutTag = (s) => {
    if (s.k === "black" || s.k === "green" || s.area < 500 * A2) return s;
    const at = (i) => (Math.floor(i / s.w) + s.y) * W + (i % s.w) + s.x;
    const D = distance(s.m, s.w, s.h);
    for (const r of [6, 9, 12, 15].map((v) => v * U)) {
      const inner = pieces(
        D.map((v) => (v > r ? 1 : 0)),
        s.w,
        s.h,
        true
      );
      if (!inner.length) return s;
      const core = new Uint8Array(s.m.length);
      for (const i of inner.reduce((a, b) => (b.length > a.length ? b : a))) core[i] = 1;
      const body = grown(core, s.w, s.h, Math.ceil(r + 1));
      for (const px of pieces(
        s.m.map((v, i) => (v && !body[i] ? 1 : 0)),
        s.w,
        s.h,
        true
      )) {
        if (px.length < 60 * A2 || px.length > 700 * A2 || !isPrint(px.map(at))) continue;
        // the rest of it runs on under the hold's rim, as far as its colors do
        const m = s.m.slice();
        const near = new Uint8Array(m.length);
        for (const i of px) [m[i], near[i]] = [0, 1];
        const reach = grown(near, s.w, s.h, Math.round(20 * U));
        const todo = [...px];
        while (todo.length) {
          const i = todo.pop();
          for (const o of [i - 1, i + 1, i - s.w, i + s.w]) {
            if (!m[o] || !reach[o] || Math.abs((o % s.w) - (i % s.w)) > 1) continue;
            const [L, a, b] = lab.map((q) => q[at(o)]);
            if (L > 42 && (a > -2.6 || Math.hypot(a, b) > 17)) continue;
            m[o] = 0;
            todo.push(o);
          }
        }
        const smooth = grown(
          distance(m, s.w, s.h).map((v) => (v > 3 * U ? 1 : 0)),
          s.w,
          s.h,
          Math.round(3 * U)
        );
        const cut = tidyShape({ ...s, m: m.map((v, i) => (reach[i] ? v && smooth[i] : v)) });
        if (cut && cut.area > 0.4 * s.area) return { ...s, ...cut };
      }
    }
    return s;
  };
  /* A shape as the app keeps it: { k, rgb, line, sure }. */
  const asHold = (s, sure = true) => {
    const px = sample(s, 4000).sort(
      (a, b) => data[a * 4] + data[a * 4 + 1] + data[a * 4 + 2] - data[b * 4] - data[b * 4 + 1] - data[b * 4 + 2]
    );
    const mid = px.slice(Math.floor(px.length * 0.3), Math.max(Math.floor(px.length * 0.75), Math.floor(px.length * 0.3) + 1));
    const rgb = [0, 1, 2].map((q) => Math.round(sum(mid, (i) => data[i * 4 + q]) / mid.length));
    const [, a, b] = toLab(...rgb);
    const isOrange = Math.atan2(b, a) < (82 * Math.PI) / 180;
    return {
      k: s.k === "yellow" || s.k === "orange" ? (isOrange ? "orange" : "yellow") : s.k,
      rgb,
      line: outlineOf(s.m, s.w, s.h).map(([x, y]) => [Math.round((x + s.x) * 10) / 10, Math.round((y + s.y) * 10) / 10]),
      sure,
    };
  };
  /* Grey holds look white in the photo's own light, just darker than the white ones. */
  const greyOrWhite = (hold, _, all) => {
    const bright = (h) => Math.max(...h.rgb);
    const usual = median(all.filter((h) => h.k === "white").map(bright));
    return hold.k === "white" && bright(hold) < 0.74 * usual ? { ...hold, k: "grey" } : hold;
  };
  const finish = () => {
    const { kept, lost, got } = choose();
    const out = kept.map((s) => [s, true]);
    // what the model couldn't draw keeps the rules' shape, marked as unsure
    const back = (r, most) => {
      const covered = sum(r.px, (i) => got[i]) / r.px.length;
      if (covered >= most) return;
      const c = cut(
        r.px.filter((i) => !got[i]),
        r.box
      );
      const s = tidyShape(c, 70 * A2);
      if (!s || s.solid < 0.68 || distance(s.m, s.w, s.h).reduce((a, b) => Math.max(a, b), 0) < 4 * U) return; // scraps between holds
      const light = r.px.map((i) => lab[0][i]);
      if (isTag(r.px.length, light, sum(r.px, (i) => (family[i] ? 1 : 0)) / r.px.length)) return;
      Object.assign(s, { k: COLOR_NAMES[r.k], f: familyOf(COLOR_NAMES[r.k]) });
      out.push([s, false]);
      for (const i of r.px) got[i] = 1;
    };
    for (const n of lost) back(rough[n], 0.4);
    for (const r of rough) if (r.px.length > 150 * A2) back(r, 0.4);
    return out
      .filter(
        ([s]) =>
          s.area > 45 * A2 &&
          s.w < 12 * s.h &&
          s.h < 12 * s.w &&
          !outside(sample(s)) &&
          !(s.area < 1200 * A2 && ["white", "yellow", "orange"].includes(s.k) && isPrint(sample(s)))
      )
      .sort((a, b) => b[0].area - a[0].area)
      .map(([s, sure]) => asHold(withoutTag(s), sure))
      .map(greyOrWhite);
  };

  /* The hold under a tap in the editor, with the model's other answers after it. Each `taps` item is [x, y, on]. */
  const fromTaps = (shapes, taps) => {
    const on = taps.filter((t) => t[2]);
    const near = (s) =>
      on.every(([x, y]) =>
        [
          [0, 0],
          [5, 0],
          [-5, 0],
          [0, 5],
          [0, -5],
        ].some(([a, b]) => has(s, [x + a * U, y + b * U]))
      );
    const all = shapes.filter((s) => s.area > 40 * A2 && near(s)).sort((a, b) => a.area - b.area);
    const small = all.filter((s) => s.area < MOST * W * H);
    const corners = (s) => outlineOf(s.m, s.w, s.h, 0.8).length;
    const big = all.filter((s) => s.area >= MOST * W * H && s.area < most * W * H && s.solid > 0.6 && corners(s) < 110);
    if (!small.length) return big.map((s) => asHold(named(s)));
    // a tap on the bolt finds the bolt itself: go up to the hold around it
    let pool = small;
    while (pool.slice(1).some((s) => pool[0].area < 0.2 * s.area && s.score > 0.5)) pool = pool.slice(1);
    const top = Math.max(...pool.map((s) => s.score));
    const pick = pool.find((s) => s.score > top - 0.06);
    const rag = corners(pick);
    if (most > MOST && rag > 110) return [];
    if (pick.area > 0.004 * W * H && pick.solid < 0.55 && rag > 40) return []; // bare wall between holds
    return [pick, ...small.filter((s) => s !== pick), ...big].map((s) => asHold(named(s)));
  };

  const fromShape = ({ x, y, w, h, m }) => asHold(named(tidyShape({ x, y, w, h, m }, 1)));

  return { firstTaps, moreTaps, add, shapesFrom, finish, fromTaps, fromShape };
};
