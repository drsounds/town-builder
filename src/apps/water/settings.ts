import type { StrokeShape } from "@/core/engine/StrokeTool";
import { kept } from "@/core/kept";

export type WaterShape = "river" | "river-curve" | "river-free" | "pond" | "basin" | "polygon";
export const STROKES: Record<WaterShape, StrokeShape> = {
  river: "straight",
  "river-curve": "curve",
  "river-free": "free",
  pond: "free",
  basin: "block",
  polygon: "polygon",
};
export const waterSettings = kept<{ shape: WaterShape; width: number; drop: number }>("water", {
  shape: "river-free",
  width: 18,
  drop: 0.8,
});
export const isRiver = (s: WaterShape) => s.startsWith("river");
