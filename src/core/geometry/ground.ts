import cdt2d from "cdt2d";
import { TERRAIN_STEP, type Fill, type Surface, type TownDoc, type V2 } from "../doc/types";
import { loopFootprint, type Loop, type Network } from "./network";
import {
  area,
  boxOf,
  dist,
  inRing,
  project,
  ringDistance,
  subtract,
  union,
  type Box,
  type MultiPoly,
  type Ring,
} from "./poly";

// The ground between, around and under the streets. Every region is
// triangulated from the heights along its border, so grass follows sloped
// streets exactly, with sculpted terrain points in between.

export type GroundTri = { a: V2; b: V2; c: V2; ya: number; yb: number; yc: number; box: Box };
export type Region = {
  /** null for the open land around the town. */
  loop: Loop | null;
  poly: MultiPoly;
  tris: GroundTri[];
  surface: Surface | "land";
  lift: number;
};

export const makeTri = (a: V2, b: V2, c: V2, ya: number, yb: number, yc: number): GroundTri => ({
  a,
  b,
  c,
  ya,
  yb,
  yc,
  box: boxOf([a, b, c]),
});

/** Height of a triangle's plane at p. */
export const triHeight = (t: GroundTri, p: V2) => {
  const d = (t.b[1] - t.c[1]) * (t.a[0] - t.c[0]) + (t.c[0] - t.b[0]) * (t.a[1] - t.c[1]);
  if (Math.abs(d) < 1e-9) return t.ya;
  const u = ((t.b[1] - t.c[1]) * (p[0] - t.c[0]) + (t.c[0] - t.b[0]) * (p[1] - t.c[1])) / d;
  const v = ((t.c[1] - t.a[1]) * (p[0] - t.c[0]) + (t.a[0] - t.c[0]) * (p[1] - t.c[1])) / d;
  return u * t.ya + v * t.yb + (1 - u - v) * t.yc;
};

const key = (p: V2) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
export const terrainKey = (i: number, j: number) => `${i},${j}`;

export const triangulate = (
  poly: Ring[],
  heightOf: (p: V2) => number,
  extra: { p: V2; y: number }[] = [],
): GroundTri[] => {
  const pts: V2[] = [];
  const ys: number[] = [];
  const index = new Map<string, number>();
  const edges: [number, number][] = [];
  const put = (p: V2, y: number) => {
    const k = key(p);
    let i = index.get(k);
    if (i === undefined) {
      i = pts.push(p) - 1;
      ys.push(y);
      index.set(k, i);
    }
    return i;
  };
  for (const ring of poly) {
    const ids = ring.map((p) => put(p, heightOf(p)));
    ids.forEach((id, i) => {
      const next = ids[(i + 1) % ids.length];
      if (id !== next) edges.push([id, next]);
    });
  }
  for (const e of extra) put(e.p, e.y);
  try {
    return cdt2d(pts, edges, { exterior: false }).map(([a, b, c]) =>
      makeTri(pts[a], pts[b], pts[c], ys[a], ys[b], ys[c]),
    );
  } catch {
    return [];
  }
};

export const landBox = (doc: TownDoc): Box => {
  const b = { x0: -900, z0: -900, x1: 900, z1: 900 };
  const grow = (x: number, z: number) => {
    b.x0 = Math.min(b.x0, x - 700);
    b.z0 = Math.min(b.z0, z - 700);
    b.x1 = Math.max(b.x1, x + 700);
    b.z1 = Math.max(b.z1, z + 700);
  };
  for (const n of Object.values(doc.nodes)) grow(n.x, n.z);
  for (const w of doc.waters) for (const [x, z] of w.points) grow(x, z);
  for (const poly of doc.land ?? []) for (const [x, z] of poly[0]) grow(x, z);
  for (const k of Object.keys(doc.terrain)) {
    const [i, j] = k.split(",").map(Number);
    grow(i * TERRAIN_STEP, j * TERRAIN_STEP);
  }
  return b;
};

const polyArea = (m: MultiPoly) =>
  m.reduce((s, rings) => s + rings.reduce((t, r, i) => t + (i ? -1 : 1) * Math.abs(area(r)), 0), 0);

/**
 * The region inside (or, for an outer border, covered by) a loop. Where
 * streets run so close together that their corners overlap, the traced
 * border crosses itself and the streets' own footprints decide instead.
 */
const loopArea = (net: Network, loop: Loop): MultiPoly => {
  const ring: MultiPoly = [[loop.ring]];
  const tidy = union(ring);
  const signed = area(loop.ring) * (loop.enclosure ? 1 : -1);
  if (
    signed > 1 &&
    tidy.length === 1 &&
    tidy[0].length === 1 &&
    Math.abs(polyArea(tidy) - signed) < 0.5
  )
    return tidy;
  return loop.enclosure
    ? subtract(union([[loop.centres]]), loopFootprint(net, loop)).filter(
        (p) => Math.abs(area(p[0])) > 0.05,
      )
    : union([...tidy, ...loopFootprint(net, loop)]);
};

export const buildRegions = (doc: TownDoc, net: Network): Region[] => {
  const { loops } = net;
  const enclosures = loops
    .filter((l) => l.enclosure)
    .sort((a, b) => area(a.centres) - area(b.centres));
  const outsides = loops.filter((l) => !l.enclosure);
  const box = landBox(doc);
  const land: Ring = [
    [box.x0, box.z0],
    [box.x1, box.z0],
    [box.x1, box.z1],
    [box.x0, box.z1],
  ];
  const holes = new Map<Loop | null, Loop[]>();
  for (const o of outsides) {
    // The enclosure this separate group of streets stands in, if any.
    const home =
      enclosures.find(
        (e) => ![...o.edges].some((id) => e.edges.has(id)) && inRing(o.centres[0], e.centres),
      ) ?? null;
    holes.set(home, [...(holes.get(home) ?? []), o]);
  }
  const sculpted = Object.entries(doc.terrain).map(([k, y]) => {
    const [i, j] = k.split(",").map(Number);
    return { p: [i * TERRAIN_STEP, j * TERRAIN_STEP] as V2, y };
  });

  const make = (loop: Loop | null, fill: Fill | undefined): Region => {
    const inner = holes.get(loop) ?? [];
    const borders = loop ? [loop, ...inner] : inner;
    const poly = subtract(
      loop ? loopArea(net, loop) : [[land]],
      inner.flatMap((h) => loopArea(net, h)),
    );
    const known = new Map<string, number>();
    const all = borders.flatMap((b) => b.points);
    for (const q of all) known.set(key(q.p), q.y);
    const heightOf = (p: V2) => {
      const exact = known.get(key(p));
      if (exact !== undefined) return exact;
      if (!loop && !all.length) return 0;
      let y = 0;
      let best = loop ? Infinity : 40;
      for (const q of all) {
        const d = dist(q.p, p);
        if (d < best) {
          best = d;
          y = q.y;
        }
      }
      return y;
    };
    const border = poly.map((rings) =>
      rings.map((r) =>
        withPoints(
          r,
          all.map((q) => q.p),
        ),
      ),
    );
    const extra = sculpted.filter(({ p }) => nearInside(p, poly, 2.5));
    if (!loop) {
      // Flat land meets raised streets in an embankment, not in a slope that
      // runs all the way to the horizon.
      const taken = new Set(extra.map((e) => key(e.p)));
      const raised = all.filter((q) => Math.abs(q.y) > 0.3);
      for (const q of subdivide(borders, raised.length > 0)) {
        const i0 = Math.round(q.p[0] / TERRAIN_STEP);
        const j0 = Math.round(q.p[1] / TERRAIN_STEP);
        const r = Math.min(5, 1 + Math.ceil((Math.abs(q.y) * 1.3) / TERRAIN_STEP));
        for (let i = i0 - r; i <= i0 + r; i++)
          for (let j = j0 - r; j <= j0 + r; j++) {
            const p: V2 = [i * TERRAIN_STEP, j * TERRAIN_STEP];
            const k = key(p);
            if (taken.has(k) || doc.terrain[terrainKey(i, j)] !== undefined) continue;
            taken.add(k);
            const d = Math.min(...borders.map((b) => ringDistance(p, b.ring)));
            if (d > 3 && nearInside(p, poly, 0) && d >= Math.abs(q.y) * 0.9)
              extra.push({ p, y: 0 });
          }
      }
      for (const c of land) if (!known.has(key(c))) known.set(key(c), 0);
    }
    return {
      loop,
      poly,
      tris: border.flatMap((rings) =>
        triangulate(
          rings,
          heightOf,
          extra.filter((e) => inPoly(e.p, rings)),
        ),
      ),
      surface: loop ? (fill?.surface ?? "grass") : "land",
      lift: loop ? (fill?.lift ?? 0) : 0,
    };
  };

  return [
    make(null, undefined),
    ...enclosures.map((loop, i) =>
      make(
        loop,
        // Enclosures are sorted small to large: a fill belongs to the first that holds it.
        doc.fills.find((f) => enclosures.findIndex((e) => inRing([f.x, f.z], e.centres)) === i),
      ),
    ),
  ];
};

/**
 * Puts back the points a polygon operation dropped because they lie on a
 * straight line: the height can still bend there, where a slope meets a flat
 * corner.
 */
const withPoints = (ring: Ring, points: V2[]): Ring => {
  const have = new Set(ring.map(key));
  const missing = points.filter((p) => !have.has(key(p)));
  if (!missing.length) return ring;
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const on: { p: V2; t: number }[] = [];
    for (const p of missing) {
      if (p[0] < Math.min(a[0], b[0]) - 0.01 || p[0] > Math.max(a[0], b[0]) + 0.01) continue;
      if (p[1] < Math.min(a[1], b[1]) - 0.01 || p[1] > Math.max(a[1], b[1]) + 0.01) continue;
      if (project(p, a, b).d < 0.002) on.push({ p, t: dist(a, p) });
    }
    return [a, ...on.sort((s, t) => s.t - t.t).map((o) => o.p)];
  });
};

const inPoly = (p: V2, rings: Ring[]) =>
  inRing(p, rings[0]) && !rings.slice(1).some((h) => inRing(p, h));
const nearInside = (p: V2, poly: MultiPoly, margin: number) =>
  poly.some(
    (rings) => inPoly(p, rings) && (!margin || rings.every((r) => ringDistance(p, r) > margin)),
  );

/** Points every ~8 m along raised borders. */
const subdivide = (loops: Loop[], any: boolean) => {
  if (!any) return [];
  const out: { p: V2; y: number }[] = [];
  for (const l of loops)
    l.points.forEach((q, i) => {
      const n = l.points[(i + 1) % l.points.length];
      if (Math.abs(q.y) < 0.3 && Math.abs(n.y) < 0.3) return;
      const steps = Math.max(1, Math.ceil(dist(q.p, n.p) / TERRAIN_STEP));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        out.push({
          p: [q.p[0] + (n.p[0] - q.p[0]) * t, q.p[1] + (n.p[1] - q.p[1]) * t],
          y: q.y + (n.y - q.y) * t,
        });
      }
    });
  return out;
};

/** Finds the ground height under a point, fast enough to call thousands of times. */
export class HeightField {
  private readonly cells = new Map<string, GroundTri[]>();
  private readonly large: GroundTri[] = [];
  private static readonly SIZE = 16;

  add(t: GroundTri) {
    const s = HeightField.SIZE;
    const i0 = Math.floor(t.box.x0 / s);
    const i1 = Math.floor(t.box.x1 / s);
    const j0 = Math.floor(t.box.z0 / s);
    const j1 = Math.floor(t.box.z1 / s);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) {
      this.large.push(t);
      return;
    }
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = `${i},${j}`;
        const list = this.cells.get(k);
        if (list) list.push(t);
        else this.cells.set(k, [t]);
      }
  }

  /** Highest surface at (x, z), or null off the map. */
  at(x: number, z: number): number | null {
    const s = HeightField.SIZE;
    const p: V2 = [x, z];
    let best: number | null = null;
    for (const list of [
      this.cells.get(`${Math.floor(x / s)},${Math.floor(z / s)}`) ?? [],
      this.large,
    ])
      for (const t of list) {
        const b = t.box;
        if (x < b.x0 - 0.001 || x > b.x1 + 0.001 || z < b.z0 - 0.001 || z > b.z1 + 0.001) continue;
        if (!inTri(p, t)) continue;
        const y = triHeight(t, p);
        if (best === null || y > best) best = y;
      }
    return best;
  }
}

const inTri = (p: V2, t: GroundTri) => {
  const s = (a: V2, b: V2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const e = 1e-4;
  const u = s(t.a, t.b);
  const v = s(t.b, t.c);
  const w = s(t.c, t.a);
  return (u >= -e && v >= -e && w >= -e) || (u <= e && v <= e && w <= e);
};
