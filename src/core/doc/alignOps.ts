import { yawOf } from "../engine/Snapper";
import type { SidewalkLine } from "../geometry/sidewalks";
import { STREET_GAP } from "../geometry/sidewalks";
import { area, centroid, dist, dot, intersect, norm, perp, sub, type Ring } from "../geometry/poly";
import { footprintWorld } from "./objectOps";
import type { Building, TownDoc, TownObject, V2 } from "./types";

// Every building stands the same way at a street: its front wall along the
// back of the sidewalk, whatever its size, style or shape.

type Standing = Omit<Building, "id"> & { id?: string };
type Spot = { x: number; z: number; ry: number };
type Options = {
  /** How far the building may move towards or away from the sidewalk. */
  reach: number;
  /** Side walls within 1.5 m of one of these meet it. */
  others?: readonly TownObject[];
  /** The most it may turn. By default the wall nearest to the street always fits. */
  turn?: number;
};

const ringOf = (b: Standing) => footprintWorld(b as Building);
/** From the lowest to the highest point of a ring along a direction. */
const span = (r: Ring, from: V2, dir: V2): [number, number] => {
  const k = r.map((p) => dot(sub(p, from), dir));
  return [Math.min(...k), Math.max(...k)];
};
const overlap = (r: Ring, q: Ring) =>
  intersect([[r]], [[q]]).reduce((s, p) => s + Math.abs(area(p[0])), 0);

/** How far to turn so that the wall that faces the street most runs along it. */
const turnTo = (r: Ring, line: SidewalkLine): number => {
  const sign = area(r) > 0 ? 1 : -1;
  const wanted = yawOf([-line.into[0], -line.into[1]]);
  let best = Infinity;
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length];
    if (dist(p, q) < 1.5) return;
    const n = perp(norm(sub(p, q)));
    const k = wanted - yawOf([n[0] * sign, n[1] * sign]);
    const turn = Math.atan2(Math.sin(k), Math.cos(k));
    if (Math.abs(turn) < Math.abs(best) - 1e-6) best = turn;
  });
  return Number.isFinite(best) ? best : 0;
};

/** Where a building stands once it is in line with the nearest sidewalk, or null if none is near. */
export const alignBuilding = (
  b: Standing,
  lines: SidewalkLine[],
  { reach, others = [], turn: most = Math.PI }: Options,
): Spot | null => {
  // A bridge goes where it was drawn, from tower to tower.
  if (b.form === "skybridge") return null;
  const size = Math.max(...ringOf(b).map((p) => dist(p, [b.x, b.z])));
  let best: { spot: Spot; line: SidewalkLine } | null = null;
  let least = Infinity;
  for (const line of lines) {
    const deep = dot(sub([b.x, b.z], line.a), line.into);
    const far = dot(sub([b.x, b.z], line.a), line.dir);
    if (deep <= 0 || deep > size + reach || far < -size || far > line.length + size) continue;
    const turn = turnTo(ringOf(b), line);
    if (Math.abs(turn) > most) continue;
    const ry = b.ry + turn;
    const r = ringOf({ ...b, ry });
    const [s0, s1] = span(r, line.a, line.dir);
    if (Math.min(s1, line.length) - Math.max(s0, 0) < (s1 - s0) * 0.3) continue;
    const [front] = span(r, line.a, line.into);
    // Where the street bends towards the building, it stands behind the bend.
    // At a corner it will slide clear of the other street instead.
    const from = line.closed[0] ? Math.max(s0, 0) : s0;
    const to = line.closed[1] ? Math.min(s1, line.length) : s1;
    let bulge = 0;
    for (const p of line.ring) {
      const [s, v] = [dot(sub(p, line.a), line.dir), dot(sub(p, line.a), line.into)];
      if (s > from + 0.1 && s < to - 0.1 && v > bulge && v < 4) bulge = v;
    }
    const move = STREET_GAP + bulge - front;
    const score = Math.abs(move) + Math.abs(turn);
    if (Math.abs(move) > reach || score >= least) continue;
    least = score;
    const x = b.x + line.into[0] * move;
    const z = b.z + line.into[1] * move;
    best = { spot: { x, z, ry }, line };
  }
  if (!best) return null;
  const { spot, line } = best;
  const r = ringOf({ ...b, ...spot });
  const [s0, s1] = span(r, line.a, line.dir);
  const [, back] = span(r, line.a, line.into);
  let slide = 0;
  let near = 1.5;
  const offer = (k: number) => {
    if (Math.abs(k) >= near) return;
    near = Math.abs(k);
    slide = k;
  };
  for (const o of others) {
    if (o.type !== "building" || o.id === b.id || dist([o.x, o.z], [spot.x, spot.z]) > 200)
      continue;
    const q = footprintWorld(o);
    const [v0, v1] = span(q, line.a, line.into);
    if (v0 > back - 0.5 || v1 < 0.5) continue;
    const [q0, q1] = span(q, line.a, line.dir);
    offer(q1 + 0.02 - s0);
    offer(q0 - 0.02 - s1);
  }
  // At a street corner the side wall lines up with the other sidewalk.
  const low = STREET_GAP - s0;
  const high = line.length - STREET_GAP - s1;
  const [start, end] = line.closed;
  if (start && Math.abs(low) < 1.5) offer(low);
  if (end && Math.abs(high) < 1.5) offer(high);
  if (low <= high) {
    if (start) slide = Math.max(slide, low);
    if (end) slide = Math.min(slide, high);
  }
  return {
    x: spot.x + line.dir[0] * slide,
    z: spot.z + line.dir[1] * slide,
    ry: spot.ry,
  };
};

/** The place for a new w × d building where a street is tapped, on its sidewalk or just behind it. */
export const besideStreet = (p: V2, lines: SidewalkLine[], w: number, d: number): Spot | null => {
  let best: Spot | null = null;
  let least = d + 2;
  for (const { a, dir, into, length } of lines) {
    const [s, v] = [dot(sub(p, a), dir), dot(sub(p, a), into)];
    if (length < w / 2 || s < 0 || s > length || v < -11 || Math.abs(v) >= least) continue;
    least = Math.abs(v);
    const k = d / 2 + STREET_GAP;
    best = {
      x: a[0] + dir[0] * s + into[0] * k,
      z: a[1] + dir[1] * s + into[1] * k,
      ry: yawOf(dir),
    };
  }
  return best;
};

/** A free place next to a building at the same sidewalk, for a copy of it. */
export const nextTo = (
  b: Building,
  lines: SidewalkLine[],
  objects: readonly TownObject[],
): Spot | null => {
  const here = alignBuilding(b, lines, { reach: 3 });
  if (!here) return null;
  const others = objects.filter((o): o is Building => o.type === "building");
  const ring = footprintWorld(b);
  const along: V2 = [Math.cos(here.ry), -Math.sin(here.ry)];
  for (const dir of [along, perp(along)]) {
    const [s0, s1] = span(ring, [0, 0], dir);
    for (const k of [s1 - s0 + 0.02, s0 - s1 - 0.02]) {
      const moved = { ...b, ...here, x: b.x + dir[0] * k, z: b.z + dir[1] * k };
      const spot = alignBuilding(moved, lines, { reach: 1, turn: 0.1 });
      if (!spot || dist([spot.x, spot.z], [moved.x, moved.z]) > 1) continue;
      const r = footprintWorld({ ...b, ...spot });
      if (others.every((o) => overlap(r, footprintWorld(o)) < 0.5)) return spot;
    }
  }
  return null;
};

/**
 * Lines up the buildings that already stand at a street, such as those of
 * towns from before they did so by themselves. Leaves out those that would end
 * up in another building. Returns how many moved.
 */
export const alignBuildings = (doc: TownDoc, lines: SidewalkLine[]): number => {
  const all = doc.objects.filter((o): o is Building => o.type === "building");
  const rings = new Map(all.map((b) => [b.id, footprintWorld(b)]));
  const moved = new Set<string>();
  // A second round, because the first may have made room.
  for (let round = 0; round < 2; round++)
    for (const b of all) {
      const spot = alignBuilding(b, lines, { reach: 8, turn: 0.35 });
      if (!spot || (dist([spot.x, spot.z], [b.x, b.z]) < 0.01 && Math.abs(spot.ry - b.ry) < 1e-3))
        continue;
      const old = rings.get(b.id)!;
      const next = footprintWorld({ ...b, ...spot });
      const c = centroid(next);
      const clash = all.some((o) => {
        const q = rings.get(o.id)!;
        if (o === b || dist(c, q[0]) > 200) return false;
        return overlap(next, q) > overlap(old, q) + 0.5;
      });
      if (clash) continue;
      Object.assign(b, spot);
      rings.set(b.id, next);
      moved.add(b.id);
    }
  return moved.size;
};
