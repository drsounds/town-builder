import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { inMulti } from "../geometry/poly";
import type { WaterBody } from "../geometry/buildTown";
import type { Ladder } from "../geometry/jetty";
import type { TownView } from "../engine/TownView";

export type Hit = { y: number; normal: THREE.Vector3; distance: number; point: THREE.Vector3 };

const DOWN = new THREE.Vector3(0, -1, 0);

/** The solid town as one mesh with a BVH: rays are cheap enough to ask many per frame. */
export class World {
  private readonly bvh: MeshBVH | null;
  private readonly ray = new THREE.Ray();
  readonly waters: WaterBody[];
  private readonly ladders: Ladder[];

  constructor(view: TownView) {
    this.waters = view.town.waters;
    this.ladders = view.town.ladders;
    const out: number[] = [];
    const v = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const take = (g: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
      const pos = g.getAttribute("position");
      const idx = g.getIndex();
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(matrix);
        out.push(v.x, v.y, v.z);
      }
    };
    for (const root of view.solids()) {
      root.updateWorldMatrix(true, true);
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.helper) return;
        if (o instanceof THREE.InstancedMesh)
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m);
            take(o.geometry, m.premultiply(o.matrixWorld));
          }
        else take(o.geometry, o.matrixWorld);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
    this.bvh = out.length ? new MeshBVH(g) : null;
  }

  cast(origin: THREE.Vector3, dir: THREE.Vector3, far: number): Hit | null {
    if (!this.bvh) return null;
    this.ray.origin.copy(origin);
    this.ray.direction.copy(dir);
    const hit = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, far);
    if (!hit?.face) return null;
    const normal = hit.face.normal.clone();
    if (normal.dot(dir) > 0) normal.negate();
    return { y: hit.point.y, normal, distance: hit.distance, point: hit.point };
  }

  private readonly from = new THREE.Vector3();
  /** The floor below (x, y, z), at most `far` down. */
  floor(x: number, y: number, z: number, far = 400): Hit | null {
    return this.cast(this.from.set(x, y, z), DOWN, far);
  }

  /** The water around a point. Tunnels below the bed are dry. */
  waterAt(x: number, y: number, z: number): WaterBody | undefined {
    return this.waters.find(
      (w) =>
        y > w.bed - 1 &&
        x > w.box.x0 &&
        x < w.box.x1 &&
        z > w.box.z0 &&
        z < w.box.z1 &&
        inMulti([x, z], w.poly),
    );
  }

  /** The ladder someone at (x, y, z) who heads for (dx, dz) would climb. */
  ladderAt(x: number, y: number, z: number, dx: number, dz: number): Ladder | undefined {
    return this.ladders.find(({ p, out, bottom, top }) => {
      const away = (x - p[0]) * out[0] + (z - p[1]) * out[1];
      const aside = (z - p[1]) * out[0] - (x - p[0]) * out[1];
      return (
        dx * out[0] + dz * out[1] < -0.3 * Math.hypot(dx, dz) &&
        Math.abs(aside) < 0.7 &&
        away < 1 &&
        away > -0.2 &&
        y > bottom - 1 &&
        y < top + 0.02
      );
    });
  }

  dispose() {
    this.bvh?.geometry.dispose();
  }
}
