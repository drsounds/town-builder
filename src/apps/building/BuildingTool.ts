import type { Tool, ToolPointer } from "@/core/apps/types";
import { alignBuilding, besideStreet } from "@/core/doc/alignOps";
import { addObject, footprintWorld } from "@/core/doc/objectOps";
import { IDENTITY, type Building, type NewObject, type V2 } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import { yawOf, type Snap } from "@/core/engine/Snapper";
import { StrokeTool, type StrokePoint } from "@/core/engine/StrokeTool";
import { buildingMesh, FLOOR_H, rectFootprint } from "@/core/geometry/buildings";
import { townSidewalks } from "@/core/geometry/sidewalks";
import type { P3 } from "@/core/geometry/MeshBuilder";
import { area, centroid, dist, dot, perp, project, union } from "@/core/geometry/poly";
import { town, ui } from "@/core/store";
import { buildingSettings, nextLook } from "./settings";

const look = () => {
  const { style, form, floors, basements, roof, shop, color, roofColor, accent, accent2, neon } =
    buildingSettings.get();
  return { style, form, floors, basements, roof, shop, color, roofColor, accent, accent2, neon };
};
const building = (x: number, z: number, ry: number, footprint: V2[]): NewObject => ({
  ...IDENTITY,
  ...look(),
  type: "building",
  name: "",
  props: {},
  x,
  z,
  ry,
  footprint,
});

/** Corner to corner, lined up with the nearest street. */
class RectTool implements Tool {
  private from: (Snap & { dir: V2; toward: V2; tap: V2 }) | null = null;
  private screen: [number, number] = [0, 0];
  constructor(private readonly engine: Engine) {}

  private aim(p: ToolPointer): Snap {
    for (const o of town.get().objects) {
      if (o.type !== "building") continue;
      for (const [x, z] of footprintWorld(o))
        if (Math.hypot(x - p.point.x, z - p.point.z) < p.reach) return { x, z, kind: "corner" };
    }
    return this.engine.snap(p.point, p.reach, { borders: true, grid: ui.get().grid / 2 });
  }

  /** The nearest street's direction, and the way from it to the point. */
  private street(s: Snap): { dir: V2; toward: V2 } {
    let d = 45;
    let best = { dir: [1, 0] as V2, toward: [0, 1] as V2 };
    for (const k of this.engine.view.town.network.strips.values()) {
      const hit = project([s.x, s.z], [k.from.node.x, k.from.node.z], [k.to.node.x, k.to.node.z]);
      if (hit.d >= d || hit.d < 0.5) continue;
      d = hit.d;
      const n = perp(k.dir);
      best = {
        dir: k.dir,
        toward: dot([s.x - hit.q[0], s.z - hit.q[1]], n) > 0 ? n : [-n[0], -n[1]],
      };
    }
    return best;
  }

  /** Puts the front wall along the sidewalk, and the side wall against a neighbour's. */
  private align(o: NewObject, reach: number): NewObject {
    if (!ui.get().snap || o.type !== "building") return o;
    const doc = town.get();
    return { ...o, ...alignBuilding(o, townSidewalks(doc), { reach, others: doc.objects }) };
  }

  private shape(s: Snap, moved: boolean): NewObject | null {
    const f = this.from!;
    const d: V2 = [s.x - f.x, s.z - f.z];
    const n = perp(f.dir);
    let u = dot(d, f.dir);
    let v = dot(d, n);
    const round = (k: number) => (ui.get().snap ? Math.round(k * 2) / 2 : k);
    u = round(u);
    v = round(v);
    if (!moved) {
      // A tap puts an ordinary house behind the sidewalk.
      const beside = ui.get().snap && besideStreet(f.tap, townSidewalks(town.get()), 14, 12);
      if (beside)
        return this.align(building(beside.x, beside.z, beside.ry, rectFootprint(14, 12)), 1);
      u = 14;
      v = 12 * Math.sign(dot(f.toward, n) || 1);
      const at = (a: number, b: number): V2 => [
        f.x + f.dir[0] * a + n[0] * b,
        f.z + f.dir[1] * a + n[1] * b,
      ];
      const c = at(0, v / 2 + Math.sign(v) * 0.3);
      return building(c[0], c[1], yawOf(f.dir), rectFootprint(u, Math.abs(v)));
    }
    if (Math.abs(u) < 2 || Math.abs(v) < 2) return null;
    const o = building(
      f.x + (f.dir[0] * u + n[0] * v) / 2,
      f.z + (f.dir[1] * u + n[1] * v) / 2,
      yawOf(f.dir),
      rectFootprint(Math.abs(u), Math.abs(v)),
    );
    return this.align(o, 2.5);
  }

  private preview(o: NewObject | null) {
    const { overlay, view } = this.engine;
    overlay.clearPreview();
    if (!o || o.type !== "building") return;
    const ring = footprintWorld(o as Building);
    const y = view.groundAt(o.x, o.z);
    const top = y + FLOOR_H[o.style] * o.floors;
    for (const h of [y + 0.1, top])
      overlay.line([...ring, ring[0]].map((p): P3 => [p[0], h, p[1]]));
    for (const p of ring)
      overlay.line([
        [p[0], y, p[1]],
        [p[0], top, p[1]],
      ]);
    const tris: P3[] = [];
    const [c, s] = [Math.cos(o.ry), Math.sin(o.ry)];
    for (const [key, { positions: p }] of buildingMesh({ ...o, id: "" } as Building).parts) {
      if (key === "plinth" || key === "glow") continue;
      for (let i = 0; i < p.length; i += 3)
        tris.push([o.x + p[i] * c + p[i + 2] * s, y + p[i + 1], o.z - p[i] * s + p[i + 2] * c]);
    }
    overlay.polygon(tris, o.color, 0.3);
    ui.patch({
      hint: `${dist(ring[0], ring[1]).toFixed(1)} × ${dist(ring[1], ring[2]).toFixed(1)} m · ${o.floors} floors`,
    });
  }

  hover(p: ToolPointer) {
    const s = this.aim(p);
    this.engine.overlay.marker({ ...s, y: p.point.y });
  }
  down(p: ToolPointer) {
    const s = this.aim(p);
    this.from = { ...s, ...this.street(s), tap: [p.point.x, p.point.z] };
    this.screen = p.screen;
    this.engine.overlay.marker({ ...s, y: p.point.y });
  }
  private moved = (p: ToolPointer) =>
    Math.hypot(p.screen[0] - this.screen[0], p.screen[1] - this.screen[1]) > 10;
  move(p: ToolPointer) {
    if (!this.from) return;
    const s = this.aim(p);
    this.engine.overlay.marker({ ...s, y: p.point.y });
    this.preview(this.shape(s, this.moved(p)));
  }
  up(p: ToolPointer) {
    if (!this.from) return;
    const o = this.shape(this.aim(p), this.moved(p));
    this.cancel();
    if (!o) return;
    town.edit((d) => void addObject(d, o));
    nextLook();
  }
  cancel() {
    this.from = null;
    this.engine.overlay.clearPreview();
    ui.patch({ hint: "" });
  }
  deactivate() {
    this.cancel();
  }
}

/** Any outline, corner by corner. */
class OutlineTool extends StrokeTool {
  protected shape = () => "polygon" as const;
  protected width = () => 0;
  protected resolve(p: ToolPointer): StrokePoint {
    return {
      ...this.engine.snap(p.point, p.reach, { borders: true, grid: ui.get().grid / 2 }),
      y: p.point.y,
      g: p.point.y,
    };
  }
  protected commit() {}
  protected commitRing(points: StrokePoint[]) {
    const ring = union([[points.map((p): V2 => [p.x, p.z])]])[0]?.[0];
    if (!ring || Math.abs(area(ring)) < 6) return;
    const c = centroid(ring);
    const o = building(
      c[0],
      c[1],
      0,
      ring.map((p): V2 => [p[0] - c[0], p[1] - c[1]]),
    );
    // Reject outlines no roof fits on before they reach the town.
    if (!buildingMesh({ ...o, id: "x" } as Building).parts.size) return;
    town.edit((d) => void addObject(d, o));
    nextLook();
  }
}

export class BuildingTool implements Tool {
  private readonly rect: RectTool;
  private readonly outline: OutlineTool;
  constructor(engine: Engine) {
    this.rect = new RectTool(engine);
    this.outline = new OutlineTool(engine);
  }
  private get now(): Tool {
    return buildingSettings.get().outline === "rect" ? this.rect : this.outline;
  }
  get busy() {
    return this.outline.busy;
  }
  reset = () => {
    this.rect.cancel();
    this.outline.reset();
  };
  finish = () => this.outline.finish();
  deactivate = () => this.reset();
  hover = (p: ToolPointer) => this.now.hover?.(p);
  down = (p: ToolPointer) => this.now.down?.(p);
  move = (p: ToolPointer) => this.now.move?.(p);
  up = (p: ToolPointer) => this.now.up?.(p);
  cancel = () => this.now.cancel?.();
  key = (e: KeyboardEvent) => this.now.key?.(e) ?? false;
}
