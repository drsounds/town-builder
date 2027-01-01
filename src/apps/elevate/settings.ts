import type { Shape } from "@/core/doc/terrainOps";
import { Store } from "@/core/store";

export const elevateSettings = new Store<{
  shape: Shape;
  radius: number;
  speed: number;
  hardness: number;
}>({
  shape: "raise",
  radius: 45,
  speed: 6,
  hardness: 0.3,
});
