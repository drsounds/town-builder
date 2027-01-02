import { kept } from "@/core/kept";

export type LandShape = "brush" | "coast" | "block" | "polygon";
export const landSettings = kept<{
  make: "land" | "water";
  shape: LandShape;
  width: number;
}>("land", {
  make: "land",
  shape: "brush",
  width: 50,
});
