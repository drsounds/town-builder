import type { Finish } from "@/core/doc/types";
import { kept } from "@/core/kept";

export const roomSettings = kept<Finish & { shape: "room" | "wall" }>("room", {
  shape: "room",
  floor: "parquet",
  floorColor: "#b98a5a",
  paper: "plain",
  paperColor: "#e9dfc8",
});
