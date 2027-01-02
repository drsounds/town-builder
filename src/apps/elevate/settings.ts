import type { Shape } from "@/core/doc/terrainOps";
import { kept } from "@/core/kept";

export const elevateSettings = kept<{
  shape: Shape;
  radius: number;
  speed: number;
  hardness: number;
}>("elevate", {
  shape: "raise",
  radius: 45,
  speed: 6,
  hardness: 0.3,
});
