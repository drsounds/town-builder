import {
  GROUND_TOLERANCE,
  PORTAL_DEPTH,
  ROAD_TYPES,
  type RoadEdge,
  type RoadNode,
  type TownDoc,
  type V2,
  CURB,
} from "../doc/types";
import { at, type P3 } from "./MeshBuilder";
import {
  add,
  area,
  cross,
  dist,
  dot,
  lerp,
  norm,
  perp,
  sub,
  type MultiPoly,
  type Ring,
} from "./poly";

// Turns the road graph (nodes + edges) into exact outlines: how every street
// is cut where it meets others, the corners between them, and the enclosures
// the ground-level streets form.

/** One end of an edge, seen from its node. Left and right are along `dir`. */
export type Arm = {
  edge: RoadEdge;
  /** True at the edge's `a` end. */
  start: boolean;
  node: RoadNode;
  dir: V2;
  angle: number;
  /** Half width including the sidewalk, and of the asphalt alone. */
  outer: number;
  inner: number;
  cut: number;
  lo: V2;
  li: V2;
  ri: V2;
  ro: V2;
};

/** The corner between an arm's left side and the next arm's right side. */
export type Corner = { outer: V2; inner: V2[] };

export type Junction = {
  node: RoadNode;
  /** Counter-clockwise. */
  arms: Arm[];
  /** corners[i] sits between arms[i] and arms[i + 1]. */
  corners: Corner[];
  /** Two arms that meet in a plain bend, sharing their end points. */
  mitred: boolean;
};

/**
 * ground: takes part in enclosures. sky: bridges, skyroads and their ramps.
 * cutting: dips below the ground under open sky. tunnel: fully underground.
 */
export type EdgeLevel = "ground" | "sky" | "cutting" | "tunnel";

export type Strip = {
  edge: RoadEdge;
  level: EdgeLevel;
  from: Arm;
  to: Arm;
  dir: V2;
  /** Length between the two cuts, along the centre line. */
  length: number;
};

/** `along` is true where the border follows a street to the next point, not a corner or a dead end. */
export type LoopPoint = { p: V2; y: number; along?: boolean };
export type Loop = {
  points: LoopPoint[];
  ring: Ring;
  /** The same way around, along the centre lines. */
  centres: Ring;
  edges: Set<string>;
  /** True for the inside of a closed circuit of streets. */
  enclosure: boolean;
};

export type Network = {
  junctions: Map<string, Junction>;
  strips: Map<string, Strip>;
  loops: Loop[];
};

const offset = (n: RoadNode) => n.y - n.g;

export const edgeLevel = (a: RoadNode, b: RoadNode): EdgeLevel => {
  const lo = Math.min(offset(a), offset(b));
  const hi = Math.max(offset(a), offset(b));
  if (hi > GROUND_TOLERANCE) return "sky";
  if (lo >= -GROUND_TOLERANCE) return "ground";
  return hi <= -PORTAL_DEPTH + 0.05 ? "tunnel" : "cutting";
};

export const nodePos = (n: RoadNode): V2 => [n.x, n.z];

const lineCross = (p: V2, d: V2, q: V2, e: V2): number | null => {
  const k = cross(d, e);
  return Math.abs(k) < 0.05 ? null : cross(sub(q, p), e) / k;
};

const setMouth = (arm: Arm, cut: number) => {
  const p = add(nodePos(arm.node), arm.dir, cut);
  const n = perp(arm.dir);
  arm.cut = cut;
  arm.lo = add(p, n, arm.outer);
  arm.li = add(p, n, arm.inner);
  arm.ri = add(p, n, -arm.inner);
  arm.ro = add(p, n, -arm.outer);
};

/** Where arm i's left border meets arm j's right border, `hi` / `hj` out from the centre lines. */
const borderCross = (i: Arm, j: Arm, hi: number, hj: number) => {
  const p = nodePos(i.node);
  const a = add(p, perp(i.dir), hi);
  const b = add(p, perp(j.dir), -hj);
  const s = lineCross(a, i.dir, b, j.dir);
  if (s === null) return { point: add(a, sub(b, a), 0.5), s: 0, t: 0 };
  const point = add(a, i.dir, s);
  return { point, s, t: dot(sub(point, b), j.dir) };
};

const buildJunction = (node: RoadNode, arms: Arm[], lengths: Map<string, number>): Junction => {
  arms.sort((a, b) => a.angle - b.angle);
  const p = nodePos(node);
  if (arms.length === 1) {
    setMouth(arms[0], 0);
    return { node, arms, corners: [], mitred: false };
  }
  if (arms.length === 2) {
    const [i, j] = arms;
    const bend = dot(i.dir, j.dir);
    if (bend < -0.3 && i.edge.type === j.edge.type) {
      const point = (a: Arm, b: Arm, h: number): V2 => {
        const c = borderCross(a, b, h, h);
        return c.s === 0 && c.t === 0 ? add(p, perp(a.dir), h) : c.point;
      };
      i.cut = j.cut = 0;
      i.lo = j.ro = point(i, j, i.outer);
      i.li = j.ri = point(i, j, i.inner);
      j.lo = i.ro = point(j, i, i.outer);
      j.li = i.ri = point(j, i, i.inner);
      return { node, arms, corners: [], mitred: true };
    }
  }
  const n = arms.length;
  const cuts = arms.map(() => 0.5);
  const outers = arms.map((i, k) => {
    const j = arms[(k + 1) % n];
    const c = borderCross(i, j, i.outer, j.outer);
    const c2 = borderCross(i, j, i.inner, j.inner);
    cuts[k] = Math.max(cuts[k], c.s + 0.3, c2.s + 0.3);
    cuts[(k + 1) % n] = Math.max(cuts[(k + 1) % n], c.t + 0.3, c2.t + 0.3);
    return c;
  });
  arms.forEach((arm, k) => setMouth(arm, Math.min(cuts[k], lengths.get(arm.edge.id)! * 0.46)));
  const corners = arms.map((i, k): Corner => {
    const j = arms[(k + 1) % n];
    const reach = Math.max(i.outer, j.outer);
    const c = outers[k];
    const tooFar = Math.min(c.s, c.t) < -1.3 * reach;
    const bevel = (h: number) => add(p, norm(sub(perp(i.dir), perp(j.dir))), h);
    const outer = tooFar ? bevel(reach) : c.point;
    const ic = borderCross(i, j, i.inner, j.inner);
    const control = tooFar ? bevel(Math.max(i.inner, j.inner)) : ic.point;
    // Rounded curb: a quadratic curve from mouth to mouth.
    const inner: V2[] = [];
    for (let s = 0; s <= 4; s++) {
      const t = s / 4;
      const q: V2 = [0, 1].map(
        (m) => (1 - t) ** 2 * i.li[m] + 2 * t * (1 - t) * control[m] + t * t * j.ri[m],
      ) as V2;
      inner.push(q);
    }
    return { outer, inner };
  });
  return { node, arms, corners, mitred: false };
};

/** Height of the top of an arm's border: sidewalk if it has one, else the asphalt. */
export const borderLift = (arm: Arm) => (arm.outer > arm.inner ? CURB : 0);

export const buildNetwork = (doc: Pick<TownDoc, "nodes" | "edges">): Network => {
  const byNode = new Map<string, Arm[]>();
  const lengths = new Map<string, number>();
  const ends = new Map<string, [Arm, Arm]>();
  for (const edge of Object.values(doc.edges)) {
    const a = doc.nodes[edge.a];
    const b = doc.nodes[edge.b];
    if (!a || !b) continue;
    const length = dist(nodePos(a), nodePos(b));
    if (length < 0.05) continue;
    lengths.set(edge.id, length);
    const spec = ROAD_TYPES[edge.type];
    const arm = (node: RoadNode, other: RoadNode, start: boolean): Arm => {
      const dir = norm(sub(nodePos(other), nodePos(node)));
      const zero: V2 = [0, 0];
      const made: Arm = {
        edge,
        start,
        node,
        dir,
        angle: Math.atan2(dir[1], dir[0]),
        inner: spec.half,
        outer: spec.half + spec.sidewalk,
        cut: 0,
        lo: zero,
        li: zero,
        ri: zero,
        ro: zero,
      };
      const list = byNode.get(node.id);
      if (list) list.push(made);
      else byNode.set(node.id, [made]);
      return made;
    };
    ends.set(edge.id, [arm(a, b, true), arm(b, a, false)]);
  }

  const junctions = new Map<string, Junction>();
  for (const [id, arms] of byNode) junctions.set(id, buildJunction(doc.nodes[id], arms, lengths));

  const strips = new Map<string, Strip>();
  for (const [id, [from, to]] of ends)
    strips.set(id, {
      edge: from.edge,
      level: edgeLevel(from.node, to.node),
      from,
      to,
      dir: from.dir,
      length: lengths.get(id)! - from.cut - to.cut,
    });
  return { junctions, strips, loops: traceLoops(junctions, strips) };
};

/** Walks around every region the ground-level streets bound, along their outer borders. */
const traceLoops = (junctions: Map<string, Junction>, strips: Map<string, Strip>): Loop[] => {
  const onGround = (arm: Arm) => strips.get(arm.edge.id)?.level === "ground";
  const loops: Loop[] = [];
  const seen = new Set<Arm>();
  for (const junction of junctions.values()) {
    for (const first of junction.arms) {
      if (!onGround(first) || seen.has(first)) continue;
      const points: LoopPoint[] = [];
      const centres: Ring = [];
      const edges = new Set<string>();
      let arm = first;
      // Each round follows one street along its left side to its other end,
      // then goes around that corner to the next ground-level street.
      for (let guard = 0; guard < 20000; guard++) {
        seen.add(arm);
        edges.add(arm.edge.id);
        const strip = strips.get(arm.edge.id)!;
        const far = arm.start ? strip.to : strip.from;
        centres.push(nodePos(arm.node));
        points.push({ p: arm.lo, y: arm.node.y + borderLift(arm), along: true });
        points.push({ p: far.ro, y: far.node.y + borderLift(far) });
        const j = junctions.get(far.node.id)!;
        const n = j.arms.length;
        let k = j.arms.indexOf(far);
        for (let turn = 0; turn < n; turn++) {
          const prev = (k - 1 + n) % n;
          const next = j.arms[prev];
          const lift = Math.max(borderLift(next), borderLift(j.arms[k]));
          if (j.corners.length) points.push({ p: j.corners[prev].outer, y: j.node.y + lift });
          k = prev;
          if (onGround(next)) break;
          // A ramp leaves here: step across its mouth.
          points.push({ p: next.lo, y: j.node.y + borderLift(next) });
          points.push({ p: next.ro, y: j.node.y + borderLift(next) });
        }
        arm = j.arms[k];
        if (arm === first) break;
      }
      const tidy = points.filter((q, i) => dist(q.p, points[(i + 1) % points.length].p) > 0.01);
      const ring = tidy.map((q) => q.p);
      const turn = area(centres);
      const enclosure = turn > 1;
      if (ring.length < 3) continue;
      loops.push({ points: tidy, ring, centres, edges, enclosure });
    }
  }
  return loops;
};

/** The ground a loop's streets cover, as overlapping pieces. */
export const loopFootprint = (net: Network, loop: Loop): MultiPoly => {
  const out: MultiPoly = [];
  const nodes = new Set<string>();
  for (const id of loop.edges) {
    const s = net.strips.get(id)!;
    out.push([stripRing(s)]);
    nodes.add(s.from.node.id).add(s.to.node.id);
  }
  for (const id of nodes) {
    const j = net.junctions.get(id)!;
    const ring = junctionRing(j);
    ring.forEach((p, i) => out.push([[nodePos(j.node), p, ring[(i + 1) % ring.length]]]));
  }
  return out.filter((p) => Math.abs(area(p[0])) > 0.01);
};

/** The ground a strip covers, mouth to mouth. */
export const stripRing = (s: Strip): Ring => [s.from.ro, s.to.lo, s.to.ro, s.from.lo];

export const junctionRing = (j: Junction): Ring => {
  if (!j.corners.length) return [];
  const ring: Ring = [];
  j.arms.forEach((arm, i) => ring.push(arm.ro, arm.lo, j.corners[i].outer));
  return ring;
};

/** Point on a strip: `t` 0..1 from cut to cut, `side` meters to the left of its centre line. */
export const stripPoint = (s: Strip, t: number, side: number): P3 => {
  const a = add(nodePos(s.from.node), s.dir, s.from.cut);
  const p = add(add(a, s.dir, s.length * t), perp(s.dir), side);
  return at(p, lerp(s.from.node.y, s.to.node.y, t));
};
