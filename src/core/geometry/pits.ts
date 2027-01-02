import type { V2 } from "../doc/types";
import { triangulate } from "./ground";
import { MeshBuilder, type P3 } from "./MeshBuilder";
import { boxesTouch, boxOf, subtract, type Ring } from "./poly";

/** What a basement or a pool takes out of the ground at about this height. */
export type Pit = { ring: Ring; y: number };

/** How far above and below a building's foot the ground may lie. */
const SLOPE = 5;
/** Ground cut by one of these would show what is under the town's water. */
const WATERY = new Set(["water", "bed"]);

/** The ground without its pits. Walls and what is far above or below stay whole. */
export const cutPits = (mesh: MeshBuilder, pits: Pit[]): MeshBuilder => {
  if (!pits.length) return mesh;
  const holes = pits.map((p) => ({ ...p, box: boxOf(p.ring) }));
  const out = new MeshBuilder();
  for (const [key, part] of mesh.parts) {
    const { positions: p, uvs, colors } = part;
    const cut = WATERY.has(key) ? [] : holes;
    // Most triangles are far from every pit.
    const hit = new Map<number, typeof holes>();
    for (let i = 0; i < p.length; i += 9) {
      const ring: Ring = [
        [p[i], p[i + 2]],
        [p[i + 3], p[i + 5]],
        [p[i + 6], p[i + 8]],
      ];
      const box = boxOf(ring);
      const y = (p[i + 1] + p[i + 4] + p[i + 7]) / 3;
      const near = cut.filter((h) => Math.abs(h.y - y) < SLOPE && boxesTouch(h.box, box));
      if (near.length && Math.abs(twice(ring)) > 1e-3) hit.set(i, near);
    }
    if (!hit.size) {
      out.parts.set(key, part);
      continue;
    }
    for (let i = 0; i < p.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k) => p.slice(i + k, i + k + 3) as P3);
      const u = [0, 2, 4].map((k) => uvs.slice((i / 9) * 6 + k, (i / 9) * 6 + k + 2) as V2);
      const color = colors.length ? (colors.slice(i, i + 3) as P3) : undefined;
      const near = hit.get(i);
      if (!near) {
        out.tri(key, a, b, c, u[0], u[1], u[2], color);
        continue;
      }
      const ring: Ring = [a, b, c].map((q): V2 => [q[0], q[2]]);
      const whole = twice(ring);
      const at = (q: V2): { p: P3; u: V2 } => {
        const s = twice([ring[0], q, ring[2]]) / whole;
        const t = twice([ring[0], ring[1], q]) / whole;
        const mix = (x: number, y: number, z: number) => x + (y - x) * s + (z - x) * t;
        return {
          p: [q[0], mix(a[1], b[1], c[1]), q[1]],
          u: [mix(u[0][0], u[1][0], u[2][0]), mix(u[0][1], u[1][1], u[2][1])],
        };
      };
      const up = whole < 0 ? 1 : -1;
      const left = subtract(
        [[ring]],
        near.map((h) => [h.ring]),
      );
      for (const poly of left)
        for (const t of triangulate(poly, () => 0)) {
          const [x, y, z] = [at(t.a), at(t.b), at(t.c)];
          out.facing(key, [0, up, 0], x.p, y.p, z.p, x.u, y.u, z.u, color);
        }
    }
  }
  return out;
};

/** Twice the area of a triangle, with its sign. */
const twice = ([a, b, c]: V2[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
