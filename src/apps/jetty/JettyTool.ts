import type { ToolPointer } from "@/core/apps/types";
import { newId, type V2 } from "@/core/doc/types";
import { StrokeTool, type StrokePoint } from "@/core/engine/StrokeTool";
import { inMulti, lerp2, project } from "@/core/geometry/poly";
import { toast, town, ui } from "@/core/store";
import { jettySettings } from "./settings";

export class JettyTool extends StrokeTool {
  private jetty: string | null = null;
  protected shape = () => jettySettings.get().shape;
  protected width = () => jettySettings.get().width;
  protected color = () => "#e0b27a";

  protected resolve(p: ToolPointer): StrokePoint {
    // One height all along: the deck is level, whatever the pointer is over.
    const y = this.chain[0]?.y ?? p.point.y;
    // Joins other jetties, for a platform across the end.
    const at: V2 = [p.point.x, p.point.z];
    for (const j of town.get().jetties) {
      if (this.busy && j.id === this.jetty) continue;
      for (let i = 1; i < j.points.length; i++) {
        const [a, b] = [j.points[i - 1], j.points[i]];
        const { q, d } = project(at, a, b);
        const end = [a, b].find(([x, z]) => Math.hypot(x - at[0], z - at[1]) < p.reach);
        const [x, z] = end ?? q;
        if (end || d < Math.min(p.reach, j.width / 2)) return { x, z, kind: "edge", y, g: y };
      }
    }
    const s = this.engine.snap(p.point, p.reach, { grid: ui.get().grid / 4 });
    return { ...s, dir: undefined, y, g: y };
  }

  protected commit(points: StrokePoint[], joined: boolean) {
    const { shape: _, ...look } = jettySettings.get();
    void _;
    const line = points.map((p): V2 => [p.x, p.z]);
    const own = joined && town.get().jetties.some((j) => j.id === this.jetty);
    if (!own && !this.reachesWater(line)) {
      toast("Draw the jetty out over water.");
      return;
    }
    town.edit((d) => {
      const jetty = own && d.jetties.find((j) => j.id === this.jetty);
      if (jetty) jetty.points.push(...line.slice(1));
      else {
        this.jetty = newId("j");
        d.jetties.push({ id: this.jetty, points: line, ...look });
      }
    });
  }

  private reachesWater(line: V2[]) {
    const { waters } = this.engine.view.town;
    return line.some((b, i) => {
      const a = line[Math.max(0, i - 1)];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1;
      return Array.from({ length: steps + 1 }, (_, k) => lerp2(a, b, k / steps)).some((p) =>
        waters.some((w) => inMulti(p, w.poly)),
      );
    });
  }
}
