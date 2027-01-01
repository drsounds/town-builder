import { addRoad } from "@/core/doc/roadOps";
import { ROAD_TYPES } from "@/core/doc/types";
import type { ToolPointer } from "@/core/apps/types";
import { StrokeTool, type StrokePoint } from "@/core/engine/StrokeTool";
import { town, ui } from "@/core/store";
import { groundHeight, roadPoint } from "./roadPoint";
import { streetSettings } from "./settings";

export class StreetTool extends StrokeTool {
  protected shape = () => streetSettings.get().shape;
  protected width = () => {
    const t = ROAD_TYPES[streetSettings.get().type];
    return (t.half + t.sidewalk) * 2;
  };
  protected color = () =>
    ui.get().level > 0 ? "#9fd8ff" : ui.get().level < 0 ? "#ffb27a" : "#ffffff";
  protected resolve = (p: ToolPointer) => roadPoint(this.engine, p);

  protected heightFor(x: number, z: number) {
    const g = groundHeight(this.engine, x, z);
    return { y: g + ui.get().level, g };
  }

  protected commit(points: StrokePoint[]) {
    const { type } = streetSettings.get();
    town.edit((d) => addRoad(d, points, type));
  }
}
