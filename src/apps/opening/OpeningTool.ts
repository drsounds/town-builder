import type { V2 } from "@/core/doc/types";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { openingSettings } from "./settings";

export class OpeningTool extends PlaceTool {
  protected plan(space: InsideSpace, at: V2) {
    const s = openingSettings.get();
    const spot = space.opening(at, s.width);
    if (!spot)
      return space.level < 0
        ? "Tap a wall between two rooms. There is earth behind the outer walls."
        : "Tap a wall, or the floor next to one.";
    const { x, z, ry } = spot;
    return { list: "openings" as const, part: { level: space.level, x, z, ry, ...s } };
  }
}
