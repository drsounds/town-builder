import type { V2 } from "@/core/doc/types";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { clearance, opensFor, partRing } from "@/core/geometry/interior";
import { levelsOf } from "@/core/geometry/buildings";
import { FURNITURE } from "@/core/geometry/furniture";
import { inRing } from "@/core/geometry/poly";
import { furnitureSettings } from "./settings";

/** A piece of furniture at a point of the floor, or why it can't stand there. */
export const planItem = (space: InsideSpace, kind: string, at: V2, turn = 0, color = "") => {
  const def = FURNITURE[kind];
  const { b, level } = space;
  const part = {
    level,
    kind,
    y: 0,
    ...space.item(kind, at, turn),
    color: color || def.color,
  };
  if (def.poolside) {
    if (!space.poolEdge(at, def.size[1]))
      return "Draw a pool on this floor first. It stands at the edge.";
    const [p, , , q] = partRing(b, "items", { ...part, id: "" });
    if (![p, q].every((p) => inRing(p, space.room)))
      return `It needs ${def.size[0].toFixed(1)} m behind the edge of the pool.`;
    if (opensFor(b, level, def.stand ?? 0) === null) {
      const top = levelsOf(b).length;
      let high = 0;
      for (let up = 0; up < top; up++) high = Math.max(high, clearance(b, level, up));
      return `The building is too low. It needs ${(def.stand ?? 0) + 2} m, and there are ${high.toFixed(1)} m.`;
    }
  }
  return { list: "items" as const, part };
};

export class FurnitureTool extends PlaceTool {
  protected plan(space: InsideSpace, at: V2) {
    const { kind, turn, color } = furnitureSettings.get();
    return planItem(space, kind, at, (turn * Math.PI) / 180, color);
  }
  key(e: KeyboardEvent) {
    if (e.code !== "KeyR") return false;
    furnitureSettings.patch({ turn: (furnitureSettings.get().turn + 45) % 360 });
    return true;
  }
}
