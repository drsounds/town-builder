import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { inMulti } from "../geometry/poly";
import type { WaterBody } from "../geometry/buildTown";
import type { Ladder } from "../geometry/jetty";
import type { TownView } from "../engine/TownView";
import type { Lift } from "./Lift";

export type Hit = { y: number; normal: THREE.Vector3; distance: number; point: THREE.Vector3 };

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** The solid town as one mesh with a BVH: rays are cheap enough to ask many per frame. */
export class World {
  private readonly bvh: MeshBVH | null;
  private readonly ray = new THREE.Ray();
  /** Where the corners of each material begin in the mesh. */
  private readonly parts: { from: number; on: string }[] = [];
  readonly waters: WaterBody[];
  private readonly ladders: Ladder[];
  /** Elevators: their cabins carry, their closed doors block. */
  lifts: Lift[] = [];

  constructor(view: TownView) {
    const indoors = view.swimming();
    this.waters = [...view.town.waters, ...indoors.waters];
    this.ladders = [...view.town.ladders, ...indoors.ladders];
    const out: number[] = [];
    const v = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const take = (g: THREE.BufferGeometry, matrix: THREE.Matrix4, of: THREE.Mesh) => {
      this.parts.push({ from: out.length / 3, on: [of.material].flat()[0].name });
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
            take(o.geometry, m.premultiply(o.matrixWorld), o);
          }
        else take(o.geometry, o.matrixWorld, o);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
    this.bvh = out.length ? new MeshBVH(g) : null;
  }

  /** Lets the elevators run. Whoever stands in one moves along. */
  runLifts(dt: number, walker: THREE.Vector3) {
    for (const l of this.lifts) l.step(dt, walker);
  }
  liftWith(walker: THREE.Vector3) {
    return this.lifts.find((l) => l.holds(walker));
  }

  /** The elevator at whose door someone stands, outside it. */
  liftAtDoor(walker: THREE.Vector3) {
    return this.lifts.find((l) => l.spec.stops.length > 1 && l.doorWith(walker) !== null);
  }
  /** An elevator out of order, for someone in it or at one of its doors. */
  brokenLiftBy(walker: THREE.Vector3) {
    return this.lifts.find(
      (l) => l.state !== "ok" && (l.holds(walker) || l.doorWith(walker) !== null),
    );
  }

  cast(origin: THREE.Vector3, dir: THREE.Vector3, far: number): Hit | null {
    let best = this.castTown(origin, dir, far);
    for (const l of this.lifts) {
      const hit = l.hit(origin, dir, best?.distance ?? far);
      if (!hit) continue;
      const point = origin.clone().addScaledVector(dir, hit.distance);
      best = { ...hit, y: point.y, point };
    }
    return best;
  }

  private castTown(origin: THREE.Vector3, dir: THREE.Vector3, far: number): Hit | null {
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
    const hit = this.castTown(this.from.set(x, y, z), DOWN, far);
    for (const l of this.lifts) {
      const cab = l.floorAt(x, y, z);
      if (cab !== null && y - cab <= far && (!hit || cab > hit.y))
        return {
          y: cab,
          normal: new THREE.Vector3(0, 1, 0),
          distance: y - cab,
          point: new THREE.Vector3(x, cab, z),
        };
    }
    return hit;
  }

  /** The material under (x, y, z), for the sound of steps. */
  under(x: number, y: number, z: number): string | undefined {
    if (!this.bvh || this.lifts.some((l) => l.floorAt(x, y, z) !== null)) return undefined;
    this.ray.origin.set(x, y, z);
    this.ray.direction.copy(DOWN);
    const hit = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, 3);
    return hit?.face ? this.parts.filter((p) => p.from <= hit.face!.a).pop()?.on : undefined;
  }

  /** How high the ceiling above (x, y, z) is, at most `far` up. */
  ceiling(x: number, y: number, z: number, far: number): number | null {
    let best = this.castTown(this.from.set(x, y, z), UP, far)?.y ?? null;
    for (const l of this.lifts) {
      const cab = l.ceilingAt(x, y, z);
      if (cab !== null && cab - y <= far && (best === null || cab < best)) best = cab;
    }
    return best;
  }

  /** The water around a point, or the highest below it. Tunnels and rooms below the bed are dry. */
  waterAt(x: number, y: number, z: number): WaterBody | undefined {
    const here = this.waters.filter(
      (w) =>
        y > w.bed - (w.indoors ? 0.1 : 1) &&
        x > w.box.x0 &&
        x < w.box.x1 &&
        z > w.box.z0 &&
        z < w.box.z1 &&
        inMulti([x, z], w.poly),
    );
    return here.reduce<WaterBody | undefined>((a, w) => (a && a.y > w.y ? a : w), undefined);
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
