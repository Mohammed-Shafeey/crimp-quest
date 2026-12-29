/* Pixel tools shared by the hold finder: distances, pieces, outlines, hulls. Masks are Uint8Arrays of w * h. */

const DIAG = Math.SQRT2;

/* How far each pixel of the mask is from the nearest pixel outside it. Past the picture's edge counts as outside. */
export const distance = (m, w, h) => {
  const D = new Float32Array(w * h);
  for (let i = 0; i < D.length; i++) D[i] = m[i] ? 1e6 : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : D[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (D[i]) D[i] = Math.min(D[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + DIAG, at(x + 1, y - 1) + DIAG);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (D[i]) D[i] = Math.min(D[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + DIAG, at(x - 1, y + 1) + DIAG);
    }
  return D;
};

/* The separate pieces of a mask, as lists of pixels. */
export const pieces = (m, w, h, diagonal = false) => {
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const px = [s];
    seen[s] = 1;
    for (let q = 0; q < px.length; q++) {
      const x = px[q] % w;
      const y = (px[q] / w) | 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          if ((!a && !b) || (!diagonal && a && b)) continue;
          if (x + a < 0 || y + b < 0 || x + a >= w || y + b >= h) continue;
          const o = (y + b) * w + x + a;
          if (m[o] && !seen[o]) {
            seen[o] = 1;
            px.push(o);
          }
        }
    }
    out.push(px);
  }
  return out;
};

/* The mask without its holes. */
export const filled = (m, w, h) => {
  const W = w + 2;
  const H = h + 2;
  const out = new Uint8Array(W * H);
  const stack = [0];
  out[0] = 1;
  while (stack.length) {
    const i = stack.pop();
    const x = i % W;
    const y = (i / W) | 0;
    for (const [a, b] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]) {
      if (a < 0 || b < 0 || a >= W || b >= H || out[b * W + a]) continue;
      if (a > 0 && b > 0 && a <= w && b <= h && m[(b - 1) * w + a - 1]) continue;
      out[b * W + a] = 1;
      stack.push(b * W + a);
    }
  }
  const r = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r[y * w + x] = out[(y + 1) * W + x + 1] ? 0 : 1;
  return r;
};

/* Grows the mask by a square of 2r + 1. */
export const grown = (m, w, h, r) => {
  let a = m;
  for (const across of [true, false]) {
    const b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!a[y * w + x]) continue;
        for (let k = -r; k <= r; k++) {
          const u = across ? x + k : x;
          const v = across ? y : y + k;
          if (u >= 0 && v >= 0 && u < w && v < h) b[v * w + u] = 1;
        }
      }
    a = b;
  }
  return a;
};

export const hullOf = (points) => {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (v) => {
    const line = [];
    for (const q of v) {
      while (line.length > 1 && turn(line[line.length - 2], line[line.length - 1], q) <= 0) line.pop();
      line.push(q);
    }
    line.pop();
    return line;
  };
  return [...half(p), ...half(p.reverse())];
};

export const areaOf = (poly) => {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
};

/* The hull of a mask's pixels: only the first and last of each row can be on it. */
export const maskHull = (m, w, h) => {
  const ends = [];
  for (let y = 0; y < h; y++) {
    let a = 0;
    while (a < w && !m[y * w + a]) a++;
    if (a === w) continue;
    let b = w - 1;
    while (!m[y * w + b]) b--;
    ends.push([a, y]);
    if (b > a) ends.push([b, y]);
  }
  return hullOf(ends);
};

/* Drops the points of a closed line that lie within `off` of the line without them. */
const simplify = (line, off) => {
  const keep = new Uint8Array(line.length);
  const far = (a, b) => {
    const [x0, y0] = line[a];
    const [dx, dy] = [line[b][0] - x0, line[b][1] - y0];
    const len = Math.hypot(dx, dy);
    let best = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = [line[i][0] - x0, line[i][1] - y0];
      const d = len ? Math.abs(x * dy - y * dx) / len : Math.hypot(x, y);
      if (d > best) [best, at] = [d, i];
    }
    if (best <= off) return;
    keep[at] = 1;
    far(a, at);
    far(at, b);
  };
  const half = line.length >> 1;
  keep[0] = keep[half] = keep[line.length - 1] = 1;
  far(0, half);
  far(half, line.length - 1);
  return line.filter((_, i) => keep[i]);
};

/* The mask's outer outline as a smooth closed line of [x, y], in pixels with (0, 0) at the first pixel's corner. */
export const outlineOf = (m, w, h, off = 0.45) => {
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x];
  const s = m.findIndex((v) => v);
  if (s < 0) return [];
  // walk along the pixels' edges with the shape on the right hand
  const start = [s % w, (s / w) | 0];
  let [x, y] = start;
  let d = 0; // 0 right, 1 down, 2 left, 3 up
  const line = [];
  do {
    line.push([x, y]);
    [x, y] = [x + [1, 0, -1, 0][d], y + [0, 1, 0, -1][d]];
    const ahead = [
      [x, y - 1],
      [x, y],
      [x - 1, y],
      [x - 1, y - 1],
    ][d]; // the pixel ahead on the left
    const right = [
      [x, y],
      [x - 1, y],
      [x - 1, y - 1],
      [x, y - 1],
    ][d];
    if (at(...ahead)) d = (d + 3) % 4;
    else if (!at(...right)) d = (d + 1) % 4;
  } while ((x !== start[0] || y !== start[1] || d !== 0) && line.length < 4 * w * h);
  const n = line.length;
  const r = Math.min(3, Math.max(1, Math.round(n / 60)));
  const soft = line.map((_, i) => {
    let [a, b] = [0, 0];
    for (let k = -r; k <= r; k++) {
      const p = line[(i + k + n) % n];
      a += p[0];
      b += p[1];
    }
    return [a / (2 * r + 1), b / (2 * r + 1)];
  });
  return simplify(soft, off).map((p) => p.map((v) => Math.round(v * 10) / 10));
};

/* The pixels inside an outline, as { x, y, w, h, m }, cut to a W x H picture. */
export const maskOf = (poly, W, H) => {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const x = Math.max(0, Math.floor(Math.min(...xs)));
  const y = Math.max(0, Math.floor(Math.min(...ys)));
  const w = Math.max(1, Math.min(W, Math.ceil(Math.max(...xs))) - x);
  const h = Math.max(1, Math.min(H, Math.ceil(Math.max(...ys))) - y);
  const m = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const v = y + j + 0.5;
    const cuts = [];
    for (let i = 0; i < poly.length; i++) {
      const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
      if (a[1] <= v !== b[1] <= v) cuts.push(a[0] + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i += 2)
      for (let u = Math.max(0, Math.ceil(cuts[i] - x - 0.5)); u < Math.min(w, cuts[i + 1] - x - 0.5); u++) m[j * w + u] = 1;
  }
  return { x, y, w, h, m };
};

/* The value that `share` of the list lies under. Sorts the list. */
export const percentile = (list, share) => {
  list.sort((a, b) => a - b);
  const k = (list.length - 1) * share;
  const i = Math.floor(k);
  return list[i] + (list[Math.min(list.length - 1, i + 1)] - list[i]) * (k - i);
};
export const median = (list) => percentile(list, 0.5);
