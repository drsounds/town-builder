import type { ToolPointer } from "@/core/apps/types";
import { newId, type V2 } from "@/core/doc/types";
import { StrokeTool, type StrokePoint } from "@/core/engine/StrokeTool";
import { town, ui } from "@/core/store";
import { walkwaySettings } from "./settings";

export class WalkwayTool extends StrokeTool {
  private walk: string | null = null;
  protected shape = () => walkwaySettings.get().shape;
  protected width = () => walkwaySettings.get().width;
  protected color = () => "#e8b48f";

  protected resolve(p: ToolPointer): StrokePoint {
    // Joins the ends of other paths, then the back of the sidewalk.
    for (const w of town.get().walks)
      for (const [x, z] of w.points)
        if (Math.hypot(x - p.point.x, z - p.point.z) < p.reach)
          return { x, z, kind: "node", y: p.point.y, g: p.point.y };
    const grid = this.shape() === "free" ? 0 : ui.get().grid / 2;
    const s = this.engine.snap(p.point, p.reach, { borders: true, grid });
    return { ...s, dir: undefined, y: p.point.y, g: p.point.y };
  }

  protected commit(points: StrokePoint[], joined: boolean) {
    const { surface, width } = walkwaySettings.get();
    const line = points.map((p): V2 => [p.x, p.z]);
    town.edit((d) => {
      const walk = joined && d.walks.find((w) => w.id === this.walk);
      if (walk) walk.points.push(...line.slice(1));
      else {
        this.walk = newId("k");
        d.walks.push({ id: this.walk, points: line, width, surface });
      }
    });
  }
}
