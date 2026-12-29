/* Shape tools for fixing a scan by hand. Outlines are lists of [x, y] on a surface w x h px. */
import { distance, pieces, grown, outlineOf, maskOf } from "./shapes.js";

const areaIn = (m) => m.reduce((s, v) => s + v, 0);
/* The middle of a hold: its inside point furthest from the edge. */
export const middleOf = (line, w, h) => {
  const s = maskOf(line, w, h);
  const D = distance(s.m, s.w, s.h);
  let at = 0;
  for (let i = 1; i < D.length; i++) if (D[i] > D[at]) at = i;
  return [(at % s.w) + s.x, Math.floor(at / s.w) + s.y];
};
/* How much of the smaller of two holds lies in the other, 0 to 1, and how alike they are. */
export const overlapOf = (a, b, w, h) => {
  const [p, q] = [maskOf(a, w, h), maskOf(b, w, h)];
  let both = 0;
  for (let y = Math.max(p.y, q.y); y < Math.min(p.y + p.h, q.y + q.h); y++)
    for (let x = Math.max(p.x, q.x); x < Math.min(p.x + p.w, q.x + q.w); x++)
      both += p.m[(y - p.y) * p.w + x - p.x] & q.m[(y - q.y) * q.w + x - q.x];
  const [m, n] = [areaIn(p.m), areaIn(q.m)];
  return { inside: both / Math.max(1, Math.min(m, n)), alike: both / Math.max(1, m + n - both), areas: [m, n] };
};
const biggest = (m, w, h) => {
  const out = new Uint8Array(m.length);
  for (const i of pieces(m, w, h, true).reduce((a, b) => (b.length > a.length ? b : a), [])) out[i] = 1;
  return out;
};
const lineOf = (m, s) =>
  outlineOf(biggest(m, s.w, s.h), s.w, s.h).map(([x, y]) => [Math.round((x + s.x) * 10) / 10, Math.round((y + s.y) * 10) / 10]);
/* Cuts a hold up: every part goes to the nearest of `points`. */
export const cutUp = (line, points, w, h) => {
  const s = maskOf(line, w, h);
  return points
    .map((_, n) =>
      lineOf(
        s.m.map((v, i) => {
          if (!v) return 0;
          const off = points.map(([x, y]) => Math.hypot((i % s.w) + s.x - x, Math.floor(i / s.w) + s.y - y));
          return off.indexOf(Math.min(...off)) === n ? 1 : 0;
        }),
        s
      )
    )
    .filter((l) => l.length > 2);
};
/* Two holds as one, with whatever gap was between them filled. */
export const joined = (a, b, w, h) => {
  const [p, q] = [maskOf(a, w, h), maskOf(b, w, h)];
  const pad = 40;
  const s = { x: Math.min(p.x, q.x) - pad, y: Math.min(p.y, q.y) - pad };
  s.w = Math.max(p.x + p.w, q.x + q.w) + pad - s.x;
  s.h = Math.max(p.y + p.h, q.y + q.h) + pad - s.y;
  const m = new Uint8Array(s.w * s.h);
  for (const c of [p, q]) c.m.forEach((v, i) => v && (m[(Math.floor(i / c.w) + c.y - s.y) * s.w + (i % c.w) + c.x - s.x] = 1));
  for (let r = 2; r < pad; r += 3) {
    const wide = grown(m, s.w, s.h, r);
    if (pieces(wide, s.w, s.h, true).length > 1) continue;
    const D = distance(wide, s.w, s.h);
    return lineOf(
      m.map((v, i) => (v || D[i] > r ? 1 : 0)),
      s
    );
  }
  return null; // too far apart
};
/* A shape drawn by finger, as a clean outline. */
export const tidied = (points, w, h) => {
  const s = maskOf(points, w, h);
  return areaIn(s.m) < 40 ? null : lineOf(s.m, s);
};
