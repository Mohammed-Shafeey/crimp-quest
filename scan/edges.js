/* Long, crisp, smooth lines inside a hold: where two of its faces meet. Round shading, chalk and bolt holes give none.
   The 3D view needs them to tell a pinch from a sloper. */
import { toLab } from "./rules.js";
import { distance, pieces, grown, median, percentile, areaOf } from "./shapes.js";

const SIDE = 170; // px a hold's longer side is looked at with
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length;

const blurred = (src, w, h, sigma) => {
  const r = Math.max(1, Math.round(sigma * 3));
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const all = k.reduce((a, b) => a + b);
  let a = src;
  for (const across of [true, false]) {
    const b = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) s += k[i + r] * a[across ? y * w + clamp(x + i, 0, w - 1) : clamp(y + i, 0, h - 1) * w + x];
        b[y * w + x] = s / all;
      }
    a = b;
  }
  return a;
};
/* Darker spots narrower than 11 px are lifted to what's around them. */
const DISC = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((y) => [y, Math.floor(Math.sqrt(27 - y * y))]);
const closed = (src, w, h) => {
  const pass = (a, sign) => {
    const b = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = -1e9;
        for (const [j, r] of DISC) {
          if (y + j < 0 || y + j >= h) continue;
          const row = (y + j) * w;
          for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) if (sign * a[row + u] > v) v = sign * a[row + u];
        }
        b[y * w + x] = sign * v;
      }
    return b;
  };
  return pass(pass(src, 1), -1);
};
/* Fills the marked pixels from their neighbors, from the edge inwards. Whatever lies further in than `reach` stays flat. */
const patched = (src, gap, w, h, reach = 12) => {
  const out = src.slice();
  const known = Uint8Array.from(gap, (v) => (v ? 0 : 1));
  const near = (i) =>
    (i % w && known[i - 1]) || (i % w < w - 1 && known[i + 1]) || (i >= w && known[i - w]) || (i < w * (h - 1) && known[i + w]);
  let left = [];
  gap.forEach((v, i) => v && left.push(i));
  for (let n = 0; n < reach && left.length; n++) {
    const ring = left.filter(near);
    for (const i of ring) {
      const [x, y] = [i % w, (i / w) | 0];
      let [s, k] = [0, 0];
      for (let v = Math.max(0, y - 3); v <= Math.min(h - 1, y + 3); v++)
        for (let u = Math.max(0, x - 3); u <= Math.min(w - 1, x + 3); u++) {
          if (!known[v * w + u]) continue;
          const g = 1 / ((u - x) ** 2 + (v - y) ** 2);
          s += out[v * w + u] * g;
          k += g;
        }
      out[i] = s / k;
    }
    for (const i of ring) known[i] = 1;
    left = left.filter((i) => !known[i]);
  }
  if (left.length) {
    let [s, k] = [0, 0];
    known.forEach((v, i) => v && ((s += out[i]), k++));
    for (const i of left) out[i] = s / k;
  }
  return out;
};
/* Smooths, but not across an edge. Values run 0 to 255. */
const ALIKE = Float32Array.from({ length: 256 }, (_, d) => Math.exp((-d * d) / 512));
const softened = (src, w, h) => {
  const out = new Float32Array(w * h);
  const [near, off] = [[], []];
  for (let b = -3; b <= 3; b++)
    for (let a = -3; a <= 3; a++)
      if (a * a + b * b <= 9) {
        near.push(Math.exp(-(a * a + b * b) / 18));
        off.push(b * w + a);
      }
  const all = near.length;
  for (let y = 3; y < h - 3; y++)
    for (let x = 3; x < w - 3; x++) {
      const i = y * w + x;
      const c = src[i];
      let s = 0;
      let n = 0;
      for (let k = 0; k < all; k++) {
        const v = src[i + off[k]];
        const d = v > c ? v - c : c - v;
        const g = near[k] * ALIKE[d > 255 ? 255 : d | 0];
        s += v * g;
        n += g;
      }
      out[i] = s / n;
    }
  // the outermost rows never lie on a hold's inside
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (y < 3 || x < 3 || y >= h - 3 || x >= w - 3) out[y * w + x] = src[y * w + x];
  return out;
};
/* Canny's edge finder: the crest of the slope, strong pieces and whatever weaker ones hang on to them. */
const crests = (src, w, h, low, high) => {
  const at = (x, y) => src[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
  const [gx, gy, g] = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      gx[i] =
        (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8;
      gy[i] =
        (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8;
      g[i] = Math.hypot(gx[i], gy[i]);
    }
  const weak = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (g[i] <= low) continue;
      const [ax, ay] = [Math.abs(gx[i]), Math.abs(gy[i])];
      const o = ay < ax * 0.4142 ? 1 : ay > ax * 2.4142 ? w : gx[i] * gy[i] > 0 ? w + 1 : w - 1;
      if (g[i] > g[i - o] && g[i] >= g[i + o]) weak[i] = 1;
    }
  const out = new Uint8Array(w * h);
  for (const px of pieces(weak, w, h, true)) if (px.some((i) => g[i] > high)) for (const i of px) out[i] = 1;
  return out;
};

const smooth = (p, r) =>
  p.map((_, i) => {
    let [x, y] = [0, 0];
    for (let k = -r; k <= r; k++) {
      const q = p[clamp(i + k, 0, p.length - 1)];
      x += q[0];
      y += q[1];
    }
    return [x / (2 * r + 1), y / (2 * r + 1)];
  });
const unit = ([x, y]) => {
  const l = Math.hypot(x, y) + 1e-6;
  return [x / l, y / l];
};
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

/* Edge pixels to lines, joined where one carries on from another. */
const follow = (E, w, h) => {
  const on = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? E[y * w + x] : 0);
  // stair corners off, so a slanted line is one pixel thick too
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!E[y * w + x]) continue;
      const [up, down, left, right] = [on(x, y - 1), on(x, y + 1), on(x - 1, y), on(x + 1, y)];
      if (up !== down && left !== right && !on(x + (left ? 1 : -1), y + (up ? 1 : -1))) E[y * w + x] = 0;
    }
  // cut where lines cross
  const thin = E.map((v, i) => {
    if (!v) return 0;
    const [x, y] = [i % w, (i / w) | 0];
    let n = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) n += on(x + a, y + b);
    return n <= 3 ? 1 : 0;
  });
  let lines = [];
  for (const px of pieces(thin, w, h, true)) {
    if (px.length < 5) continue;
    const left = new Set(px);
    const next = (i) => [i + 1, i - 1, i + w, i - w, i + w + 1, i - w + 1, i + w - 1, i - w - 1].filter((o) => left.has(o));
    let i = px.find((p) => next(p).length <= 1) ?? px[0];
    const path = [];
    while (i !== undefined) {
      path.push([i % w, (i / w) | 0]);
      left.delete(i);
      i = next(i)[0];
    }
    if (path.length >= 6) lines.push(path);
  }
  const ends = (s) => {
    const q = smooth(s, 2);
    const n = q.length;
    const [a, b] = [q[Math.min(7, n - 1)], q[Math.max(0, n - 8)]];
    return [unit([q[0][0] - a[0], q[0][1] - a[1]]), unit([q[n - 1][0] - b[0], q[n - 1][1] - b[1]])];
  };
  for (;;) {
    const way = lines.map(ends);
    const tip = (s, b) => s[b ? s.length - 1 : 0];
    let best = null;
    for (let i = 0; i < lines.length; i++)
      for (let j = i + 1; j < lines.length; j++)
        for (const a of [0, 1])
          for (const b of [0, 1]) {
            const [p, q] = [tip(lines[i], a), tip(lines[j], b)];
            const d = gap(p, q);
            if (d > 0.2 * SIDE || d >= 6 + 0.6 * Math.min(lines[i].length, lines[j].length)) continue;
            const c = -dot(way[i][a], way[j][b]);
            const along = d < 4 ? 1 : dot(way[i][a], [(q[0] - p[0]) / d, (q[1] - p[1]) / d]);
            if (c > 0.8 && along > 0.8 && (!best || d - 20 * c < best.v)) best = { v: d - 20 * c, i, j, a, b, d };
          }
    if (!best) return lines;
    const s = best.a ? lines[best.i] : lines[best.i].slice().reverse();
    const u = best.b ? lines[best.j].slice().reverse() : lines[best.j];
    const [p, q] = [s[s.length - 1], u[0]];
    const n = Math.floor(best.d);
    const between = Array.from({ length: Math.max(0, n - 1) }, (_, k) => [0, 1].map((c) => p[c] + ((q[c] - p[c]) * (k + 1)) / n));
    lines[best.i] = [...s, ...between, ...u];
    lines = lines.filter((_, k) => k !== best.j);
  }
};

/* The circle that fits the points best: { c, r }. */
const circleOf = (pts) => {
  const [mx, my] = [mean(pts.map((p) => p[0])), mean(pts.map((p) => p[1]))];
  let [xx, xy, yy, xz, yz] = [0, 0, 0, 0, 0];
  let z = 0;
  for (const [a, b] of pts) {
    const [x, y] = [a - mx, b - my];
    const s = x * x + y * y;
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xz += x * s;
    yz += y * s;
    z += s;
  }
  const det = 2 * (xx * yy - xy * xy);
  if (Math.abs(det) < 1e-6) return null;
  const [cx, cy] = [(xz * yy - yz * xy) / det, (yz * xx - xz * xy) / det];
  return { c: [cx + mx, cy + my], r: Math.sqrt(z / pts.length + cx * cx + cy * cy) };
};

/* `im` is the hold's piece of the photo (RGBA), `m` its mask and `top` where another hold lies over it, all w * h.
   Returns lines as { kind, p, val } in that picture's pixels, best first. */
export const edgesIn = (im, m0, top0, w0, h0) => {
  const r = SIDE / Math.max(w0, h0);
  const [w, h] = [Math.max(8, Math.round(w0 * r)), Math.max(8, Math.round(h0 * r))];
  const [L, C] = [new Float32Array(w * h), new Float32Array(w * h)];
  const [m, over] = [new Uint8Array(w * h), new Uint8Array(w * h)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const s = [0, 0, 0];
      const near = Math.min(h0 - 1, ((y + 0.5) / r) | 0) * w0 + Math.min(w0 - 1, ((x + 0.5) / r) | 0);
      m[i] = m0[near];
      over[i] = top0[near];
      // four samples inside the pixel are plenty: holds are rarely shrunk by more than two
      for (const [a, b] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ]) {
        const u = clamp((x + a) / r - 0.5, 0, w0 - 1.001);
        const v = clamp((y + b) / r - 0.5, 0, h0 - 1.001);
        const [k, j] = [u | 0, v | 0];
        for (let q = 0; q < 3; q++) {
          const o = (j * w0 + k) * 4 + q;
          s[q] +=
            ((im[o] * (1 - u + k) + im[o + 4] * (u - k)) * (1 - v + j) +
              (im[o + w0 * 4] * (1 - u + k) + im[o + w0 * 4 + 4] * (u - k)) * (v - j)) /
            4;
        }
      }
      const c = toLab(...s);
      L[i] = c[0];
      C[i] = Math.hypot(c[1], c[2]);
    }
  const D = distance(m, w, h);
  const thick = D.reduce((a, b) => Math.max(a, b), 0);
  const rim = Math.max(3.5, 0.13 * thick);
  const bad = grown(over, w, h, 3);
  const ok = [];
  for (let i = 0; i < w * h; i++) if (D[i] > 2.5 && !bad[i]) ok.push(i);
  if (ok.length < 250) return [];
  const light = median(ok.map((i) => L[i]));
  const color = percentile(
    ok.map((i) => C[i]),
    0.7
  );
  const lifted = closed(L, w, h);
  let bolts = grown(
    L.map((v, i) => (lifted[i] - v > 9 ? 1 : 0)),
    w,
    h,
    1
  );
  for (const px of pieces(bolts, w, h)) {
    const [xs, ys] = [px.map((i) => i % w), px.map((i) => (i / w) | 0)];
    if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 1 > 0.16 * SIDE)
      for (const i of px) bolts[i] = 0;
  }
  const blank = m.map((_, i) => (D[i] <= 2.5 || bad[i] || bolts[i] ? 1 : 0));
  const clean = patched(L, blank, w, h);
  const X = blurred(
    softened(
      clean.map((v) => v * 2.55),
      w,
      h
    ).map((v) => v / 2.55),
    w,
    h,
    1.5
  );
  const strong = Math.max(0.55, 0.016 * light);
  const E = crests(X, w, h, strong * 0.55, strong * 1.25);
  for (let i = 0; i < w * h; i++) if (D[i] <= rim || bad[i] || bolts[i]) E[i] = 0;

  const size = Math.sqrt(m.reduce((a, b) => a + b, 0));
  const sharp = blurred(clean, w, h, 1);
  const read = (F, [x, y]) => {
    const u = clamp(x, 0, w - 1.001);
    const v = clamp(y, 0, h - 1.001);
    const [i, j] = [u | 0, v | 0];
    const o = j * w + i;
    return (F[o] * (1 - u + i) + F[o + 1] * (u - i)) * (1 - v + j) + (F[o + w] * (1 - u + i) + F[o + w + 1] * (u - i)) * (v - j);
  };
  const brightness = (pts) => median(pts.map((p) => read(sharp, p)));
  const out = [];
  for (const p of follow(E, w, h)) {
    let q = smooth(p, 5);
    const n = q.length;
    let len = 0;
    for (let i = 1; i < n; i++) len += gap(q[i], q[i - 1]);
    if (len < 0.3 * size) continue;
    const k = Math.min(10, Math.floor(n / 3));
    const calm = smooth(q, k);
    const wobble = n > 2 * k + 2 ? Math.sqrt(mean(q.slice(k, n - k).map((v, i) => gap(v, calm[i + k]) ** 2))) : 9;
    const side = q.map((_, i) => {
      const [a, b] = [q[Math.max(0, i - 1)], q[Math.min(n - 1, i + 1)]];
      const [x, y] = unit([b[0] - a[0], b[1] - a[1]]);
      return [-y, x];
    });
    const step = (F, d) =>
      q.map(([x, y], i) => read(F, [x + side[i][0] * d, y + side[i][1] * d]) - read(F, [x - side[i][0] * d, y - side[i][1] * d]));
    const [near, far] = [step(sharp, 3.5), step(sharp, 9)];
    const [a, b] = [median(near.slice()), median(far.slice())];
    const sign = Math.sign(a);
    const steady = mean(near.map((v) => (v * sign > 1 ? 1 : 0)));
    const crisp = Math.abs(a) / (Math.abs(b) + 1e-6);
    // the chalky side is brighter and paler
    const chalk = color > 14 ? Math.max(0, -median(step(C, 4)) * sign) / Math.max(12, color) : 0;
    // light comes from above: bright above the line and dark below is a ridge, the other way round a groove
    let kind = "ridge";
    let circle = null;
    const loop = gap(q[0], q[n - 1]) < 0.3 * len && len > 2.2 * Math.sqrt(areaOf(q));
    if (loop) {
      const c = [mean(q.map((v) => v[0])), mean(q.map((v) => v[1]))];
      const inner = q.map((v) => [v[0] + (c[0] - v[0]) * 0.25, v[1] + (c[1] - v[1]) * 0.25]);
      const [up, down] = [inner.filter((_, i) => q[i][1] < c[1]), inner.filter((_, i) => q[i][1] >= c[1])];
      if (!up.length || !down.length || brightness(up) >= brightness(down)) continue;
      kind = "dish";
    } else {
      // part of a circle: a round dish seen from the front, lit on one side only
      const o = circleOf(q);
      if (
        o &&
        len / o.r > 2.4 &&
        mean(q.map((v) => Math.abs(gap(v, o.c) - o.r))) < 0.07 * o.r &&
        o.r > 0.2 * thick &&
        o.r < 0.8 * thick
      ) {
        const [cx, cy] = o.c.map(Math.round);
        if (cx >= 0 && cy >= 0 && cx < w && cy < h && D[cy * w + cx] > 0.9 * o.r) {
          const ring = (f) =>
            Array.from({ length: 40 }, (_, i) => [
              o.c[0] + f * o.r * Math.cos((i / 39) * 2 * Math.PI),
              o.c[1] + f * o.r * Math.sin((i / 39) * 2 * Math.PI),
            ]);
          const inner = ring(0.6);
          if (brightness(inner.filter((v) => v[1] < o.c[1])) < brightness(inner.filter((v) => v[1] > o.c[1]))) {
            kind = "dish";
            circle = ring(1);
          }
        }
      }
    }
    if (kind === "ridge") {
      const level = far.map((v, i) => (side[i][1] < 0 ? v : -v)).filter((_, i) => Math.abs(side[i][1]) > 0.45);
      if (level.length > 0.6 * n && median(level) < -1.5) kind = "groove";
    }
    let val =
      ((Math.abs(a) / light) *
        Math.min(1, crisp / 0.8) ** 2 *
        steady *
        Math.min(1.6, len / size) *
        (1 - Math.min(0.8, chalk * 1.2))) /
      (1 + Math.max(0, wobble - 0.6) * 1.4);
    // straight edges are never chalk
    const [mx, my] = [mean(q.map((v) => v[0])), mean(q.map((v) => v[1]))];
    let [xx, xy, yy] = [0, 0, 0];
    for (const [x, y] of q) {
      xx += (x - mx) ** 2;
      xy += (x - mx) * (y - my);
      yy += (y - my) ** 2;
    }
    const off = Math.sqrt(Math.max(0, (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy)) / n);
    if (off < 0.012 * len) val *= 1.9;
    if (circle) {
      q = circle;
      val *= 1.6;
    }
    out.push({ kind, val, p: q });
  }
  out.sort((a, b) => b.val - a.val);
  // a second line right beside one we have is the same edge seen twice
  const good = [];
  for (const l of out) {
    const same = (g) => median(l.p.map((v) => Math.min(...g.p.map((u) => gap(u, v))))) < 0.42 * thick + 3;
    if (good.length < 5 && !good.some(same)) good.push(l);
  }
  return good.map((l) => ({ kind: l.kind, val: l.val, p: l.p.filter((_, i) => i % 3 === 0).map(([x, y]) => [x / r, y / r]) }));
};
