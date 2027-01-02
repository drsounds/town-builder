import type { Mix } from "@/core/doc/objectOps";
import type { Surface } from "@/core/doc/types";
import { kept } from "@/core/kept";

export const fillSettings = kept<{
  what: "surface" | "buildings";
  surface: Surface;
  lift: number;
  mix: Mix;
  /** Meters between the sidewalk and the buildings. */
  yard: number;
}>("fill", {
  what: "surface",
  surface: "grass",
  lift: 0,
  mix: "old-town",
  yard: 0,
});
