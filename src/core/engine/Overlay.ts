import * as THREE from "three";
import type { V2 } from "../doc/types";
import type { P3 } from "../geometry/MeshBuilder";
import { add, norm, perp, sub } from "../geometry/poly";
import type { Snap } from "./Snapper";

const COLORS: Record<string, string> = {
  node: "#ffd23f",
  edge: "#4fd1ff",
  corner: "#ffd23f",
  border: "#4fd1ff",
  curb: "#4fd1ff",
  grid: "#ffffff",
  free: "#ffffff",
};

const flat = (color: string, opacity: number) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

/** What the tools draw over the town: the cursor, previews and handles. */
export class Overlay {
  readonly root = new THREE.Group();
  private readonly cursor = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 1, 20).rotateX(-Math.PI / 2),
    flat("#ffffff", 0.95),
  );
  private readonly preview = new THREE.Group();
  private readonly outline = new THREE.Group();
  private readonly fixed = new Set<THREE.Object3D>();

  constructor() {
    this.root.renderOrder = 50;
    this.cursor.visible = false;
    this.cursor.renderOrder = 52;
    this.root.add(this.cursor, this.preview, this.outline);
  }

  marker(s: (Snap & { y: number }) | null) {
    this.cursor.visible = !!s;
    if (!s) return;
    this.cursor.position.set(s.x, s.y + 0.1, s.z);
    (this.cursor.material as THREE.MeshBasicMaterial).color.set(COLORS[s.kind]);
  }

  clear() {
    this.marker(null);
    this.empty(this.preview);
    this.empty(this.outline);
  }
  clearPreview() {
    this.empty(this.preview);
  }
  clearOutline() {
    this.empty(this.outline);
  }
  private empty(g: THREE.Group) {
    for (const c of [...g.children]) {
      g.remove(c);
      this.fixed.delete(c);
      c.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) o.geometry.dispose();
      });
    }
  }

  /** A band along points, as wide as the street or path it stands for. */
  ribbon(points: P3[], width: number, color = "#ffffff", opacity = 0.45, outline = false) {
    const pos: number[] = [];
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const pa: V2 = [a[0], a[2]];
      const pb: V2 = [b[0], b[2]];
      const n = perp(norm(sub(pb, pa)));
      const c = (p: V2, y: number, s: number) => {
        const q = add(p, n, (s * width) / 2);
        return [q[0], y + 0.15, q[1]];
      };
      const [l0, r0, l1, r1] = [c(pa, a[1], 1), c(pa, a[1], -1), c(pb, b[1], 1), c(pb, b[1], -1)];
      pos.push(...l0, ...r0, ...r1, ...l0, ...r1, ...l1);
    }
    this.put(pos, color, opacity, outline);
  }

  polygon(tris: P3[], color = "#ffffff", opacity = 0.4, outline = false) {
    this.put(tris.flat(), color, opacity, outline);
  }

  line(points: P3[], color = "#ffd23f", outline = false) {
    const g = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p)));
    const l = new THREE.Line(
      g,
      new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, fog: false }),
    );
    l.renderOrder = 51;
    (outline ? this.outline : this.preview).add(l);
  }

  /** Round handle that keeps its size on screen. */
  handle(p: P3, color = "#ffd23f", outline = true) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), flat(color, 0.95));
    m.position.set(...p);
    m.renderOrder = 53;
    (outline ? this.outline : this.preview).add(m);
    this.fixed.add(m);
  }

  box(o: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(o);
    if (box.isEmpty()) return;
    const h = new THREE.Box3Helper(box, new THREE.Color("#ffd23f"));
    (h.material as THREE.LineBasicMaterial).fog = false;
    this.outline.add(h);
  }
  add(o: THREE.Object3D, outline = false) {
    (outline ? this.outline : this.preview).add(o);
  }

  private put(pos: number[], color: string, opacity: number, outline: boolean) {
    const g = new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(pos, 3),
    );
    const m = new THREE.Mesh(g, flat(color, opacity));
    m.renderOrder = 50;
    (outline ? this.outline : this.preview).add(m);
  }

  update(camera: THREE.PerspectiveCamera, height: number) {
    const size = (p: THREE.Vector3) => (p.distanceTo(camera.position) / height) * 0.93;
    if (this.cursor.visible) this.cursor.scale.setScalar(size(this.cursor.position) * 11);
    for (const h of this.fixed) h.scale.setScalar(size(h.position) * 8);
  }
}
