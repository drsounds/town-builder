import type { TownGeometry } from "../geometry/buildTown";
import { add, dist, norm, perp, project, sub } from "../geometry/poly";
import { nodePos } from "../geometry/network";
import type { V2 } from "../doc/types";

export type SnapKind = "node" | "edge" | "corner" | "border" | "curb" | "grid" | "free";
export type Snap = {
  x: number;
  z: number;
  kind: SnapKind;
  /** Height of the street snapped to, if any. */
  y?: number;
  /** Direction to face the street, for borders and curbs. */
  yaw?: number;
  /** Along the street. */
  dir?: V2;
  id?: string;
};

export type SnapTo = {
  nodes?: boolean;
  centres?: boolean;
  borders?: boolean;
  curbs?: boolean;
  grid?: number;
};

/** Yaw that turns an object's +x axis towards a ground direction. */
export const yawOf = (d: V2) => 0 - Math.atan2(d[1], d[0]);

/** Finds the street vertex, edge or grid point next to a ground point. */
export const snapPoint = (
  town: TownGeometry,
  p: V2,
  y: number,
  radius: number,
  to: SnapTo,
): Snap => {
  const { strips, junctions } = town.network;
  const near = (h: number) => Math.abs(h - y) < 3;
  let best: Snap | null = null;
  let d = Infinity;
  const offer = (q: V2, kind: SnapKind, reach: number, bias: number, rest: Partial<Snap>) => {
    const k = dist(p, q);
    if (k > reach || k * bias >= d) return;
    d = k * bias;
    best = { x: q[0], z: q[1], kind, ...rest };
  };
  if (to.nodes)
    for (const j of junctions.values())
      if (near(j.node.y))
        offer(nodePos(j.node), "node", radius * 1.3, 0.35, {
          y: j.node.y,
          id: j.node.id,
          // The end of a street: onward from it.
          ...(j.arms.length === 1 ? { dir: [-j.arms[0].dir[0], -j.arms[0].dir[1]] as V2 } : {}),
        });
  if (to.borders)
    for (const j of junctions.values()) {
      if (!near(j.node.y)) continue;
      for (const c of j.corners) offer(c.outer, "corner", radius, 0.4, { y: j.node.y });
      for (const a of j.arms) {
        offer(a.lo, "corner", radius * 0.7, 0.6, { y: j.node.y });
        offer(a.ro, "corner", radius * 0.7, 0.6, { y: j.node.y });
      }
    }
  for (const s of strips.values()) {
    const a = nodePos(s.from.node);
    const b = nodePos(s.to.node);
    const hit = project(p, a, b);
    const h = s.from.node.y + (s.to.node.y - s.from.node.y) * hit.t;
    if (hit.d > radius + s.from.outer + 1 || !near(h)) continue;
    if (to.centres) {
      const length = dist(a, b);
      const step = to.grid || 0;
      const t =
        step && length > step * 2
          ? Math.min(length, Math.round((hit.t * length) / step) * step) / length
          : hit.t;
      offer(add(a, sub(b, a), t), "edge", Math.max(radius, s.from.outer) + step, 1, {
        y: s.from.node.y + (s.to.node.y - s.from.node.y) * t,
        id: s.edge.id,
        dir: s.dir,
      });
    }
    if (to.borders || to.curbs) {
      const n = perp(s.dir);
      const lines: [V2, V2, number][] = [
        [s.from.lo, s.to.ro, -1],
        [s.from.ro, s.to.lo, 1],
      ];
      for (const [u, v, sign] of lines) {
        const face = norm([n[0] * sign, n[1] * sign]);
        if (to.borders)
          offer(project(p, u, v).q, "border", radius, 1, {
            y: h,
            yaw: yawOf(face),
            dir: s.dir,
            id: s.edge.id,
          });
        if (to.curbs && s.from.outer > s.from.inner) {
          // Half a meter in from the curb: where lamps and hydrants stand.
          const inset = s.from.outer - s.from.inner - 0.5;
          const q = project(p, add(u, face, inset), add(v, face, inset)).q;
          offer(q, "curb", radius + 1, 0.9, { y: h, yaw: yawOf(face), dir: s.dir, id: s.edge.id });
        }
      }
    }
  }
  if (best) return best;
  const g = to.grid ?? 0;
  return g
    ? { x: Math.round(p[0] / g) * g, z: Math.round(p[1] / g) * g, kind: "grid" }
    : { x: p[0], z: p[1], kind: "free" };
};
