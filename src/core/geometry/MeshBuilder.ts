import type { V2 } from "../doc/types";

export type P3 = [x: number, y: number, z: number];
export const at = (p: V2, y: number): P3 => [p[0], y, p[1]];

export type MeshPart = { positions: number[]; uvs: number[]; colors: number[] };

/**
 * Collects triangles per material key. Not indexed, so every triangle keeps
 * its own normal: the faceted look of early 3D games.
 */
export class MeshBuilder {
  readonly parts = new Map<string, MeshPart>();

  private part(key: string) {
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { positions: [], uvs: [], colors: [] }));
    return p;
  }

  tri(key: string, a: P3, b: P3, c: P3, ua: V2, ub: V2, uc: V2, color?: P3) {
    const p = this.part(key);
    p.positions.push(...a, ...b, ...c);
    p.uvs.push(...ua, ...ub, ...uc);
    if (color) p.colors.push(...color, ...color, ...color);
  }

  /** A triangle turned to face along `dir`, whatever order its corners come in. */
  facing(key: string, dir: P3, a: P3, b: P3, c: P3, ua: V2, ub: V2, uc: V2, color?: P3) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n =
      (u[1] * v[2] - u[2] * v[1]) * dir[0] +
      (u[2] * v[0] - u[0] * v[2]) * dir[1] +
      (u[0] * v[1] - u[1] * v[0]) * dir[2];
    if (n >= 0) this.tri(key, a, b, c, ua, ub, uc, color);
    else this.tri(key, a, c, b, ua, uc, ub, color);
  }

  /** Flat polygon piece with map-like texture coordinates. */
  flat(key: string, a: P3, b: P3, c: P3, up = 1, tile = 4) {
    const uv = (p: P3): V2 => [p[0] / tile, p[2] / tile];
    this.facing(key, [0, up, 0], a, b, c, uv(a), uv(b), uv(c));
  }

  quadFlat(key: string, a: P3, b: P3, c: P3, d: P3, up = 1, tile = 4) {
    this.flat(key, a, b, c, up, tile);
    this.flat(key, a, c, d, up, tile);
  }

  /** Vertical wall over the line ab, facing `out`. */
  wall(
    key: string,
    a: V2,
    b: V2,
    lowA: number,
    lowB: number,
    topA: number,
    topB: number,
    out: V2,
    tile = 4,
  ) {
    if (topA - lowA < 0.005 && topB - lowB < 0.005) return;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / tile;
    const A = at(a, lowA);
    const B = at(b, lowB);
    const C = at(b, topB);
    const D = at(a, topA);
    const d: P3 = [out[0], 0, out[1]];
    const ua: V2 = [0, lowA / tile];
    const ub: V2 = [len, lowB / tile];
    const uc: V2 = [len, topB / tile];
    const ud: V2 = [0, topA / tile];
    this.facing(key, d, A, B, C, ua, ub, uc);
    this.facing(key, d, A, C, D, ua, uc, ud);
  }

  wall2(
    key: string,
    a: V2,
    b: V2,
    lowA: number,
    lowB: number,
    topA: number,
    topB: number,
    tile = 4,
  ) {
    const n: V2 = [-(b[1] - a[1]), b[0] - a[0]];
    this.wall(key, a, b, lowA, lowB, topA, topB, n, tile);
    this.wall(key, a, b, lowA, lowB, topA, topB, [-n[0], -n[1]], tile);
  }

  /** Box standing at p, turned so that its x axis runs along `dir`. */
  box(
    key: string,
    p: V2,
    y0: number,
    y1: number,
    sx: number,
    sz: number,
    dir: V2 = [1, 0],
    tile = 4,
  ) {
    const n: V2 = [-dir[1], dir[0]];
    const c = (i: number, j: number): V2 => [
      p[0] + (dir[0] * i * sx) / 2 + (n[0] * j * sz) / 2,
      p[1] + (dir[1] * i * sx) / 2 + (n[1] * j * sz) / 2,
    ];
    const r = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
    const outs: V2[] = [[-n[0], -n[1]], dir, n, [-dir[0], -dir[1]]];
    for (let i = 0; i < 4; i++) this.wall(key, r[i], r[(i + 1) % 4], y0, y0, y1, y1, outs[i], tile);
    this.quadFlat(key, at(r[0], y1), at(r[1], y1), at(r[2], y1), at(r[3], y1), 1, tile);
    this.quadFlat(key, at(r[0], y0), at(r[1], y0), at(r[2], y0), at(r[3], y0), -1, tile);
  }

  /** Takes over another mesh, turned by `ry` and moved, as three.js would. */
  place(from: MeshBuilder, x = 0, y = 0, z = 0, ry = 0) {
    const [c, s] = [Math.cos(ry), Math.sin(ry)];
    for (const [key, { positions: p, uvs, colors }] of from.parts) {
      const to = this.part(key);
      for (let i = 0; i < p.length; i += 3)
        to.positions.push(x + p[i] * c + p[i + 2] * s, y + p[i + 1], z - p[i] * s + p[i + 2] * c);
      for (const u of uvs) to.uvs.push(u);
      for (const k of colors) to.colors.push(k);
    }
    return this;
  }

  /** Square beam between two points. */
  beam(key: string, a: P3, b: P3, size: number) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const t = [d[0] / l, d[1] / l, d[2] / l];
    const h = Math.hypot(t[0], t[2]);
    const s: P3 = h > 1e-3 ? [-t[2] / h, 0, t[0] / h] : [1, 0, 0];
    const u: P3 = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
    const k = size / 2;
    const c = (p: P3, i: number, j: number): P3 => [
      p[0] + (s[0] * i + u[0] * j) * k,
      p[1] + (s[1] * i + u[1] * j) * k,
      p[2] + (s[2] * i + u[2] * j) * k,
    ];
    const signs: V2[] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let i = 0; i < 4; i++) {
      const [p, q] = [signs[i], signs[(i + 1) % 4]];
      const o: P3 = [0, 1, 2].map((m) => s[m] * (p[0] + q[0]) + u[m] * (p[1] + q[1])) as P3;
      const [A, B, C, D] = [c(a, ...p), c(a, ...q), c(b, ...q), c(b, ...p)];
      this.facing(key, o, A, B, C, [0, 0], [size / 4, 0], [size / 4, l / 4]);
      this.facing(key, o, A, C, D, [0, 0], [size / 4, l / 4], [0, l / 4]);
    }
  }
}

/** A box turned around the y axis: its middle on the map and half its size. */
export type CutBox = {
  x: number;
  z: number;
  ry: number;
  hx: number;
  hz: number;
  y0: number;
  y1: number;
};

/** The mesh without what is inside the boxes, such as a facade with its door openings. */
export const cutBoxes = (mesh: MeshBuilder, boxes: CutBox[]): MeshBuilder => {
  if (!boxes.length) return mesh;
  const out = new MeshBuilder();
  const planes = boxes.map((b): [P3, number][] => {
    const [c, s] = [Math.cos(b.ry), Math.sin(b.ry)];
    const u = b.x * c - b.z * s;
    const v = b.x * s + b.z * c;
    return [
      [[c, 0, -s], u + b.hx],
      [[-c, 0, s], b.hx - u],
      [[s, 0, c], v + b.hz],
      [[-s, 0, -c], b.hz - v],
      [[0, 1, 0], b.y1],
      [[0, -1, 0], -b.y0],
    ];
  });
  // A corner is x, y, z, u, v.
  type Corner = number[];
  const over = (p: Corner, [n, d]: [P3, number]) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d;
  const split = (poly: Corner[], plane: [P3, number]) => {
    const inside: Corner[] = [];
    const outside: Corner[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const [a, b] = [over(p, plane), over(q, plane)];
      if (a <= 0) inside.push(p);
      if (a >= 0) outside.push(p);
      if (a * b < 0) {
        const m = p.map((v, k) => v + ((q[k] - v) * a) / (a - b));
        inside.push(m);
        outside.push(m);
      }
    });
    return [inside, outside];
  };
  for (const [key, { positions: p, uvs, colors }] of mesh.parts)
    for (let i = 0; i < p.length / 9; i++) {
      let polys: Corner[][] = [
        [0, 1, 2].map((k) => {
          const a = i * 9 + k * 3;
          const t = i * 6 + k * 2;
          return [p[a], p[a + 1], p[a + 2], uvs[t], uvs[t + 1]];
        }),
      ];
      for (const box of planes)
        polys = polys.flatMap((poly) => {
          if (box.some((pl) => poly.every((c) => over(c, pl) >= -1e-6))) return [poly];
          const kept: Corner[][] = [];
          let rest = poly;
          for (const pl of box) {
            const [inside, outside] = split(rest, pl);
            if (outside.length > 2) kept.push(outside);
            rest = inside;
            if (rest.length < 3) break;
          }
          return kept;
        });
      const color = colors.length ? (colors.slice(i * 9, i * 9 + 3) as P3) : undefined;
      for (const poly of polys)
        for (let k = 1; k + 1 < poly.length; k++) {
          const [a, b, c] = [poly[0], poly[k], poly[k + 1]];
          out.tri(
            key,
            a.slice(0, 3) as P3,
            b.slice(0, 3) as P3,
            c.slice(0, 3) as P3,
            [a[3], a[4]],
            [b[3], b[4]],
            [c[3], c[4]],
            color,
          );
        }
    }
  return out;
};
