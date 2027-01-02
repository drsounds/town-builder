import * as THREE from "three";
import type { Building, V2 } from "../doc/types";
import { floorsOf, type Storey } from "../geometry/buildings";
import { FURNITURE } from "../geometry/furniture";
import {
  ceilingOf,
  floorOf,
  innerRing,
  nearestWall,
  OUTER,
  wallLines,
  type WallLine,
} from "../geometry/interior";
import type { P3 } from "../geometry/MeshBuilder";
import { add, area, clamp, dist, inRing, lerp2, norm, perp, project, sub } from "../geometry/poly";
import { ui } from "../store";
import { yawOf } from "./Snapper";
import { placeObject, type TownView } from "./TownView";

/** Where something lands on a wall. */
export type WallSpot = { x: number; z: number; ry: number; y?: number };

const GRID = 0.25;

/** The floor that is being modelled: its space, its walls and how things snap to them. */
export class InsideSpace {
  readonly storey: Storey;
  readonly floor: number;
  readonly height: number;
  readonly lines: WallLine[];
  private readonly node = new THREE.Object3D();
  private readonly back: THREE.Matrix4;

  constructor(
    private readonly view: TownView,
    readonly b: Building,
    readonly level: number,
  ) {
    this.storey = floorsOf(b)[level]!;
    this.floor = floorOf(this.storey);
    this.height = ceilingOf(this.storey) - this.floor;
    this.lines = wallLines(b, level);
    placeObject(this.node, b, view.groundAt(b.x, b.z));
    this.node.updateMatrix();
    this.back = this.node.matrix.clone().invert();
  }

  /** The floor inside the outer walls. */
  get room() {
    return innerRing(this.storey);
  }
  /** The edge of a pool close to a point, and the way from there to the water. */
  poolEdge(p: V2, width: number): WallSpot | null {
    let best: { d: number; q: V2; into: V2 } | null = null;
    for (const pool of this.b.interior?.pools ?? []) {
      if (pool.level !== this.level) continue;
      const ring = area(pool.points) > 0 ? pool.points : [...pool.points].reverse();
      ring.forEach((a, k) => {
        const c = ring[(k + 1) % ring.length];
        const l = dist(a, c);
        const { d, t } = project(p, a, c);
        if (l < 0.05 || d > 8 || (best && d >= best.d)) return;
        const room = Math.min(width / 2 + 0.1, l / 2);
        const q = lerp2(a, c, clamp(t * l, room, l - room) / l);
        best = { d, q, into: perp(norm(sub(c, a))) };
      });
    }
    const hit = best as { q: V2; into: V2 } | null;
    return hit && { x: hit.q[0], z: hit.q[1], ry: yawOf(hit.into) };
  }

  /** A point of the building on the floor, in the town. */
  world = (p: V2, h = 0): P3 =>
    new THREE.Vector3(p[0], this.floor + h, p[1]).applyMatrix4(this.node.matrix).toArray();
  local = (p: THREE.Vector3): V2 => {
    const q = p.clone().applyMatrix4(this.back);
    return [q.x, q.z];
  };
  get matrix() {
    return this.node.matrix;
  }

  /** Where a ray meets this floor, in the town. */
  onFloor(ray: THREE.Ray): THREE.Vector3 | null {
    const r = ray.clone().applyMatrix4(this.back);
    const p = r.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.floor),
      new THREE.Vector3(),
    );
    return p && p.distanceTo(r.origin) < 400 ? p.applyMatrix4(this.node.matrix) : null;
  }

  /** Lines up with the corners of rooms and walls, else with a grid from the building's corner. */
  snap(p: V2, reach: number): V2 {
    if (!ui.get().snap) return p;
    const ring = innerRing(this.storey);
    const corners: V2[] = [
      ...ring,
      ...this.lines.filter((l) => !l.outer).flatMap((l) => [l.a, l.b]),
    ];
    const near = Math.min(0.5, Math.max(0.2, reach));
    const corner = corners.map((c) => ({ c, d: dist(c, p) })).sort((a, b) => a.d - b.d)[0];
    if (corner && corner.d < near) return corner.c;
    const axis = (i: 0 | 1) => {
      let best = ring[0][i] + Math.round((p[i] - ring[0][i]) / GRID) * GRID;
      let d = near * 0.6;
      for (const c of corners)
        if (Math.abs(c[i] - p[i]) < d) {
          d = Math.abs(c[i] - p[i]);
          best = c[i];
        }
      return best;
    };
    const q: V2 = [axis(0), axis(1)];
    // Slanted outer walls: on the wall itself.
    for (const l of this.lines) {
      if (Math.abs(l.a[0] - l.b[0]) < 0.01 || Math.abs(l.a[1] - l.b[1]) < 0.01) continue;
      const hit = project(p, l.a, l.b);
      if (hit.d < near * 0.5) return hit.q;
    }
    return q;
  }

  /** The place in a wall for a door or window. `p` may be on the wall's face or near its foot. */
  opening(p: V2, width: number, old?: number): WallSpot | null {
    const hit = nearestWall(this.lines, p);
    if (!hit || hit.gap > 2) return null;
    const { wall, q } = hit;
    // Nothing but earth outside a basement.
    if (wall.outer && this.level < 0) return null;
    const [x, z] = this.along(wall, q, width);
    // Facades face out, other walls towards the pointer, unless it was turned before.
    const out = wall.outer ? this.outward(wall) : hit.normal;
    const ry = yawOf(out);
    const flip = old !== undefined && !wall.outer && Math.cos(old - ry) < -0.5 ? ry + Math.PI : ry;
    return { x, z, ry: flip };
  }

  private outward(w: WallLine): V2 {
    const d = norm(sub(w.b, w.a));
    // The outline runs so that the outside is on this side.
    return [d[1], -d[0]];
  }

  private along(w: WallLine, q: V2, width: number): V2 {
    const l = dist(w.a, w.b);
    const room = width / 2 + 0.12;
    if (l < room * 2) return lerp2(w.a, w.b, 0.5);
    let u = dist(w.a, q);
    if (ui.get().snap) {
      u = Math.round(u / GRID) * GRID;
      if (Math.abs(u - l / 2) < 0.3) u = l / 2;
    }
    return lerp2(w.a, w.b, clamp(u, room, l - room) / l);
  }

  /** The place on a wall's face for something flat. */
  poster(p: V2, height: number | null, w: number, h: number, outside: boolean): WallSpot | null {
    const hit = nearestWall(this.lines, p, outside);
    if (!hit || (!outside && hit.gap > 2.5)) return null;
    const { wall } = hit;
    const normal = outside ? this.outward(wall) : wall.outer ? this.inward(wall) : hit.normal;
    const off = wall.half + 0.025 + (outside ? this.storey.reach : 0);
    const [x, z] = add(this.along(wall, hit.q, w), normal, off);
    const y = clamp(height ?? 1.6, h / 2 + 0.1, Math.max(h / 2 + 0.1, this.height - h / 2 - 0.05));
    return { x, z, ry: yawOf(normal), y: Math.round(y * 20) / 20 };
  }
  private inward(w: WallLine): V2 {
    const [x, z] = this.outward(w);
    return [-x, -z];
  }

  /**
   * The place for furniture: back to a wall where there is one, else on the
   * grid and facing the way it did.
   */
  item(kind: string, p: V2, turn: number, old = turn): WallSpot {
    const def = FURNITURE[kind] ?? FURNITURE.chair;
    const [depth, width] = def.size;
    const edge = def.poolside && this.poolEdge(p, width);
    if (edge) return edge;
    const hit = nearestWall(this.lines, p);
    if (def.wall && hit && ui.get().snap && hit.gap < depth / 2 + 0.45) {
      const normal = hit.wall.outer ? this.inward(hit.wall) : hit.normal;
      const q = this.along(hit.wall, hit.q, width);
      const [x, z] = add(q, normal, hit.wall.half + depth / 2 + 0.01);
      return { x, z, ry: yawOf(normal) + turn };
    }
    const [x, z] = ui.get().snap ? [this.grid(p[0], 0), this.grid(p[1], 1)] : p;
    return { x, z, ry: old };
  }

  /** Stairs and elevators: against the walls around them. */
  block(p: V2, size: V2, ry: number): WallSpot {
    if (!ui.get().snap) return { x: p[0], z: p[1], ry };
    const across = Math.abs(Math.sin(ry)) > 0.7;
    const half: V2 = across ? [size[1] / 2, size[0] / 2] : [size[0] / 2, size[1] / 2];
    const at = (i: 0 | 1) => {
      let best = this.grid(p[i], i);
      let d = 0.45;
      const j = i ? 0 : 1;
      for (const w of this.lines) {
        if (Math.abs(w.a[i] - w.b[i]) > 0.01) continue;
        const [lo, hi] = [Math.min(w.a[j], w.b[j]), Math.max(w.a[j], w.b[j])];
        if (p[j] + half[j] < lo || p[j] - half[j] > hi) continue;
        for (const s of [-1, 1]) {
          const v = w.a[i] + s * (w.half + half[i] + 0.01);
          if (Math.abs(v - p[i]) < d) {
            d = Math.abs(v - p[i]);
            best = v;
          }
        }
      }
      return best;
    };
    return { x: at(0), z: at(1), ry };
  }

  private grid(v: number, i: 0 | 1) {
    const o = innerRing(this.storey)[0][i];
    return o + Math.round((v - o) / (GRID / 2)) * (GRID / 2);
  }

  /** What a tap hits: a part, or else the wall or room there. */
  pick(ray: THREE.Raycaster): string | null {
    const hit = this.view.pickInside(ray);
    if (!hit) return null;
    if (hit.part) return hit.part;
    const inside = this.b.interior;
    if (!inside) return null;
    const p: V2 = [hit.point.x, hit.point.z];
    const wall = inside.walls.find(
      (w) => w.level === this.level && project(p, w.points[0], w.points[1]).d < 0.14,
    );
    if (wall) return wall.id;
    // On a wall's face, the room in front of it.
    const to = this.local(ray.ray.origin);
    const q = hit.upright ? add(p, norm(sub(to, p)), OUTER) : p;
    const room = [...inside.rooms]
      .reverse()
      .find((r) => r.level === this.level && inRing(q, r.points));
    if (room) return room.id;
    // A high hall: the hole in this floor, or the floor it stands on.
    const over = this.onFloor(ray.ray);
    const at = over && this.local(over);
    const hall = inside.halls.find(
      (h) =>
        this.level >= h.level && this.level <= h.level + h.floors && at && inRing(at, h.points),
    );
    return hall?.id ?? null;
  }
}
