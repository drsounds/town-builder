import type { ToolPointer } from "@/core/apps/types";
import { brushArea, drawLand } from "@/core/doc/landOps";
import { SEA_LEVEL, type V2 } from "@/core/doc/types";
import { StrokeTool, type StrokePoint, type StrokeShape } from "@/core/engine/StrokeTool";
import type { P3 } from "@/core/geometry/MeshBuilder";
import { simplify, union, type MultiPoly } from "@/core/geometry/poly";
import { toast, town, ui } from "@/core/store";
import { landSettings, type LandShape } from "./settings";

const STROKES: Record<LandShape, StrokeShape> = {
  brush: "free",
  coast: "free",
  block: "block",
  polygon: "polygon",
};
/** Seconds between updates of the town while the brush moves. */
const STEP = 0.12;

export class LandTool extends StrokeTool {
  /** The brush stroke so far, and the land before it. */
  private sweep: { path: V2[]; before: MultiPoly; width: number; changed: boolean } | null = null;
  private wait = 0;

  protected shape = () => STROKES[landSettings.get().shape];
  protected width = () => 0.5;
  protected color = () => (landSettings.get().make === "land" ? "#8fce5a" : "#57b6e6");

  protected resolve(p: ToolPointer): StrokePoint {
    const grid = this.shape() === "free" ? 0 : ui.get().grid;
    const s = this.engine.snap(p.point, p.reach, { grid });
    return { ...s, y: p.point.y, g: p.point.y };
  }

  protected commit(points: StrokePoint[]) {
    this.draw(
      simplify(
        points.map((p): V2 => [p.x, p.z]),
        0.8,
      ),
    );
  }
  protected commitRing(points: StrokePoint[]) {
    this.draw(points.map((p): V2 => [p.x, p.z]));
  }
  private draw(ring: V2[]) {
    if (ring.length < 3) return;
    town.edit((d) => {
      if (d.land) d.land = drawLand(d.land, union([[ring]]), landSettings.get().make);
    });
  }

  // ---------- the brush ----------

  private get brush() {
    return landSettings.get().shape === "brush";
  }

  private ring(p: ToolPointer) {
    const o = this.engine.overlay;
    o.clearPreview();
    const r = landSettings.get().width / 2;
    const { ground } = this.engine.view.town;
    o.line(
      Array.from({ length: 41 }, (_, i): P3 => {
        const a = (i / 20) * Math.PI;
        const [x, z] = [p.point.x + Math.cos(a) * r, p.point.z + Math.sin(a) * r];
        return [x, Math.max(SEA_LEVEL, ground.at(x, z) ?? 0) + 0.3, z];
      }),
      this.color(),
    );
  }

  /** Redraws the whole stroke from the land before it, which keeps the coast clean. */
  private paint() {
    const s = this.sweep;
    if (!s?.changed) return;
    s.changed = false;
    town.edit((d) => {
      d.land = drawLand(s.before, brushArea(s.path, s.width), landSettings.get().make);
    });
  }

  hover(p: ToolPointer) {
    if (!town.get().land) return;
    if (this.brush) this.ring(p);
    else super.hover(p);
  }

  down(p: ToolPointer) {
    const { land } = town.get();
    if (!land) return toast("This town is on dry land. Start a water town to draw land.");
    if (!this.brush) return super.down(p);
    this.sweep = {
      path: [[p.point.x, p.point.z]],
      before: land,
      width: landSettings.get().width,
      changed: true,
    };
    // A moment's patience, so that a second finger can still turn this into a pinch.
    this.wait = STEP;
    town.beginStroke();
    this.ring(p);
  }

  move(p: ToolPointer) {
    if (!this.sweep) return super.move(p);
    const { path, width } = this.sweep;
    const [x, z] = path[path.length - 1];
    if (Math.hypot(p.point.x - x, p.point.z - z) > Math.max(1, width / 20)) {
      path.push([p.point.x, p.point.z]);
      this.sweep.changed = true;
    }
    this.ring(p);
  }

  tick(dt: number) {
    if (!this.sweep) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = STEP;
    this.paint();
  }

  up(p: ToolPointer) {
    if (!this.sweep) return super.up(p);
    this.endSweep();
    if (!p.touch) this.ring(p);
  }

  private endSweep() {
    this.paint();
    this.sweep = null;
    town.endStroke();
    this.engine.overlay.clearPreview();
  }

  cancel() {
    if (!this.sweep) return super.cancel();
    this.sweep = null;
    town.cancelStroke();
    this.engine.overlay.clearPreview();
  }

  deactivate() {
    if (this.sweep) this.endSweep();
    super.deactivate();
  }
}
