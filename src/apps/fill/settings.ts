import type { Mix } from "@/core/doc/objectOps";
import type { Surface } from "@/core/doc/types";
import { Store } from "@/core/store";

export const fillSettings = new Store<{
  what: "surface" | "buildings";
  surface: Surface;
  lift: number;
  mix: Mix;
}>({
  what: "surface",
  surface: "grass",
  lift: 0,
  mix: "old-town",
});
