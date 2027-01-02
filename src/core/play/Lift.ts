import * as THREE from "three";
import { cabMesh, LIFT_CAB, LIFT_SIZE, liftLeafMesh } from "../geometry/interior";
import type { LiftSpec } from "../engine/TownView";
import { litRoom } from "../engine/indoors";
import { toGeometry } from "../engine/materials";
import { LiftWreck, MEND } from "./LiftWreck";

/** Meters per second at most, and how fast it gets there. */
const SPEED = 5;
const PULL = 2.2;
const DOOR = { half: 0.52, high: 2.12, seconds: 0.7, slide: 0.46 };
/** From the middle of the cabin to its own doors. */
const CAB_DOOR = LIFT_SIZE / 2 - 0.1;
const CAB_HIGH = 2.2;
/** A fall: how fast it speeds up, how long the cabin hangs first, and from how high it is worth it. */
const FALL = { pull: 9.8, hang: 0.7, drop: 0.12, least: 2.4, from: 30 };

/**
 * `stuck` between floors, `falling` down the shaft, a `wreck` at the bottom,
 * and `mending` while the pieces fly back together.
 */
export type LiftState = "ok" | "stuck" | "falling" | "wreck" | "mending";
/** What happens to an elevator, for sounds and for shaking the camera. */
export type LiftEvent = "jam" | "restart" | "snap" | "crash" | "mend" | "mended";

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
  state: LiftState = "ok";
  onEvent: (event: LiftEvent, lift: Lift) => void = () => {};
  /** What goes wrong next, and at what height. */
  private doom: { kind: "jam" | "snap"; y: number } | null = null;
  /** Seconds in the current state. */
  private since = 0;
  /** Whether someone in the doorway keeps the doors from shutting. */
  blocked = false;
  private readonly wreck: LiftWreck;
  /** The cabin's own colours, which its light dims. */
  private readonly colors: Float32Array;
  private glow = 1;
  /** How far the doors are open at the floor where the cabin stands. */
  private open = 1;
  private readonly cab = new THREE.Group();
  /** The two leaves of every floor's door, and of the cabin's own. */
  private readonly doors: THREE.Group[][];
  private readonly cabDoor: THREE.Group[];
  private readonly geometry: THREE.BufferGeometry[];
  private readonly back: THREE.Matrix4;
  private readonly front: THREE.Vector3;
  private readonly tall: number;
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();

  constructor(
    readonly spec: LiftSpec,
    material: (key: string) => THREE.Material,
  ) {
    this.y = spec.stops[0] ?? 0;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrix.copy(spec.matrix);
    this.back = spec.matrix.clone().invert();
    this.front = new THREE.Vector3(1, 0, 0).transformDirection(spec.matrix);
    this.tall = new THREE.Vector3().setFromMatrixColumn(spec.matrix, 1).length();
    const cabin = litRoom(toGeometry(cabMesh(spec.color).parts.get("kit")!));
    const leaf = [...liftLeafMesh().parts].map(
      ([key, part]) => [key, litRoom(toGeometry(part))] as const,
    );
    this.geometry = [cabin, ...leaf.map(([, g]) => g)];
    const make = (g: THREE.BufferGeometry, parent: THREE.Object3D, key = "kit") => {
      const m = new THREE.Mesh(g, material(key));
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const pair = (parent: THREE.Object3D, x: number, y: number) =>
      [-1, 1].map(() => {
        const m = new THREE.Group();
        for (const [key, g] of leaf) make(g, m, key);
        parent.add(m);
        m.position.set(x, y, 0);
        return m;
      });
    this.mesh.add(this.cab);
    make(cabin, this.cab);
    this.cabDoor = pair(this.cab, CAB_DOOR, 0);
    this.doors = spec.stops.map((y) => pair(this.mesh, LIFT_SIZE / 2, y));
    this.wreck = new LiftWreck(spec.color, material);
    this.mesh.add(this.wreck.mesh);
    this.colors = Float32Array.from(cabin.getAttribute("color").array);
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
    if (this.state === "wreck") return null;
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
    if (this.state === "ok" && !this.doom && this.spec.stops[stop] !== undefined)
      this.target = stop;
  }

  /** Has the cabin stand at a stop, with its doors open. */
  standAt(stop: number) {
    const y = this.spec.stops[stop];
    if (y === undefined) return;
    this.y = y;
    this.target = stop;
    this.show();
  }

  /** Meters per second, up or down. */
  get pace() {
    return this.speed;
  }
  /** Whether something is about to go wrong. */
  get doomed() {
    return !!this.doom;
  }
  /** The middle of the cabin in the town. */
  get middle() {
    return new THREE.Vector3(0, this.y + 1, 0).applyMatrix4(this.spec.matrix);
  }
  private get bottom() {
    return this.spec.stops[0];
  }

  /** The stop at whose door someone stands, outside the cabin. */
  doorWith(walker: THREE.Vector3): number | null {
    const p = this.local(walker.x, walker.y, walker.z);
    if (p.x <= LIFT_SIZE / 2 || p.x >= LIFT_SIZE / 2 + 2.4 || Math.abs(p.z) >= 1.6) return null;
    const stop = this.spec.stops.findIndex((s) => Math.abs(s - p.y) < 1);
    return stop < 0 ? null : stop;
  }

  private turnTo(state: LiftState, event: LiftEvent) {
    this.state = state;
    this.since = 0;
    this.onEvent(event, this);
  }

  /** Gets the cabin stuck: here if it is on its way, else halfway to the next floor. */
  jam() {
    const { stops } = this.spec;
    if (this.state !== "ok" || this.doom || stops.length < 2) return;
    const here = stops.indexOf(this.y);
    let y = this.y;
    if (here >= 0) {
      const up = this.target === here ? here + 1 < stops.length : this.target > here;
      const next = here + (up ? 1 : -1);
      y += (stops[next] - y) * 0.55;
      this.target = next;
    }
    this.doom = { kind: "jam", y };
  }

  /** Breaks the cable. From too low for a fall, the cabin goes up first. */
  plunge() {
    const { stops } = this.spec;
    if ((this.state !== "ok" && this.state !== "stuck") || stops.length < 2) return;
    const high = this.y - this.bottom >= FALL.least;
    if (this.state === "stuck" && high) return this.snap();
    this.state = "ok";
    const top = stops[stops.length - 1];
    this.doom = { kind: "snap", y: high ? this.y : Math.min(top, this.bottom + FALL.from) };
  }

  private snap() {
    this.doom = null;
    this.speed = 0;
    this.target = 0;
    this.wreck.spark(this.y + 2);
    this.turnTo("falling", "snap");
  }

  /** Gets a stuck elevator going, or puts a wreck back together. */
  reset() {
    if (this.state === "stuck") this.turnTo("ok", "restart");
    else if (this.state === "wreck") {
      this.wreck.mend();
      this.turnTo("mending", "mend");
    }
  }

  /** Runs for a moment, and takes along whoever stands in the cabin. */
  step(dt: number, walker: THREE.Vector3) {
    const rides = this.holds(walker);
    const from = this.y;
    this.since += dt;
    this.wreck.step(dt);
    if (this.state === "ok") this.run(dt, walker, rides);
    else if (this.state === "falling") this.fall(dt);
    else if (this.state === "mending" && this.since >= MEND) {
      this.wreck.clear();
      this.turnTo("ok", "mended");
    }
    if (rides) walker.y += (this.y - from) * this.tall;
    this.show();
  }

  private run(dt: number, walker: THREE.Vector3, rides: boolean) {
    const p = this.local(walker.x, walker.y, walker.z);
    const { doom } = this;
    if (!rides && !doom) this.target = this.doorWith(walker) ?? this.target;
    const inDoor =
      Math.abs(p.z) < 0.8 && Math.abs(p.x - LIFT_SIZE / 2) < 0.35 && Math.abs(p.y - this.y) < 1;
    this.blocked = inDoor && !!doom && this.open > 0;
    const goal = doom ? doom.y : (this.spec.stops[this.target] ?? this.y);
    const gap = goal - this.y;
    const swing = dt / DOOR.seconds;
    if (gap === 0 && !doom) this.open = Math.min(1, this.open + swing);
    else if (this.open > 0) this.open = inDoor ? 1 : Math.max(0, this.open - swing);
    else {
      // Gathers speed, and slows down before it stops, unless it gets stuck.
      const brake = doom?.kind === "jam" ? SPEED : 0.3 + Math.abs(gap) * 1.8;
      this.speed = Math.min(SPEED, this.speed + PULL * dt, brake);
      const there = Math.abs(gap) <= this.speed * dt;
      this.y = there ? goal : this.y + this.speed * dt * Math.sign(gap);
      if (there && doom?.kind === "snap") this.snap();
      else if (there && doom) {
        this.doom = null;
        this.wreck.spark(this.y + 2);
        this.speed = 0;
        this.turnTo("stuck", "jam");
      }
    }
    if (gap === 0) this.speed = 0;
  }

  private fall(dt: number) {
    // Hangs by the last strands for a moment.
    if (this.since < FALL.hang) {
      this.y -= (FALL.drop / FALL.hang) * dt;
      return;
    }
    this.speed += FALL.pull * dt;
    this.y = Math.max(this.bottom, this.y - this.speed * dt);
    if (this.y > this.bottom) return;
    this.wreck.shatter(this.bottom, this.speed);
    // The blow throws the doors open.
    this.open = 1;
    this.turnTo("wreck", "crash");
    this.speed = 0;
  }

  /** How bright the cabin is: its lamp flickers and fails, and floors flash by in a fall. */
  private light() {
    const t = this.since;
    const flicker = Math.sin(t * 61) * Math.sin(t * 23) > -0.1 ? 1 : 0.25;
    if (this.state === "stuck") return t < 1 ? flicker : 0.42 + 0.08 * Math.sin(t * 3);
    if (this.state !== "falling") return 1;
    if (t < FALL.hang) return flicker;
    const passes = this.spec.stops.some((s) => this.y > s + 0.2 && this.y < s + 1.3);
    return passes ? 0.95 : 0.3;
  }

  private show() {
    this.cab.position.y = this.y;
    this.cab.visible = this.state !== "wreck" && this.state !== "mending";
    // Stuck, it hangs a little askew.
    const askew = this.state === "stuck" || this.state === "falling" ? 0.022 : 0;
    this.cab.rotation.x += (askew - this.cab.rotation.x) * 0.2;
    const glow = this.light();
    if (glow !== this.glow) {
      this.glow = glow;
      const color = this.geometry[0].getAttribute("color");
      for (let i = 0; i < this.colors.length; i++) color.array[i] = this.colors[i] * glow;
      color.needsUpdate = true;
    }
    const slide = (leaves: THREE.Group[], open: number) =>
      leaves.forEach((m, i) => (m.position.z = (i ? 1 : -1) * (DOOR.half / 2 + open * DOOR.slide)));
    slide(this.cabDoor, this.open);
    this.doors.forEach((d, i) =>
      slide(d, Math.abs(this.spec.stops[i] - this.y) < 0.06 ? this.open : 0),
    );
  }

  dispose() {
    for (const g of this.geometry) g.dispose();
    this.wreck.dispose();
  }
}
