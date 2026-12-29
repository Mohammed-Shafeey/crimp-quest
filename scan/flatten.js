/* Straightens a wall photographed at an angle. Corners go top left, top right, bottom right, bottom left, in photo pixels. */

const solve = (A, b) => {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    [b[i], b[p]] = [b[p], b[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  return b.map((v, i) => v / A[i][i]);
};
/* Maps (u, v) in 0..1 across the wall to photo pixels. */
const homography = (corners) => {
  const A = [];
  const b = [];
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].forEach(([u, v], i) => {
    const [x, y] = corners[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x], [0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(x, y);
  });
  return [...solve(A, b), 1];
};

/* The surface's real width over its height, and the focal length that says so. How its sides run together gives
   the focal length, but a photo taken straight on says nothing about it, so then it's `focal`, or a phone's usual one. */
export const aspectOf = (corners, W, H, focal) => {
  const h = homography(corners.map(([x, y]) => [x - W / 2, y - H / 2]));
  const a = [h[0], h[3], h[6]];
  const b = [h[1], h[4], h[7]];
  const long = Math.max(W, H);
  let f = focal;
  if (!f) {
    const f2 = -(a[0] * b[0] + a[1] * b[1]) / (a[2] * b[2]);
    f = f2 > (0.45 * long) ** 2 && f2 < (2.2 * long) ** 2 ? Math.sqrt(f2) : 0.75 * long;
  }
  const len = (v) => Math.hypot(v[0] / f, v[1] / f, v[2]);
  return { aspect: len(a) / len(b), focal: f };
};

/* The wall seen straight on, w x h px. What the photo doesn't show comes out transparent. */
export const flatten = ({ data, width: W, height: H }, corners, w, h) => {
  const m = homography(corners);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const v = (y + 0.5) / h;
      const k = m[6] * u + m[7] * v + 1;
      const X = (m[0] * u + m[1] * v + m[2]) / k;
      const Y = (m[3] * u + m[4] * v + m[5]) / k;
      const i = Math.max(0, Math.min(W - 2, X | 0));
      const j = Math.max(0, Math.min(H - 2, Y | 0));
      const [a, b] = [X - i, Y - j];
      const o = (y * w + x) * 4;
      const p = (j * W + i) * 4;
      for (let c = 0; c < 3; c++)
        out[o + c] =
          (data[p + c] * (1 - a) + data[p + 4 + c] * a) * (1 - b) +
          (data[p + W * 4 + c] * (1 - a) + data[p + W * 4 + 4 + c] * a) * b;
      out[o + 3] = X < 0 || Y < 0 || X > W - 1 || Y > H - 1 ? 0 : 255;
    }
  return { data: out, width: w, height: h };
};

/* A picture made smaller. */
export const shrink = ({ data, width: W, height: H }, w, h) => {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.floor((x * W) / w), Math.max(Math.floor((x * W) / w) + 1, Math.ceil(((x + 1) * W) / w))];
      const [y0, y1] = [Math.floor((y * H) / h), Math.max(Math.floor((y * H) / h) + 1, Math.ceil(((y + 1) * H) / h))];
      const s = [0, 0, 0, 0];
      let n = 0;
      for (let j = y0; j < Math.min(H, y1); j++)
        for (let i = x0; i < Math.min(W, x1); i++) {
          for (let c = 0; c < 4; c++) s[c] += data[(j * W + i) * 4 + c];
          n++;
        }
      for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = s[c] / n;
    }
  return { data: out, width: w, height: h };
};
