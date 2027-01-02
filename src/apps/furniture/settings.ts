import { Store } from "@/core/store";

/** An empty colour is the piece's own. */
export const furnitureSettings = new Store<{ kind: string; turn: number; color: string }>({
  kind: "sofa",
  turn: 0,
  color: "",
});
export const FURNITURE_COLORS = ["#4f7d86", "#a8433a", "#d9b44a", "#9a6a3c", "#f2f0ea", "#2b2f33"];
