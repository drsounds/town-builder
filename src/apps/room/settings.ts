import type { Finish } from "@/core/doc/types";
import { Store } from "@/core/store";

export const roomSettings = new Store<Finish & { shape: "room" | "wall" }>({
  shape: "room",
  floor: "parquet",
  floorColor: "#b98a5a",
  paper: "plain",
  paperColor: "#e9dfc8",
});
