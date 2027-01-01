import type { WalkSurface } from "@/core/doc/types";
import { Store } from "@/core/store";

export const walkwaySettings = new Store<{
  surface: WalkSurface;
  width: number;
  shape: "straight" | "curve" | "free";
}>({
  surface: "paving",
  width: 2.4,
  shape: "free",
});
