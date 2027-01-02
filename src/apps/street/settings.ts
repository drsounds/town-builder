import type { RoadType } from "@/core/doc/types";
import type { StrokeShape } from "@/core/engine/StrokeTool";
import { kept } from "@/core/kept";

export const streetSettings = kept<{ type: RoadType; shape: Exclude<StrokeShape, "polygon"> }>(
  "street",
  { type: "street", shape: "straight" },
);
