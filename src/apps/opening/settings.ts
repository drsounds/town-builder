import type { OpeningKind } from "@/core/doc/types";
import { kept } from "@/core/kept";

export const openingSettings = kept<{ kind: OpeningKind; width: number; color: string }>(
  "opening",
  {
    kind: "door",
    width: 0.95,
    color: "#f2efe6",
  },
);
export const OPENING_COLORS = ["#f2efe6", "#9a6a3c", "#3b4046", "#3f6a52", "#a8433a"];
