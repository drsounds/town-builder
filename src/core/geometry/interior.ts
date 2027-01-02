import type {
  Building,
  Finish,
  Hall,
  Interior,
  Item,
  Lift,
  Opening,
  OpeningKind,
  PartList,
  PartOf,
  Pool,
  Poster,
  Room,
  StairKind,
  Stairs,
  V2,
} from "../doc/types";
import { PART_LISTS } from "../doc/types";
import { buildingMesh, floorsOf, levelsOf, outset, type Floors, type Storey } from "./buildings";
import { FURNITURE, furnitureMesh } from "./furniture";
import { triangulate } from "./ground";
import { at, cutBoxes, MeshBuilder, type CutBox, type P3 } from "./MeshBuilder";
import { Kit, rgb } from "./objects";
import { POOL_RIM, poolMesh, type PoolLevels } from "./pool";
import {
  add,
  area,
  clamp,
  dist,
  dot,
  inRing,
  intersect,
  lerp2,
  norm,
  perp,
  project,
  ringDistance,
  sub,
  subtract,
  union,
  type MultiPoly,
  type Ring,
} from "./poly";

// The inside of a building, floor by floor. Walls are one polygon per floor:
// the outer walls, what the rooms bring and the free walls, minus the doors.
// Pure math in the building's own space, like buildings.ts.

/** Thickness of the outer walls, the inner walls and the floors. */
export const OUTER = 0.25;
export const INNER = 0.12;
const SLAB = 0.25;
/** Floors lie this much above the storey, clear of the ground and roofs there. */
const LIFT = 0.05;
/** Height that walls are cut at in the "low walls" view. */
const LOW = 0.45;
/** How far behind the facade an outer wall is closed. */
const BACKING = 0.1;
/** Where walls are cut open. */
const CUT: P3 = [0.12, 0.13, 0.15];

export const DEFAULT_FINISH: Finish = {
  floor: "concrete",
  floorColor: "#c9c5bc",
  paper: "plain",
  paperColor: "#ece7dc",
};
const STEEL: Finish = { ...DEFAULT_FINISH, paperColor: "#9aa3a8", floorColor: "#6f777c" };

export const emptyInterior = (): Interior => ({
  base: {},
  rooms: [],
  walls: [],
  openings: [],
  stairs: [],
  lifts: [],
  pools: [],
  halls: [],
  items: [],
  posters: [],
});

export const OPENINGS: Record<
  OpeningKind,
  { label: string; width: number; sill: number; height: number }
> = {
  door: { label: "Door", width: 0.95, sill: 0, height: 2.1 },
  double: { label: "Double door", width: 1.7, sill: 0, height: 2.2 },
  glassdoor: { label: "Glass door", width: 1.8, sill: 0, height: 2.3 },
  arch: { label: "Opening", width: 1.4, sill: 0, height: 2.3 },
  window: { label: "Window", width: 1.2, sill: 0.9, height: 1.25 },
  wide: { label: "Wide window", width: 2.6, sill: 0.8, height: 1.4 },
  tall: { label: "Shop window", width: 2.8, sill: 0.15, height: 2.3 },
};

// ---------- measures ----------

/** Floor and ceiling of a storey, in the building's space. */
export const floorOf = (s: Storey) => s.y + LIFT;
export const ceilingOf = (s: Storey) => s.y + s.h - SLAB;
export const innerRing = (s: Storey): Ring => outset(s.ring, -OUTER);

const turned = (p: V2, ry: number): V2 => {
  const [c, s] = [Math.cos(ry), Math.sin(ry)];
  return [p[0] * c + p[1] * s, -p[0] * s + p[1] * c];
};
/** A point of something placed at `o`, from its own space to the building's. */
export const fromPart = (o: { x: number; z: number; ry: number }, p: V2): V2 =>
  add([o.x, o.z], turned(p, o.ry));
export const rectRing = (o: { x: number; z: number; ry: number }, hx: number, hz: number): Ring =>
  [
    [-hx, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
  ].map(([x, z]) => fromPart(o, [x, z]));

const RISER = 0.19;
const TREAD = 0.25;
const LANDING = 1.1;
/** Length along x and width of stairs that climb `rise` meters. */
export const stairSize = (kind: StairKind, rise: number): V2 => {
  const n = Math.ceil(rise / RISER);
  if (kind === "straight") return [n * TREAD, 1.1];
  if (kind === "turn") return [Math.ceil(n / 2) * TREAD + LANDING, 2.2];
  return [2.3, 2.3];
};
/** Outside of an elevator shaft. */
export const LIFT_SIZE = 1.9;
const LIFT_DOOR = 1.05;

const serves = (l: Pick<Lift, "from" | "to">, level: number) => level >= l.from && level <= l.to;

/** Where a part stands, for outlines and for telling what lies on it. */
export const partRing = (b: Building, list: PartList, p: PartOf[PartList]): Ring => {
  switch (list) {
    case "rooms":
    case "pools":
    case "halls":
      return (p as Room).points;
    case "walls": {
      const [a, c] = (p as { points: V2[] }).points;
      const n = perp(norm(sub(c, a)));
      const t = INNER / 2 + 0.05;
      return [add(a, n, t), add(c, n, t), add(c, n, -t), add(a, n, -t)];
    }
    case "openings":
      return rectRing(p as Opening, 0.25, (p as Opening).width / 2);
    case "stairs": {
      const s = p as Stairs;
      const [l, w] = stairSize(s.kind, floorsOf(b)[s.level]?.h ?? 3);
      return rectRing(s, l / 2, w / 2);
    }
    case "lifts":
      return rectRing(p as Lift, LIFT_SIZE / 2, LIFT_SIZE / 2);
    case "items": {
      const [d, w] = (FURNITURE[(p as Item).kind] ?? FURNITURE.chair).size;
      return rectRing(p as Item, d / 2, w / 2);
    }
    case "posters":
      return rectRing(p as Poster, 0.08, (p as Poster).w / 2);
  }
};

/** How deep a pool may be: to the floor below, or into the ground. */
export const deepest = (b: Building, level: number) => (floorsOf(b)[level - 1]?.h ?? 6.1) - 0.1;
export const SHALLOWEST = 1.2;
/** The outline of a pool as it fits on a floor, or why it doesn't. */
export const fitPool = (b: Building, level: number, ring: Ring): Ring | string => {
  const room = outset(innerRing(floorsOf(b)[level]!), -0.35);
  const points = intersect([[ring]], [[room]])[0]?.[0];
  if (!points || Math.abs(area(points)) < 2)
    return "Draw the pool inside the building, at least 2 m² of it.";
  const inside = b.interior;
  const shell = outset(ccw(points), 0.3);
  const ways = [
    ...(inside?.stairs ?? [])
      .filter((s) => s.level === level || s.level === level - 1)
      .map((s) => partRing(b, "stairs", s)),
    ...(inside?.lifts ?? [])
      .filter((l) => serves(l, level) || serves(l, level - 1))
      .map((l) => partRing(b, "lifts", l)),
  ];
  if (ways.some((w) => intersect([[shell]], [[ccw(w)]]).length))
    return "There are stairs or an elevator in the way.";
  if (openAt(hallsOf(b), level).some((h) => intersect([[shell]], [[ccw(h.points)]]).length))
    return "This part of the floor is open to a hall below.";
  return points;
};
export const poolLevels = (b: Building, p: Pool): PoolLevels => {
  const top = floorOf(floorsOf(b)[p.level]!);
  const depth = clamp(p.depth, SHALLOWEST, deepest(b, p.level));
  return { top, water: top - POOL_RIM, bed: top - depth };
};

/** Room over the top of a diving tower. */
const HEADROOM = 2;
/** How high it is from a floor to the ceiling `up` floors above it. */
export const clearance = (b: Building, level: number, up: number) => {
  const [low, high] = [floorsOf(b)[level], floorsOf(b)[level + up]];
  return low && high ? ceilingOf(high) - floorOf(low) : 0;
};
/** How many floors above must open for something this high, or null if the building is too low. */
export const opensFor = (b: Building, level: number, stand: number): number | null => {
  for (let up = 0; floorsOf(b)[level + up]; up++)
    if (clearance(b, level, up) >= stand + HEADROOM) return up;
  return null;
};
/** The high halls of a building: those that were drawn, and those around diving towers. */
export const hallsOf = (b: Building): Omit<Hall, "id">[] => {
  const inside = b.interior;
  if (!inside) return [];
  const towers = inside.items.flatMap((o): Omit<Hall, "id">[] => {
    const stand = FURNITURE[o.kind]?.stand;
    const s = floorsOf(b)[o.level];
    if (!stand || !s) return [];
    const floors = opensFor(b, o.level, stand) ?? 0;
    if (!floors) return [];
    // Over the tower and the pool it stands at.
    const own = outset(ccw(partRing(b, "items", o)), 0.5);
    const pool = inside.pools.find(
      (p) => p.level === o.level && ringDistance([o.x, o.z], p.points) < 0.5,
    );
    const whole = union([[own], ...(pool ? [[outset(ccw(pool.points), 0.4)]] : [])]);
    return intersect(whole, [[innerRing(s)]]).map(([points]) => ({
      level: o.level,
      points,
      floors,
    }));
  });
  return [...inside.halls, ...towers];
};
const ccw = (r: Ring): Ring => (area(r) > 0 ? r : [...r].reverse());
/** The halls that leave out the floor of this level. */
const openAt = (halls: Omit<Hall, "id">[], level: number) =>
  halls.filter((h) => level > h.level && level <= h.level + h.floors);

// ---------- walls ----------

/** A wall to hang things on: its middle line and half its thickness. */
export type WallLine = { a: V2; b: V2; half: number; outer: boolean };

const sides = (r: Ring): [V2, V2][] => r.map((p, i) => [p, r[(i + 1) % r.length]]);

export const wallLines = (b: Building, level: number): WallLine[] => {
  const s = floorsOf(b)[level];
  if (!s) return [];
  const out: WallLine[] = sides(outset(s.ring, -OUTER / 2)).map(([a, c]) => ({
    a,
    b: c,
    half: OUTER / 2,
    outer: true,
  }));
  const inner = (a: V2, c: V2) => out.push({ a, b: c, half: INNER / 2, outer: false });
  for (const r of b.interior?.rooms ?? [])
    if (r.level === level) for (const [p, q] of sides(r.points)) inner(p, q);
  for (const w of b.interior?.walls ?? []) if (w.level === level) inner(w.points[0], w.points[1]);
  for (const l of b.interior?.lifts ?? [])
    if (serves(l, level)) for (const [p, q] of sides(partRing(b, "lifts", l))) inner(p, q);
  return out.filter((w) => dist(w.a, w.b) > 0.05);
};

/**
 * The way an elevator turns its doors: as asked, unless they would open into a
 * wall where another side is free. Nobody could get in there.
 */
export const liftTurn = (b: Building, l: Omit<Lift, "id"> & { id?: string }): number => {
  const others = { ...(b.interior ?? emptyInterior()) };
  others.lifts = others.lifts.filter((o) => o.id !== l.id);
  const floors = levelsOf(b)
    .map((level) => ({ room: innerRing(floorsOf(b)[level]!), level }))
    .filter(({ level }) => serves(l, level))
    .map((f) => ({ ...f, lines: wallLines({ ...b, interior: others }, f.level) }));
  const blocked = (ry: number) => {
    const [p, q] = [LIFT_SIZE / 2 + 0.05, LIFT_SIZE / 2 + 0.75].map((x) =>
      fromPart({ ...l, ry }, [x, 0]),
    );
    const cross = (a: V2, c: V2) => {
      const side = (u: V2, v: V2, w: V2) =>
        (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
      return side(p, q, a) * side(p, q, c) < 0 && side(a, c, p) * side(a, c, q) < 0;
    };
    return floors.filter(
      ({ room, lines }) => !inRing(q, room) || lines.some((w) => cross(w.a, w.b)),
    ).length;
  };
  const turns = [0, 2, 1, 3].map((k) => l.ry + (k * Math.PI) / 2);
  const counts = turns.map(blocked);
  return turns[counts.indexOf(Math.min(...counts))];
};

/** The closest wall, how far its face is, and the way from it to the point. */
export const nearestWall = (lines: WallLine[], p: V2, outerOnly = false) => {
  let best: { wall: WallLine; q: V2; gap: number; normal: V2; t: number } | null = null;
  for (const wall of lines) {
    if (outerOnly && !wall.outer) continue;
    const { q, d, t } = project(p, wall.a, wall.b);
    // Where walls overlap, the outer one counts.
    const gap = d - wall.half - (wall.outer ? 0.02 : 0);
    if (best && gap >= best.gap) continue;
    const n = perp(norm(sub(wall.b, wall.a)));
    best = { wall, q, gap, t, normal: dot(sub(p, q), n) >= 0 ? n : [-n[0], -n[1]] };
  }
  return best;
};

/** Whether an opening is in the facade, where it cuts a hole in the outside too. */
export const isOuter = (s: Storey, o: { x: number; z: number; ry: number }) => {
  const along = turned([0, 1], o.ry);
  return sides(s.ring).some(
    ([a, b]) =>
      project([o.x, o.z], a, b).d < OUTER + 0.1 && Math.abs(dot(norm(sub(b, a)), along)) > 0.94,
  );
};

const sill = (o: Opening) => OPENINGS[o.kind].sill;
const head = (s: Storey, o: Opening) =>
  Math.min(sill(o) + OPENINGS[o.kind].height, ceilingOf(s) - floorOf(s) - 0.12);

// ---------- one floor ----------

type Shell = {
  m: MeshBuilder;
  /** Draw the tops of walls, which show when the ceiling is off. */
  tops: boolean;
  low: boolean;
};

class Level {
  private readonly s: Storey;
  private readonly inside: Interior;
  private readonly y0: number;
  private readonly y1: number;
  private readonly rooms: Room[];
  private readonly base: Finish;
  private readonly shafts: Ring[];
  private readonly halls: Omit<Hall, "id">[];
  /** The gaps in the walls that a door or a window fills. */
  private readonly framed: Ring[];

  constructor(
    private readonly b: Building,
    storeys: Floors,
    private readonly level: number,
    private readonly to: Shell,
  ) {
    this.s = storeys[level]!;
    this.inside = b.interior ?? emptyInterior();
    this.y0 = floorOf(this.s);
    this.y1 = ceilingOf(this.s);
    this.rooms = this.inside.rooms.filter((r) => r.level === level);
    this.base = this.inside.base[level] ?? DEFAULT_FINISH;
    this.framed = this.inside.openings.filter((o) => o.level === level).map((o) => this.gapOf(o));
    this.halls = hallsOf(b);
    this.shafts = this.inside.lifts
      .filter((l) => serves(l, level))
      .map((l) => partRing(b, "lifts", l));
  }

  run() {
    this.slabs();
    this.walls();
  }

  /** Floor and wallpaper at a point: an elevator, the last room drawn there, or the base. */
  private finish(p: V2): Finish {
    if (this.shafts.some((r) => inRing(p, r))) return STEEL;
    for (let i = this.rooms.length - 1; i >= 0; i--)
      if (inRing(p, this.rooms[i].points)) return this.rooms[i];
    return this.base;
  }

  /** Holes in the floor above (up = 1) or in this one (up = 0). */
  private holes(up: 0 | 1): MultiPoly {
    const from = this.level - 1 + up;
    return [
      ...this.inside.stairs
        .filter((s) => s.level === from)
        .map((s) => partRing(this.b, "stairs", s)),
      ...this.inside.lifts
        .filter((l) => serves(l, from) && serves(l, from + 1))
        .map((l) => rectRing(l, LIFT_SIZE / 2 - INNER / 2, LIFT_SIZE / 2 - INNER / 2)),
      ...openAt(this.halls, from + 1).map((h) => h.points),
    ].map((r) => [r]);
  }

  /** The pools in the floor of a level. */
  private pools(level: number): MultiPoly {
    return this.inside.pools.filter((p) => p.level === level).map((p) => [p.points]);
  }

  private flat(key: string, poly: MultiPoly, y: number, up: number, color: P3, tile = 1) {
    const uv = (p: V2): V2 => [p[0] / tile, p[1] / tile];
    for (const piece of poly)
      for (const t of triangulate(piece, () => y))
        this.to.m.facing(
          key,
          [0, up, 0],
          at(t.a, y),
          at(t.b, y),
          at(t.c, y),
          uv(t.a),
          uv(t.b),
          uv(t.c),
          color,
        );
  }

  private slabs() {
    const whole: MultiPoly = [[this.s.ring]];
    // Without its ceiling, the floor ends in a dark band where the facade stands.
    const band = this.to.tops ? subtract(whole, [[innerRing(this.s)]]) : [];
    this.flat("plaster", band, this.y0, 1, CUT);
    let rest = subtract(subtract(whole, band), [...this.holes(0), ...this.pools(this.level)]);
    for (let i = this.rooms.length - 1; i >= 0; i--) {
      const r = this.rooms[i];
      this.flat(`floor-${r.floor}`, intersect(rest, [[r.points]]), this.y0, 1, rgb(r.floorColor));
      rest = subtract(rest, [[r.points]]);
    }
    this.flat(`floor-${this.base.floor}`, rest, this.y0, 1, rgb(this.base.floorColor));
    // The edges of the holes, through the thickness of the floor.
    for (const [ring] of this.holes(0))
      for (const [p, q] of sides(ring)) {
        const n = perp(norm(sub(q, p)));
        const mid = lerp2(p, q, 0.5);
        const into: V2 = inRing(add(mid, n, 0.02), ring) ? n : [-n[0], -n[1]];
        this.upright("plaster", p, q, this.s.y - SLAB, this.y0, into, [0.55, 0.53, 0.5]);
      }
    const above = [...this.holes(1), ...this.pools(this.level + 1)];
    this.flat("plaster", subtract(whole, above), this.y1, -1, [0.86, 0.85, 0.82], 4);
  }

  private upright(key: string, p: V2, q: V2, y0: number, y1: number, out: V2, color: P3) {
    if (y1 - y0 < 0.005) return;
    const w = dist(p, q);
    const d: P3 = [out[0], 0, out[1]];
    const [a, b, c, e] = [at(p, y0), at(q, y0), at(q, y1), at(p, y1)];
    const [v0, v1] = [y0 - this.y0, y1 - this.y0];
    this.to.m.facing(key, d, a, b, c, [0, v0], [w, v0], [w, v1], color);
    this.to.m.facing(key, d, a, c, e, [0, v0], [w, v1], [0, v1], color);
  }

  private walls() {
    const { s, to } = this;
    const ring: MultiPoly = [[s.ring]];
    const frame = (r: Ring): MultiPoly => {
      const ccw = area(r) > 0 ? r : [...r].reverse();
      return subtract([[outset(ccw, INNER / 2)]], [[outset(ccw, -INNER / 2)]]);
    };
    const free = this.inside.walls
      .filter((w) => w.level === this.level)
      .map(({ points: [a, b] }): Ring[] => {
        const d = norm(sub(b, a));
        const n = perp(d);
        const h = INNER / 2;
        const [p, q] = [add(a, d, -h), add(b, d, h)];
        return [[add(p, n, h), add(q, n, h), add(q, n, -h), add(p, n, -h)]];
      });
    const solid = intersect(
      union([
        ...subtract(ring, [[innerRing(s)]]),
        ...subtract(
          [...this.rooms.flatMap((r) => frame(r.points)), ...free],
          openAt(this.halls, this.level).map((h) => [h.points]),
        ),
        ...this.shafts.flatMap(frame),
      ]),
      ring,
    );
    const gaps = this.gaps();
    const top = to.low ? Math.min(this.y1, this.y0 + LOW) : this.y1;
    this.extrude(
      subtract(
        solid,
        gaps.map((g) => [g.ring]),
      ),
      this.y0,
      top,
    );
    for (const g of gaps) {
      const piece = intersect(solid, [[g.ring]]);
      if (g.low > 0) this.extrude(piece, this.y0, Math.min(top, this.y0 + g.low), true);
      if (!to.low && g.high < top - this.y0) {
        this.extrude(piece, this.y0 + g.high, top);
        this.flat("plaster", piece, this.y0 + g.high, -1, [0.8, 0.78, 0.74]);
      }
    }
  }

  private gapOf(o: Opening): Ring {
    return rectRing(o, isOuter(this.s, o) ? 0.3 : 0.16, o.width / 2);
  }

  private gaps(): { ring: Ring; low: number; high: number }[] {
    return [
      ...this.inside.openings
        .filter((o) => o.level === this.level)
        .map((o) => ({
          ring: this.gapOf(o),
          low: sill(o),
          high: head(this.s, o),
        })),
      ...this.inside.lifts
        .filter((l) => serves(l, this.level))
        .map((l) => {
          const [x, z] = fromPart(l, [LIFT_SIZE / 2, 0]);
          return { ring: rectRing({ x, z, ry: l.ry }, 0.16, LIFT_DOOR / 2), low: 0, high: 2.12 };
        }),
    ];
  }

  /** Wall pieces with wallpaper on every side that isn't the facade. */
  private extrude(poly: MultiPoly, y0: number, y1: number, top = this.to.tops) {
    const { s, to } = this;
    for (const piece of poly)
      piece.forEach((r, i) => {
        const turn = (i === 0) === area(r) > 0 ? -1 : 1;
        for (const [p, q] of sides(r)) {
          if (dist(p, q) < 0.004) continue;
          const n = perp(norm(sub(q, p)));
          const out: V2 = [n[0] * turn, n[1] * turn];
          const mid = lerp2(p, q, 0.5);
          // The outside has the facade. Behind it the wall is closed, so that
          // no light from the room shows through the seams between its pieces.
          if (ringDistance(mid, s.ring) < 0.01 && !to.low) {
            if (to.tops) {
              // Under the street there is no facade.
              if (this.level < 0) this.upright("plaster", p, q, y0, y1, out, CUT);
              continue;
            }
            // At doors and windows it goes on behind the frame, as its own
            // seams are in the same places. At a corner it stays inside.
            const d = norm(sub(q, p));
            const more = (e: V2) => (s.ring.some((c) => dist(c, e) < 0.01) ? -BACKING : 0.05);
            const a = add(add(p, d, -more(p)), out, -BACKING);
            const c = add(add(q, d, more(q)), out, -BACKING);
            const low = y0 === this.y0 ? s.y : y0;
            this.upright("plaster", a, c, low, y1 === this.y1 ? s.y + s.h : y1, out, CUT);
            continue;
          }
          const f = this.finish(add(mid, out, 0.05));
          // Behind a door's frame it is narrower, and ends behind the closed
          // back of the facade, or its edges would show in the seams.
          const framed = !to.low && this.framed.some((g) => ringDistance(mid, g) < 0.01);
          const less = (e: V2) =>
            !framed ? 0 : ringDistance(e, s.ring) < 0.01 ? BACKING + 0.02 : 0.02;
          const d = norm(sub(q, p));
          const [a, c] = [add(p, d, less(p)), add(q, d, -less(q))];
          this.upright(`paper-${f.paper}`, a, c, y0, y1, out, rgb(f.paperColor));
        }
      });
    if (!top) return;
    // The facade's walls are only there from inside, so they have no top in the open view.
    const shown =
      to.tops && !to.low ? subtract(poly, subtract([[s.ring]], [[innerRing(s)]])) : poly;
    this.flat("plaster", shown, y1, 1, to.tops ? CUT : [0.8, 0.78, 0.74]);
  }
}

// ---------- the parts ----------

const openingMesh = (s: Storey, o: Opening, facade: boolean) => {
  const k = new Kit();
  const outer = isOuter(s, o);
  const deep = (outer ? OUTER : INNER) + 0.06;
  const [low, high, w] = [sill(o), head(s, o), o.width];
  const t = 0.07;
  for (const side of [-1, 1]) k.box(o.color, 0, low, side * (w / 2 - t / 2), deep, high - low, t);
  k.box(o.color, 0, high - t, 0, deep, t, w);
  if (low > 0) k.box(o.color, 0, low, 0, deep, t, w);
  const m = new MeshBuilder();
  m.place(k.m);
  // A tunnel through a facade that leans in or stands out.
  if (outer && facade && s.reach > 0) {
    const frame = new Kit();
    const x = OUTER / 2 + s.reach / 2;
    for (const side of [-1, 1])
      frame.box(o.color, x, low, side * (w / 2 + 0.03), s.reach + 0.1, high - low, 0.06);
    frame.box(o.color, x, high, 0, s.reach + 0.1, 0.06, w + 0.12);
    frame.box(o.color, x, low - 0.06, 0, s.reach + 0.1, 0.06, w + 0.12);
    m.place(frame.m);
  }
  const pane = (z: number, width: number, y0: number, y1: number, key = "glass") => {
    const glass: P3 = [0.62, 0.8, 0.88];
    for (const d of [-1, 1])
      for (const [a, b, c] of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const q: P3[] = [
          [0, y0, z - width / 2],
          [0, y0, z + width / 2],
          [0, y1, z + width / 2],
          [0, y1, z - width / 2],
        ];
        m.facing(key, [d, 0, 0], q[a], q[b], q[c], [0, 0], [1, 0], [1, 1], glass);
      }
  };
  const bars = new Kit();
  if (low > 0 || o.kind === "tall") {
    pane(0, w - 2 * t, low + t, high - t);
    const n = Math.round(w / 1.3);
    for (let i = 1; i < n; i++)
      bars.box(o.color, 0, low, (i / n - 0.5) * w, 0.06, high - low, 0.05);
  }
  // Leaves stand ajar, and you walk through them.
  const leaves = new Kit();
  const leaf = (hinge: number, width: number) => {
    const one = new Kit();
    const into = -Math.sign(hinge);
    if (o.kind === "glassdoor") {
      for (const z of [0.03, width - 0.03])
        one.box(o.color, 0, 0.02, into * z, 0.05, high - t - 0.02, 0.06);
      for (const y of [0.02, high - t - 0.1])
        one.box(o.color, 0, y, (into * width) / 2, 0.05, 0.1, width);
    } else {
      one.box(o.color, 0, 0.02, (into * width) / 2, 0.05, high - t - 0.03, width);
      for (const y of [0.25, 1.15])
        one.box("#3a3f44", 0, y, (into * width) / 2, 0.056, 0.02, width * 0.66);
    }
    one.box("#d8b25a", 0, 1, into * (width - 0.09), 0.14, 0.04, 0.04);
    leaves.m.place(one.m, -0.02, 0, hinge, into * 1.15);
  };
  if (o.kind === "door") leaf(-(w / 2 - t), w - 2 * t);
  if (o.kind === "double" || o.kind === "glassdoor")
    for (const side of [-1, 1]) leaf(side * (w / 2 - t), w / 2 - t);
  m.place(bars.m);
  for (const part of leaves.m.parts.values()) m.parts.set("door", part);
  return m;
};

const stairMesh = (kind: StairKind, rise: number, color: string) => {
  const k = new Kit();
  const n = Math.ceil(rise / RISER);
  const up = rise / n;
  const [l, w] = stairSize(kind, rise);
  const rail = (a: P3, b: P3) => {
    k.beam("#3b4046", [a[0], a[1] + 0.92, a[2]], [b[0], b[1] + 0.92, b[2]], 0.06);
    const posts = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.5));
    for (let i = 0; i <= posts; i++) {
      const p = a.map((v, j) => v + ((b[j] - v) * i) / posts);
      k.box("#3b4046", p[0], p[1], p[2], 0.035, 0.92, 0.035);
    }
  };
  const step = (x: number, z: number, top: number, d: number, wide: number) =>
    k.box(color, x, Math.max(0, top - up - 0.05), z, d, top - Math.max(0, top - up - 0.05), wide);
  if (kind === "straight") {
    for (let i = 1; i <= n; i++) step(-l / 2 + (i - 0.5) * TREAD, 0, i * up, TREAD, w);
    for (const s of [-1, 1])
      rail([-l / 2 + 0.1, up, s * (w / 2 - 0.03)], [l / 2 - 0.1, rise, s * (w / 2 - 0.03)]);
  } else if (kind === "turn") {
    const first = Math.ceil(n / 2);
    const z = w / 4 + 0.02;
    const half = w / 2 - 0.04;
    for (let i = 1; i < first; i++) step(-l / 2 + (i - 0.5) * TREAD, -z, i * up, TREAD, half);
    const back = -l / 2 + (first - 1) * TREAD;
    step((back + l / 2) / 2, 0, first * up, l / 2 - back, w);
    for (let i = first + 1; i <= n; i++) {
      const from = back - (i - first - 1) * TREAD;
      // The last step reaches the edge of the hole.
      const d = i === n ? from + l / 2 : TREAD;
      step(from - d / 2, z, i * up, d, half);
    }
    rail([-l / 2 + 0.1, up, -0.05], [back, first * up, -0.05]);
    rail([back, first * up, 0.05], [-l / 2 + 0.1, rise, 0.05]);
  } else {
    const c = rgb(color);
    const r = 1.13;
    const u: V2 = [0, 0];
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i, i + 1].map((j) => Math.PI + (j / n) * Math.PI * 2);
      const [top, low] = [(i + 1) * up, Math.max(0, (i + 1) * up - up - 0.05)];
      const e = (t: number, y: number): P3 => [Math.cos(t) * r, y, Math.sin(t) * r];
      const m: [P3, P3] = [
        [0, top, 0],
        [0, low, 0],
      ];
      k.m.facing("kit", [0, 1, 0], m[0], e(t0, top), e(t1, top), u, u, u, c);
      k.m.facing("kit", [0, -1, 0], m[1], e(t0, low), e(t1, low), u, u, u, c);
      const mid = (t0 + t1) / 2;
      const quad = (d: P3, a: P3, b: P3, q: P3, o: P3) => {
        k.m.facing("kit", d, a, b, q, u, u, u, c);
        k.m.facing("kit", d, a, q, o, u, u, u, c);
      };
      quad([Math.cos(mid), 0, Math.sin(mid)], e(t0, low), e(t1, low), e(t1, top), e(t0, top));
      quad([Math.sin(t0), 0, -Math.cos(t0)], m[1], e(t0, low), e(t0, top), m[0]);
      quad([-Math.sin(t1), 0, Math.cos(t1)], m[1], e(t1, low), e(t1, top), m[0]);
      if (i && i < n - 1) rail(e(t0, top), e(t1, top + up));
    }
    k.cone("#3b4046", 0, 0, 0, 0.07, 0.07, rise + 0.95, 8);
  }
  return k.m;
};

/** The railing around a hall, on a floor that it leaves out. */
const hallRailing = (ring: Ring, open: (p: V2) => boolean) => {
  const k = new Kit();
  const hex = "#3b4046";
  for (const [a, b] of sides(ring)) {
    const n = Math.max(1, Math.round(dist(a, b) / 0.5));
    for (let i = 0; i < n; i++) {
      const [p, q] = [lerp2(a, b, i / n), lerp2(a, b, (i + 1) / n)];
      if (!open(lerp2(p, q, 0.5))) continue;
      for (const y of [0.1, 0.6, 1]) k.beam(hex, at(p, y), at(q, y), y === 1 ? 0.06 : 0.04);
      k.box(hex, p[0], 0, p[1], 0.03, 1, 0.03).box(hex, q[0], 0, q[1], 0.03, 1, 0.03);
    }
  }
  return k.m;
};

/** The railing around the hole that stairs leave in the floor above. */
const stairwell = (kind: StairKind, rise: number, open: (p: V2) => boolean) => {
  const k = new Kit();
  const [l, w] = stairSize(kind, rise);
  const [x, z] = [l / 2 + 0.03, w / 2 + 0.03];
  const runs: [V2, V2][] = [
    [
      [-x, -z],
      [x, -z],
    ],
    [
      [-x, z],
      [x, z],
    ],
    kind === "straight"
      ? [
          [-x, -z],
          [-x, z],
        ]
      : [
          [x, -z],
          [x, z],
        ],
  ];
  // Next to where the stairs arrive there is still a hole.
  if (kind !== "straight")
    runs.push([
      [-x, -z],
      [-x, kind === "turn" ? 0 : 0.05],
    ]);
  const hex = "#3b4046";
  for (const [a, b] of runs) {
    const n = Math.max(1, Math.round(dist(a, b) / 0.3));
    for (let i = 0; i < n; i++) {
      const [p, q] = [lerp2(a, b, i / n), lerp2(a, b, (i + 1) / n)];
      if (!open(lerp2(p, q, 0.5))) continue;
      for (const y of [0.1, 0.6, 1]) k.beam(hex, at(p, y), at(q, y), y === 1 ? 0.06 : 0.04);
      k.box(hex, p[0], 0, p[1], 0.03, 1, 0.03).box(hex, q[0], 0, q[1], 0.03, 1, 0.03);
    }
  }
  return k.m;
};

export const LIFT_CAB = 1.64;
/** The elevator's cabin, floor at y = 0, open towards +x. */
export const cabMesh = (color: string) => {
  const k = new Kit();
  const s = LIFT_CAB;
  k.box("#4a4f54", 0.04, -0.08, 0, s + 0.1, 0.08, s).box("#dfe3e4", 0, 2.25, 0, s, 0.08, s);
  k.box("#fff6d8", 0, 2.22, 0, 0.8, 0.03, 0.8);
  k.box(color, -s / 2 + 0.02, 0, 0, 0.04, 2.25, s);
  for (const z of [-1, 1]) {
    k.box(color, 0, 0, z * (s / 2 - 0.02), s, 2.25, 0.04);
    k.box("#c9ced1", 0, 0.9, z * (s / 2 - 0.07), s - 0.1, 0.06, 0.04);
  }
  k.box("#23272b", s / 2 - 0.3, 1, -s / 2 + 0.05, 0.2, 0.4, 0.03);
  for (let i = 0; i < 4; i++)
    k.box("#ffd23f", s / 2 - 0.3, 1.05 + i * 0.08, -s / 2 + 0.07, 0.05, 0.04, 0.02);
  return k.m;
};
/** One of the two sliding leaves of an elevator's door, around z: glass in a steel frame. */
export const liftLeafMesh = (x = 0, z = 0) => {
  const k = new Kit();
  const [w, h, steel] = [LIFT_DOOR / 2 - 0.01, 2.12, "#b4babd"];
  for (const side of [-1, 1]) k.box(steel, x, 0, z + side * (w / 2 - 0.025), 0.05, h, 0.05);
  const [low, high] = [0.16, h - 0.07];
  k.box(steel, x, 0, z, 0.05, low, w - 0.1).box(steel, x, high, z, 0.05, h - high, w - 0.1);
  const r = w / 2 - 0.05;
  const q: P3[] = [
    [x, low, z - r],
    [x, low, z + r],
    [x, high, z + r],
    [x, high, z - r],
  ];
  const tint: P3 = [0.62, 0.8, 0.88];
  for (const d of [-1, 1])
    for (const [a, b, c] of [
      [0, 1, 2],
      [0, 2, 3],
    ])
      k.m.facing("glass", [d, 0, 0], q[a], q[b], q[c], [0, 0], [1, 0], [1, 1], tint);
  return k.m;
};
/** Closed doors, as they look on floors where the cabin isn't. */
const liftDoorMesh = () => {
  const m = new MeshBuilder();
  for (const z of [-1, 1]) m.place(liftLeafMesh(LIFT_SIZE / 2, (z * LIFT_DOOR) / 4));
  return m;
};
const liftPanel = () => {
  const k = new Kit();
  const x = LIFT_SIZE / 2 + INNER / 2;
  k.box("#3b4046", x + 0.01, 1, LIFT_DOOR / 2 + 0.16, 0.03, 0.22, 0.12);
  return k.box("#ffd23f", x + 0.03, 1.08, LIFT_DOOR / 2 + 0.16, 0.02, 0.06, 0.06).m;
};

/** The texture of a poster, as a material key. Neon shines by itself. */
export const posterKey = ({ design, text, color, ink, w, h, image }: Poster) =>
  (design === "neon" ? "neon:" : "art:") +
  JSON.stringify([design, text, color, ink, Math.round((w / h) * 20) / 20, image ?? ""]);

const posterMesh = (p: Poster) => {
  const k = new Kit();
  const [z, y] = [p.w / 2, p.h / 2];
  const neon = p.design === "neon";
  k.box(neon ? "#1c1c22" : p.design === "text" ? p.color : "#2b2f33", 0, -y, 0, 0.04, p.h, p.w);
  const m = new MeshBuilder().place(k.m);
  const white: P3 = [1, 1, 1];
  const q: P3[] = [
    [0.022, -y, z],
    [0.022, -y, -z],
    [0.022, y, -z],
    [0.022, y, z],
  ];
  m.facing(posterKey(p), [1, 0, 0], q[0], q[1], q[2], [0, 0], [1, 0], [1, 1], white);
  m.facing(posterKey(p), [1, 0, 0], q[0], q[2], q[3], [0, 0], [1, 1], [0, 1], white);
  return m;
};

/** One part where it stands. `cabs` draws elevator cabins and doors, which move in Walk. */
export const partMesh = (
  b: Building,
  list: PartList,
  part: PartOf[PartList],
  cabs = true,
  only?: number,
  /** Whether the facade is there too. */
  facade = true,
): MeshBuilder => {
  const m = new MeshBuilder();
  const storeys = floorsOf(b);
  switch (list) {
    case "openings": {
      const o = part as Opening;
      const s = storeys[o.level];
      if (s) m.place(openingMesh(s, o, facade), o.x, floorOf(s), o.z, o.ry);
      break;
    }
    case "stairs": {
      const o = part as Stairs;
      const s = storeys[o.level];
      if (s) m.place(stairMesh(o.kind, s.h, o.color), o.x, floorOf(s), o.z, o.ry);
      break;
    }
    case "lifts": {
      const l = part as Lift;
      for (let i = l.from; i <= l.to; i++) {
        const s = storeys[i];
        if (!s || (only !== undefined && only !== i)) continue;
        m.place(liftPanel(), l.x, floorOf(s), l.z, l.ry);
        if (cabs)
          m.place(
            i === (only ?? l.from) ? cabMesh(l.color) : liftDoorMesh(),
            l.x,
            floorOf(s),
            l.z,
            l.ry,
          );
      }
      break;
    }
    case "pools": {
      const o = part as Pool;
      if (storeys[o.level]) m.place(poolMesh(o.points, poolLevels(b, o), o.color));
      break;
    }
    case "items": {
      const o = part as Item;
      const s = storeys[o.level];
      if (!s) break;
      const y = FURNITURE[o.kind]?.hangs ? ceilingOf(s) : floorOf(s);
      m.place(furnitureMesh(o.kind, o.color), o.x, y + o.y, o.z, o.ry);
      break;
    }
    case "posters": {
      const o = part as Poster;
      const s = storeys[o.level];
      if (s) m.place(posterMesh(o), o.x, floorOf(s) + o.y, o.z, o.ry);
    }
  }
  return m;
};

/** Parts that are in a floor itself, not things on it. */
const SHAPED: PartList[] = ["rooms", "walls", "halls"];

const onLevel = (list: PartList, p: PartOf[PartList], level: number) =>
  list === "lifts" ? serves(p as Lift, level) : (p as Room).level === level;

/** Parts that no longer fit in the outline, after the building changed, are left out. */
const fits = (s: Storey, list: PartList, p: PartOf[PartList], halls: Omit<Hall, "id">[] = []) => {
  if ("points" in p) return true;
  const { x, z, level } = p as Item;
  // Nor does what would hang in the air of a hall.
  if (list === "items" || (list === "openings" && !isOuter(s, p as Opening)))
    if (openAt(halls, level).some((h) => inRing([x, z], h.points))) return false;
  return inRing([x, z], s.ring) || ringDistance([x, z], s.ring) < s.reach + 0.5;
};

const railings = (b: Building, level: number, m: MeshBuilder) => {
  const storeys = floorsOf(b);
  const inside = b.interior!;
  const below = storeys[level - 1];
  const here = storeys[level];
  if (!below || !here) return;
  const halls = openAt(hallsOf(b), level);
  const wells = [
    ...inside.stairs
      .filter((o) => o.level === level || o.level === level - 1)
      .map((o) => partRing(b, "stairs", o)),
    ...inside.lifts.filter((l) => serves(l, level)).map((l) => partRing(b, "lifts", l)),
  ];
  halls.forEach((h, i) => {
    const room = innerRing(here);
    m.place(
      hallRailing(
        outset(ccw(h.points), 0.04),
        (p) =>
          inRing(p, room) &&
          ringDistance(p, room) > 0.12 &&
          !wells.some((r) => inRing(p, r)) &&
          !halls.some((o, j) => i !== j && inRing(p, o.points)),
      ),
      0,
      floorOf(here),
    );
  });
  for (const s of inside.stairs) {
    if (s.level !== level - 1 || !fits(below, "stairs", s)) continue;
    const next = [
      ...inside.stairs.filter((o) => o.level === level).map((o) => partRing(b, "stairs", o)),
      ...inside.lifts.filter((l) => serves(l, level)).map((l) => partRing(b, "lifts", l)),
    ];
    const room = innerRing(here);
    m.place(
      stairwell(s.kind, below.h, (p) => {
        const q = fromPart(s, p);
        return (
          inRing(q, room) &&
          ringDistance(q, room) > 0.1 &&
          !next.some((r) => inRing(q, r) || ringDistance(q, r) < 0.12)
        );
      }),
      s.x,
      floorOf(here),
      s.z,
      s.ry,
    );
  }
};

/** Floors, walls and railings of one level, and its parts one by one. */
export const levelMesh = (b: Building, level: number, view: { tops: boolean; low: boolean }) => {
  const shell = new MeshBuilder();
  const storeys = floorsOf(b);
  const parts: { list: PartList; id: string; mesh: MeshBuilder }[] = [];
  if (!storeys[level]) return { shell, parts };
  new Level(b, storeys, level, { m: shell, ...view }).run();
  if (b.interior) {
    railings(b, level, shell);
    const halls = hallsOf(b);
    for (const list of PART_LISTS)
      for (const p of b.interior[list])
        if (
          !SHAPED.includes(list) &&
          onLevel(list, p, level) &&
          fits(storeys[level]!, list, p, halls)
        )
          parts.push({ list, id: p.id, mesh: partMesh(b, list, p, true, level, !view.tops) });
  }
  return { shell, parts };
};

/** What doors, windows, stairs and elevators cut out of the building's outside. */
const exteriorCuts = (b: Building): CutBox[] => {
  const storeys = floorsOf(b);
  const out: CutBox[] = [];
  for (const o of b.interior?.openings ?? []) {
    const s = storeys[o.level];
    if (!s || !isOuter(s, o)) continue;
    const [x, z] = fromPart(o, [(s.reach + 0.35) / 2, 0]);
    const y = floorOf(s);
    const ground = sill(o) === 0 ? 0.04 : 0;
    out.push({
      x,
      z,
      ry: o.ry,
      hx: (s.reach + 0.75) / 2,
      hz: o.width / 2,
      y0: y + sill(o) - ground,
      y1: y + head(s, o),
    });
  }
  const hole = (ring: Ring, ry: number, y0: number, y1: number) => {
    const [a, , c] = ring;
    const size = turned(sub(c, a), -ry);
    const [x, z] = lerp2(a, c, 0.5);
    out.push({ x, z, ry, hx: Math.abs(size[0]) / 2, hz: Math.abs(size[1]) / 2, y0, y1 });
  };
  for (const s of b.interior?.stairs ?? []) {
    const [low, high] = [storeys[s.level], storeys[s.level + 1]];
    if (low && high) hole(partRing(b, "stairs", s), s.ry, floorOf(low), floorOf(high) + 0.1);
  }
  for (const l of b.interior?.lifts ?? []) {
    const [low, high] = [storeys[l.from], storeys[clamp(l.to, 0, Math.max(...levelsOf(b)))]];
    if (low && high) hole(partRing(b, "lifts", l), l.ry, floorOf(low), ceilingOf(high));
  }
  return out;
};

/** The building from outside, with its openings. */
export const facadeMesh = (b: Building): MeshBuilder =>
  b.interior ? cutBoxes(buildingMesh(b), exteriorCuts(b)) : buildingMesh(b);

/** A whole building: the outside and, if it was modelled, everything in it. */
export const wholeBuilding = (b: Building, cabs = true): MeshBuilder => {
  const out = facadeMesh(b);
  const inside = b.interior;
  if (!inside) return out;
  const storeys = floorsOf(b);
  const halls = hallsOf(b);
  for (const level of levelsOf(b)) {
    const s = storeys[level]!;
    new Level(b, storeys, level, { m: out, tops: false, low: false }).run();
    railings(b, level, out);
    for (const list of PART_LISTS)
      for (const p of inside[list])
        if (
          list !== "lifts" &&
          !SHAPED.includes(list) &&
          (p as Item).level === level &&
          fits(s, list, p, halls)
        )
          out.place(partMesh(b, list, p));
  }
  for (const l of inside.lifts) out.place(partMesh(b, "lifts", l, cabs));
  return out;
};
