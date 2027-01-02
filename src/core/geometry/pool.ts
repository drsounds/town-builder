import type { V2 } from "../doc/types";
import { triangulate } from "./ground";
import { at, MeshBuilder, type P3 } from "./MeshBuilder";
import { Kit, rgb } from "./objects";
import { add, area, boxOf, dist, lerp2, norm, perp, sub, subtract, type Ring } from "./poly";
import { outset } from "./buildings";

// A swimming pool in a floor: a tiled basin that hangs below it, its water,
// lamps under the surface and ladders to climb out on. Building space.

/** Heights of a pool: its edge, its water and its bottom. */
export type PoolLevels = { top: number; water: number; bed: number };
/** The water stands this much below the edge. */
export const POOL_RIM = 0.12;
/** Thickness of the basin. */
const SHELL = 0.12;
const COPING = 0.3;
const REACH = 1.1;

export const POOL_SHAPES = ["rect", "oval", "kidney"] as const;
export type PoolShape = (typeof POOL_SHAPES)[number];

/** The outline of a pool from corner to corner. */
export const poolOutline = (shape: PoolShape, a: V2, b: V2): V2[] => {
  const box = boxOf([a, b]);
  const c: V2 = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
  const [hx, hz] = [(box.x1 - box.x0) / 2, (box.z1 - box.z0) / 2];
  if (shape === "rect")
    return [
      [box.x0, box.z0],
      [box.x1, box.z0],
      [box.x1, box.z1],
      [box.x0, box.z1],
    ];
  return Array.from({ length: 28 }, (_, i): V2 => {
    const t = ((i + 0.5) / 28) * Math.PI * 2;
    const [x, z] = [Math.cos(t), Math.sin(t)];
    if (shape === "oval") return [c[0] + x * hx, c[1] + z * hz];
    // Pushed in on one long side, like a bean.
    const dent = Math.exp(-((hx >= hz ? x : z) ** 2) * 5) * 0.42;
    return hx >= hz
      ? [c[0] + x * hx, c[1] + (z < 0 ? z * (1 - dent) : z) * hz]
      : [c[0] + (x < 0 ? x * (1 - dent) : x) * hx, c[1] + z * hz];
  });
};

const ccw = (r: Ring): Ring => (area(r) > 0 ? r : [...r].reverse());
const sides = (r: Ring): [V2, V2][] => r.map((p, i) => [p, r[(i + 1) % r.length]]);

/** The ladders of a pool: where they stand at its edge, and the way to the water. */
export const poolLadders = (outline: Ring): { p: V2; out: V2 }[] => {
  const ring = ccw(outline);
  const box = boxOf(ring);
  // On the long sides, across from each other.
  const axis = box.x1 - box.x0 >= box.z1 - box.z0 ? 1 : 0;
  const mids = sides(ring)
    .map(([a, b]) => ({ p: lerp2(a, b, 0.5), out: perp(norm(sub(b, a))), l: dist(a, b) }))
    .filter((e) => e.l > 0.05);
  const by = (sign: number) =>
    mids.reduce((m, e) => (e.p[axis] * sign > m.p[axis] * sign ? e : m), mids[0]);
  return [by(1), by(-1)].map(({ p, out }) => ({ p, out }));
};
/** How far below the edge a ladder goes. */
export const ladderFoot = ({ water, bed }: PoolLevels) => Math.max(bed + 0.1, water - REACH);

export const poolMesh = (outline: Ring, h: PoolLevels, color: string): MeshBuilder => {
  const m = new MeshBuilder();
  const ring = ccw(outline);
  const tile = rgb(color);
  const upright = (key: string, [p, q]: [V2, V2], low: number, high: number, out: V2, hue: P3) => {
    const d: P3 = [out[0], 0, out[1]];
    const w = dist(p, q);
    const [a, b, c, e] = [at(p, low), at(q, low), at(q, high), at(p, high)];
    const t = high - low;
    m.facing(key, d, a, b, c, [0, 0], [w, 0], [w, t], hue);
    m.facing(key, d, a, c, e, [0, 0], [w, t], [0, t], hue);
  };
  const flat = (key: string, poly: Ring[], y: number, up: number, hue: P3, size = 1) => {
    const uv = (p: V2): V2 => [p[0] / size, p[1] / size];
    for (const t of triangulate(poly, () => y))
      m.facing(key, [0, up, 0], at(t.a, y), at(t.b, y), at(t.c, y), uv(t.a), uv(t.b), uv(t.c), hue);
  };
  for (const s of sides(ring)) {
    const into = perp(norm(sub(s[1], s[0])));
    upright("paper-tiles", s, h.bed, h.top + 0.02, into, tile);
  }
  flat("floor-tiles", [ring], h.bed, 1, tile);
  for (const poly of subtract([[outset(ring, COPING)]], [[ring]]))
    flat("floor-tiles", poly, h.top + 0.02, 1, [0.82, 0.84, 0.82]);
  for (const s of sides(outset(ring, COPING)))
    upright("plaster", s, h.top, h.top + 0.02, perp(norm(sub(s[0], s[1]))), [0.6, 0.62, 0.6]);

  // From below and beside, where it hangs into the floor underneath.
  const shell = outset(ring, SHELL);
  for (const s of sides(shell))
    upright(
      "plaster",
      s,
      h.bed - SHELL,
      h.top - 0.02,
      perp(norm(sub(s[0], s[1]))),
      [0.6, 0.6, 0.58],
    );
  flat("plaster", [shell], h.bed - SHELL, -1, [0.6, 0.6, 0.58], 4);

  flat("pool-water", [ring], h.water, 1, [1, 1, 1], 5);

  // Lamps in the walls, under the surface.
  for (const [a, b] of sides(ring)) {
    const l = dist(a, b);
    if (l < 1.4) continue;
    const into = perp(norm(sub(b, a)));
    const n = Math.max(1, Math.round(l / 3.5));
    for (let i = 0; i < n; i++) {
      const mid = add(lerp2(a, b, (i + 0.5) / n), into, 0.012);
      const d = norm(sub(b, a));
      const y = h.water - 0.45;
      upright("shade", [add(mid, d, -0.16), add(mid, d, 0.16)], y - 0.16, y, into, [0.75, 1, 1]);
    }
  }

  const foot = ladderFoot(h);
  for (const { p, out } of poolLadders(ring)) {
    const k = new Kit();
    const n = perp(out);
    const on = (o: number, side: number, y: number) => at(add(add(p, out, o), n, side), y);
    const steel = "#cfd6da";
    for (const side of [-0.26, 0.26]) {
      k.beam(steel, on(0.1, side, foot), on(0.1, side, h.top + 0.8), 0.05);
      k.beam(steel, on(0.1, side, h.top + 0.8), on(-0.4, side, h.top + 0.8), 0.05);
      k.beam(steel, on(-0.4, side, h.top + 0.8), on(-0.4, side, h.top), 0.05);
    }
    for (let y = foot + 0.15; y < h.top - 0.1; y += 0.28)
      k.beam(steel, on(0.1, -0.26, y), on(0.1, 0.26, y), 0.04);
    m.place(k.m);
  }
  return m;
};
