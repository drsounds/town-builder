import type { ToolPointer } from "@/core/apps/types";
import { addBridge } from "@/core/doc/roadOps";
import { ROAD_TYPES } from "@/core/doc/types";
import { StrokeTool, type StrokePoint, type StrokeShape } from "@/core/engine/StrokeTool";
import { town } from "@/core/store";
import { roadPoint } from "@/apps/street/roadPoint";
import { bridgeSettings } from "./settings";

export class BridgeTool extends StrokeTool {
  protected shape = (): StrokeShape => "straight";
  protected width = () => {
    const t = ROAD_TYPES[bridgeSettings.get().type];
    return (t.half + t.sidewalk) * 2;
  };
  protected color = () => "#9fd8ff";
  protected resolve = (p: ToolPointer) => roadPoint(this.engine, p, 0);

  protected commit(points: StrokePoint[]) {
    const { type, style, clearance } = bridgeSettings.get();
    town.edit((d) => addBridge(d, points[0], points[points.length - 1], clearance, type, style));
    // One bridge at a time: the next tap starts a new one.
    queueMicrotask(this.reset);
  }
}
