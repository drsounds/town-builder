import type { V2 } from "../doc/types";
import { ROAD_TYPES } from "../doc/types";
import type { P3 } from "../geometry/MeshBuilder";
import { inMulti, inRing, project, strokePolygons, union } from "../geometry/poly";
import { footprintWorld } from "../doc/objectOps";
import { stripRing } from "../geometry/network";
import { town, type Selection } from "../store";
import type { ToolPointer } from "../apps/types";
import type { Engine } from "./Engine";

/** Everything under the pointer: objects first, then street corners, streets, paths and water. */
export const pickAt = (engine: Engine, p: ToolPointer, withNodes = true): Selection => {
  const doc = town.get();
  const hit = engine.view.pick(p.ray);
  const ground = p.point.distanceTo(engine.camera.position);
  if (hit && hit.distance < ground + 0.5) return { kind: "object", id: hit.id };
  const at: V2 = [p.point.x, p.point.z];
  const { strips } = engine.view.town.network;
  if (withNodes) {
    let best: string | null = null;
    let d = p.reach * 1.2;
    for (const n of Object.values(doc.nodes)) {
      const k = Math.hypot(n.x - at[0], n.z - at[1]) + Math.abs(n.y - p.point.y) * 0.5;
      if (k < d) {
        d = k;
        best = n.id;
      }
    }
    if (best) return { kind: "node", id: best };
  }
  let edge: string | null = null;
  let gap = 2.5;
  for (const s of strips.values()) {
    const t = project(at, [s.from.node.x, s.from.node.z], [s.to.node.x, s.to.node.z]);
    const y = s.from.node.y + (s.to.node.y - s.from.node.y) * t.t;
    const k = Math.abs(y - p.point.y);
    if (k < gap && (inRing(at, stripRing(s)) || t.d < ROAD_TYPES[s.edge.type].half)) {
      gap = k;
      edge = s.edge.id;
    }
  }
  if (edge) return { kind: "edge", id: edge };
  const jetty = doc.jetties.find((j) =>
    j.points.some((q, i) => i > 0 && project(at, j.points[i - 1], q).d < j.width / 2 + 0.3),
  );
  if (jetty) return { kind: "jetty", id: jetty.id };
  const walk = doc.walks.find((w) =>
    w.points.some((q, i) => i > 0 && project(at, w.points[i - 1], q).d < w.width / 2 + 0.3),
  );
  if (walk) return { kind: "walk", id: walk.id };
  const water = doc.waters.find((w) =>
    inMulti(at, w.kind === "area" ? union([[w.points]]) : strokePolygons(w.points, w.width)),
  );
  return water ? { kind: "water", id: water.id } : null;
};

/** Outlines a selection in the overlay. */
export const highlight = (engine: Engine, s: Selection, color = "#ffd23f") => {
  const o = engine.overlay;
  o.clearOutline();
  if (!s) return;
  const doc = town.get();
  const y = (x: number, z: number) => engine.view.groundAt(x, z);
  const loop = (pts: V2[], lift: number, height?: number) =>
    o.line(
      [...pts, pts[0]].map((p): P3 => [p[0], (height ?? y(...p)) + lift, p[1]]),
      color,
      true,
    );
  switch (s.kind) {
    case "object": {
      const t = doc.objects.find((k) => k.id === s.id);
      if (!t) return;
      if (t.type === "building") {
        const ring = footprintWorld(t);
        const base = y(t.x, t.z) + t.y;
        loop(ring, 0.25, base);
      } else {
        const r = Math.max(1, Math.max(t.sx, t.sz) * (t.type === "shape" ? 0.75 : 1.4));
        const ring = Array.from({ length: 16 }, (_, i): V2 => [
          t.x + Math.cos((i / 8) * Math.PI) * r,
          t.z + Math.sin((i / 8) * Math.PI) * r,
        ]);
        loop(ring, 0.2, y(t.x, t.z) + t.y);
      }
      return;
    }
    case "node": {
      const n = doc.nodes[s.id];
      if (n) o.handle([n.x, n.y + 0.4, n.z], color);
      return;
    }
    case "edge": {
      const e = engine.view.town.network.strips.get(s.id);
      if (!e) return;
      const [a, b] = [e.from.node, e.to.node];
      o.ribbon(
        [
          [a.x, a.y + 0.2, a.z],
          [b.x, b.y + 0.2, b.z],
        ],
        e.from.outer * 2,
        color,
        0.3,
        true,
      );
      for (const n of [a, b]) o.handle([n.x, n.y + 0.4, n.z], "#4fd1ff");
      return;
    }
    case "jetty":
    case "walk": {
      const w = (s.kind === "walk" ? doc.walks : doc.jetties).find((k) => k.id === s.id);
      if (w)
        o.ribbon(
          w.points.map((p): P3 => [p[0], y(...p) + 0.2, p[1]]),
          w.width,
          color,
          0.5,
          true,
        );
      return;
    }
    case "water": {
      const w = doc.waters.find((k) => k.id === s.id);
      if (!w) return;
      if (w.kind === "area") loop(w.points, 0.2);
      else
        o.ribbon(
          w.points.map((p): P3 => [p[0], y(...p) + 0.2, p[1]]),
          w.width,
          color,
          0.3,
          true,
        );
    }
  }
};
