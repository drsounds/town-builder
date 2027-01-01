import type { StrokeShape } from "@/core/engine/StrokeTool";
import { Store } from "@/core/store";

export type WaterShape = "river" | "river-curve" | "river-free" | "pond" | "basin" | "polygon";
export const STROKES: Record<WaterShape, StrokeShape> = {
  river: "straight",
  "river-curve": "curve",
  "river-free": "free",
  pond: "free",
  basin: "block",
  polygon: "polygon",
};
export const waterSettings = new Store<{ shape: WaterShape; width: number; drop: number }>({
  shape: "river-free",
  width: 18,
  drop: 0.8,
});
export const isRiver = (s: WaterShape) => s.startsWith("river");
