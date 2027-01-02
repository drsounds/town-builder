import * as THREE from "three";
import { personMeshes } from "../geometry/objects";
import type { Materials } from "../engine/materials";
import { toGeometry } from "../engine/materials";
import type { Vehicle } from "./Vehicle";
import { CAR_HALF } from "./Vehicle";
import type { Ladder } from "../geometry/jetty";
import type { World } from "./World";

const RADIUS = 0.38;
const STEP = 0.55;
/** Meters per second up a ladder. */
const CLIMB = 1.7;

/** The pedestrian. */
export class Player {
  readonly position = new THREE.Vector3();
  yaw = 0;
  readonly mesh = new THREE.Group();
  private vy = 0;
  private grounded = true;
  private stride = 0;
  private pace = 0;
  private readonly limbs: THREE.Mesh[] = [];
  private readonly safe = new THREE.Vector3();

  constructor(materials: Materials) {
    const parts = personMeshes();
    const mat = materials.get("kit");
    const make = (m: (typeof parts)["body"]) => {
      const mesh = new THREE.Mesh(toGeometry(m.parts.get("kit")!), mat);
      mesh.castShadow = true;
      return mesh;
    };
    this.mesh.add(make(parts.body));
    for (const [part, y, z] of [
      [parts.leg, 0.84, 0.11],
      [parts.leg, 0.84, -0.11],
      [parts.arm, 1.4, 0.29],
      [parts.arm, 1.4, -0.29],
    ] as const) {
      const limb = make(part);
      limb.position.set(0, y, z);
      this.limbs.push(limb);
      this.mesh.add(limb);
    }
  }

  place(p: THREE.Vector3, yaw: number) {
    this.position.copy(p);
    this.safe.copy(p);
    this.yaw = yaw;
    this.vy = 0;
    this.sync(0);
  }

  /** dx, dz: wished direction on the ground, at most length 1. */
  step(
    dt: number,
    dx: number,
    dz: number,
    run: boolean,
    jump: boolean,
    world: World,
    cars: Iterable<Vehicle>,
  ) {
    const wish = Math.hypot(dx, dz);
    const water = world.waterAt(this.position.x, this.position.y, this.position.z);
    const swim = !!water && this.position.y < water.y - 0.9;
    const speed = (swim ? 2.6 : run ? 7.5 : 3.6) * Math.min(1, wish);
    this.pace += (speed - this.pace) * (1 - Math.exp(-dt * 12));
    if (wish > 0.05) {
      const turn = -Math.atan2(dz, dx) - this.yaw;
      this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 14));
      const { x, y, z } = this.position;
      const ladder = world.ladderAt(x, y, z, dx, dz);
      if (ladder) return this.climb(ladder, dt);
      this.walk((dx / wish) * speed * dt, (dz / wish) * speed * dt, world);
    }
    for (const c of cars) this.avoid(c);

    const floor = world.floor(this.position.x, this.position.y + STEP + 0.3, this.position.z);
    const y = floor ? floor.y : -Infinity;
    if (jump && (this.grounded || swim)) {
      this.vy = swim ? 6.2 : 5.4;
      this.grounded = false;
    } else if (
      this.grounded &&
      this.position.y - y < STEP &&
      // Walking down into deep water ends in swimming, not on the bed.
      !(swim && y < water.y - 1.2)
    ) {
      this.position.y += (y - this.position.y) * (1 - Math.exp(-dt * 20));
      this.vy = 0;
    } else {
      this.grounded = false;
      this.vy -= (swim ? 4 : 15) * dt;
      this.position.y += this.vy * dt;
    }
    if (swim && this.vy < 0) {
      this.position.y += (water.y - 1.15 - this.position.y) * (1 - Math.exp(-dt * 4));
      this.vy *= Math.exp(-dt * 6);
    }
    if (this.position.y <= y) {
      this.position.y = y;
      this.vy = 0;
      this.grounded = true;
    }
    if (this.position.y < -80 || !floor)
      this.place(this.safe.clone().setY(this.safe.y + 1), this.yaw);
    else if (this.grounded && !swim) this.safe.copy(this.position);
    this.stride += this.pace * dt * 2.1;
    this.sync(Math.min(1, this.pace / 5));
  }

  /** Up along the ladder, then over the edge onto the deck. */
  private climb({ p, out, top }: Ladder, dt: number) {
    this.vy = 0;
    this.grounded = false;
    const over = this.position.y >= top;
    const away = over ? -0.5 : 0.4;
    const pull = 1 - Math.exp(-dt * (over ? 6 : 10));
    this.position.x += (p[0] + out[0] * away - this.position.x) * pull;
    this.position.z += (p[1] + out[1] * away - this.position.z) * pull;
    this.position.y = Math.min(top, this.position.y + CLIMB * dt);
    this.stride += CLIMB * dt * 3;
    this.sync(0.6);
  }

  private walk(mx: number, mz: number, world: World) {
    const move = new THREE.Vector3(mx, 0, mz);
    for (let pass = 0; pass < 2; pass++) {
      const l = move.length();
      if (l < 1e-5) return;
      const dir = move.clone().divideScalar(l);
      let hit: ReturnType<World["cast"]> = null;
      for (const h of [STEP + 0.05, 1.3]) {
        const from = this.position.clone();
        from.y += h;
        const k = world.cast(from, dir, l + RADIUS);
        if (k && Math.abs(k.normal.y) < 0.7 && (!hit || k.distance < hit.distance)) hit = k;
      }
      if (!hit) break;
      // Slide along the wall.
      const n = hit.normal.setY(0).normalize();
      move.addScaledVector(n, -move.dot(n) + Math.max(0, RADIUS - hit.distance) * 0.5);
    }
    this.position.add(move);
  }

  private avoid(c: Vehicle) {
    if (Math.abs(c.position.y - this.position.y) > 1.6) return;
    const dx = this.position.x - c.position.x;
    const dz = this.position.z - c.position.z;
    const a = dx * c.dirX + dz * c.dirZ;
    const b = -dx * c.dirZ + dz * c.dirX;
    const ox = CAR_HALF.x + RADIUS - Math.abs(a);
    const oz = CAR_HALF.z + RADIUS - Math.abs(b);
    if (ox <= 0 || oz <= 0) return;
    const [pa, pb] = ox < oz ? [Math.sign(a) * ox, 0] : [0, Math.sign(b) * oz];
    this.position.x += pa * c.dirX - pb * c.dirZ;
    this.position.z += pa * c.dirZ + pb * c.dirX;
  }

  private sync(swing: number) {
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
    const s = Math.sin(this.stride) * swing * 0.9;
    [s, -s, -s, s].forEach(
      (r, i) => (this.limbs[i].rotation.z = this.grounded ? r : i < 2 ? 0.3 : 1),
    );
  }
}
