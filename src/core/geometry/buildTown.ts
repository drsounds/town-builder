import {
  CURB,
  GROUND_TOLERANCE,
  PORTAL_DEPTH,
  ROAD_TYPES,
  SEA_LEVEL,
  TUNNEL_H,
  type TownDoc,
  type V2,
} from "../doc/types";
import {
  buildRegions,
  HeightField,
  landBox,
  makeTri,
  triangulate,
  triHeight,
  type GroundTri,
  type Region,
} from "./ground";
import { buildJetty, type Ladder } from "./jetty";
import { at, MeshBuilder, type P3 } from "./MeshBuilder";
import {
  buildNetwork,
  junctionRing,
  nodePos,
  stripPoint,
  stripRing,
  type Arm,
  type Junction,
  type Network,
  type Strip,
} from "./network";
import {
  add,
  boxesTouch,
  boxOf,
  clamp,
  clipToBox,
  dist,
  inMulti,
  inRing,
  intersect,
  lerp,
  lerp2,
  norm,
  perp,
  strokePolygons,
  sub,
  subtract,
  union,
  type Box,
  type MultiPoly,
  type Ring,
} from "./poly";

// Streets, ground, water, bridges, tunnels and walks as one set of triangles.
// Pure math: no three.js and no canvas, so it is unit tested with `bun test`.

const DECK = 0.8;
const PARAPET = 0.9;

/** Shallow enough to leave room for a tunnel 8 m down. */
const WATER_DEPTH = 1.8;

export type WaterBody = {
  /** A pool in a building: what is under it is a room. */
  indoors?: boolean;
  poly: MultiPoly;
  box: Box;
  y: number;
  bed: number;
};

export type TownGeometry = {
  mesh: MeshBuilder;
  network: Network;
  regions: Region[];
  waters: WaterBody[];
  /** Everything you can stand on at ground level, streets included. */
  surface: HeightField;
  /** The ground without the streets. */
  ground: HeightField;
  /** The decks of the jetties. */
  decks: HeightField;
  ladders: Ladder[];
};

export const buildTown = (doc: TownDoc): TownGeometry => {
  const mesh = new MeshBuilder();
  const network = buildNetwork(doc);
  const regions = buildRegions(doc, network);
  const ground = new HeightField();
  const surface = new HeightField();
  for (const r of regions) {
    if (r.surface === "water") continue;
    for (const t of r.tris) {
      const lifted = r.lift
        ? makeTri(t.a, t.b, t.c, t.ya + r.lift, t.yb + r.lift, t.yc + r.lift)
        : t;
      ground.add(lifted);
      surface.add(lifted);
    }
  }
  const town = new TownMesher(doc, mesh, network, regions, ground, surface);
  town.run();
  const { waters, decks, ladders } = town;
  return { mesh, network, regions, waters, surface, ground, decks, ladders };
};

class TownMesher {
  waters: WaterBody[] = [];
  readonly decks = new HeightField();
  readonly ladders: Ladder[] = [];
  private cuttings: MultiPoly = [];
  private groundRings: { ring: Ring; box: Box }[] = [];

  constructor(
    private readonly doc: TownDoc,
    private readonly mesh: MeshBuilder,
    private readonly network: Network,
    private readonly regions: Region[],
    private readonly ground: HeightField,
    private readonly surface: HeightField,
  ) {}

  run() {
    const strips = [...this.network.strips.values()];
    for (const s of strips)
      if (s.level === "ground") {
        const ring = stripRing(s);
        this.groundRings.push({ ring, box: boxOf(ring) });
      }
    for (const s of strips) this.stripSurface(s);
    for (const j of this.network.junctions.values()) this.junctionSurface(j);
    this.findWater();
    for (const s of strips) if (s.level === "cutting") this.cuttings.push([stripRing(s)]);
    for (const j of this.network.junctions.values())
      if (this.depth(j) < -GROUND_TOLERANCE && this.depth(j) > -PORTAL_DEPTH + 0.05) {
        const ring = junctionRing(j);
        if (ring.length) this.cuttings.push([ring]);
      }
    this.cuttings = union(this.cuttings);
    for (const s of strips) this.stripStructure(s);
    for (const j of this.network.junctions.values()) this.junctionStructure(j);
    this.groundSurface();
    this.waterSurface();
    this.walks();
    this.jetties();
  }

  private depth = (j: Junction) => j.node.y - j.node.g;
  private inWater = (p: V2) =>
    this.waters.find(
      (w) =>
        p[0] > w.box.x0 &&
        p[0] < w.box.x1 &&
        p[1] > w.box.z0 &&
        p[1] < w.box.z1 &&
        inMulti(p, w.poly),
    );
  private onStreet = (p: V2) =>
    this.groundRings.some(
      ({ ring, box }) =>
        p[0] > box.x0 && p[0] < box.x1 && p[1] > box.z0 && p[1] < box.z1 && inRing(p, ring),
    );

  // ---------- street surfaces ----------

  private stripSurface(s: Strip) {
    const { from, to, edge } = s;
    const spec = ROAD_TYPES[edge.type];
    const ya = from.node.y;
    const yb = to.node.y;
    const o = nodePos(from.node);
    const uv = (p: V2): V2 => {
      const d = sub(p, o);
      return [
        (d[0] * -s.dir[1] + d[1] * s.dir[0]) / (spec.half * 2) + 0.5,
        (d[0] * s.dir[0] + d[1] * s.dir[1]) / 8,
      ];
    };
    const quad = (
      key: string,
      a0: V2,
      a1: V2,
      b1: V2,
      b0: V2,
      lift: number,
      map: (p: V2) => V2,
      walkable = true,
    ) => {
      const A = at(a0, ya + lift);
      const B = at(a1, ya + lift);
      const C = at(b1, yb + lift);
      const D = at(b0, yb + lift);
      this.mesh.facing(key, [0, 1, 0], A, B, C, map(a0), map(a1), map(b1));
      this.mesh.facing(key, [0, 1, 0], A, C, D, map(a0), map(b1), map(b0));
      if (walkable && s.level === "ground") {
        this.surface.add(makeTri(a0, a1, b1, A[1], B[1], C[1]));
        this.surface.add(makeTri(a0, b1, b0, A[1], C[1], D[1]));
      }
    };
    quad(`road-${edge.type}`, from.ri, from.li, to.ri, to.li, 0, uv);
    if (spec.sidewalk > 0) {
      const walkUv = (p: V2): V2 => {
        const [u, v] = uv(p);
        return [(u * spec.half * 2) / 2, (v * 8) / 2];
      };
      quad("sidewalk", from.li, from.lo, to.ro, to.ri, CURB, walkUv);
      quad("sidewalk", from.ri, from.ro, to.lo, to.li, CURB, walkUv);
      const n = perp(s.dir);
      this.mesh.wall("curb", from.li, to.ri, ya, yb, ya + CURB, yb + CURB, [-n[0], -n[1]], 2);
      this.mesh.wall("curb", from.ri, to.li, ya, yb, ya + CURB, yb + CURB, n, 2);
      for (const arm of [from, to])
        if (this.network.junctions.get(arm.node.id)!.arms.length >= 3 && s.length > 9)
          this.crosswalk(s, arm);
    }
  }

  private crosswalk(s: Strip, arm: Arm) {
    const half = ROAD_TYPES[s.edge.type].half - 0.15;
    const t0 = 0.5 / s.length;
    const t1 = 3.3 / s.length;
    const corner = (t: number, side: number) => {
      const p = stripPoint(s, arm.start ? t : 1 - t, side);
      p[1] += 0.025;
      return p;
    };
    const stripes = half / 1.05;
    const [a, b, c, d] = [corner(t0, -half), corner(t0, half), corner(t1, half), corner(t1, -half)];
    this.mesh.facing("crosswalk", [0, 1, 0], a, b, c, [0, 0], [stripes, 0], [stripes, 1]);
    this.mesh.facing("crosswalk", [0, 1, 0], a, c, d, [0, 0], [stripes, 1], [0, 1]);
  }

  private junctionSurface(j: Junction) {
    const y = j.node.y;
    const walkable = Math.abs(this.depth(j)) <= GROUND_TOLERANCE;
    const centre = nodePos(j.node);
    const tri = (key: string, a: V2, b: V2, c: V2, h: number, tile: number) => {
      this.mesh.flat(key, at(a, h), at(b, h), at(c, h), 1, tile);
      if (walkable) this.surface.add(makeTri(a, b, c, h, h, h));
    };
    if (j.corners.length) {
      const rim: V2[] = [];
      j.arms.forEach((arm, i) => rim.push(arm.ri, ...j.corners[i].inner));
      rim.forEach((p, i) => tri("asphalt", centre, p, rim[(i + 1) % rim.length], y, 6));
      j.arms.forEach((arm, i) => {
        const next = j.arms[(i + 1) % j.arms.length];
        if (arm.outer === arm.inner && next.outer === next.inner) {
          // No sidewalks: asphalt out to the corner.
          const c = j.corners[i];
          for (let k = 0; k + 1 < c.inner.length; k++)
            tri("asphalt", c.outer, c.inner[k], c.inner[k + 1], y, 6);
          return;
        }
        const { outer, inner } = j.corners[i];
        const fan = [next.ro, next.ri, ...inner.slice(1, -1).reverse(), arm.li, arm.lo];
        for (let k = 0; k + 1 < fan.length; k++)
          tri("sidewalk", outer, fan[k], fan[k + 1], y + CURB, 2);
        for (let k = 0; k + 1 < inner.length; k++)
          this.mesh.wall(
            "curb",
            inner[k],
            inner[k + 1],
            y,
            y,
            y + CURB,
            y + CURB,
            sub(centre, inner[k]),
            2,
          );
      });
    }
    if (j.arms.length === 1 && j.arms[0].outer > j.arms[0].inner) {
      const a = j.arms[0];
      this.mesh.wall("curb", a.li, a.ri, y, y, y + CURB, y + CURB, a.dir, 2);
    }
  }

  // ---------- bridges, ramps, cuttings, tunnels ----------

  private stripStructure(s: Strip) {
    const { from, to } = s;
    const left: [V2, V2] = [from.lo, to.ro];
    const right: [V2, V2] = [from.ro, to.lo];
    const n = perp(s.dir);
    const lift = from.outer > from.inner ? CURB : 0;
    const ya = from.node.y + lift;
    const yb = to.node.y + lift;
    if (s.level === "tunnel") return this.tunnel(s, left, right);
    if (s.level === "cutting") {
      for (const [side, out] of [
        [left, [-n[0], -n[1]] as V2],
        [right, n],
      ] as const)
        this.cuttingWall(side[0], side[1], ya, yb, out);
      return;
    }
    const spans: [number, number][] = s.level === "sky" ? [[0, 1]] : this.waterSpans(s);
    for (const [t0, t1] of spans) {
      const y = (t: number) => lerp(ya, yb, t);
      for (const [side, out] of [
        [left, n],
        [right, [-n[0], -n[1]] as V2],
      ] as const) {
        const a = lerp2(side[0], side[1], t0);
        const b = lerp2(side[0], side[1], t1);
        this.parapet(a, b, y(t0), y(t1), out);
      }
      const q = (pair: [V2, V2], t: number) => at(lerp2(pair[0], pair[1], t), y(t) - lift - DECK);
      this.mesh.quadFlat("concrete", q(left, t0), q(left, t1), q(right, t1), q(right, t0), -1);
      this.pillars(s, t0, t1);
    }
    if (s.edge.bridge && s.level !== "ground") this.bridgeStyle(s, 0, 1);
    else if (s.edge.bridge) for (const [t0, t1] of spans) this.bridgeStyle(s, t0, t1);
  }

  /** The stretches of a ground-level street that run over water. */
  private waterSpans(s: Strip): [number, number][] {
    if (!this.waters.length || s.length < 1) return [];
    const box = boxOf(stripRing(s));
    if (!this.waters.some((w) => boxesTouch(w.box, box))) return [];
    const steps = Math.ceil(s.length / 1.5);
    const out: [number, number][] = [];
    let open: number | null = null;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wet = [-s.from.outer, 0, s.from.outer].some((side) => {
        const p = stripPoint(s, t, side);
        return this.inWater([p[0], p[2]]);
      });
      if (wet && open === null) open = Math.max(0, t - 1 / steps);
      if (open !== null && (!wet || i === steps)) {
        out.push([open, t]);
        open = null;
      }
    }
    return out;
  }

  /** Low wall along the edge of a deck, with the deck's side below it. */
  private parapet(a: V2, b: V2, ya: number, yb: number, out: V2) {
    const o = norm(out);
    const ia = add(a, o, -0.3);
    const ib = add(b, o, -0.3);
    this.mesh.wall("concrete", ia, ib, ya - 0.05, yb - 0.05, ya + PARAPET, yb + PARAPET, [
      -o[0],
      -o[1],
    ]);
    this.mesh.quadFlat(
      "concrete",
      at(ia, ya + PARAPET),
      at(ib, yb + PARAPET),
      at(b, yb + PARAPET),
      at(a, ya + PARAPET),
    );
    const steps = Math.max(1, Math.ceil(dist(a, b) / 4));
    const low = (t: number) => {
      const p = lerp2(a, b, t);
      const y = lerp(ya, yb, t) - CURB - DECK;
      const g = this.ground.at(...p);
      // A low ramp stands on the ground, a high one on pillars.
      return g !== null && y - g < 2 && !this.inWater(p) ? Math.min(y, g - 0.3) : y;
    };
    for (let i = 0; i < steps; i++) {
      const [t, u] = [i / steps, (i + 1) / steps];
      this.mesh.wall(
        "concrete",
        lerp2(a, b, t),
        lerp2(a, b, u),
        low(t),
        low(u),
        lerp(ya, yb, t) + PARAPET,
        lerp(ya, yb, u) + PARAPET,
        o,
      );
    }
  }

  private pillars(s: Strip, t0: number, t1: number) {
    const length = s.length * (t1 - t0);
    const count = Math.floor(length / 14);
    for (let i = 1; i <= count; i++) {
      const [x, y, z] = stripPoint(s, lerp(t0, t1, (i - 0.5) / count), 0);
      const p: V2 = [x, z];
      const water = this.inWater(p);
      const g = water ? water.bed : (this.ground.at(x, z) ?? this.surface.at(x, z));
      const wide = s.from.inner * 1.1;
      const n = perp(s.dir);
      if (g === null || y - DECK - g < 2.2) continue;
      if (
        !water &&
        s.level === "sky" &&
        [-1, 0, 1].some((k) => this.onStreet(add(p, n, k * wide * 0.5)))
      )
        continue;
      this.mesh.box("concrete", p, g - 0.5, y - DECK, 1.3, wide, s.dir);
      this.mesh.box("concrete", p, y - DECK - 0.7, y - DECK, 1.7, wide + 1.6, s.dir);
    }
  }

  private bridgeStyle(s: Strip, t0: number, t1: number) {
    const style = s.edge.bridge;
    const length = s.length * (t1 - t0);
    if (style === "beam" || length < 10) return;
    const point = (t: number, side: number, h: number): P3 => {
      const p = stripPoint(s, lerp(t0, t1, t), side);
      return [p[0], p[1] + h, p[2]];
    };
    for (const side of [-1, 1].map((k) => k * (s.from.outer + 0.25))) {
      if (style === "arch") {
        const rise = clamp(length * 0.2, 4, 16);
        const h = (t: number) => rise * 4 * t * (1 - t);
        const n = 12;
        for (let i = 0; i < n; i++) {
          this.mesh.beam(
            "steel",
            point(i / n, side, h(i / n)),
            point((i + 1) / n, side, h((i + 1) / n)),
            0.6,
          );
          if (i) this.mesh.beam("steel", point(i / n, side, 0), point(i / n, side, h(i / n)), 0.16);
        }
      } else {
        const towers = [0.2, 0.8];
        const top = clamp(length * 0.22, 8, 26);
        const cable = (t: number) =>
          t < towers[0]
            ? lerp(0.9, top, t / towers[0])
            : t > towers[1]
              ? lerp(top, 0.9, (t - towers[1]) / (1 - towers[1]))
              : 1.6 + (top - 1.6) * ((t - 0.5) / 0.3) ** 2;
        for (const t of towers) {
          const foot = point(t, side, 0);
          const p: V2 = [foot[0], foot[2]];
          const g =
            this.inWater(p)?.bed ?? this.ground.at(...p) ?? this.surface.at(...p) ?? foot[1];
          this.mesh.box("steel", p, g - 0.5, foot[1] + top + 0.6, 1, 1, s.dir);
        }
        const n = 20;
        for (let i = 0; i < n; i++) {
          this.mesh.beam(
            "steel",
            point(i / n, side, cable(i / n)),
            point((i + 1) / n, side, cable((i + 1) / n)),
            0.3,
          );
          if (i)
            this.mesh.beam("steel", point(i / n, side, 0), point(i / n, side, cable(i / n)), 0.1);
        }
      }
    }
    if (style === "suspension") {
      const top = clamp(length * 0.22, 8, 26);
      for (const t of [0.2, 0.8])
        this.mesh.beam(
          "steel",
          point(t, -s.from.outer - 0.25, top),
          point(t, s.from.outer + 0.25, top),
          0.9,
        );
    }
  }

  /** Retaining wall from a sunken street up to the ground beside it. */
  private cuttingWall(a: V2, b: V2, ya: number, yb: number, into: V2) {
    const steps = Math.max(1, Math.ceil(dist(a, b) / 4));
    const o = norm(into);
    const top = (t: number): [number, boolean] => {
      const p = add(lerp2(a, b, t), o, -0.15);
      const g = this.ground.at(...p);
      if (g !== null) return [g, true];
      const street = this.surface.at(...p);
      return [street === null ? lerp(ya, yb, t) : street - DECK, false];
    };
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const u = (i + 1) / steps;
      const [p, q] = [lerp2(a, b, t), lerp2(a, b, u)];
      const [[gp, railP], [gq, railQ]] = [top(t), top(u)];
      const [lowP, lowQ] = [lerp(ya, yb, t) - CURB, lerp(ya, yb, u) - CURB];
      if (gp < lowP && gq < lowQ) continue;
      const rail = railP && railQ && (gp - lowP > 0.6 || gq - lowQ > 0.6) ? PARAPET : 0;
      this.mesh.wall("bank", p, q, lowP, lowQ, gp + rail, gq + rail, o);
      if (rail) this.mesh.wall("concrete", p, q, gp, gq, gp + rail, gq + rail, [-o[0], -o[1]]);
    }
  }

  private tunnel(s: Strip, left: [V2, V2], right: [V2, V2]) {
    const ya = s.from.node.y;
    const yb = s.to.node.y;
    const n = perp(s.dir);
    this.mesh.wall("tunnel", left[0], left[1], ya, yb, ya + TUNNEL_H, yb + TUNNEL_H, [
      -n[0],
      -n[1],
    ]);
    this.mesh.wall("tunnel", right[0], right[1], ya, yb, ya + TUNNEL_H, yb + TUNNEL_H, n);
    this.mesh.quadFlat(
      "concrete",
      at(left[0], ya + TUNNEL_H),
      at(left[1], yb + TUNNEL_H),
      at(right[1], yb + TUNNEL_H),
      at(right[0], ya + TUNNEL_H),
      -1,
    );
    const count = Math.max(1, Math.round(s.length / 9));
    for (let i = 0; i < count; i++)
      for (const side of [-1, 1]) {
        const [x, y, z] = stripPoint(s, (i + 0.5) / count, side * s.from.inner * 0.6);
        this.mesh.box("lamp", [x, z], y + TUNNEL_H - 0.18, y + TUNNEL_H - 0.02, 2.4, 0.35, s.dir);
      }
  }

  private junctionStructure(j: Junction) {
    const d = this.depth(j);
    const y = j.node.y;
    const centre = nodePos(j.node);
    const level = (arm: Arm) => this.network.strips.get(arm.edge.id)!.level;
    const inside = d <= -PORTAL_DEPTH + 0.05;
    const aloft = d > GROUND_TOLERANCE || (d > -GROUND_TOLERANCE && !!this.inWater(centre));
    for (const arm of j.arms)
      if (
        level(arm) === "tunnel" &&
        (j.arms.length === 1 || j.arms.some((o) => level(o) !== "tunnel"))
      )
        this.mesh.wall2(
          "bank",
          arm.lo,
          arm.ro,
          y + TUNNEL_H,
          y + TUNNEL_H,
          j.node.g + PARAPET,
          j.node.g + PARAPET,
        );
    if (j.arms.length === 1) {
      const [arm] = j.arms;
      const out: V2 = [-arm.dir[0], -arm.dir[1]];
      if (inside)
        this.mesh.wall("tunnel", arm.lo, arm.ro, y, y, y + TUNNEL_H, y + TUNNEL_H, arm.dir);
      else if (d < -GROUND_TOLERANCE) this.cuttingWall(arm.lo, arm.ro, y + CURB, y + CURB, arm.dir);
      else if (d > GROUND_TOLERANCE) this.parapet(arm.lo, arm.ro, y + CURB, y + CURB, out);
      return;
    }
    if (!j.corners.length) return;
    const ring = junctionRing(j);
    j.arms.forEach((arm, i) => {
      const next = j.arms[(i + 1) % j.arms.length];
      const { outer } = j.corners[i];
      for (const [a, b] of [
        [arm.lo, outer],
        [outer, next.ro],
      ] as const) {
        if (dist(a, b) < 0.05) continue;
        const n = perp(norm(sub(b, a)));
        const mid = lerp2(a, b, 0.5);
        const out: V2 =
          (mid[0] - centre[0]) * n[0] + (mid[1] - centre[1]) * n[1] > 0 ? n : [-n[0], -n[1]];
        const lift = arm.outer > arm.inner || next.outer > next.inner ? CURB : 0;
        if (inside)
          this.mesh.wall("tunnel", a, b, y, y, y + TUNNEL_H, y + TUNNEL_H, [-out[0], -out[1]]);
        else if (aloft) this.parapet(a, b, y + lift, y + lift, out);
        else if (d < -GROUND_TOLERANCE)
          this.cuttingWall(a, b, y + lift, y + lift, [-out[0], -out[1]]);
      }
    });
    if (inside || aloft)
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length];
        const h = inside ? y + TUNNEL_H : y - DECK;
        this.mesh.flat("concrete", at(centre, h), at(p, h), at(q, h), -1);
      });
    if (d > 3 + DECK && !this.onStreet(centre)) {
      const g = this.inWater(centre)?.bed ?? this.ground.at(...centre);
      if (g !== null && g !== undefined)
        this.mesh.box("concrete", centre, g - 0.5, y - DECK, 2.4, 2.4);
    }
  }

  // ---------- ground and water ----------

  /** The open water of a town that isn't on dry land. */
  private openWater(): MultiPoly {
    if (!this.doc.land) return [];
    const { x0, z0, x1, z1 } = landBox(this.doc);
    const all: Ring = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ];
    return subtract([[all]], this.doc.land);
  }

  private findWater() {
    const sea = this.openWater();
    const drawn: { poly: MultiPoly; drop: number }[] = this.doc.waters
      .filter((w) => w.points.length >= (w.kind === "area" ? 3 : 2))
      .map((w) => ({
        poly: w.kind === "area" ? union([[w.points]]) : strokePolygons(w.points, w.width),
        drop: w.drop,
      }));
    for (const piece of union([...sea, ...drawn.flatMap((d) => d.poly)])) {
      const ring = piece[0];
      if (sea.length && intersect(sea, [piece]).length) {
        // Rivers that reach the open water are part of it.
        this.waters.push({
          poly: [piece],
          box: boxOf(ring),
          y: SEA_LEVEL,
          bed: SEA_LEVEL - WATER_DEPTH,
        });
        continue;
      }
      const bank = ring
        .map((p) => this.ground.at(...p) ?? this.surface.at(...p))
        .filter((h) => h !== null);
      const drop = Math.max(
        0.2,
        ...drawn.filter((d) => intersect(d.poly, [piece]).length).map((d) => d.drop),
      );
      const y = (bank.length ? Math.min(...bank) : 0) - drop;
      this.waters.push({ poly: [piece], box: boxOf(ring), y, bed: y - WATER_DEPTH });
    }
    for (const r of this.regions)
      if (r.surface === "water" && r.loop) {
        const y = Math.min(...r.loop.points.map((q) => q.y)) + Math.min(0, r.lift) - 0.7;
        const poly = subtract(r.poly, sea);
        if (poly.length)
          this.waters.push({ poly, box: boxOf(r.loop.ring), y, bed: y - WATER_DEPTH });
      }
  }

  private groundSurface() {
    const holes = [...this.waters.flatMap((w) => w.poly), ...this.cuttings].map((poly) => ({
      poly,
      box: boxOf(poly[0]),
    }));
    for (const r of this.regions) {
      if (r.surface !== "water")
        for (const t of r.tris) {
          const cut = holes
            .filter((h) => boxesTouch(h.box, t.box))
            .map((h) => clipToBox(h.poly, t.box))
            .filter((h) => h !== null);
          this.drape(r.surface, t, cut.length ? subtract([[[t.a, t.b, t.c]]], cut) : null, r.lift);
        }
      if (r.surface !== "water" && Math.abs(r.lift) > 0.02 && r.loop) {
        const pts = r.loop.points;
        pts.forEach((q, i) => {
          const n = pts[(i + 1) % pts.length];
          const out = perp(norm(sub(q.p, n.p)));
          this.mesh.wall(
            "bank",
            q.p,
            n.p,
            Math.min(q.y, q.y + r.lift),
            Math.min(n.y, n.y + r.lift),
            Math.max(q.y, q.y + r.lift),
            Math.max(n.y, n.y + r.lift),
            r.lift > 0 ? out : [-out[0], -out[1]],
          );
        });
      }
    }
  }

  /** Lays a piece of a ground triangle (or all of it) in that triangle's plane. */
  private drape(key: string, t: GroundTri, pieces: MultiPoly | null, lift: number, up = 1) {
    const point = (p: V2): P3 => at(p, triHeight(t, p) + lift);
    if (!pieces) {
      this.mesh.flat(key, at(t.a, t.ya + lift), at(t.b, t.yb + lift), at(t.c, t.yc + lift), up);
      return;
    }
    for (const poly of pieces)
      for (const q of triangulate(poly, () => 0))
        this.mesh.flat(key, point(q.a), point(q.b), point(q.c), up);
  }

  private waterSurface() {
    for (const w of this.waters) {
      const centre = boxOf(w.poly[0][0]);
      const mid: V2 = [(centre.x0 + centre.x1) / 2, (centre.z0 + centre.z1) / 2];
      for (const poly of w.poly) {
        for (const t of triangulate(poly, () => w.y)) {
          this.mesh.flat("water", at(t.a, w.y), at(t.b, w.y), at(t.c, w.y), 1, 8);
          this.mesh.flat("bed", at(t.a, w.bed), at(t.b, w.bed), at(t.c, w.bed), 1, 6);
        }
        for (const ring of poly) this.banks(ring, w, poly, mid);
      }
    }
  }

  private banks(ring: Ring, w: WaterBody, poly: Ring[], _mid: V2) {
    const edge = landBox(this.doc);
    // Open water runs on past the edge of the map.
    const offMap = (a: V2, b: V2) =>
      (a[0] === b[0] && (a[0] === edge.x0 || a[0] === edge.x1)) ||
      (a[1] === b[1] && (a[1] === edge.z0 || a[1] === edge.z1));
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (dist(a, b) < 0.02 || (this.doc.land && offMap(a, b))) return;
      const n = perp(norm(sub(b, a)));
      const probe = add(lerp2(a, b, 0.5), n, 0.05);
      const into: V2 = inMulti(probe, [poly]) ? n : [-n[0], -n[1]];
      const steps = Math.max(1, Math.ceil(dist(a, b) / 3));
      const top = (t: number) => {
        const p = add(lerp2(a, b, t), into, -0.05);
        const g = this.ground.at(...p);
        if (g !== null) return g;
        const street = this.surface.at(...p);
        return street === null ? w.y + 0.7 : street - 0.3;
      };
      for (let k = 0; k < steps; k++) {
        const [t, u] = [k / steps, (k + 1) / steps];
        this.mesh.wall("bank", lerp2(a, b, t), lerp2(a, b, u), w.bed, w.bed, top(t), top(u), into);
      }
    });
  }

  // ---------- jetties ----------

  private jetties() {
    const all = this.doc.jetties.map((j) => ({
      j,
      area: strokePolygons(j.points, j.width, false),
    }));
    all.forEach(({ j }, i) => {
      // Decks that cross differ by a hair, so that they don't flicker.
      const height = j.height - (i % 3) * 0.015;
      const { deck, ladders } = buildJetty({ ...j, height }, this.mesh, {
        waterAt: this.inWater,
        groundAt: (p) => this.surface.at(...p),
        taken: (p) => all.some((o) => o.j !== j && inMulti(p, o.area)),
      });
      for (const t of deck) this.decks.add(t);
      this.ladders.push(...ladders);
    });
  }

  // ---------- footpaths ----------

  private walks() {
    const wet = this.waters.flatMap((w) => w.poly);
    for (const surface of ["paving", "gravel", "planks"] as const) {
      const walks = this.doc.walks.filter((w) => w.surface === surface && w.points.length > 1);
      if (!walks.length) continue;
      let poly = union(walks.flatMap((w) => strokePolygons(w.points, w.width)));
      poly = subtract(poly, this.cuttings);
      const box = boxOf(poly.flatMap((p) => p[0]));
      const key = surface === "paving" ? "walk" : surface;
      for (const r of this.regions) {
        for (const t of r.tris) {
          if (!boxesTouch(t.box, box)) continue;
          const here = intersect([[[t.a, t.b, t.c]]], poly);
          if (!here.length) continue;
          const near = wet.map((w) => clipToBox(w, t.box)).filter((w) => w !== null);
          const over = r.surface === "water" ? here : intersect(here, near);
          const dry = r.surface === "water" ? [] : subtract(here, near);
          this.drape(key, t, dry, r.lift + 0.05);
          if (!over.length) continue;
          // Over water the same path becomes a plank bridge.
          const deck = r.surface === "water" ? 0 : r.lift;
          this.drape("planks", t, over, deck + 0.05);
          this.drape("planks", t, over, deck - 0.25, -1);
          for (const p of over)
            for (const ring of p)
              ring.forEach((a, i) => {
                const b = ring[(i + 1) % ring.length];
                const [ha, hb] = [triHeight(t, a) + deck, triHeight(t, b) + deck];
                this.mesh.wall2("planks", a, b, ha - 0.25, hb - 0.25, ha + 0.05, hb + 0.05);
              });
        }
      }
      for (const w of walks) this.footbridgeRails(w.points, w.width);
    }
  }

  private footbridgeRails(points: V2[], width: number) {
    const height = (p: V2) => this.ground.at(...p) ?? this.surface.at(...p);
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const n = perp(norm(sub(b, a)));
      const steps = Math.max(1, Math.round(dist(a, b) / 2));
      for (const side of [-1, 1]) {
        for (let k = 0; k < steps; k++) {
          const p = add(lerp2(a, b, k / steps), n, side * (width / 2 - 0.1));
          const q = add(lerp2(a, b, (k + 1) / steps), n, side * (width / 2 - 0.1));
          if (!this.inWater(p) && !this.inWater(q)) continue;
          const w = this.inWater(p) ?? this.inWater(q)!;
          const [hp, hq] = [height(p) ?? w.y + 0.7, height(q) ?? w.y + 0.7];
          this.mesh.beam("planks", [p[0], hp, p[1]], [p[0], hp + 1, p[1]], 0.14);
          this.mesh.beam("planks", [p[0], hp + 1, p[1]], [q[0], hq + 1, q[1]], 0.12);
        }
      }
    }
  }
}
