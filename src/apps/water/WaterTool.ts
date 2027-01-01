import type { ToolPointer } from "@/core/apps/types";
import { newId, type V2 } from "@/core/doc/types";
import { StrokeTool, type StrokePoint } from "@/core/engine/StrokeTool";
import { area, simplify, strokePolygons, union } from "@/core/geometry/poly";
import { town, ui } from "@/core/store";
import { isRiver, STROKES, waterSettings } from "./settings";

export class WaterTool extends StrokeTool {
  private river: string | null = null;
  protected shape = () => STROKES[waterSettings.get().shape];
  protected width = () => (isRiver(waterSettings.get().shape) ? waterSettings.get().width : 0.5);
  protected color = () => "#57b6e6";

  protected resolve(p: ToolPointer): StrokePoint {
    const s = this.engine.snap(p.point, p.reach, {
      grid: this.shape() === "free" ? 0 : ui.get().grid,
    });
    return { ...s, y: p.point.y, g: p.point.y };
  }

  protected commit(points: StrokePoint[], joined: boolean) {
    const { shape, width, drop } = waterSettings.get();
    const line = points.map((p): V2 => [p.x, p.z]);
    if (!isRiver(shape)) return this.addArea(simplify(line, 0.8));
    town.edit((d) => {
      const river = joined && d.waters.find((w) => w.id === this.river);
      if (river) river.points.push(...line.slice(1));
      else {
        this.river = newId("w");
        // A short river still needs a shape.
        if (strokePolygons(line, width).length)
          d.waters.push({ id: this.river, kind: "river", points: line, width, drop });
      }
    });
  }

  protected commitRing(points: StrokePoint[]) {
    this.addArea(points.map((p): V2 => [p.x, p.z]));
  }

  private addArea(ring: V2[]) {
    const clean = ring.length > 2 ? union([[ring]]) : [];
    const size = clean.reduce((s, p) => s + Math.abs(area(p[0])), 0);
    if (size < 4) return;
    const { drop } = waterSettings.get();
    town.edit((d) => {
      for (const poly of clean)
        d.waters.push({ id: newId("w"), kind: "area", points: poly[0], width: 0, drop });
    });
  }
}
