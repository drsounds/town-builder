import type { V2 } from "@/core/doc/types";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { FURNITURE } from "@/core/geometry/furniture";
import { furnitureSettings } from "./settings";

export class FurnitureTool extends PlaceTool {
  protected plan(space: InsideSpace, at: V2) {
    const { kind, turn, color } = furnitureSettings.get();
    const { x, z, ry } = space.item(kind, at, (turn * Math.PI) / 180);
    return {
      list: "items" as const,
      part: { level: space.level, kind, x, y: 0, z, ry, color: color || FURNITURE[kind].color },
    };
  }
  key(e: KeyboardEvent) {
    if (e.code !== "KeyR") return false;
    furnitureSettings.patch({ turn: (furnitureSettings.get().turn + 45) % 360 });
    return true;
  }
}
