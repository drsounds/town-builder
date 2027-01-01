import {
  GROUND_TOLERANCE,
  newId,
  PORTAL_DEPTH,
  type BridgeStyle,
  type RoadNode,
  type RoadType,
  type TownDoc,
  type V2,
} from "./types";
import { nodePos } from "../geometry/network";
import { dist, lerp, project, segmentCross } from "../geometry/poly";

// Edits to the road graph. Every function changes the draft it is given and
// keeps the graph planar per level: streets that cross at the same height get
// a shared crossing, streets that pass over or under each other don't.

export type RoadPoint = { x: number; z: number; y: number; g: number };

/** Streets closer in height than this meet instead of passing over each other. */
const SAME_LEVEL = 2.5;
const MERGE = 1.2;

const pos = (p: { x: number; z: number }): V2 => [p.x, p.z];

const findNode = (doc: TownDoc, p: RoadPoint) => {
  let best: RoadNode | null = null;
  let d = MERGE;
  for (const n of Object.values(doc.nodes)) {
    const k = dist(pos(n), pos(p));
    if (k < d && Math.abs(n.y - p.y) < SAME_LEVEL) {
      best = n;
      d = k;
    }
  }
  return best;
};

/** Splits an edge at a fraction of its length and returns the new node. */
export const splitEdge = (doc: TownDoc, edgeId: string, t: number): RoadNode => {
  const e = doc.edges[edgeId];
  const a = doc.nodes[e.a];
  const b = doc.nodes[e.b];
  const node: RoadNode = {
    id: newId("n"),
    x: lerp(a.x, b.x, t),
    z: lerp(a.z, b.z, t),
    y: lerp(a.y, b.y, t),
    g: lerp(a.g, b.g, t),
  };
  doc.nodes[node.id] = node;
  delete doc.edges[edgeId];
  for (const [p, q] of [
    [e.a, node.id],
    [node.id, e.b],
  ]) {
    const id = newId("e");
    doc.edges[id] = { ...e, id, a: p, b: q };
  }
  return doc.nodes[node.id];
};

const nodeAt = (doc: TownDoc, p: RoadPoint): RoadNode => {
  const near = findNode(doc, p);
  if (near) return near;
  for (const e of Object.values(doc.edges)) {
    const a = doc.nodes[e.a];
    const b = doc.nodes[e.b];
    const hit = project(pos(p), pos(a), pos(b));
    if (hit.d < MERGE && Math.abs(lerp(a.y, b.y, hit.t) - p.y) < SAME_LEVEL)
      return splitEdge(doc, e.id, hit.t);
  }
  const node: RoadNode = { id: newId("n"), x: p.x, z: p.z, y: p.y, g: p.g };
  doc.nodes[node.id] = node;
  return doc.nodes[node.id];
};

const linked = (doc: TownDoc, a: string, b: string) =>
  Object.values(doc.edges).find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));

export const addSegment = (
  doc: TownDoc,
  a: RoadPoint,
  b: RoadPoint,
  type: RoadType,
  bridge?: BridgeStyle,
) => {
  const from = nodeAt(doc, a);
  const to = nodeAt(doc, b);
  if (from.id === to.id) return;
  const p = nodePos(from);
  const q = nodePos(to);
  const stops: { id: string; t: number }[] = [
    { id: from.id, t: 0 },
    { id: to.id, t: 1 },
  ];
  for (const e of Object.values(doc.edges)) {
    if ([e.a, e.b].some((id) => id === from.id || id === to.id)) continue;
    const c = doc.nodes[e.a];
    const d = doc.nodes[e.b];
    const hit = segmentCross(p, q, nodePos(c), nodePos(d));
    if (!hit) continue;
    if (Math.abs(lerp(from.y, to.y, hit.t) - lerp(c.y, d.y, hit.u)) >= SAME_LEVEL) continue;
    const length = dist(nodePos(c), nodePos(d));
    const end =
      hit.u * length < MERGE ? c : (1 - hit.u) * length < MERGE ? d : splitEdge(doc, e.id, hit.u);
    stops.push({ id: end.id, t: hit.t });
  }
  for (const n of Object.values(doc.nodes)) {
    if (stops.some((s) => s.id === n.id)) continue;
    const hit = project(nodePos(n), p, q);
    if (
      hit.d < MERGE &&
      hit.t > 0 &&
      hit.t < 1 &&
      Math.abs(lerp(from.y, to.y, hit.t) - n.y) < SAME_LEVEL
    )
      stops.push({ id: n.id, t: hit.t });
  }
  stops.sort((s, t) => s.t - t.t);
  for (let i = 0; i + 1 < stops.length; i++) {
    const [m, n] = [stops[i].id, stops[i + 1].id];
    if (m === n) continue;
    const old = linked(doc, m, n);
    if (old) {
      old.type = type;
      if (bridge) old.bridge = bridge;
      continue;
    }
    const id = newId("e");
    doc.edges[id] = { id, a: m, b: n, type, ...(bridge ? { bridge } : {}) };
  }
};

export const addRoad = (doc: TownDoc, points: RoadPoint[], type: RoadType) => {
  for (let i = 0; i + 1 < points.length; i++) addSegment(doc, points[i], points[i + 1], type);
  normalizeRoads(doc);
};

/** A bridge that climbs from both banks to `clearance` above the higher one. */
export const addBridge = (
  doc: TownDoc,
  a: RoadPoint,
  b: RoadPoint,
  clearance: number,
  type: RoadType,
  style: BridgeStyle,
) => {
  const length = dist(pos(a), pos(b));
  if (clearance < 0.5) {
    addSegment(doc, a, b, type, style);
  } else {
    const top = Math.max(a.y, b.y) + clearance;
    const mid = (t: number, g: number): RoadPoint => ({
      x: lerp(a.x, b.x, t),
      z: lerp(a.z, b.z, t),
      y: top,
      g,
    });
    // Ramps no steeper than about 15 % unless the bridge is too short for it.
    const ramp = Math.min(0.35, (clearance * 7) / length);
    const c = mid(ramp, lerp(a.g, b.g, ramp));
    const d = mid(1 - ramp, lerp(a.g, b.g, 1 - ramp));
    addSegment(doc, a, c, type);
    addSegment(doc, c, d, type, style);
    addSegment(doc, d, b, type);
  }
  normalizeRoads(doc);
};

/** Drops loose nodes and splits streets where they go underground, so that every tunnel has a mouth. */
export const normalizeRoads = (doc: TownDoc) => {
  for (const e of Object.values(doc.edges)) {
    const a = doc.nodes[e.a];
    const b = doc.nodes[e.b];
    if (!a || !b || a === b) {
      delete doc.edges[e.id];
      continue;
    }
    const da = a.y - a.g;
    const db = b.y - b.g;
    const cross = (level: number) => {
      const t = (level - da) / (db - da);
      return t > 0.02 && t < 0.98 ? t : null;
    };
    const dips = Math.min(da, db) < -PORTAL_DEPTH - 0.1 && Math.max(da, db) > -PORTAL_DEPTH + 0.1;
    const t = dips ? cross(-PORTAL_DEPTH) : null;
    // From a skyroad straight into the ground: touch down in between first.
    const through =
      Math.min(da, db) < -GROUND_TOLERANCE && Math.max(da, db) > GROUND_TOLERANCE ? cross(0) : null;
    if (through !== null) {
      splitEdge(doc, e.id, through);
      normalizeRoads(doc);
      return;
    }
    if (t !== null) splitEdge(doc, e.id, t);
  }
  const used = new Set(Object.values(doc.edges).flatMap((e) => [e.a, e.b]));
  for (const id of Object.keys(doc.nodes)) if (!used.has(id)) delete doc.nodes[id];
};

export const removeEdge = (doc: TownDoc, id: string) => {
  const e = doc.edges[id];
  if (!e) return;
  delete doc.edges[id];
  normalizeRoads(doc);
  // A bend left over between two streets in a straight line melts away again.
  for (const n of [e.a, e.b]) mergeStraight(doc, n);
};

const mergeStraight = (doc: TownDoc, nodeId: string) => {
  const n = doc.nodes[nodeId];
  if (!n) return;
  const arms = Object.values(doc.edges).filter((e) => e.a === nodeId || e.b === nodeId);
  if (arms.length !== 2 || arms[0].type !== arms[1].type || arms[0].bridge !== arms[1].bridge)
    return;
  const [p, q] = arms.map((e) => doc.nodes[e.a === nodeId ? e.b : e.a]);
  const hit = project(nodePos(n), nodePos(p), nodePos(q));
  const flat = (k: "y" | "g") => Math.abs(lerp(p[k], q[k], hit.t) - n[k]) < 0.05;
  if (hit.d > 0.05 || !flat("y") || !flat("g") || linked(doc, p.id, q.id)) return;
  doc.edges[arms[0].id] = { ...arms[0], a: p.id, b: q.id };
  delete doc.edges[arms[1].id];
  delete doc.nodes[nodeId];
};

export const removeNode = (doc: TownDoc, id: string) => {
  for (const e of Object.values(doc.edges)) if (e.a === id || e.b === id) delete doc.edges[e.id];
  normalizeRoads(doc);
};
