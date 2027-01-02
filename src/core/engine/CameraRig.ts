import * as THREE from "three";

const MIN_TILT = 0.02;
const MAX_TILT = 1.5;

/** The usual tilt, between above and the side. */
const ANGLED = 0.85;
const QUARTER = Math.PI / 2;

/** A direction to look from: one of the map's axes, or the usual angle. */
export type Side = "x" | "-x" | "y" | "z" | "-z" | "angle";
const AZIMUTH = { z: 0, x: QUARTER, "-z": 2 * QUARTER, "-x": -QUARTER };
const ACROSS = { x: "-x", "-x": "x", z: "-z", "-z": "z" } as const;

/** The same direction as `angle`, by the shortest turn from `from`. */
const nearest = (from: number, angle: number) =>
  from + Math.atan2(Math.sin(angle - from), Math.cos(angle - from));

/** The build camera: looks at a point on the ground from a distance. */
export class CameraRig {
  readonly target = new THREE.Vector3(0, 0, 0);
  distance = 130;
  azimuth = 0.6;
  /** 0 looks straight down, 1.5 along the ground. */
  tilt = 0.85;
  private readonly smooth = {
    distance: 130,
    azimuth: 0.6,
    tilt: 0.85,
    target: new THREE.Vector3(),
  };
  /** How close the camera may come. */
  nearest = 8;
  private first = true;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  orbit(dx: number, dy: number) {
    this.azimuth -= dx * 0.005;
    this.tilt = THREE.MathUtils.clamp(this.tilt - dy * 0.005, MIN_TILT, MAX_TILT);
  }

  /** Moves the ground with the finger: dx, dy in CSS pixels. */
  pan(dx: number, dy: number, viewHeight: number) {
    const k = (2 * this.distance * Math.tan((this.camera.fov * Math.PI) / 360)) / viewHeight;
    const fore = (dy * k) / Math.max(0.35, Math.cos(this.tilt));
    const [s, c] = [Math.sin(this.azimuth), Math.cos(this.azimuth)];
    this.target.x += -dx * k * c - fore * s;
    this.target.z += dx * k * s - fore * c;
    this.target.x = THREE.MathUtils.clamp(this.target.x, -2000, 2000);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -2000, 2000);
  }

  zoom(factor: number, towards?: THREE.Vector3 | null) {
    const before = this.distance;
    this.distance = THREE.MathUtils.clamp(this.distance * factor, this.nearest, 900);
    if (towards) {
      const k = 1 - this.distance / before;
      this.target.x += (towards.x - this.target.x) * k;
      this.target.z += (towards.z - this.target.z) * k;
    }
  }

  twist(angle: number) {
    this.azimuth += angle;
  }

  /** Looks along an axis. From there already, it looks from the other side, or at an angle. */
  lookFrom(side: Side) {
    if (side === "angle") {
      this.tilt = ANGLED;
    } else if (side === "y") {
      const above = this.tilt <= MIN_TILT;
      this.tilt = above ? ANGLED : MIN_TILT;
      if (!above) this.azimuth = Math.round(this.azimuth / QUARTER) * QUARTER;
    } else {
      const to = nearest(this.azimuth, AZIMUTH[side]);
      const there = this.tilt === MAX_TILT && Math.abs(to - this.azimuth) < 0.01;
      this.azimuth = there ? nearest(this.azimuth, AZIMUTH[ACROSS[side]]) : to;
      this.tilt = MAX_TILT;
    }
  }

  update(dt: number) {
    const k = this.first ? 1 : 1 - Math.exp(-dt * 16);
    this.first = false;
    const s = this.smooth;
    s.distance += (this.distance - s.distance) * k;
    s.azimuth += (this.azimuth - s.azimuth) * k;
    s.tilt += (this.tilt - s.tilt) * k;
    s.target.lerp(this.target, k);
    const flat = Math.sin(s.tilt) * s.distance;
    this.camera.position.set(
      s.target.x + Math.sin(s.azimuth) * flat,
      s.target.y + Math.cos(s.tilt) * s.distance,
      s.target.z + Math.cos(s.azimuth) * flat,
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(s.target);
  }

  jump() {
    this.first = true;
  }
}
