import * as THREE from "three";
import { cabMesh, LIFT_CAB, LIFT_SIZE, liftDoorMesh } from "../geometry/interior";
import type { LiftSpec } from "../engine/TownView";
import { litRoom } from "../engine/indoors";
import { toGeometry } from "../engine/materials";

const SPEED = 2.4;
const DOOR = { half: 0.52, high: 2.12 };

/**
 * An elevator that runs: the cabin comes to whoever waits at a door, and takes
 * them up or down. Heights are in the building's own space.
 */
export class Lift {
  readonly mesh = new THREE.Group();
  y: number;
  private target: number;
  private readonly cab: THREE.Mesh;
  private readonly doors: THREE.Mesh[];
  private readonly back: THREE.Matrix4;
  private readonly front: THREE.Vector3;
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();

  constructor(
    readonly spec: LiftSpec,
    material: THREE.Material,
  ) {
    this.target = 0;
    this.y = spec.stops[0] ?? 0;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrix.copy(spec.matrix);
    this.back = spec.matrix.clone().invert();
    this.front = new THREE.Vector3(1, 0, 0).transformDirection(spec.matrix);
    const make = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      this.mesh.add(m);
      return m;
    };
    this.cab = make(litRoom(toGeometry(cabMesh(spec.color).parts.get("kit")!)));
    const door = litRoom(toGeometry(liftDoorMesh().parts.get("kit")!));
    this.doors = spec.stops.map((y) => {
      const m = make(door);
      m.position.y = y;
      return m;
    });
    this.show();
  }

  private local = (x: number, y: number, z: number) => this.p.set(x, y, z).applyMatrix4(this.back);

  /** Whether someone stands in the cabin. */
  holds(at: THREE.Vector3) {
    const { x, y, z } = this.local(at.x, at.y, at.z);
    const r = LIFT_CAB / 2;
    return Math.abs(x) < r && Math.abs(z) < r && Math.abs(y - this.y) < 1;
  }

  /** The cabin's floor in the town, for someone at or above it in the shaft. */
  floorAt(x: number, y: number, z: number): number | null {
    const p = this.local(x, y, z);
    const r = LIFT_SIZE / 2 - 0.05;
    if (Math.abs(p.x) > r || Math.abs(p.z) > r || p.y < this.y - 0.05) return null;
    return this.q.set(p.x, this.y, p.z).applyMatrix4(this.spec.matrix).y;
  }

  /** How far along a ray a closed door stands. */
  hit(origin: THREE.Vector3, dir: THREE.Vector3, far: number) {
    const a = this.local(origin.x, origin.y, origin.z).clone();
    const d = this.q.copy(dir).transformDirection(this.back);
    if (Math.abs(d.x) < 1e-4) return null;
    const t = (LIFT_SIZE / 2 - a.x) / d.x;
    if (t < 0 || t > far || Math.abs(a.z + d.z * t) > DOOR.half) return null;
    const y = a.y + d.y * t;
    const closed = this.spec.stops.some(
      (s) => y > s && y < s + DOOR.high && Math.abs(s - this.y) > 0.06,
    );
    if (!closed) return null;
    return { distance: t, normal: this.front.clone().multiplyScalar(d.x > 0 ? -1 : 1) };
  }

  /** The floor the cabin is at or on its way to. */
  get stop() {
    return this.target;
  }
  go(by: 1 | -1) {
    const next = this.target + by;
    if (this.spec.stops[next] !== undefined) this.target = next;
  }

  step(dt: number, walker: THREE.Vector3) {
    if (!this.holds(walker)) {
      const p = this.local(walker.x, walker.y, walker.z);
      const waits =
        p.x > LIFT_SIZE / 2 && p.x < LIFT_SIZE / 2 + 2.4 && Math.abs(p.z) < 1.6
          ? this.spec.stops.findIndex((s) => Math.abs(s - p.y) < 1)
          : -1;
      if (waits >= 0) this.target = waits;
    }
    const to = this.spec.stops[this.target];
    const gap = to - this.y;
    // Slows down before it stops.
    const v = Math.min(SPEED, 0.4 + Math.abs(gap) * 3) * dt;
    this.y = Math.abs(gap) <= v ? to : this.y + Math.sign(gap) * v;
    this.show();
  }

  private show() {
    this.cab.position.y = this.y;
    this.doors.forEach((d, i) => (d.visible = Math.abs(this.spec.stops[i] - this.y) > 0.06));
  }

  dispose() {
    this.cab.geometry.dispose();
    this.doors[0]?.geometry.dispose();
  }
}
