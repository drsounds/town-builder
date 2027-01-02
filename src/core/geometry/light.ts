import type { Building, V2 } from "../doc/types";
import { floorsOf, levelsOf } from "./buildings";
import { FURNITURE } from "./furniture";
import { fromPart, innerRing, isOuter, OPENINGS, OUTER, poolLevels, wallLines } from "./interior";
import { rgb } from "./objects";
import { boxOf, centroid, dist, dot, inRing, norm, project, sub } from "./poly";

// How light spreads on one floor of a building, seen from above: in through
// the doors and windows, out from the lamps, stopped by the walls, and back
// from everything it falls on. Pure math in the building's own space.

/** A floor's light on a grid. Each cell has the lamps' red, green and blue, and then the daylight. */
export type FloorLight = {
  /** Middle of the first cell. */
  x0: number;
  z0: number;
  cell: number;
  w: number;
  h: number;
  /** From 0 to `BRIGHTEST`, as the square root in a byte, which keeps dark corners smooth. */
  data: Uint8Array;
};
export const BRIGHTEST = 2;
const encode = (v: number) => Math.round(Math.sqrt(Math.min(v, BRIGHTEST) / BRIGHTEST) * 255);
const decode = (v: number) => (v / 255) ** 2 * BRIGHTEST;

const CELL = 0.25;
/** Floors larger than this many cells across get larger cells. */
const MOST = 96;
/** Cells around the floor, so that no other floor shines in at its edge. */
const PAD = 2;
/** How much comes back from the floor, the walls and the ceiling, and how far it gets. */
const BOUNCE = 0.85;
const KEEP = 0.994;

type Source = { p: V2; rgba: number[]; /** Shines this way only. */ dir?: V2; soft: number };
type Seg = [ax: number, az: number, bx: number, bz: number];

/** Inner and outer walls, without their doors. */
const blockers = (b: Building, level: number): Seg[] => {
  const openings = (b.interior?.openings ?? []).filter((o) => o.level === level);
  return wallLines(b, level).flatMap((wall): Seg[] => {
    const d = norm(sub(wall.b, wall.a));
    const l = dist(wall.a, wall.b);
    let runs: V2[] = [[0, l]];
    // Light from outside starts at the windows, so the outer walls are whole.
    if (!wall.outer)
      for (const o of openings) {
        const near = project([o.x, o.z], wall.a, wall.b);
        const along: V2 = [Math.sin(o.ry), Math.cos(o.ry)];
        if (near.d > wall.half + 0.15 || Math.abs(dot(along, d)) < 0.9) continue;
        const t = dot(sub([o.x, o.z], wall.a), d);
        runs = runs.flatMap(([from, to]): V2[] => [
          [from, Math.min(to, t - o.width / 2)],
          [Math.max(from, t + o.width / 2), to],
        ]);
        runs = runs.filter(([from, to]) => to - from > 0.01);
      }
    return runs.map(([from, to]) => [
      wall.a[0] + d[0] * from,
      wall.a[1] + d[1] * from,
      wall.a[0] + d[0] * to,
      wall.a[1] + d[1] * to,
    ]);
  });
};

const crosses = (segs: Seg[], px: number, pz: number, qx: number, qz: number) => {
  const [rx, rz] = [qx - px, qz - pz];
  for (const [ax, az, bx, bz] of segs) {
    const [sx, sz] = [bx - ax, bz - az];
    const k = rx * sz - rz * sx;
    if (k === 0) continue;
    const t = ((ax - px) * sz - (az - pz) * sx) / k;
    if (t <= 0 || t >= 1) continue;
    const u = ((ax - px) * rz - (az - pz) * rx) / k;
    if (u >= 0 && u <= 1) return true;
  }
  return false;
};

const sources = (b: Building, level: number): Source[] => {
  const s = floorsOf(b)[level];
  const inside = b.interior;
  if (!s || !inside) return [];
  const out: Source[] = [];
  for (const o of inside.openings) {
    if (o.level !== level || !isOuter(s, o)) continue;
    const { sill, height } = OPENINGS[o.kind];
    const n = Math.max(2, Math.round(o.width / 0.45));
    // Most of a doorway is a door.
    const area = o.width * height * (o.kind === "door" || o.kind === "double" ? 0.5 : 1);
    const into = sub([o.x, o.z], fromPart(o, [1, 0]));
    for (let i = 0; i < n; i++)
      out.push({
        p: fromPart(o, [-OUTER / 2 - 0.1, ((i + 0.5) / n - 0.5) * o.width]),
        rgba: [0, 0, 0, (0.55 + area * 0.22 - sill * 0.1) / n],
        dir: into,
        soft: 0.3,
      });
  }
  const lamp = (p: V2, color: string, power: number, dir?: V2) =>
    out.push({ p, rgba: [...rgb(color).map((c) => c * power), 0], dir, soft: 0.34 });
  for (const o of inside.items) {
    const def = FURNITURE[o.kind];
    if (o.level === level && def?.light !== undefined)
      lamp([o.x, o.z], o.color && !def.wall ? o.color : "#fff0c8", def.hangs ? 1 : 0.6);
  }
  for (const o of inside.posters)
    if (o.level === level && o.design === "neon") {
      const p = fromPart(o, [0.6, 0]);
      lamp(p, o.color, Math.min(0.7, 0.25 + o.w * o.h * 0.2), sub(p, [o.x, o.z]));
    }
  // Every elevator has a lamp in its cabin.
  for (const l of inside.lifts)
    if (level >= l.from && level <= l.to) lamp([l.x, l.z], "#fff6d8", 0.8);
  // Lamps under water.
  for (const p of inside.pools) if (p.level === level) lamp(centroid(p.points), "#bfeaff", 0.55);
  const room = innerRing(s);
  return out.filter((k) => inRing(k.p, room)).map((k) => ({ ...k, dir: k.dir && norm(k.dir) }));
};

const bake = (b: Building, level: number): FloorLight => {
  const s = floorsOf(b)[level]!;
  const box = boxOf(s.ring);
  const cell = Math.max(CELL, (box.x1 - box.x0) / MOST, (box.z1 - box.z0) / MOST);
  const w = Math.ceil((box.x1 - box.x0) / cell) + 2 * PAD;
  const h = Math.ceil((box.z1 - box.z0) / cell) + 2 * PAD;
  const [x0, z0] = [box.x0 + (0.5 - PAD) * cell, box.z0 + (0.5 - PAD) * cell];
  const segs = blockers(b, level);
  const from = sources(b, level);
  const room = innerRing(s);
  const n = w * h;
  const open = new Uint8Array(n);
  const direct = new Float32Array(n * 4);
  for (let j = 0, i = 0; j < h; j++)
    for (let k = 0; k < w; k++, i++) {
      const [x, z] = [x0 + k * cell, z0 + j * cell];
      if (!inRing([x, z], room)) continue;
      open[i] = 1;
      for (const { p, rgba, dir, soft } of from) {
        const [dx, dz] = [x - p[0], z - p[1]];
        const d2 = dx * dx + dz * dz;
        if (d2 > 400) continue;
        // Right at a window or a sign, its light comes from everywhere.
        const turn = dir ? (dx * dir[0] + dz * dir[1] + 0.8) / (Math.sqrt(d2) + 0.8) : 1;
        const v = turn / (1 + d2 * soft);
        if (v < 0.002 || crosses(segs, p[0], p[1], x, z)) continue;
        for (let c = 0; c < 4; c++) direct[i * 4 + c] += rgba[c] * v;
      }
    }
  // What comes back spreads from cell to cell, also around corners and through doors.
  const ways: number[][] = [];
  for (let j = 0, i = 0; j < h; j++)
    for (let k = 0; k < w; k++, i++) {
      const way: number[] = [];
      if (open[i]) {
        const [x, z] = [x0 + k * cell, z0 + j * cell];
        for (const [a, c] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          if (open[i + a + c * w] && !crosses(segs, x, z, x + a * cell, z + c * cell))
            way.push((i + a + c * w) * 4);
      }
      ways.push(way);
    }
  const back = direct.slice();
  const relax = (i: number) => {
    const way = ways[i];
    if (!way.length) return;
    for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (const o of way) sum += back[o + c];
      const to = (sum / way.length) * KEEP + direct[i * 4 + c] * (1 - KEEP);
      back[i * 4 + c] += (to - back[i * 4 + c]) * 1.7;
    }
  };
  for (let round = 0; round < 24; round++) {
    for (let i = 0; i < n; i++) relax(i);
    for (let i = n - 1; i >= 0; i--) relax(i);
  }
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n * 4; i++) data[i] = encode(direct[i] + Math.max(0, back[i]) * BOUNCE);
  // Inside the outer walls the light goes on, for what stands close to them.
  for (let round = 0; round < 4; round++) {
    const was = open.slice();
    for (let j = 1; j < h - 1; j++)
      for (let k = 1; k < w - 1; k++) {
        const i = j * w + k;
        if (was[i]) continue;
        const near = [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1];
        const lit = near.filter((o) => was[o]);
        if (!lit.length) continue;
        open[i] = 1;
        for (let c = 0; c < 4; c++)
          data[i * 4 + c] = lit.reduce((sum, o) => sum + data[o * 4 + c], 0) / lit.length;
      }
  }
  return { x0, z0, cell, w, h, data };
};

const cache = new Map<string, FloorLight>();
/** The light on one floor. Floors that are alike share theirs. */
export const floorLight = (b: Building, level: number): FloorLight | null => {
  const s = floorsOf(b)[level];
  const i = b.interior;
  if (!s || !i) return null;
  const here = (o: { level: number }) => o.level === level;
  const key = JSON.stringify([
    s.ring,
    i.rooms.filter(here).map((r) => r.points),
    i.walls.filter(here).map((r) => r.points),
    i.openings.filter(here).map((o) => [o.kind, o.x, o.z, o.ry, o.width]),
    i.lifts.filter((l) => level >= l.from && level <= l.to).map((l) => [l.x, l.z, l.ry]),
    i.items
      .filter((o) => here(o) && FURNITURE[o.kind]?.light !== undefined)
      .map((o) => [o.kind, o.x, o.z, o.color]),
    i.pools.filter(here).map((p) => p.points),
    i.posters
      .filter((p) => here(p) && p.design === "neon")
      .map((p) => [p.x, p.z, p.ry, p.w, p.h, p.color]),
  ]);
  let f = cache.get(key);
  if (!f) {
    f = bake(b, level);
    if (cache.size > 400) cache.clear();
    cache.set(key, f);
  }
  return f;
};

/** Light at a point of a floor: red, green and blue of the lamps, and daylight. */
export const lightAt = (f: FloorLight, [x, z]: V2): number[] => {
  const k = Math.round((x - f.x0) / f.cell);
  const j = Math.round((z - f.z0) / f.cell);
  if (k < 0 || j < 0 || k >= f.w || j >= f.h) return [0, 0, 0, 0];
  return [...f.data.subarray((j * f.w + k) * 4, (j * f.w + k) * 4 + 4)].map(decode);
};

/** The level at a height in the building. */
export const storeyAt = (b: Building, y: number): number | null =>
  levelsOf(b).find((level) => {
    const s = floorsOf(b)[level]!;
    return y > s.y - 0.02 && y <= s.y + s.h - 0.02;
  }) ?? null;
/** The level whose pool a point is in, as a basin hangs down from its floor. */
const poolAt = (b: Building, [x, z]: V2, y: number): number | null => {
  for (const p of b.interior?.pools ?? []) {
    if (!floorsOf(b)[p.level]) continue;
    const { top, bed } = poolLevels(b, p);
    if (y > bed - 0.05 && y < top + 0.1 && inRing([x, z], p.points)) return p.level;
  }
  return null;
};

/** How far from a surface its light is measured, clear of the wall itself. */
const OFF = 0.17;
const END = 0.15;

/**
 * For every corner of a mesh in the building's space, where its light is: the
 * cell of its floor's light, and its level, or NaN outdoors.
 */
export const lightPlaces = (b: Building, positions: number[]): Float32Array => {
  const out = new Float32Array(positions.length);
  for (let i = 2; i < out.length; i += 3) out[i] = NaN;
  if (!b.interior) return out;
  const storeys = floorsOf(b);
  const floors: Record<number, { f: FloorLight; walls: Seg[] }> = {};
  const p = positions;
  for (let i = 0; i < p.length; i += 9) {
    const u = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]];
    const v = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    const nx = u[1] * v[2] - u[2] * v[1];
    const ny = u[2] * v[0] - u[0] * v[2];
    const nz = u[0] * v[1] - u[1] * v[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    const [ox, oz] = [(nx / l) * OFF, (nz / l) * OFF];
    const mid: V2 = [
      (p[i] + p[i + 3] + p[i + 6]) / 3 + ox,
      (p[i + 2] + p[i + 5] + p[i + 8]) / 3 + oz,
    ];
    const high = (p[i + 1] + p[i + 4] + p[i + 7]) / 3 + (ny / l) * 0.02;
    const level = poolAt(b, mid, high) ?? storeyAt(b, high);
    if (level === null || !inRing(mid, storeys[level]!.ring)) continue;
    floors[level] ??= { f: floorLight(b, level)!, walls: blockers(b, level) };
    const { f, walls } = floors[level];
    // At the end of a wall, its light is measured clear of the wall that it meets.
    const wall = Math.abs(ny / l) < 0.3;
    const [cx, cz] = [0, 2].map((c) => {
      const all = [p[i + c], p[i + 3 + c], p[i + 6 + c]];
      return (Math.min(...all) + Math.max(...all)) / 2;
    });
    for (let k = i; k < i + 9; k += 3) {
      const [dx, dz] = [cx - p[k], cz - p[k + 2]];
      const far = Math.hypot(dx, dz);
      const [sx, sz] = [p[k] + ox, p[k + 2] + oz];
      const t = far > END ? END / far : 0;
      const meets = wall && t && crosses(walls, sx + dx * t, sz + dz * t, sx - dx * t, sz - dz * t);
      const shift = meets ? t : 0;
      const [x, z] = [p[k] + dx * shift + ox, p[k + 2] + dz * shift + oz];
      out[k] = Math.min(f.w - 1, Math.max(0, (x - f.x0) / f.cell)) + 0.5;
      out[k + 1] = Math.min(f.h - 1, Math.max(0, (z - f.z0) / f.cell)) + 0.5;
      out[k + 2] = level;
    }
  }
  return out;
};
