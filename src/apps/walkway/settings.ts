import type { WalkSurface } from "@/core/doc/types";
import { kept } from "@/core/kept";

export const walkwaySettings = kept<{
  surface: WalkSurface;
  width: number;
  shape: "straight" | "curve" | "free";
}>("walkway", {
  surface: "paving",
  width: 2.4,
  shape: "free",
});
