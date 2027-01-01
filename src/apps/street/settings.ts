import type { RoadType } from "@/core/doc/types";
import type { StrokeShape } from "@/core/engine/StrokeTool";
import { Store } from "@/core/store";

export const streetSettings = new Store<{ type: RoadType; shape: Exclude<StrokeShape, "polygon"> }>(
  { type: "street", shape: "straight" },
);
