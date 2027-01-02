import type { V2 } from "@/core/doc/types";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { storeysOf } from "@/core/geometry/buildings";
import { LIFT_SIZE, liftTurn, stairSize } from "@/core/geometry/interior";
import { stairsSettings } from "./settings";

export class StairsTool extends PlaceTool {
  protected plan(space: InsideSpace, at: V2) {
    const { kind, turn, color } = stairsSettings.get();
    const ry = (turn * Math.PI) / 180;
    const { level, b, storey } = space;
    const floors = storeysOf(b).length;
    if (floors < 2) return "This building has one floor. Add floors to it first.";
    if (kind === "lift") {
      const { x, z } = space.block(at, [LIFT_SIZE, LIFT_SIZE], ry);
      const part = { from: 0, to: floors - 1, x, z, ry, color };
      return { list: "lifts" as const, part: { ...part, ry: liftTurn(b, part) } };
    }
    if (level + 1 >= floors) return "This is the top floor. Stairs go up from the floor below.";
    const { x, z } = space.block(at, stairSize(kind, storey.h), ry);
    return { list: "stairs" as const, part: { level, x, z, ry, kind, color } };
  }
  key(e: KeyboardEvent) {
    if (e.code !== "KeyR") return false;
    stairsSettings.patch({ turn: (stairsSettings.get().turn + 90) % 360 });
    return true;
  }
}
