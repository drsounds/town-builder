import polygonClipping from "polygon-clipping";
import type { V2 } from "../doc/types";

// 2D helpers on the ground plane. Points are [x, z]; "counter-clockwise" is in
// that plane read as [x, y].

export type Ring = V2[];
/** Polygons with holes: [outer, ...holes][]. */
export type MultiPoly = Ring[][];
export type Box = { x0: number; z0: number; x1: number; z1: number };

export const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
export const add = (a: V2, b: V2, s = 1): V2 => [a[0] + b[0] * s, a[1] + b[1] * s];
export const cross = (a: V2, b: V2) => a[0] * b[1] - a[1] * b[0];
export const dot = (a: V2, b: V2) => a[0] * b[0] + a[1] * b[1];
export const dist = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerp2 = (a: V2, b: V2, t: number): V2 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const norm = (a: V2): V2 => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
/** Left-hand normal. */
export const perp = (a: V2): V2 => [-a[1], a[0]];

export const area = (r: Ring) => {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += cross(r[j], r[i]);
  return s / 2;
};

export const centroid = (r: Ring): V2 => {
  let x = 0;
  let z = 0;
  for (const p of r) {
    x += p[0];
    z += p[1];
  }
  return [x / r.length, z / r.length];
};

export const inRing = (p: V2, r: Ring) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i];
    const b = r[j];
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
};

export const inMulti = (p: V2, m: MultiPoly) =>
  m.some((poly) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h)));

/** Closest point on segment ab: how far along (0..1) and the distance. */
export const project = (p: V2, a: V2, b: V2) => {
  const d = sub(b, a);
  const l2 = dot(d, d);
  const t = l2 ? clamp(dot(sub(p, a), d) / l2, 0, 1) : 0;
  const q = lerp2(a, b, t);
  return { t, q, d: dist(p, q) };
};

export const ringDistance = (p: V2, r: Ring) => {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    best = Math.min(best, project(p, r[j], r[i]).d);
  return best;
};

/** Where segments ab and cd cross, as parameters along each. */
export const segmentCross = (a: V2, b: V2, c: V2, d: V2) => {
  const r = sub(b, a);
  const s = sub(d, c);
  const k = cross(r, s);
  if (Math.abs(k) < 1e-9) return null;
  const t = cross(sub(c, a), s) / k;
  const u = cross(sub(c, a), r) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
};

export const boxOf = (r: Ring): Box => {
  const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const [x, z] of r) {
    b.x0 = Math.min(b.x0, x);
    b.z0 = Math.min(b.z0, z);
    b.x1 = Math.max(b.x1, x);
    b.z1 = Math.max(b.z1, z);
  }
  return b;
};
export const boxesTouch = (a: Box, b: Box) =>
  a.x0 <= b.x1 && a.x1 >= b.x0 && a.z0 <= b.z1 && a.z1 >= b.z0;

// polygon-clipping can throw on nearly-degenerate input. Coordinates are
// rounded first, and a failed operation falls back instead of losing the town.
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clean = (m: MultiPoly): MultiPoly =>
  m.map((p) => p.map((r) => r.map(([x, z]): V2 => [r3(x), r3(z)])));
// polygon-clipping closes its rings; ours are open.
const open = (m: MultiPoly): MultiPoly => m.map((p) => p.map((r) => r.slice(0, -1)));

const attempt = (op: () => MultiPoly, fallback: MultiPoly): MultiPoly => {
  try {
    return open(op());
  } catch {
    return fallback;
  }
};

export const union = (polys: MultiPoly): MultiPoly => {
  if (!polys.length) return [];
  const [first, ...rest] = clean(polys);
  return attempt(() => polygonClipping.union([first], ...rest.map((p) => [p])), polys);
};
export const intersect = (a: MultiPoly, b: MultiPoly): MultiPoly =>
  a.length && b.length ? attempt(() => polygonClipping.intersection(clean(a), clean(b)), []) : [];
export const subtract = (a: MultiPoly, b: MultiPoly): MultiPoly =>
  a.length && b.length ? attempt(() => polygonClipping.difference(clean(a), clean(b)), a) : a;

const ringTouches = (r: Ring, box: Box) =>
  r.some((a, i) => boxesTouch(boxOf([a, r[(i + 1) % r.length]]), box));

const clipRing = (ring: Ring, box: Box): Ring => {
  let out = ring;
  for (const [axis, limit, sign] of [
    [0, box.x0, 1],
    [0, box.x1, -1],
    [1, box.z0, 1],
    [1, box.z1, -1],
  ] as const) {
    const inside = (p: V2) => (p[axis] - limit) * sign >= 0;
    out = out.flatMap((b, i) => {
      const a = out[(i + out.length - 1) % out.length];
      const cut =
        inside(a) === inside(b) ? [] : [lerp2(a, b, (limit - a[axis]) / (b[axis] - a[axis]))];
      return inside(b) ? [...cut, b] : cut;
    });
  }
  return out;
};

/**
 * The part of a polygon that matters inside a box. Cutting hundreds of ground
 * triangles with a whole coastline is slow, with the bit next to each it isn't.
 */
export const clipToBox = (poly: Ring[], box: Box): Ring[] | null => {
  const room = { x0: box.x0 - 1, z0: box.z0 - 1, x1: box.x1 + 1, z1: box.z1 + 1 };
  const corners: Ring = [
    [room.x0, room.z0],
    [room.x1, room.z0],
    [room.x1, room.z1],
    [room.x0, room.z1],
  ];
  if (!poly.some((r) => ringTouches(r, room)))
    return inMulti(corners[0], [poly]) ? [corners] : null;
  const [outer, ...holes] = poly.map((r) => clipRing(r, room));
  return outer.length > 2 ? [outer, ...holes.filter((h) => h.length > 2)] : null;
};

/** A polyline with a width, as polygons with rounded bends. */
export const strokePolygons = (
  points: V2[],
  width: number,
  roundEnds = true,
  sides = 10,
): MultiPoly => {
  const h = width / 2;
  const parts: MultiPoly = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const n = perp(norm(sub(points[i + 1], points[i])));
    const a = points[i];
    const b = points[i + 1];
    if (dist(a, b) > 0.01) parts.push([[add(a, n, h), add(b, n, h), add(b, n, -h), add(a, n, -h)]]);
  }
  points.forEach((p, i) => {
    if (!roundEnds && (i === 0 || i === points.length - 1)) return;
    const disc: Ring = [];
    for (let k = 0; k < sides; k++) {
      const t = ((k + 0.5) / sides) * Math.PI * 2;
      disc.push([p[0] + Math.cos(t) * h, p[1] + Math.sin(t) * h]);
    }
    parts.push([disc]);
  });
  return union(parts);
};

/** Ramer-Douglas-Peucker: drops points of a freehand stroke that hardly bend it. */
export const simplify = (pts: V2[], tolerance: number): V2[] => {
  if (pts.length < 3) return pts;
  let worst = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const { d } = project(pts[i], pts[0], pts[pts.length - 1]);
    if (d > worst) {
      worst = d;
      at = i;
    }
  }
  if (worst < tolerance) return [pts[0], pts[pts.length - 1]];
  return [
    ...simplify(pts.slice(0, at + 1), tolerance).slice(0, -1),
    ...simplify(pts.slice(at), tolerance),
  ];
};

/** Arc from a to b that leaves a along `dir`. */
export const tangentArc = (a: V2, dir: V2, b: V2, step = 6): V2[] => {
  const d = sub(b, a);
  const t = norm(dir);
  const side = cross(t, d);
  const along = dot(t, d);
  const len = Math.hypot(d[0], d[1]);
  if (Math.abs(side) < 0.02 * len || along < -0.6 * len) return [a, b];
  const radius = dot(d, d) / (2 * side);
  const c = add(a, perp(t), radius);
  const from = Math.atan2(a[1] - c[1], a[0] - c[0]);
  const sweep = 2 * Math.atan2(side, along);
  const n = clamp(Math.ceil(Math.abs(sweep * radius) / step), 2, 24);
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) {
    const k = from + (sweep * i) / n;
    out.push([c[0] + Math.cos(k) * Math.abs(radius), c[1] + Math.sin(k) * Math.abs(radius)]);
  }
  out[0] = a;
  out[n] = b;
  return out;
};
