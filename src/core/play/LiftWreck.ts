import * as THREE from "three";
import { litRoom } from "../engine/indoors";
import { toGeometry } from "../engine/materials";
import { LIFT_SIZE } from "../geometry/interior";
import { cabShards, chance } from "../geometry/liftWreck";

const GRAVITY = 13;
/** Seconds the pieces take to fly back together. */
export const MEND = 1.1;
/** How far in the shaft pieces lie, and how far out through the door. */
const IN = LIFT_SIZE / 2 - 0.2;
const OUT = LIFT_SIZE / 2 + 0.55;

type Piece = {
  mesh: THREE.Mesh;
  home: THREE.Vector3;
  homeTurn: THREE.Quaternion;
  speed: THREE.Vector3;
  spin: THREE.Vector3;
  /** How it comes to lie, and how high. */
  rest: THREE.Quaternion;
  low: number;
  landed: boolean;
  from: THREE.Vector3;
  fromTurn: THREE.Quaternion;
};

/** Dust and sparks: points that fly, slow down and fade. */
class Puff {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly speed: Float32Array;
  private age = Infinity;

  constructor(
    private readonly count: number,
    size: number,
    color: string,
    private readonly seconds: number,
    /** Meters per second per second: dust rises, sparks fall. */
    private readonly pull: number,
  ) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.speed = new Float32Array(count * 3);
    this.points = new THREE.Points(
      g,
      new THREE.PointsMaterial({ size, color, transparent: true, depthWrite: false }),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  burst(y: number, spread: number, force: number, rnd: () => number) {
    const at = this.points.geometry.getAttribute("position");
    for (let i = 0; i < this.count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd());
      at.setXYZ(i, Math.cos(a) * r * spread, y + rnd() * 0.2, Math.sin(a) * r * spread);
      const v = force * (0.3 + rnd() * 0.7);
      this.speed.set([Math.cos(a) * v, v * rnd() * 1.4, Math.sin(a) * v], i * 3);
    }
    at.needsUpdate = true;
    this.age = 0;
    this.points.visible = true;
  }

  step(dt: number) {
    if (!this.points.visible) return;
    this.age += dt;
    if (this.age >= this.seconds) {
      this.points.visible = false;
      return;
    }
    const at = this.points.geometry.getAttribute("position");
    const keep = Math.exp(-dt * (this.pull < 0 ? 0.6 : 2.2));
    for (let i = 0; i < this.count; i++) {
      const j = i * 3;
      this.speed[j] *= keep;
      this.speed[j + 1] = this.speed[j + 1] * keep + this.pull * dt;
      this.speed[j + 2] *= keep;
      let x = at.getX(i) + this.speed[j] * dt;
      let z = at.getZ(i) + this.speed[j + 2] * dt;
      // Out through the door, not through the shaft's walls.
      if (x < IN || Math.abs(z) > 0.5) {
        x = THREE.MathUtils.clamp(x, -IN, IN);
        z = THREE.MathUtils.clamp(z, -IN, IN);
      }
      at.setXYZ(i, x, at.getY(i) + this.speed[j + 1] * dt, z);
    }
    at.needsUpdate = true;
    this.points.material.opacity = 0.85 * (1 - this.age / this.seconds);
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

/** The cabin in pieces at the bottom of its shaft, in the elevator's own space. */
export class LiftWreck {
  readonly mesh = new THREE.Group();
  private readonly heap = new THREE.Group();
  private readonly pieces: Piece[];
  private readonly dust = new Puff(90, 0.13, "#9a948a", 2.6, 0.12);
  private readonly sparks = new Puff(45, 0.035, "#ffc34d", 0.9, -9);
  private mending = 0;
  private readonly turn = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();

  constructor(color: string, material: (key: string) => THREE.Material) {
    const rnd = chance(4242);
    this.pieces = cabShards(color).map((s, i) => {
      const [[key, part]] = s.mesh.parts;
      const mesh = new THREE.Mesh(litRoom(toGeometry(part)), material(key));
      mesh.receiveShadow = true;
      this.heap.add(mesh);
      const [x, y] = [new THREE.Vector3(...s.along), new THREE.Vector3(...s.normal)];
      const homeTurn = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)),
      );
      const bend = (by: number) =>
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler((rnd() - 0.5) * by, (rnd() - 0.5) * by * 0.4, (rnd() - 0.5) * by),
        );
      const rest = s.stands
        ? homeTurn.clone().premultiply(bend(0.5))
        : new THREE.Quaternion()
            .setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2)
            .premultiply(bend(i % 3 ? 0.25 : 1));
      return {
        mesh,
        home: new THREE.Vector3(...s.home),
        homeTurn,
        speed: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        rest,
        low: s.stands ? s.home[1] * 0.85 : 0.04 + rnd() * 0.16,
        landed: false,
        from: new THREE.Vector3(),
        fromTurn: new THREE.Quaternion(),
      };
    });
    this.heap.visible = false;
    this.mesh.add(this.heap, this.dust.points, this.sparks.points);
  }

  /** Sparks where the cable broke or the brakes bite, at a height in the shaft. */
  spark(y: number) {
    this.sparks.burst(y, 0.75, 1.6, chance(99));
  }

  /** The cabin hits the floor at this speed. */
  shatter(floor: number, speed: number) {
    const rnd = chance(1234);
    this.mending = 0;
    this.heap.visible = true;
    this.heap.position.y = floor;
    const force = Math.min(1.6, 0.5 + speed / 20);
    for (const p of this.pieces) {
      p.landed = false;
      p.mesh.position.copy(p.home);
      p.mesh.quaternion.copy(p.homeTurn);
      // Most fall in a heap, and what is near the door flies out through it.
      p.speed.set(rnd() * 3 - 1, rnd() * 3.2, (rnd() - 0.5) * 2.4).multiplyScalar(force);
      p.spin.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(14 * force);
    }
    this.dust.burst(floor + 0.1, 0.7, 2.2 * force, rnd);
    this.sparks.burst(floor + 0.3, 0.6, 3.5 * force, rnd);
  }

  /** Starts to put the pieces back. */
  mend() {
    this.mending = MEND;
    for (const p of this.pieces) {
      p.from.copy(p.mesh.position);
      p.fromTurn.copy(p.mesh.quaternion);
    }
  }

  clear() {
    this.heap.visible = false;
    this.mending = 0;
  }

  step(dt: number) {
    this.dust.step(dt);
    this.sparks.step(dt);
    if (!this.heap.visible) return;
    if (this.mending > 0) {
      this.mending = Math.max(0, this.mending - dt);
      const t = THREE.MathUtils.smootherstep(1 - this.mending / MEND, 0, 1);
      for (const p of this.pieces) {
        p.mesh.position.lerpVectors(p.from, p.home, t);
        p.mesh.quaternion.slerpQuaternions(p.fromTurn, p.homeTurn, t);
      }
      return;
    }
    for (const p of this.pieces) {
      const at = p.mesh.position;
      if (!p.landed) {
        p.speed.y -= GRAVITY * dt;
        const spin = p.spin.length();
        if (spin > 1e-3) {
          this.turn.setFromAxisAngle(this.axis.copy(p.spin).divideScalar(spin), spin * dt);
          p.mesh.quaternion.premultiply(this.turn);
        }
      } else {
        const keep = Math.exp(-dt * 7);
        p.speed.x *= keep;
        p.speed.z *= keep;
        p.speed.y -= GRAVITY * dt;
        p.mesh.quaternion.slerp(p.rest, 1 - Math.exp(-dt * 11));
      }
      const { x } = at;
      at.addScaledVector(p.speed, dt);
      if (x > IN) {
        // In the doorway and past it.
        at.x = Math.min(at.x, OUT);
        at.z = THREE.MathUtils.clamp(at.z, -0.45, 0.45);
      } else {
        if (Math.abs(at.z) > 0.4) at.x = Math.min(at.x, IN);
        at.x = Math.max(at.x, -IN);
        at.z = THREE.MathUtils.clamp(at.z, -IN, IN);
      }
      if (at.y < p.low) {
        at.y = p.low;
        p.speed.y = p.landed ? 0 : -p.speed.y * 0.28;
        p.landed = true;
      }
    }
  }

  /** How high above the shaft's floor the highest piece is. */
  get height() {
    return Math.max(...this.pieces.map((p) => p.mesh.position.y));
  }

  dispose() {
    for (const p of this.pieces) p.mesh.geometry.dispose();
    this.dust.dispose();
    this.sparks.dispose();
  }
}
