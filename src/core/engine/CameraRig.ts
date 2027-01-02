import * as THREE from "three";

const MIN_TILT = 0.02;
const MAX_TILT = 1.5;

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
