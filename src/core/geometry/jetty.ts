import type { Jetty, V2 } from "../doc/types";
import { makeTri, type GroundTri } from "./ground";
import { at, MeshBuilder } from "./MeshBuilder";
import { add, clamp, cross, dist, dot, lerp2, norm, perp, sub } from "./poly";

// Bathing jetties: a plank deck on posts at a fixed height over the water,
// sloping up or down to meet the shore, with ladders and stairs into the water.

/** A ladder you can climb out of the water on. */
export type Ladder = {
  /** At the edge of the deck. */
  p: V2;
  /** Away from the deck. */
  out: V2;
  bottom: number;
  top: number;
};

type WaterLevel = { y: number; bed: number };
export type JettySite = {
  waterAt: (p: V2) => WaterLevel | undefined;
  /** Height of the dry ground. */
  groundAt: (p: V2) => number | null;
  /** Whether another jetty's deck is there. */
  taken: (p: V2) => boolean;
};

const SLAB = 0.18;
/** Width of a deck board times the eight boards in the texture. */
const BOARDS = 1.6;
const SAMPLE = 0.5;
const GANGWAY = 0.25;
const TREAD = 0.3;
const RISER = 0.2;
/** How far stairs and ladders go below the surface. */
const REACH = 1.4;

export const buildJetty = (
  jetty: Jetty,
  mesh: MeshBuilder,
  site: JettySite,
): { deck: GroundTri[]; ladders: Ladder[] } => {
  const none = { deck: [], ladders: [] };
  let line = jetty.points.filter((p, i, all) => !i || dist(p, all[i - 1]) > 0.05);
  if (line.length < 2) return none;
  // The far end is the one in the water, whichever way it was drawn.
  if (site.waterAt(line[0]) && !site.waterAt(line[line.length - 1])) line = [...line].reverse();

  const half = jetty.width / 2;
  const marks = [0];
  for (let i = 1; i < line.length; i++) marks.push(marks[i - 1] + dist(line[i - 1], line[i]));
  const length = marks[marks.length - 1];
  const dirs = line.slice(1).map((p, i) => norm(sub(p, line[i])));
  /** The point at `s` meters along, and the way the jetty runs there. */
  const along = (s: number) => {
    let i = 0;
    while (i < dirs.length - 1 && s > marks[i + 1]) i++;
    return { p: add(line[i], dirs[i], s - marks[i]), dir: dirs[i] };
  };

  // Where it is over water, and the heights of the shore where it isn't.
  const count = Math.max(2, Math.ceil(length / SAMPLE));
  const shore: { s: number; y: number }[] = [];
  const wet: number[] = [];
  let water: WaterLevel | undefined;
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * length;
    const { p, dir } = along(s);
    const over = site.waterAt(p);
    if (over) {
      water = over;
      wet.push(i);
    }
    const dry = [-half, 0, half]
      .map((k) => add(p, perp(dir), k))
      .filter((q) => !site.waterAt(q))
      .map(site.groundAt)
      .filter((y) => y !== null);
    if (dry.length) shore.push({ s, y: Math.max(...dry) + 0.06 });
  }
  /** The last stretch over water, in meters along. */
  const to = wet.length ? wet[wet.length - 1] : 0;
  let from = to;
  while (wet.includes(from - 1)) from--;
  const [wetFrom, wetTo] = [(from / count) * length, (to / count) * length];

  const level = water ? water.y + jetty.height : 0;
  // The gangway is gentle, unless the bank is too high for the jetty's length.
  const climb = Math.max(0, ...shore.map((q) => Math.abs(q.y - level)));
  const slope = Math.max(GANGWAY, climb / Math.max(1, (wetTo - wetFrom) * 0.6));
  const height = (s: number) => {
    let lo = -Infinity;
    let hi = Infinity;
    for (const q of shore) {
      const d = Math.max(0, Math.abs(q.s - s) - SAMPLE) * slope;
      lo = Math.max(lo, q.y - d);
      hi = Math.min(hi, q.y + d);
    }
    if (!water) return shore.length ? (lo + hi) / 2 : 0;
    return lo > hi ? (lo + hi) / 2 : clamp(level, lo, hi);
  };

  // ---------- deck ----------

  /** How much of the jetty on each side of a corner its mitre takes. */
  const mitres = line.map((_, i) => {
    if (i === 0 || i === line.length - 1) return 0;
    const turn = Math.abs(Math.atan2(cross(dirs[i - 1], dirs[i]), dot(dirs[i - 1], dirs[i])));
    return half * Math.min(2.5, Math.tan(Math.min(turn, 3) / 2));
  });
  const byCorner = (s: number, room: number) =>
    marks.some((m, i) => mitres[i] > 0.02 && Math.abs(m - s) < mitres[i] + room);
  type Station = { s: number; l: V2; r: V2; y: number };
  const stations: Station[] = [];
  const station = (s: number, p: V2, side: V2, reach: number) =>
    stations.push({ s, l: add(p, side, -reach), r: add(p, side, reach), y: height(s) });
  for (let i = 0; i < dirs.length; i++) {
    const n = perp(dirs[i]);
    if (i === 0) station(0, line[0], n, half);
    const steps = Math.ceil((marks[i + 1] - marks[i]) / SAMPLE);
    for (let k = 1; k < steps; k++) {
      const s = marks[i] + ((marks[i + 1] - marks[i]) * k) / steps;
      if (!byCorner(s, 0.05)) station(s, along(s).p, n, half);
    }
    const next = dirs[i + 1];
    const side = next ? norm(add(n, perp(next))) : n;
    const reach = next ? half * Math.min(2.5, 1 / Math.max(0.1, dot(side, n))) : half;
    station(marks[i + 1], line[i + 1], side, reach);
  }
  const deck: GroundTri[] = [];
  const u = jetty.width / BOARDS;
  for (let i = 0; i + 1 < stations.length; i++) {
    const [a, b] = [stations[i], stations[i + 1]];
    const [va, vb] = [a.s / BOARDS, b.s / BOARDS];
    const quad = (up: number, drop: number) => {
      const c = [
        at(a.l, a.y - drop),
        at(a.r, a.y - drop),
        at(b.r, b.y - drop),
        at(b.l, b.y - drop),
      ];
      mesh.facing("planks", [0, up, 0], c[0], c[1], c[2], [0, va], [u, va], [u, vb]);
      mesh.facing("planks", [0, up, 0], c[0], c[2], c[3], [0, va], [u, vb], [0, vb]);
    };
    quad(1, 0);
    quad(-1, SLAB);
    const n = perp(norm(sub(b.l, a.l)));
    mesh.wall("planks", a.l, b.l, a.y - SLAB, b.y - SLAB, a.y, b.y, [-n[0], -n[1]]);
    mesh.wall("planks", a.r, b.r, a.y - SLAB, b.y - SLAB, a.y, b.y, n);
    deck.push(makeTri(a.l, a.r, b.r, a.y, a.y, b.y), makeTri(a.l, b.r, b.l, a.y, b.y, b.y));
  }
  const [first, last] = [stations[0], stations[stations.length - 1]];
  const back: V2 = [-dirs[0][0], -dirs[0][1]];
  const ahead = dirs[dirs.length - 1];
  mesh.wall("planks", first.l, first.r, first.y - SLAB, first.y - SLAB, first.y, first.y, back);
  mesh.wall("planks", last.l, last.r, last.y - SLAB, last.y - SLAB, last.y, last.y, ahead);
  if (!water) return { deck, ladders: [] };

  // ---------- posts ----------

  const rows = Math.max(1, Math.round(length / 3));
  for (let i = 0; i <= rows; i++) {
    const s = clamp((i / rows) * length, 0.2, length - 0.2);
    if (byCorner(s, 0)) continue;
    const { p, dir } = along(s);
    for (const side of [-1, 1]) {
      const q = add(p, perp(dir), side * (half - 0.14));
      const w = site.waterAt(q);
      if (w) mesh.box("planks", q, w.bed - 0.3, height(s) - 0.02, 0.2, 0.2, dir);
    }
  }

  // ---------- into the water ----------

  const end = { p: line[line.length - 1], out: ahead, top: height(length) };
  const endIsFree = !!site.waterAt(add(end.p, ahead, 0.4)) && !site.taken(add(end.p, ahead, 0.3));
  /** The deck's edge at `s`, on the right (1) or the left (-1) seen from the shore. */
  const edge = (s: number, side: number) => {
    const { p, dir } = along(s);
    const n = perp(dir);
    const out: V2 = [n[0] * side, n[1] * side];
    return { p: add(p, out, half), out, top: height(s) };
  };
  /** The closest place along the wet part with `room` on both sides before a corner. */
  const clear = (s: number, room: number) => {
    for (let d = 0; d < length; d += 0.25)
      for (const k of [s - d, s + d])
        if (k >= wetFrom + room && k <= wetTo - room && !byCorner(k, room)) return k;
    return null;
  };

  const stairSide = jetty.stairs === "right" ? 1 : jetty.stairs === "left" ? -1 : 0;
  const stairsAt = (spot: typeof end, width: number) => {
    const w = site.waterAt(add(spot.p, spot.out, 0.4));
    if (!w || site.taken(add(spot.p, spot.out, 0.3))) return;
    const n = perp(spot.out);
    const floor = Math.max(w.bed + 0.1, w.y - REACH);
    const steps = Math.max(1, Math.floor((spot.top - floor) / RISER));
    for (let i = 0; i < steps; i++) {
      const c = add(spot.p, spot.out, (i + 0.5) * TREAD);
      const y = spot.top - (i + 1) * RISER;
      // A narrow canal's far bank ends the stairs.
      if (!site.waterAt(c)) return;
      mesh.box("planks", c, y - RISER - 0.02, y, TREAD, width, spot.out, 2);
    }
    const run = steps * TREAD;
    const foot = spot.top - steps * RISER;
    for (const side of [-1, 1]) {
      const a = add(spot.p, n, side * (width / 2 - 0.05));
      const b = add(a, spot.out, run);
      mesh.beam("rail", at(a, spot.top), at(a, spot.top + 0.95), 0.06);
      mesh.beam("rail", at(b, foot), at(b, foot + 0.95), 0.06);
      const mid = lerp2(a, b, 0.5);
      const my = (spot.top + foot) / 2;
      mesh.beam("rail", at(mid, my), at(mid, my + 0.95), 0.06);
      mesh.beam("rail", at(a, spot.top + 0.95), at(b, foot + 0.95), 0.06);
    }
  };
  if (jetty.stairs === "end" && endIsFree) stairsAt(end, Math.max(0.8, jetty.width - 0.1));
  if (stairSide) {
    const s = clear(wetTo - 1.4, 1.2);
    if (s !== null) stairsAt(edge(s, stairSide), 2);
  }

  const ladders: Ladder[] = [];
  const ladderAt = (spot: typeof end) => {
    const w = site.waterAt(add(spot.p, spot.out, 0.5));
    if (!w || site.taken(add(spot.p, spot.out, 0.3))) return;
    const n = perp(spot.out);
    const bottom = Math.max(w.bed + 0.1, w.y - REACH);
    const on = (out: number, side: number, y: number) =>
      at(add(add(spot.p, spot.out, out), n, side), y);
    for (const side of [-0.26, 0.26]) {
      mesh.beam("rail", on(0.1, side, bottom), on(0.1, side, spot.top + 0.85), 0.06);
      mesh.beam("rail", on(0.1, side, spot.top + 0.85), on(-0.4, side, spot.top + 0.85), 0.06);
      mesh.beam("rail", on(-0.4, side, spot.top + 0.85), on(-0.4, side, spot.top), 0.06);
    }
    for (let y = bottom + 0.15; y < spot.top - 0.1; y += 0.28)
      mesh.beam("rail", on(0.1, -0.26, y), on(0.1, 0.26, y), 0.05);
    ladders.push({ p: spot.p, out: spot.out, bottom, top: spot.top });
  };
  let left = jetty.ladders;
  if (left > 0 && jetty.stairs !== "end" && endIsFree) {
    ladderAt(end);
    left--;
  }
  for (let i = 0; i < left; i++) {
    const side = stairSide ? -stairSide : i % 2 ? -1 : 1;
    const s = clear(wetTo - ((wetTo - wetFrom) * (i + 0.5)) / left, 0.4);
    if (s !== null) ladderAt(edge(s, side));
  }
  return { deck, ladders };
};
