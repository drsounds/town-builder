import type { Interior, V2 } from "@/core/doc/types";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { floorsOf, levelsOf } from "@/core/geometry/buildings";
import { addStairwell, wellFits, wellSize } from "@/core/doc/layouts";
import { LIFT_SIZE, liftTurn, rectRing, stairSize } from "@/core/geometry/interior";
import { boxOf, clamp } from "@/core/geometry/poly";
import { stairsSettings } from "./settings";

export class StairsTool extends PlaceTool {
  protected plan(space: InsideSpace, at: V2) {
    const { kind, turn, color } = stairsSettings.get();
    const ry = (turn * Math.PI) / 180;
    const { level, b, storey } = space;
    const levels = levelsOf(b);
    const [low, top] = [levels[0], levels[levels.length - 1]];
    if (low === top) return "This building has one floor. Add floors or a basement to it first.";
    if (kind === "well") {
      const size = wellSize(b);
      // Right up to the walls around it, which it shares.
      const box = boxOf(space.room);
      const across = turn % 180 === 90;
      const fit = (v: number, lo: number, hi: number, half: number) =>
        lo + half > hi - half ? (lo + hi) / 2 : clamp(v, lo + half, hi - half);
      // A tap next to an outer wall is close enough.
      const to: V2 = [
        fit(at[0], box.x0, box.x1, size[across ? 0 : 1] / 2),
        fit(at[1], box.z0, box.z1, size[across ? 1 : 0] / 2),
      ];
      const spot = space.block(to, [size[1] - 0.02, size[0] - 0.02], ry);
      const ring = rectRing(spot, size[1] / 2, size[0] / 2);
      if (!wellFits(b, ring))
        return "There is no room for a stairwell here on every floor. Try another spot, or turn it.";
      return { ring, add: (i: Interior) => addStairwell(b, i, spot) };
    }
    if (kind === "lift") {
      const { x, z } = space.block(at, [LIFT_SIZE, LIFT_SIZE], ry);
      const part = { from: low, to: top, x, z, ry, color };
      return { list: "lifts" as const, part: { ...part, ry: liftTurn(b, part) } };
    }
    if (!floorsOf(b)[level + 1]) return "This is the top floor. Stairs go up from the floor below.";
    const { x, z } = space.block(at, stairSize(kind, storey.h), ry);
    return { list: "stairs" as const, part: { level, x, z, ry, kind, color } };
  }
  key(e: KeyboardEvent) {
    if (e.code !== "KeyR") return false;
    stairsSettings.patch({ turn: (stairsSettings.get().turn + 90) % 360 });
    return true;
  }
}
