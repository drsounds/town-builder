import type { OpeningKind } from "@/core/doc/types";
import { Store } from "@/core/store";

export const openingSettings = new Store<{ kind: OpeningKind; width: number; color: string }>({
  kind: "door",
  width: 0.95,
  color: "#f2efe6",
});
export const OPENING_COLORS = ["#f2efe6", "#9a6a3c", "#3b4046", "#3f6a52", "#a8433a"];
