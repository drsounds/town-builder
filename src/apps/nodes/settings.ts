import type { ShapeKind } from "@/core/doc/types";
import { kept } from "@/core/kept";

export type NodeKind = "empty" | "player-spawn" | "car-spawn" | ShapeKind;
export const nodeSettings = kept<{ kind: NodeKind; color: string }>("nodes", {
  kind: "empty",
  color: "#d08a4a",
});
