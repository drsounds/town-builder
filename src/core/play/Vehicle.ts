import * as THREE from "three";
import type { World } from "./World";

export const CAR_HALF = { x: 2.15, z: 0.95 };

export type Controls = { throttle: number; steer: number; brake: boolean };

const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const turnTo = angle;

/**
 * An arcade car: a point with a heading, four wheels that feel the road and
 * bumpers that feel walls. +x is forward at yaw 0.
 */
export class Vehicle {
  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  private slide = new THREE.Vector2();
  private vy = 0;
  grounded = true;
  /** How hard it ran into something this moment, in meters per second. */
  hit = 0;
  private pitch = 0;
  private roll = 0;
  /** Seconds in deep water. */
  wet = 0;
  private readonly safe = { p: new THREE.Vector3(), yaw: 0, t: 0 };

  constructor(readonly mesh: THREE.Object3D) {}

  place(x: number, y: number, z: number, yaw: number) {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.speed = this.vy = 0;
    this.slide.set(0, 0);
    this.safe.p.copy(this.position);
    this.safe.yaw = yaw;
    this.sync();
  }

  get dirX() {
    return Math.cos(this.yaw);
  }
  get dirZ() {
    return -Math.sin(this.yaw);
  }

  /** How much it slides sideways, in meters per second. */
  get slip() {
    return Math.abs(this.slide.y * this.dirX - this.slide.x * this.dirZ);
  }

  /** Lifts the car back onto its last good spot. */
  rescue() {
    this.place(this.safe.p.x, this.safe.p.y + 0.5, this.safe.p.z, this.safe.yaw);
  }

  step(dt: number, c: Controls, world: World, others: Iterable<Vehicle>) {
    const top = 34;
    const back = -9;
    this.hit = 0;
    if (this.grounded) {
      const push =
        c.throttle *
        (c.throttle * this.speed < 0 ? 24 : 11 * (1 - Math.abs(this.speed) / (top * 1.15)));
      this.speed += push * dt;
      const drag = (c.throttle === 0 ? 2.2 : 0.3) + (c.brake ? 20 : 0);
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), drag * dt);
      this.speed -= Math.sin(this.pitch) * 7 * dt;
      this.speed = THREE.MathUtils.clamp(this.speed, back, top);
      const grip =
        THREE.MathUtils.clamp(Math.abs(this.speed) / 5, 0, 1) / (1 + Math.abs(this.speed) / 24);
      this.yaw -= c.steer * grip * 2.3 * Math.sign(this.speed) * dt * (c.brake ? 1.35 : 1);
    }
    // The body follows the nose with a little slip, more with the handbrake.
    const want = new THREE.Vector2(this.dirX * this.speed, this.dirZ * this.speed);
    this.slide.lerp(want, 1 - Math.exp(-dt * (!this.grounded ? 0 : c.brake ? 3 : 12)));

    this.bump(dt, world);
    this.position.x += this.slide.x * dt;
    this.position.z += this.slide.y * dt;
    for (const o of others) if (o !== this) this.push(o);

    // Wheels: the floor under each corner sets height, pitch and roll.
    const [fx, fz] = [this.dirX, this.dirZ];
    const heights = [
      [1.35, 0.8],
      [1.35, -0.8],
      [-1.35, 0.8],
      [-1.35, -0.8],
    ].map(([a, b]) => {
      const hit = world.floor(
        this.position.x + fx * a - fz * b,
        this.position.y + 0.95,
        this.position.z + fz * a + fx * b,
        60,
      );
      return hit ? hit.y : -Infinity;
    });
    const known = heights.filter(Number.isFinite);
    const floor = known.length
      ? (Math.max(...known) + known.reduce((s, h) => s + h, 0) / known.length) / 2
      : -Infinity;
    if (this.position.y <= floor + 0.06 || (this.grounded && this.position.y - floor < 0.35)) {
      this.vy = Math.max(0, (floor - this.position.y) * 2);
      this.position.y += (floor - this.position.y) * (1 - Math.exp(-dt * 22));
      this.grounded = true;
    } else {
      this.grounded = false;
      this.vy -= 18 * dt;
      this.position.y = Math.max(this.position.y + this.vy * dt, floor);
    }
    if (known.length === 4 && this.grounded) {
      const pitch = Math.atan2((heights[0] + heights[1] - heights[2] - heights[3]) / 2, 2.7);
      const roll = Math.atan2((heights[1] + heights[3] - heights[0] - heights[2]) / 2, 1.6);
      const k = 1 - Math.exp(-dt * 10);
      this.pitch += (THREE.MathUtils.clamp(pitch, -0.6, 0.6) - this.pitch) * k;
      this.roll += (THREE.MathUtils.clamp(roll, -0.5, 0.5) - this.roll) * k;
    }

    const water = world.waterAt(this.position.x, this.position.y, this.position.z);
    this.wet = water && this.position.y < water.y - 0.4 ? this.wet + dt : 0;
    if (this.wet) this.speed *= Math.exp(-dt * 3);
    if (this.wet > 1.4 || this.position.y < -80 || !known.length) this.rescue();
    else if (this.grounded && !this.wet && (this.safe.t += dt) > 1) {
      this.safe.t = 0;
      this.safe.p.copy(this.position);
      this.safe.yaw = this.yaw;
    }
    this.sync();
  }

  private bump(dt: number, world: World) {
    const speed = this.slide.length();
    if (speed < 0.05) return;
    const dir = new THREE.Vector3(this.slide.x / speed, 0, this.slide.y / speed);
    const side = new THREE.Vector3(-this.dirZ, 0, this.dirX);
    const nose = Math.sign(dir.x * this.dirX + dir.z * this.dirZ) || 1;
    const from = new THREE.Vector3();
    for (const s of [-0.8, 0, 0.8]) {
      from.set(
        this.position.x + this.dirX * nose * 1.2 + side.x * s,
        this.position.y + 0.75,
        this.position.z + this.dirZ * nose * 1.2 + side.z * s,
      );
      const hit = world.cast(from, dir, 1 + speed * dt + 0.1);
      if (!hit || Math.abs(hit.normal.y) > 0.6) continue;
      const n = new THREE.Vector2(hit.normal.x, hit.normal.z).normalize();
      const into = this.slide.dot(n);
      if (into >= 0) continue;
      this.hit = Math.max(this.hit, -into);
      // Scrape along walls, bounce a little off what is straight ahead.
      this.slide.addScaledVector(n, -into * 1.25);
      this.speed = (this.slide.x * this.dirX + this.slide.y * this.dirZ) * 0.96;
      const over = 1.05 - hit.distance;
      if (over > 0) {
        this.position.x += n.x * over;
        this.position.z += n.y * over;
      }
    }
  }

  /** Cars as two circles each; whoever drives gets pushed back. */
  private push(o: Vehicle) {
    if (Math.abs(o.position.y - this.position.y) > 2) return;
    for (const a of [-1.15, 1.15])
      for (const b of [-1.15, 1.15]) {
        const dx = this.position.x + this.dirX * a - (o.position.x + o.dirX * b);
        const dz = this.position.z + this.dirZ * a - (o.position.z + o.dirZ * b);
        const d = Math.hypot(dx, dz);
        if (d > 2.05 || d < 1e-3) continue;
        const n = new THREE.Vector2(dx / d, dz / d);
        this.position.x += n.x * (2.05 - d);
        this.position.z += n.y * (2.05 - d);
        const into = this.slide.dot(n);
        if (into < 0) {
          this.hit = Math.max(this.hit, -into);
          this.slide.addScaledVector(n, -into * 1.3);
          this.speed = this.slide.x * this.dirX + this.slide.y * this.dirZ;
        }
      }
  }

  sync() {
    this.mesh.position.copy(this.position);
    this.mesh.rotation.set(this.roll, this.yaw, this.pitch, "YXZ");
  }
  tilt(pitch: number) {
    this.pitch = pitch;
    this.roll = 0;
  }
}
