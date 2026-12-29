/* The first look at a flattened wall: sorts every pixel by color against the wall's own, then gathers pixels into holds.
   The outlines are rough. They tell the model where to tap (see picker.js). */
export const toLab = (r, g, b) => {
  const f = (v) => {
    v /= 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  };
  r = f(r);
  g = f(g);
  b = f(b);
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const X = t((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505),
    Y = t(0.2126 * r + 0.7152 * g + 0.0722 * b),
    Z = t((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
};
export const COLOR_NAMES = [
  "none",
  "white",
  "black",
  "pink",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "tag",
  "grey",
  "red",
];
/* Finds the wall's own colors (one, or two like white over grey), then sorts every pixel. */
export const findHolds = (img) => {
  const { data: d, width: W, height: H } = img,
    N = W * H;
  const L = new Float32Array(N),
    A = new Float32Array(N),
    B = new Float32Array(N),
    none = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const v = toLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    L[i] = v[0];
    A[i] = v[1];
    B[i] = v[2];
    none[i] = d[i * 4 + 3] < 128 ? 1 : 0;
  }
  const med = (v) => v.sort((a, b) => a - b)[v.length >> 1];
  // the wall is what's smooth and common: count colors over calm pixels only
  const hist = new Map();
  let calm = 0;
  for (let y = 3; y < H - 3; y += 2)
    for (let x = 3; x < W - 3; x += 2) {
      const i = y * W + x;
      if (none[i] || Math.abs(L[i + 3] - L[i - 3]) + Math.abs(L[i + 3 * W] - L[i - 3 * W]) > 4) continue;
      calm++;
      const k = [(L[i] / 6) | 0, Math.round(A[i] / 5) + 50, Math.round(B[i] / 5) + 50].join();
      hist.set(k, (hist.get(k) || 0) + 1);
    }
  const smoothed = [...hist]
    .map(([k, v]) => {
      const p = k.split(",").map(Number);
      let s = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) s += hist.get([p[0] + a, p[1] + b, p[2] + c].join()) || 0;
      return { lab: [p[0] * 6 + 3, (p[1] - 50) * 5, (p[2] - 50) * 5], s };
    })
    .sort((a, b) => b.s - a.s);
  const walls = [];
  for (const m of smoothed) {
    if (walls.length > 1 || m.s < calm * 0.11) break;
    if (
      walls.every(
        (w) =>
          Math.hypot(...w.lab.map((v, i) => v - m.lab[i])) > 26 &&
          Math.hypot(m.lab[1], m.lab[2]) < Math.max(12, Math.hypot(w.lab[1], w.lab[2]) + 6)
      )
    )
      walls.push(m);
  }

  // two wall colors: find the straight line they are painted along
  let side = null;
  if (walls.length > 1) {
    const pts = [];
    for (let y = 4; y < H; y += 9)
      for (let x = 4; x < W; x += 9) {
        const i = y * W + x;
        if (none[i] || Math.abs(L[i + 3] - L[i - 3]) > 4) continue;
        const k = walls.findIndex((w) => Math.hypot(L[i] - w.lab[0], A[i] - w.lab[1], B[i] - w.lab[2]) < 11);
        if (k >= 0) pts.push([x, y, k]);
      }
    const count = [0, 0];
    pts.forEach((p) => count[p[2]]++);
    let best = 1e9;
    for (let deg = 0; deg < 180; deg += 2) {
      const c = Math.cos((deg * Math.PI) / 180),
        s = Math.sin((deg * Math.PI) / 180);
      const v = pts.map((p) => [p[0] * c + p[1] * s, p[2]]).sort((a, b) => a[0] - b[0]);
      const seen = [0, 0];
      for (const [t, k] of v) {
        seen[k]++;
        for (const first of [0, 1]) {
          const o = 1 - first;
          const wrong = seen[o] / count[o] + (count[first] - seen[first]) / count[first];
          if (wrong < best) {
            best = wrong;
            side = { c, s, t, first };
          }
        }
      }
    }
    if (best > 0.7) side = null;
  }
  const wallsAt = (x, y) => {
    if (!side) return walls;
    const t = x * side.c + y * side.s - side.t;
    return Math.abs(t) < (6 * W) / 1100 ? walls : [walls[t < 0 ? side.first : 1 - side.first]];
  };
  const T = 50,
    tw = Math.ceil(W / T),
    th = Math.ceil(H / T);
  for (const w of walls) {
    const [l0, a0, b0] = w.lab;
    w.L = [];
    w.A = [];
    w.B = [];
    const span = l0 > 60 ? 34 : 13;
    for (let ty = 0; ty < th; ty++)
      for (let tx = 0; tx < tw; tx++) {
        const l = [],
          a = [],
          b = [];
        for (let y = Math.max(0, (ty - 1) * T); y < Math.min(H, (ty + 2) * T); y += 3)
          for (let x = Math.max(0, (tx - 1) * T); x < Math.min(W, (tx + 2) * T); x += 3) {
            const i = y * W + x;
            if (
              !none[i] &&
              wallsAt(x, y).includes(w) &&
              Math.hypot(A[i] - a0, B[i] - b0) < 10 &&
              L[i] - l0 < 18 &&
              l0 - L[i] < (walls.length > 1 && l0 > 60 ? 22 : span)
            ) {
              l.push(L[i]);
              a.push(A[i]);
              b.push(B[i]);
            }
          }
        const k = ty * tw + tx;
        if (l.length > 110) {
          w.L[k] = med(l);
          w.A[k] = med(a);
          w.B[k] = med(b);
        } else w.L[k] = null;
      }
    w.real = w.L.map((v) => v !== null);
    for (let n = 0; n < 2; n++) {
      const was = w.L.slice();
      was.forEach((v, k) => {
        if (v !== null) return;
        for (const o of [k % tw ? k - 1 : -1, k % tw < tw - 1 ? k + 1 : -1, k - tw, k + tw])
          if (o >= 0 && was[o] != null) {
            w.L[k] = was[o];
            w.A[k] = w.A[o];
            w.B[k] = w.B[o];
            return;
          }
      });
    }
    w.at = (x, y) => {
      const u = Math.max(0, Math.min(tw - 1.001, x / T - 0.5)),
        v = Math.max(0, Math.min(th - 1.001, y / T - 0.5)),
        i = u | 0,
        j = v | 0;
      let s = [0, 0, 0],
        k = 0;
      for (const [p, q, g] of [
        [i, j, (1 - u + i) * (1 - v + j)],
        [i + 1, j, (u - i) * (1 - v + j)],
        [i, j + 1, (1 - u + i) * (v - j)],
        [i + 1, j + 1, (u - i) * (v - j)],
      ]) {
        const o = q * tw + p;
        if (w.L[o] == null) continue;
        k += g;
        s[0] += w.L[o] * g;
        s[1] += w.A[o] * g;
        s[2] += w.B[o] * g;
      }
      return k > 0.05 ? s.map((v) => v / k) : null;
    };
  }
  const soft = (s) => {
    const o = new Float32Array(N);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        let q = 0;
        for (const k of [0, 1, -1, W, -W, W + 1, W - 1, 1 - W, -W - 1]) q += s[i + k];
        o[i] = q / 9;
      }
    return o;
  };
  const As = soft(A),
    Bs = soft(B),
    Ls = soft(L);
  const cls = new Uint8Array(N),
    far = new Float32Array(N),
    tagm = new Uint8Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (none[i]) continue;
      const l = L[i],
        a = A[i],
        b = B[i],
        C = Math.hypot(a, b),
        hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      let best = 1e9,
        W0 = null,
        off0 = 0,
        light = false;
      for (const w of wallsAt(x, y)) {
        const g = w.at(x, y);
        if (!g) continue;
        const isLight = w.lab[0] > 55;
        const dim = isLight ? Math.min(1, l / g[0]) : 1;
        const off = Math.hypot(a - g[1] * dim, b - g[2] * dim);
        const D =
          off +
          (isLight
            ? Math.max(0, l - g[0] * 1.05) * 0.5 + Math.max(0, g[0] - l) * 0.35
            : Math.max(0, Math.abs(l - g[0]) - 6) * 0.7);
        if (D < best) {
          best = D;
          W0 = g;
          off0 = off;
          light = isLight;
        }
      }
      if (!W0) {
        W0 = walls[0].lab;
        off0 = 30;
        light = W0[0] > 55;
        best = 30;
      }
      const [bl, , bb] = W0;
      far[i] = best;
      let c = 0;
      const hues =
        hue >= 325 || hue < 18
          ? 3
          : hue < 40
            ? 12
            : hue < 66
              ? 4
              : hue < 100
                ? 5
                : hue < 168
                  ? 6
                  : hue < 248
                    ? 7
                    : hue < 289
                      ? 8
                      : 9;
      const wood = light && bb > 9,
        neutral = C < (wood ? 14 : 11);
      if (light) {
        const dim = Math.min(1, l / bl);
        if (l < 34 && C < (wood ? 14 : 8)) c = 2;
        else if (off0 < (wood ? 4 + 7 * dim : 3.5 + 4 * dim)) c = !wood && l < bl - 17 ? 11 : 0;
        else if (wood) {
          if (hue >= 28 && hue < 100 && C <= bb * dim + 16) c = b < bb * dim - (3 + 6 * dim) ? 1 : 0;
          else if (!neutral || (hue >= 170 && C > 9)) c = hues;
          else if (b < bb * dim - (3 + 6 * dim)) c = 1;
        } else c = neutral ? (l < bl - 17 ? 11 : 0) : hues;
      } else {
        if ((off0 < (Math.hypot(W0[1], W0[2]) > 6 ? 9 : 12) && (neutral || off0 < 8)) || (neutral && l > bl + 13))
          c = l < bl * 0.6 && l < 21 ? 2 : l > bl + 30 ? 1 : l > bl + 9 ? 11 : l < bl - 9 ? 2 : 0;
        else c = hues;
      }
      if (wood && As[i] < -2.6 && Ls[i] > 58 && Math.hypot(As[i], Bs[i]) < 15 && (c === 1 || c === 6)) tagm[i] = 1;
      cls[i] = c;
    }
  return {
    cls,
    L,
    A,
    B,
    W,
    H,
    wall: walls,
    far,
    dark: false,
    tagm,
    none,
    wood: walls[0].lab[2] > 9 && walls[0].lab[0] > 55,
    isDark: (x, y) => wallsAt(x, y)[0].lab[0] <= 55,
  };
};

/* From sorted pixels to separate holds. */
export const groupHolds = ({ cls, L, A, B, W, H, far, dark, tagm, wood, isDark }, img) => {
  const N = W * H;
  const U = W / 1100; // sizes below are for a wall 1100 px wide
  const nb = (i) => {
    const x = i % W;
    return [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W < N ? i + W : -1];
  };
  // 1. drop specks: the commonest class around each pixel, twice
  let c = cls;
  for (let n = 0; n < 2; n++) {
    const o = new Uint8Array(N);
    const k = new Uint8Array(13);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        k.fill(0);
        for (let j = -2; j <= 2; j++)
          for (let i = -2; i <= 2; i++) {
            const X = x + i,
              Y = y + j;
            if (X >= 0 && Y >= 0 && X < W && Y < H) k[c[Y * W + X]]++;
          }
        let b = c[y * W + x];
        for (let q = 0; q < 13; q++) if (k[q] > k[b]) b = q;
        o[y * W + x] = b;
      }
    c = o;
  }
  const distance = (inside) => {
    const D = new Float32Array(N);
    for (let i = 0; i < N; i++) D[i] = inside(i) ? 1e6 : 0;
    const r = Math.SQRT2;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!D[i]) continue;
        let m = Math.min(x ? D[i - 1] : 0, y ? D[i - W] : 0) + 1;
        m = Math.min(m, (x && y ? D[i - W - 1] : 0) + r, (x < W - 1 && y ? D[i - W + 1] : 0) + r);
        D[i] = Math.min(D[i], m);
      }
    for (let y = H - 1; y >= 0; y--)
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (!D[i]) continue;
        let m = Math.min(x < W - 1 ? D[i + 1] : 0, y < H - 1 ? D[i + W] : 0) + 1;
        m = Math.min(m, (x < W - 1 && y < H - 1 ? D[i + W + 1] : 0) + r, (x && y < H - 1 ? D[i + W - 1] : 0) + r);
        D[i] = Math.min(D[i], m);
      }
    return D;
  };
  // colors that shade or chalk can turn into each other
  const kin = (a, b) =>
    a === b ||
    [
      [2, 9],
      [4, 5],
      [4, 12],
      [3, 12],
      [3, 9],
      [8, 9],
      [7, 8],
      [6, 7],
      [5, 6],
    ].some(([p, q]) => (a === p && b === q) || (a === q && b === p));
  const pale = (k) => k === 1 || k === 11;
  // 2. patches of one class
  const id = new Int32Array(N);
  let P = [null];
  for (let s = 0; s < N; s++) {
    if (!c[s] || id[s]) continue;
    const n = P.length,
      px = [s];
    id[s] = n;
    for (let q = 0; q < px.length; q++)
      for (const o of nb(px[q]))
        if (o >= 0 && !id[o] && c[o] === c[s]) {
          id[o] = n;
          px.push(o);
        }
    P.push({ k: c[s], px });
  }
  const hullOf = (pts) => {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (v) => {
      const h = [];
      for (const p of v) {
        while (h.length > 1 && c(h.at(-2), h.at(-1), p) <= 0) h.pop();
        h.push(p);
      }
      h.pop();
      return h;
    };
    return [...half(pts), ...half(pts.reverse())];
  };
  const inHull = (h, x, y) => {
    for (let i = 0; i < h.length; i++) {
      const a = h[i],
        b = h[(i + 1) % h.length];
      if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
    }
    return h.length > 2;
  };
  const box = (px) => {
    let a = W,
      b = H,
      e = 0,
      f = 0;
    for (const i of px) {
      const x = i % W,
        y = (i / W) | 0;
      a = Math.min(a, x);
      b = Math.min(b, y);
      e = Math.max(e, x);
      f = Math.max(f, y);
    }
    return [a, b, e, f];
  };
  // 3. number tags: small cards, faintly green all over, with black print
  {
    const seen = new Uint8Array(N);
    const core = distance((i) => tagm[i] === 1);
    for (let q0 = 0; q0 < N; q0++) {
      if (seen[q0] || core[q0] < 2.4 * U) continue;
      const px = [q0];
      seen[q0] = 1;
      for (let q = 0; q < px.length; q++)
        for (const o of nb(px[q]))
          if (o >= 0 && !seen[o] && tagm[o] && core[o] >= 0.9) {
            seen[o] = 1;
            px.push(o);
          }
      const [a, b, e, f] = box(px);
      if (px.length < 40 * U * U || px.length > 620 * U * U || Math.max(e - a, f - b) > 50 * U) continue;
      let ink = 0,
        all = 0,
        green = 0,
        rest = 0;
      const g = Math.round(4 * U);
      for (let y = Math.max(0, b - g); y <= Math.min(H - 1, f + g); y++)
        for (let x = Math.max(0, a - g); x <= Math.min(W - 1, e + g); x++) {
          const i = y * W + x;
          all++;
          ink += L[i] < 48;
          green += tagm[i];
        }
      if (ink / all < 0.05 || (green + ink) / all < 0.36) continue;
      const D = new Set();
      for (const i of px) {
        const x = i % W,
          y = (i / W) | 0;
        for (let v = -g; v <= g; v++)
          for (let u = -g; u <= g; u++) {
            const X = x + u,
              Y = y + v;
            if (X >= 0 && Y >= 0 && X < W && Y < H && u * u + v * v <= g * g) D.add(Y * W + X);
          }
      }
      for (const i of D) {
        const o = id[i];
        if (
          o &&
          P[o] &&
          (tagm[i] ||
            (P[o].k === 2 && P[o].px.length < 420 * U * U) ||
            (P[o].k === 1 && (core[i] > 0 || (P[o].px.length < 900 * U * U && L[i] < 74))))
        )
          id[i] = 0;
      }
    }
  }
  P.forEach((p, n) => {
    if (p) p.px = p.px.filter((i) => id[i] === n);
  });
  {
    const core = distance((i) => id[i] > 0 && P[id[i]]?.k === 11);
    for (let n = 1; n < P.length; n++) {
      const p = P[n];
      if (!p || p.k !== 11) continue;
      let t = 0;
      for (const i of p.px) t = Math.max(t, core[i]);
      if (p.px.length < 1500 * U * U || t < 13 * U) {
        const q = p.px[p.px.length >> 1];
        if (isDark(q % W, (q / W) | 0) && p.px.length > 30 * U * U) {
          p.k = 1;
          p.dust = 1;
          continue;
        }
        for (const i of p.px) id[i] = 0;
        P[n] = null;
      }
    }
  }
  // 4. chalk, glare and shadow: patches mostly wrapped in another one join it
  const around = (n) => {
    const m = new Map();
    let all = 0;
    for (const i of P[n].px)
      for (const o of nb(i))
        if (o >= 0 && id[o] !== n) {
          all++;
          m.set(id[o], (m.get(id[o]) || 0) + 1);
        }
    return [m, all];
  };
  const join = (n, to) => {
    for (const i of P[n].px) {
      id[i] = to;
      P[to].px.push(i);
    }
    P[n] = null;
  };

  for (let pass = 0; pass < 3; pass++) {
    const order = P.map((p, n) => n)
      .filter((n) => P[n])
      .sort((a, b) => P[a].px.length - P[b].px.length);
    for (const n of order) {
      if (!P[n]) continue;
      const [m, all] = around(n);
      let best = 0,
        share = 0;
      for (const [o, v] of m)
        if (o && v / all > share) {
          best = o;
          share = v / all;
        }
      const size = P[n].px.length;
      const thin = size / Math.max(1, all) < 1.6 * U; // little area for its edge
      if (
        best &&
        (pale(P[n].k) || (P[n].k === 2 && P[best].k !== 11) || kin(P[n].k, P[best].k) || size < 70 * U * U) &&
        !(P[best].k === 2 && !pale(P[n].k) && size > 70 * U * U) &&
        !(P[best].k === 11 && size > 200 * U * U) &&
        P[best].px.length > size * 0.7 &&
        (share > 0.5 || ((size < 260 * U * U || thin) && share > 0.28))
      )
        join(n, best);
      else if (size < 55 * U * U || (thin && (P[n].k <= 2 || P[n].k === 11 || size < 150 * U * U))) {
        for (const i of P[n].px) id[i] = 0;
        P[n] = null;
      }
    }
  }
  // 4b. whatever lies inside the outline of a bigger dark or colored hold
  {
    const big = P.map((p, n) => n)
      .filter((n) => P[n] && P[n].k !== 1 && P[n].px.length > 300 * U * U)
      .sort((a, b) => P[b].px.length - P[a].px.length);
    for (const n of big) {
      if (!P[n]) continue;
      const h = hullOf(P[n].px.map((i) => [i % W, (i / W) | 0]));
      for (let o = 1; o < P.length; o++) {
        if (o === n || !P[o] || P[o].px.length > P[n].px.length * (P[n].k === 2 ? 1.6 : 1)) continue;
        if (P[n].k === 11 || P[o].k === 11 || P[o].k === 2) continue;
        if (
          P[o].k > 2 &&
          !(P[n].k === 2 ? P[o].px.reduce((s, i) => s + Math.hypot(A[i], B[i]), 0) / P[o].px.length < 15 : kin(P[o].k, P[n].k))
        )
          continue;
        if (P[n].k === 2 && P[o].k === 1 && P[n].px.length > 5000 * U * U && P[o].px.length > 160 * U * U) continue;
        let q = 0;
        for (const i of P[o].px) q += inHull(h, i % W, (i / W) | 0);
        if (q / P[o].px.length > (P[n].k === 2 ? 0.6 : 0.85)) {
          const [m, all] = around(o);
          if ((m.get(n) || 0) / all > (P[n].k === 2 && q / P[o].px.length > 0.75 ? 0.1 : 0.25)) join(o, n);
        }
      }
    }
  }
  // 4c. a chalked middle can cut a black hold in pieces: the pieces around it are one
  for (let n = 1; n < P.length; n++) {
    if (!P[n] || P[n].k !== 1) continue;
    const [m, all] = around(n);
    const dark = [...m].filter(([o]) => o && P[o]?.k === 2 && P[o].px.length > 40 * U * U);
    const v = dark.reduce((q, [, c]) => q + c, 0);
    if (v / all < 0.45) continue;
    const to = dark.sort((a, b) => P[b[0]].px.length - P[a[0]].px.length)[0][0];
    join(n, to);
    for (const [o] of dark) if (o !== to) join(o, to);
  }
  // 4d. chalk again: a pale piece beside a colored one, or two pieces of one color, belong together when they complete one shape
  {
    const rim = (n) => P[n].px.filter((i) => nb(i).some((o) => o >= 0 && id[o] !== n));
    const area2 = (h) => {
      let a = 0;
      for (let i = 0; i < h.length; i++) {
        const p = h[i],
          q = h[(i + 1) % h.length];
        a += p[0] * q[1] - q[0] * p[1];
      }
      return Math.abs(a) / 2 + 1;
    };
    const info = (n) => {
      const h = hullOf(rim(n).map((i) => [i % W, (i / W) | 0]));
      return { h, solid: P[n].px.length / area2(h) };
    };
    const I = P.map((p, n) => p && info(n));
    for (let round = 0; round < 4; round++) {
      let any = false;
      const order = P.map((p, n) => n)
        .filter((n) => P[n])
        .sort((a, b) => P[a].px.length - P[b].px.length);
      for (const n of order) {
        if (!P[n]) continue;
        const near = new Map();
        const r = Math.round(7 * U);
        for (const i of rim(n)) {
          const x = i % W,
            y = (i / W) | 0;
          const s = new Set();
          for (let v = -r; v <= r; v += 2)
            for (let u = -r; u <= r; u += 2) {
              if (u * u + v * v > r * r) continue;
              const X = x + u,
                Y = y + v;
              if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
              const o = id[Y * W + X];
              if (o && o !== n) s.add(o);
            }
          s.forEach((o) => near.set(o, (near.get(o) || 0) + 1));
        }
        const edge = rim(n).length;
        let best = 0,
          score = 0;
        for (const [o, touch] of near) {
          const [a, b] = [P[n], P[o]];
          if (!b) continue;
          if (a.k === 11 || b.k === 11) continue;
          const chalk = a.k === 1 || b.k === 1,
            same = a.k === b.k || [a.k, b.k].sort().join() === "4,5";
          if ((!chalk && !same) || (a.k === 1 && b.k === 1)) continue;
          if (chalk && (a.k === 2 || b.k === 2) && Math.min(touch / edge, 1) < 0.45) continue;
          const h = hullOf([...I[n].h, ...I[o].h]);
          const solid = (a.px.length + b.px.length) / area2(h);
          const big = a.px.length > b.px.length ? I[n].solid : I[o].solid;
          // a separate neighbor sticks out; chalk fills the shape in
          if (
            touch / edge > 0.22 &&
            solid > (a.px.length + b.px.length < 2600 * U * U && chalk ? 0.62 : 0.72) &&
            solid > big - (chalk ? 0.07 : 0.035) &&
            solid + touch / edge > score
          ) {
            best = o;
            score = solid + touch / edge;
          }
        }
        if (best) {
          const to = P[best].k === 1 && P[n].k !== 1 ? n : best,
            from = to === n ? best : n;
          join(from, to);
          I[to] = info(to);
          any = true;
        }
      }
      if (!any) break;
    }
  }
  // paler wall that no hold wanted was only dust
  for (let n = 1; n < P.length; n++)
    if (P[n]?.dust && P[n].k === 1) {
      for (const i of P[n].px) id[i] = 0;
      P[n] = null;
    }
  // 5. per color: close gaps left by chalk, fill holes, then split at necks
  const out = [];
  const lab = new Int32Array(N);
  P.forEach((p, n) => {
    if (!p) return;
    const [a, b, e, f] = box(p.px);
    const r = Math.round(3 * U),
      pad = Math.round(48 * U);
    const w = e - a + 1 + 2 * pad,
      h = f - b + 1 + 2 * pad;
    const X = a - pad,
      Y = b - pad;
    let m = new Uint8Array(w * h);
    for (const i of p.px) m[(((i / W) | 0) - Y) * w + (i % W) - X] = 1;
    const dt = (q, inside) => {
      const D = new Float32Array(w * h);
      const s = Math.SQRT2;
      for (let i = 0; i < w * h; i++) D[i] = (q[i] ? 1 : 0) === inside ? 1e6 : 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!D[i]) continue;
          const g = (X, Y, c) => (X < 0 || Y < 0 || X >= w || Y >= h ? (inside ? c : 1e6) : D[Y * w + X] + c);
          D[i] = Math.min(D[i], g(x - 1, y, 1), g(x, y - 1, 1), g(x - 1, y - 1, s), g(x + 1, y - 1, s));
        }
      for (let y = h - 1; y >= 0; y--)
        for (let x = w - 1; x >= 0; x--) {
          const i = y * w + x;
          if (!D[i]) continue;
          const g = (X, Y, c) => (X < 0 || Y < 0 || X >= w || Y >= h ? (inside ? c : 1e6) : D[Y * w + X] + c);
          D[i] = Math.min(D[i], g(x + 1, y, 1), g(x, y + 1, 1), g(x + 1, y + 1, s), g(x - 1, y + 1, s));
        }
      return D;
    };
    const taken = (x, y) => {
      const gx = x + X,
        gy = y + Y;
      if (gx < 0 || gy < 0 || gx >= W || gy >= H) return true;
      const o = id[gy * W + gx];
      return o && o !== n;
    };
    const D1 = dt(m, 0);
    const grown = m.map((v, i) => (D1[i] <= r ? 1 : 0));
    const D2 = dt(grown, 1);
    m = m.map((v, i) => (v || (D2[i] > r && !taken(i % w, (i / w) | 0)) ? 1 : 0));
    // holes
    const seen = new Uint8Array(w * h),
      st = [0];
    seen[0] = 1;
    while (st.length) {
      const i = st.pop(),
        x = i % w;
      for (const o of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (o >= 0 && o < w * h && !seen[o] && !m[o]) {
          seen[o] = 1;
          st.push(o);
        }
    }
    m = m.map((v, i) => (seen[i] && !v ? 0 : 1));
    // open a little, against whiskers
    {
      const k = 2 * U;
      const E = dt(m, 1);
      const core = m.map((v, i) => (E[i] > k ? 1 : 0));
      const G = dt(core, 0);
      m = m.map((v, i) => (v && G[i] <= k + 1 ? 1 : 0));
    }
    // split: flood down from the thickest spots, and keep apart what meets at a neck
    const D = dt(m, 1);
    const order = [...m.keys()].filter((i) => m[i]).sort((i, j) => D[j] - D[i]);
    const own = new Int32Array(w * h).fill(-1);
    const parts = [];
    const neck = [];
    const find = (q) => {
      while (parts[q].up !== q) q = parts[q].up;
      return q;
    };
    for (const i of order) {
      const x = i % w;
      const near = new Set();
      for (const o of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1])
        if (own[o] >= 0) near.add(find(own[o]));
      if (!near.size) {
        own[i] = parts.length;
        parts.push({ up: parts.length, peak: D[i], n: 1 });
        continue;
      }
      const l = [...near].sort((a, b) => parts[b].peak - parts[a].peak);
      own[i] = l[0];
      parts[l[0]].n++;
      for (const o of l.slice(1)) {
        const apart = !(
          D[i] > 0.74 * parts[o].peak ||
          parts[o].peak < 4.5 * U ||
          (parts[o].n < 90 * U * U && D[i] > 0.4 * parts[o].peak)
        );
        if (apart) {
          neck[o] = Math.max(neck[o] || 0, D[i]);
          neck[l[0]] = Math.max(neck[l[0]] || 0, D[i]);
        } else {
          neck[l[0]] = Math.max(neck[l[0]] || 0, neck[o] || 0);
          parts[o].up = l[0];
          parts[l[0]].n += parts[o].n;
        }
      }
    }
    if (neck.some((v) => v)) {
      let q = [];
      const mine = new Int32Array(w * h).fill(-1);
      for (const i of order) {
        const r = find(own[i]);
        if (!neck[r] || D[i] > neck[r] + 0.3) {
          mine[i] = r;
          q.push(i);
        }
      }
      for (let g = 0; g < q.length; g++) {
        const i = q[g],
          x = i % w;
        for (const o of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
          if (o >= 0 && o < w * h && m[o] && mine[o] < 0) {
            mine[o] = mine[i];
            q.push(o);
          }
      }
      for (const i of order) if (mine[i] >= 0) own[i] = mine[i];
    }
    const bag = new Map();
    for (const i of order) {
      const q = find(own[i]);
      if (!bag.has(q)) bag.set(q, []);
      bag.get(q).push(i);
    }
    for (let px of bag.values()) {
      if (px.length < 60 * U * U || (px.length < 900 * U * U && px.every((i) => ((i / w) | 0) + Y > H - 14 * U))) continue;
      // chalk can match the wood on orange and yellow, so those close wider gaps
      const R = Math.round(
        Math.max(2, Math.min(44 * U, (wood && (p.k === 4 || p.k === 5) ? 0.42 : 0.14) * Math.sqrt(px.length)))
      );
      {
        const o = new Uint8Array(w * h);
        for (const i of px) o[i] = 1;
        const a1 = dt(o, 0);
        const gr = o.map((v, i) => (a1[i] <= R ? 1 : 0));
        const a2 = dt(gr, 1);
        const c2 = o.map((v, i) => (v || (a2[i] > R + 0.01 && !taken(i % w, (i / w) | 0) && !m[i]) ? 1 : 0));
        const sn = new Uint8Array(w * h),
          q = [0];
        sn[0] = 1;
        while (q.length) {
          const i = q.pop(),
            x = i % w;
          for (const t of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
            if (t >= 0 && t < w * h && !sn[t] && !c2[t]) {
              sn[t] = 1;
              q.push(t);
            }
        }
        px = [];
        for (let i = 0; i < w * h; i++) if (!sn[i] && (c2[i] || !m[i])) px.push(i);
        if (wood && (p.k === 4 || p.k === 5) && px.length > 1500 * U * U) {
          const hu = hullOf(px.map((i) => [i % w, (i / w) | 0]));
          const more = [];
          for (let i = 0; i < w * h; i++)
            if ((c2[i] || !taken(i % w, (i / w) | 0)) && !m[i] && inHull(hu, i % w, (i / w) | 0)) more.push(i);
          const all = new Set([...px, ...more]);
          if (all.size < px.length * 1.35) px = [...all];
        }
      }
      const g = px.map((i) => (((i / w) | 0) + Y) * W + (i % w) + X);
      out.push({ k: p.k, px: g });
    }
  });
  // 5b. snap every outline to the strongest edge between sure hold and sure wall
  {
    const G = new Float32Array(N);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const g = (m, s) => Math.hypot(m[i + 1] - m[i - 1], m[i + W] - m[i - W]) * s;
        G[i] = Math.min(63, g(L, 0.8) + g(A, 1) + g(B, 1));
      }
    const own = new Int32Array(N).fill(-1);
    const r = Math.max(2, Math.round(2.4 * U));
    const label = new Int32Array(N);
    out.forEach((h, n) => {
      for (const i of h.px) label[i] = n + 1;
    });
    const inn = distance((i) => label[i] > 0),
      outd = distance((i) => label[i] === 0);
    out.forEach((h, n) => {
      const hu =
        h.px.length > 250 * U * U
          ? hullOf(h.px.filter((i) => nb(i).some((o) => o < 0 || label[o] !== n + 1)).map((i) => [i % W, (i / W) | 0]))
          : null;
      let deep = 0;
      for (const i of h.px) deep = Math.max(deep, inn[i]);
      const keep = Math.min(r, deep * 0.45);
      for (const i of h.px) if (inn[i] > keep) own[i] = n + 1;
      h.hull = hu;
    });
    const maybe = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (label[i] || outd[i] <= r) maybe[i] = 1;
    // bays in the outline whose color isn't surely the wall's are open too
    out.forEach((h) => {
      if (!h.hull) return;
      const [a, b, e, f] = box(h.px);
      for (let y = b; y <= f; y++)
        for (let x = a; x <= e; x++) {
          const i = y * W + x;
          if (!label[i] && (far[i] > 5.5 || L[i] > 86) && inHull(h.hull, x, y)) maybe[i] = 1;
        }
    });
    for (let i = 0; i < N; i++) if (own[i] < 0 && !maybe[i]) own[i] = 0;
    const bins = Array.from({ length: 64 }, () => []);
    for (let i = 0; i < N; i++) if (own[i] >= 0 && nb(i).some((o) => o >= 0 && own[o] < 0)) bins[0].push(i);
    for (let b = 0; b < 64; b++) {
      const q = bins[b];
      for (let g = 0; g < q.length; g++) {
        const i = q[g];
        for (const o of nb(i))
          if (o >= 0 && own[o] < 0) {
            own[o] = own[i];
            bins[Math.max(b, G[o] | 0)].push(o);
          }
      }
    }
    const px = out.map(() => []);
    for (let i = 0; i < N; i++) if (own[i] > 0) px[own[i] - 1].push(i);
    out.forEach((h, n) => {
      h.px = px[n];
    });
    for (let n = out.length; n--;) if (out[n].px.length < 55 * U * U) out.splice(n, 1);
  }
  // 5c. does it look like a hold? One solid piece, a smooth outline, no slits. Mend what can be mended, flag the rest.
  {
    const taken = new Int32Array(N);
    out.forEach((h, n) => {
      for (const i of h.px) taken[i] = n + 1;
    });
    const chamfer = (q, w, h, inside) => {
      const D = new Float32Array(w * h),
        r = Math.SQRT2;
      for (let i = 0; i < w * h; i++) D[i] = (q[i] ? 1 : 0) === inside ? 1e6 : 0;
      const g = (x, y, c) => (x < 0 || y < 0 || x >= w || y >= h ? 1e6 : D[y * w + x] + c);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (D[i]) D[i] = Math.min(D[i], g(x - 1, y, 1), g(x, y - 1, 1), g(x - 1, y - 1, r), g(x + 1, y - 1, r));
        }
      for (let y = h - 1; y >= 0; y--)
        for (let x = w - 1; x >= 0; x--) {
          const i = y * w + x;
          if (D[i]) D[i] = Math.min(D[i], g(x + 1, y, 1), g(x, y + 1, 1), g(x + 1, y + 1, r), g(x - 1, y + 1, r));
        }
      return D;
    };
    out
      .map((h, n) => n)
      .sort((p, q) => out[q].px.length - out[p].px.length)
      .forEach((n) => {
        const h = out[n];
        const size = Math.sqrt(h.px.length);
        const r = Math.max(2, Math.min(20 * U, size * 0.2));
        const pad = Math.ceil(r) + 4;
        const [a, b, e, f] = box(h.px);
        const w = e - a + 1 + 2 * pad,
          hh = f - b + 1 + 2 * pad;
        const X = a - pad,
          Y = b - pad;
        let m = new Uint8Array(w * hh);
        for (const i of h.px) m[(((i / W) | 0) - Y) * w + (i % W) - X] = 1;
        const before = h.px.length;
        const other = (i) => {
          const x = (i % w) + X,
            y = ((i / w) | 0) + Y;
          if (x < 0 || y < 0 || x >= W || y >= H) return true;
          const o = taken[y * W + x];
          return o && o !== n + 1;
        };
        // slits and bays narrower than the hold is thick are closed; wide curves stay
        const d1 = chamfer(m, w, hh, 0);
        const g1 = m.map((v, i) => (d1[i] <= r ? 1 : 0));
        const d2 = chamfer(g1, w, hh, 1);
        m = m.map((v, i) => (v || (d2[i] > r && !other(i)) ? 1 : 0));
        // whiskers go
        const k = Math.max(1, size * 0.07);
        const d3 = chamfer(m, w, hh, 1);
        const core = m.map((v, i) => (d3[i] > k ? 1 : 0));
        const d4 = chamfer(core, w, hh, 0);
        m = m.map((v, i) => (v && d4[i] <= k + 0.5 ? 1 : 0));
        // a rounder line: blur the shape, cut it at half
        const br = Math.max(1, Math.round(size * 0.045));
        let s = Float32Array.from(m);
        for (let t = 0; t < 2; t++) {
          for (const step of [1, w]) {
            const o = new Float32Array(w * hh);
            for (let y = 0; y < hh; y++)
              for (let x = 0; x < w; x++) {
                let q = 0;
                for (let c = -br; c <= br; c++) {
                  const u = step === 1 ? x + c : x,
                    v = step === 1 ? y : y + c;
                  if (u >= 0 && v >= 0 && u < w && v < hh) q += s[v * w + u];
                }
                o[y * w + x] = q / (2 * br + 1);
              }
            s = o;
          }
        }
        m = m.map((v, i) => (s[i] > 0.5 && !other(i) ? 1 : 0));
        // biggest piece only, small holes filled
        const seen = new Uint8Array(w * hh);
        let best = [];
        for (let i = 0; i < w * hh; i++) {
          if (!m[i] || seen[i]) continue;
          const px = [i];
          seen[i] = 1;
          for (let q = 0; q < px.length; q++) {
            const c = px[q],
              x = c % w;
            for (const o of [x ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c - w, c + w])
              if (o >= 0 && o < w * hh && m[o] && !seen[o]) {
                seen[o] = 1;
                px.push(o);
              }
          }
          if (px.length > best.length) best = px;
        }
        if (best.length < 40 * U * U) {
          h.gone = 1;
          for (const i of h.px) if (taken[i] === n + 1) taken[i] = 0;
          h.px = [];
          return;
        }
        const px = best.map((i) => (((i / w) | 0) + Y) * W + (i % w) + X);
        for (const i of h.px) if (taken[i] === n + 1) taken[i] = 0;
        h.px = px;
        for (const i of px) taken[i] = n + 1;
        // how sure are we? filled share of its own outline, and how much had to change
        const rim = best.filter((i) => !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]).map((i) => [i % w, (i / w) | 0]);
        const hu = hullOf(rim);
        let A2 = 0;
        for (let i = 0; i < hu.length; i++) {
          const p = hu[i],
            q = hu[(i + 1) % hu.length];
          A2 += p[0] * q[1] - q[0] * p[1];
        }
        h.solid = px.length / (Math.abs(A2) / 2 + hu.length / 2 + 1);
        h.changed = Math.abs(px.length - before) / before;
        h.thick = Math.max(...best.map((i) => d3[i])) / Math.sqrt(px.length);
        h.doubt = h.solid < 0.66 || h.thick < 0.17 || h.changed > 0.3;
      });
    for (let n = out.length; n--;)
      if (out[n].gone || (out[n].px.length < 420 * U * U && (out[n].thick < 0.2 || out[n].solid < 0.62))) out.splice(n, 1);
  }
  // 6. each one's color: the middle of its cleaner pixels
  out.sort((a, b) => b.px.length - a.px.length);
  out.forEach((h, n) => {
    for (const i of h.px) lab[i] = n + 1;
    h.box = box(h.px);
    h.area = h.px.length;
    const own = h.px.filter((i) => cls[i] === h.k);
    const use = (own.length > 40 ? own : h.px).slice().sort((i, j) => L[i] - L[j]);
    const mid = use.slice((use.length * 0.3) | 0, (use.length * 0.75) | 0);
    h.rgb = [0, 1, 2].map((q) => mid.reduce((s, i) => s + img.data[i * 4 + q], 0) / mid.length);
  });
  return { lab, holds: out };
};
