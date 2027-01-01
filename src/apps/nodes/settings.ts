import type { ShapeKind } from "@/core/doc/types";
import { Store } from "@/core/store";

export type NodeKind = "empty" | "player-spawn" | "car-spawn" | ShapeKind;
export const nodeSettings = new Store<{ kind: NodeKind; color: string }>({
  kind: "empty",
  color: "#d08a4a",
});
