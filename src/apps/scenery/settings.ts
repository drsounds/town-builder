import { kept } from "@/core/kept";

export const scenerySettings = kept<{ kind: string; row: boolean; turn: number }>("scenery", {
  kind: "tree",
  row: false,
  turn: 0,
});
