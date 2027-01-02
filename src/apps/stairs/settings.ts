import type { StairKind } from "@/core/doc/types";
import { kept } from "@/core/kept";

export const stairsSettings = kept<{
  kind: StairKind | "lift" | "well";
  turn: number;
  color: string;
}>("stairs", {
  kind: "turn",
  turn: 0,
  color: "#a87b4f",
});
export const STAIR_COLORS = ["#a87b4f", "#6a4a32", "#d8d4cb", "#5b6166", "#a8433a"];
