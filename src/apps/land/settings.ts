import { Store } from "@/core/store";

export type LandShape = "brush" | "coast" | "block" | "polygon";
export const landSettings = new Store<{
  make: "land" | "water";
  shape: LandShape;
  width: number;
}>({
  make: "land",
  shape: "brush",
  width: 50,
});
