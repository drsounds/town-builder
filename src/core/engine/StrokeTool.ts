import type { Tool, ToolPointer } from "../apps/types";
import type { V2 } from "../doc/types";
import type { P3 } from "../geometry/MeshBuilder";
import { dist, norm, simplify, sub, tangentArc } from "../geometry/poly";
import { ui } from "../store";
import type { Engine } from "./Engine";
import type { Snap } from "./Snapper";

/** A snapped point with its final height. */
export type StrokePoint = Snap & { y: number; g: number };
export type StrokeShape = "straight" | "curve" | "free" | "block" | "polygon";

/**
 * Drawing by dragging or by tapping points, shared by everything made of
 * lines. A drag is one piece. Taps form a chain: each one adds a piece, a tap
 * on the last point ends it. Polygons close on their first point.
 */
export abstract class StrokeTool implements Tool {
  protected chain: StrokePoint[] = [];
  private dir: V2 | null = null;
  private raw: V2[] = [];
  private pressed: { screen: [number, number]; fresh: boolean } | null = null;

  constructor(protected readonly engine: Engine) {}

  protected abstract shape(): StrokeShape;
  protected abstract width(): number;
  protected color = () => "#ffffff";
  protected abstract resolve(p: ToolPointer): StrokePoint;
  /** An open line, in order. `joined` when it continues the previous commit. */
  protected abstract commit(points: StrokePoint[], joined: boolean): void;
  /** A closed outline. */
  protected commitRing(points: StrokePoint[]) {
    this.commit([...points, points[0]], false);
  }

  get busy() {
    return this.chain.length > 0;
  }

  /** Ends the chain; the "Done" button. */
  finish = () => {
    if (this.shape() === "polygon" && this.chain.length > 2) this.commitRing(this.chain);
    this.reset();
  };

  reset = () => {
    this.chain = [];
    this.dir = null;
    this.raw = [];
    this.pressed = null;
    this.engine.overlay.clearPreview();
    ui.patch({ hint: "" });
  };

  deactivate() {
    this.reset();
  }

  hover(p: ToolPointer) {
    const s = this.aim(p);
    this.engine.overlay.marker(s);
    if (this.chain.length) this.preview(s);
  }

  down(p: ToolPointer) {
    const s = this.aim(p);
    this.pressed = { screen: p.screen, fresh: !this.chain.length };
    if (!this.chain.length) {
      this.chain = [s];
      this.dir = (s.kind === "node" && s.dir) || null;
    }
    this.raw = [[p.point.x, p.point.z]];
    this.engine.overlay.marker(s);
  }

  move(p: ToolPointer) {
    if (!this.pressed) return;
    const s = this.aim(p);
    this.engine.overlay.marker(s);
    if (this.shape() === "free") {
      const q: V2 = [s.x, s.z];
      const on: V2 = s.kind === "free" || s.kind === "grid" ? [p.point.x, p.point.z] : q;
      if (dist(on, this.raw[this.raw.length - 1]) > 1) this.raw.push(on);
    }
    this.preview(s);
  }

  up(p: ToolPointer) {
    if (!this.pressed) return;
    const { screen, fresh } = this.pressed;
    this.pressed = null;
    const moved =
      Math.hypot(p.screen[0] - screen[0], p.screen[1] - screen[1]) > 8 ||
      (this.shape() === "free" && this.raw.length > 3);
    const s = this.aim(p);
    const shape = this.shape();
    const last = this.chain[this.chain.length - 1];
    if (shape === "free" || shape === "block") {
      if (moved) {
        const points = this.path(s);
        if (shape === "block") this.commitRing(points);
        else this.commit(points, false);
      }
      this.reset();
      return;
    }
    // A plain first tap only starts the line.
    if (fresh && !moved) return;
    const same = Math.hypot(s.x - last.x, s.z - last.z) < 0.8;
    if (shape === "polygon") {
      const closes =
        this.chain.length > 2 &&
        Math.hypot(s.x - this.chain[0].x, s.z - this.chain[0].z) < Math.max(1.5, p.reach);
      if (closes || (same && this.chain.length > 2)) this.finish();
      else if (!same) this.chain.push(s);
      if (this.chain.length) this.preview(s);
      return;
    }
    if (same) return this.finish();
    const points = this.path(s);
    const joined = !fresh;
    this.commit(points, joined);
    if (fresh) return this.reset();
    const [a, b] = points.slice(-2);
    this.dir = [b.x - a.x, b.z - a.z];
    this.chain = [s];
    this.engine.overlay.clearPreview();
    // Landing on an existing street corner closes the line.
    if (s.kind === "node") this.reset();
  }

  cancel() {
    if (this.pressed?.fresh) this.reset();
    this.pressed = null;
  }

  key(e: KeyboardEvent) {
    if ((e.code === "Escape" || e.code === "Enter") && this.chain.length) {
      if (e.code === "Escape") this.reset();
      else this.finish();
      return true;
    }
    return false;
  }

  private aim(p: ToolPointer): StrokePoint {
    const from = this.chain[this.chain.length - 1];
    if (p.alt && from && this.shape() !== "block") {
      // Alt: 15 degree steps from the last point.
      const d: V2 = [p.point.x - from.x, p.point.z - from.z];
      const step = Math.PI / 12;
      const a = Math.round(Math.atan2(d[1], d[0]) / step) * step;
      const l = Math.hypot(...d);
      p.point.x = from.x + Math.cos(a) * l;
      p.point.z = from.z + Math.sin(a) * l;
      return { ...this.resolve(p), x: p.point.x, z: p.point.z, kind: "free" };
    }
    return this.resolve(p);
  }

  /** From the chain's last point to `to`, with heights spread along the way. */
  private path(to: StrokePoint): StrokePoint[] {
    const from = this.chain[this.chain.length - 1];
    const a: V2 = [from.x, from.z];
    const b: V2 = [to.x, to.z];
    const shape = this.shape();
    if (shape === "block") {
      const at = (x: number, z: number): StrokePoint => ({
        ...to,
        kind: "free",
        x,
        z,
        ...this.heightFor(x, z, to),
      });
      return [from, at(to.x, from.z), to, at(from.x, to.z)];
    }
    let line: V2[] = [a, b];
    if (shape === "curve" && this.dir) line = tangentArc(a, this.dir, b);
    if (shape === "free") line = simplify([a, ...this.raw.slice(1, -1), b], 0.9);
    const total = line.reduce((s, p, i) => s + (i ? dist(line[i - 1], p) : 0), 0) || 1;
    let run = 0;
    return line.map((p, i) => {
      if (i) run += dist(line[i - 1], p);
      if (i === 0) return from;
      if (i === line.length - 1) return to;
      const t = run / total;
      const own = this.heightFor(p[0], p[1], to);
      const above = from.y - from.g + (to.y - to.g - from.y + from.g) * t;
      return { x: p[0], z: p[1], kind: "free", y: own.g + above, g: own.g };
    });
  }

  protected heightFor(_x: number, _z: number, to: StrokePoint): { y: number; g: number } {
    return { y: to.y, g: to.g };
  }

  private preview(s: StrokePoint) {
    const o = this.engine.overlay;
    o.clearPreview();
    const shape = this.shape();
    let pts = shape === "polygon" ? [...this.chain, s] : this.path(s);
    if (shape === "block") pts = [...pts, pts[0]];
    const line = pts.map((q): P3 => [q.x, q.y, q.z]);
    const width = this.width();
    if (width > 0.2 && shape !== "polygon") o.ribbon(line, width, this.color());
    o.line(line.map((q): P3 => [q[0], q[1] + 0.2, q[2]]));
    const length = pts.reduce(
      (l, q, i) => l + (i ? Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0),
      0,
    );
    const rise = s.y - this.chain[this.chain.length - 1].y;
    const grade = Math.round((Math.abs(rise) / Math.max(1, length)) * 100);
    const steep = grade > 20 ? " · steep!" : "";
    ui.patch({
      hint: `${length.toFixed(0)} m${Math.abs(rise) > 0.1 ? ` · slope ${grade}%${steep}` : ""}`,
    });
  }
}

export const direction = (a: { x: number; z: number }, b: { x: number; z: number }): V2 =>
  norm(sub([b.x, b.z], [a.x, a.z]));
