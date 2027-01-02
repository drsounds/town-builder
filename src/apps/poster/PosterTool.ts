import type { V2 } from "@/core/doc/types";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { posterSettings } from "./settings";

export class PosterTool extends PlaceTool {
  protected plan(space: InsideSpace, at: V2, height: number | null) {
    const { outside, ...look } = posterSettings.get();
    // Signs on the facade hang above the door.
    const spot = space.poster(at, outside ? 2.75 : height, look.w, look.h, outside);
    if (!spot) return "Tap a wall, or the floor next to one.";
    const { x, z, ry, y } = spot;
    return { list: "posters" as const, part: { level: space.level, x, y: y!, z, ry, ...look } };
  }
}
