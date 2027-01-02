import * as THREE from "three";
import { cabMesh, LIFT_CAB, LIFT_SIZE, liftLeafMesh } from "../geometry/interior";
import type { LiftSpec } from "../engine/TownView";
import { litRoom } from "../engine/indoors";
import { toGeometry } from "../engine/materials";

/** Meters per second at most, and how fast it gets there. */
const SPEED = 5;
const PULL = 2.2;
const DOOR = { half: 0.52, high: 2.12, seconds: 0.7, slide: 0.46 };
/** From the middle of the cabin to its own doors. */
const CAB_DOOR = LIFT_SIZE / 2 - 0.1;
const CAB_HIGH = 2.2;

/**
 * An elevator that runs: the cabin comes to whoever waits at a door, shuts its
 * doors, and takes them to the floor they choose. Heights are in the
 * building's own space.
 */
export class Lift {
  readonly mesh = new THREE.Group();
  y: number;
  private target = 0;
  private speed = 0;
  /** How far the doors are open at the floor where the cabin stands. */
  private open = 1;
  private readonly cab = new THREE.Group();
  /** The two leaves of every floor's door, and of the cabin's own. */
  private readonly doors: THREE.Mesh[][];
  private readonly cabDoor: THREE.Mesh[];
  private readonly geometry: THREE.BufferGeometry[];
  private readonly back: THREE.Matrix4;
  private readonly front: THREE.Vector3;
  private readonly tall: number;
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();

  constructor(
    readonly spec: LiftSpec,
    material: THREE.Material,
  ) {
    this.y = spec.stops[0] ?? 0;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrix.copy(spec.matrix);
    this.back = spec.matrix.clone().invert();
    this.front = new THREE.Vector3(1, 0, 0).transformDirection(spec.matrix);
    this.tall = new THREE.Vector3().setFromMatrixColumn(spec.matrix, 1).length();
    const cabin = litRoom(toGeometry(cabMesh(spec.color).parts.get("kit")!));
    const leaf = litRoom(toGeometry(liftLeafMesh().parts.get("kit")!));
    this.geometry = [cabin, leaf];
    const make = (g: THREE.BufferGeometry, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const pair = (parent: THREE.Object3D, x: number, y: number) =>
      [-1, 1].map(() => {
        const m = make(leaf, parent);
        m.position.set(x, y, 0);
        return m;
      });
    this.mesh.add(this.cab);
    make(cabin, this.cab);
    this.cabDoor = pair(this.cab, CAB_DOOR, 0);
    this.doors = spec.stops.map((y) => pair(this.mesh, LIFT_SIZE / 2, y));
    this.show();
  }

  private local = (x: number, y: number, z: number) => this.p.set(x, y, z).applyMatrix4(this.back);

  /** Whether someone stands in the cabin. */
  holds(at: THREE.Vector3) {
    const { x, y, z } = this.local(at.x, at.y, at.z);
    const r = LIFT_CAB / 2;
    return Math.abs(x) < r && Math.abs(z) < r && Math.abs(y - this.y) < 1;
  }

  private inShaft(p: THREE.Vector3) {
    const r = LIFT_SIZE / 2 - 0.05;
    return Math.abs(p.x) <= r && Math.abs(p.z) <= r;
  }

  /** The cabin's floor in the town, for someone at or above it in the shaft. */
  floorAt(x: number, y: number, z: number): number | null {
    const p = this.local(x, y, z);
    if (!this.inShaft(p) || p.y < this.y - 0.05) return null;
    return this.q.set(p.x, this.y, p.z).applyMatrix4(this.spec.matrix).y;
  }

  /** The cabin's ceiling in the town, for someone in it. */
  ceilingAt(x: number, y: number, z: number): number | null {
    const p = this.local(x, y, z);
    if (!this.inShaft(p) || p.y < this.y || p.y > this.y + CAB_HIGH) return null;
    return this.q.set(p.x, this.y + CAB_HIGH, p.z).applyMatrix4(this.spec.matrix).y;
  }

  /** Whether the door at a stop is open wide enough to pass. */
  passable(stop: number) {
    return this.open > 0.7 && Math.abs(this.spec.stops[stop] - this.y) < 0.06;
  }

  /** How far along a ray a closed door stands. */
  hit(origin: THREE.Vector3, dir: THREE.Vector3, far: number) {
    const a = this.local(origin.x, origin.y, origin.z).clone();
    const d = this.q.copy(dir).transformDirection(this.back);
    if (Math.abs(d.x) < 1e-4) return null;
    const t = (LIFT_SIZE / 2 - a.x) / d.x;
    if (t < 0 || t > far || Math.abs(a.z + d.z * t) > DOOR.half) return null;
    const y = a.y + d.y * t;
    if (!this.spec.stops.some((s, i) => y > s && y < s + DOOR.high && !this.passable(i)))
      return null;
    return { distance: t, normal: this.front.clone().multiplyScalar(d.x > 0 ? -1 : 1) };
  }

  /** How far the doors are open, from 0 to 1. */
  get opened() {
    return this.open;
  }

  /** The floor the cabin is at or on its way to. */
  get stop() {
    return this.target;
  }
  /** The floor it stands at or passes. */
  get at() {
    const gaps = this.spec.stops.map((s) => Math.abs(s - this.y));
    return gaps.indexOf(Math.min(...gaps));
  }
  goTo(stop: number) {
    if (this.spec.stops[stop] !== undefined) this.target = stop;
  }

  /** Runs for a moment, and takes along whoever stands in the cabin. */
  step(dt: number, walker: THREE.Vector3) {
    const rides = this.holds(walker);
    const p = this.local(walker.x, walker.y, walker.z);
    if (!rides && p.x > LIFT_SIZE / 2 && p.x < LIFT_SIZE / 2 + 2.4 && Math.abs(p.z) < 1.6) {
      const waits = this.spec.stops.findIndex((s) => Math.abs(s - p.y) < 1);
      if (waits >= 0) this.target = waits;
    }
    const inDoor =
      Math.abs(p.z) < 0.8 && Math.abs(p.x - LIFT_SIZE / 2) < 0.35 && Math.abs(p.y - this.y) < 1;
    const gap = (this.spec.stops[this.target] ?? this.y) - this.y;
    const swing = dt / DOOR.seconds;
    if (gap === 0) this.open = Math.min(1, this.open + swing);
    else if (this.open > 0) this.open = inDoor ? 1 : Math.max(0, this.open - swing);
    else {
      // Gathers speed, and slows down before it stops.
      this.speed = Math.min(SPEED, this.speed + PULL * dt, 0.3 + Math.abs(gap) * 1.8);
      const by = Math.min(Math.abs(gap), this.speed * dt) * Math.sign(gap);
      this.y = Math.abs(gap) <= this.speed * dt ? this.spec.stops[this.target] : this.y + by;
      if (rides) walker.y += by * this.tall;
    }
    if (gap === 0) this.speed = 0;
    this.show();
  }

  private show() {
    this.cab.position.y = this.y;
    const slide = (leaves: THREE.Mesh[], open: number) =>
      leaves.forEach((m, i) => (m.position.z = (i ? 1 : -1) * (DOOR.half / 2 + open * DOOR.slide)));
    slide(this.cabDoor, this.open);
    this.doors.forEach((d, i) =>
      slide(d, Math.abs(this.spec.stops[i] - this.y) < 0.06 ? this.open : 0),
    );
  }

  dispose() {
    for (const g of this.geometry) g.dispose();
  }
}
