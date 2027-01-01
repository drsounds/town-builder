import * as THREE from "three";

type Key = { h: number; top: string; low: string; sun: string; power: number; fill: number };
const KEYS: Key[] = [
  { h: 0, top: "#0a1230", low: "#1c2747", sun: "#7f95d8", power: 0.5, fill: 0.75 },
  { h: 5, top: "#1a2450", low: "#54507a", sun: "#8a90cc", power: 0.5, fill: 0.85 },
  { h: 6.5, top: "#5a7fb8", low: "#f3b98c", sun: "#ffc08a", power: 1.6, fill: 1.3 },
  { h: 9, top: "#4f93d2", low: "#cfe4ee", sun: "#fff0d2", power: 2.6, fill: 1.7 },
  { h: 16, top: "#4f93d2", low: "#cfe4ee", sun: "#fff0d2", power: 2.6, fill: 1.7 },
  { h: 19, top: "#5a6fb0", low: "#f5a873", sun: "#ffab6b", power: 1.8, fill: 1.3 },
  { h: 21, top: "#1a2450", low: "#54466e", sun: "#8a90cc", power: 0.5, fill: 0.85 },
  { h: 24, top: "#0a1230", low: "#1c2747", sun: "#7f95d8", power: 0.5, fill: 0.75 },
];

/** Sun, sky and fog for an hour of the day. */
export class Sky {
  readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.HemisphereLight();
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private readonly fog = new THREE.Fog("#ffffff", 300, 1400);
  private readonly dir = new THREE.Vector3(0, 1, 0);
  night = 0;

  constructor(private readonly scene: THREE.Scene) {
    const g = new THREE.SphereGeometry(1, 16, 12);
    g.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 3), 3),
    );
    this.dome = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.15;
    scene.add(this.sun, this.sun.target, this.fill, this.dome);
    scene.fog = this.fog;
  }

  setHour(hour: number) {
    const i = Math.max(
      1,
      KEYS.findIndex((k) => k.h >= hour),
    );
    const [a, b] = [KEYS[i - 1], KEYS[i]];
    const t = (hour - a.h) / (b.h - a.h);
    const mix = (x: string, y: string) => new THREE.Color(x).lerp(new THREE.Color(y), t);
    const top = mix(a.top, b.top);
    const low = mix(a.low, b.low);
    this.sun.color = mix(a.sun, b.sun);
    this.sun.intensity = a.power + (b.power - a.power) * t;
    this.fill.intensity = a.fill + (b.fill - a.fill) * t;
    this.fill.color = top.clone().lerp(new THREE.Color("#ffffff"), 0.55);
    this.fill.groundColor = low.clone().multiplyScalar(0.55);
    this.fog.color = low;
    this.scene.background = low;
    const swing = ((hour - 12) / 12) * Math.PI;
    const day = Math.cos(swing);
    // At night the same light plays the moon.
    this.dir.set(Math.sin(swing) * 0.9, Math.max(0.3, Math.abs(day)), 0.55).normalize();
    this.night = THREE.MathUtils.clamp(1 - (day + 0.28) * 4, 0, 1);
    const pos = this.dome.geometry.getAttribute("position");
    const col = this.dome.geometry.getAttribute("color") as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const k = THREE.MathUtils.clamp(pos.getY(v) * 2.2, 0, 1);
      const c = low.clone().lerp(top, k);
      col.setXYZ(v, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  /** Keeps the shadow map and the dome around what the camera looks at. */
  follow(camera: THREE.PerspectiveCamera, focus: THREE.Vector3, reach: number) {
    this.dome.position.copy(camera.position);
    this.dome.scale.setScalar(camera.far * 0.9);
    const r = THREE.MathUtils.clamp(reach, 45, 380);
    const s = this.sun.shadow.camera;
    if (Math.abs(s.right - r) > 1) {
      s.left = s.bottom = -r;
      s.right = s.top = r;
      s.near = 1;
      s.far = r * 5 + 200;
      s.updateProjectionMatrix();
    }
    // Whole shadow-map texels, so that edges don't crawl while moving.
    const q = (2 * r) / 1024;
    this.sun.target.position.set(Math.round(focus.x / q) * q, focus.y, Math.round(focus.z / q) * q);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.dir, r * 2 + 80);
    this.fog.near = Math.max(250, reach * 1.6);
    this.fog.far = Math.max(1300, reach * 6);
  }
}
