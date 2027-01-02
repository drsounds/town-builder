import type { BridgeStyle, RoadType } from "@/core/doc/types";
import { kept } from "@/core/kept";

export const bridgeSettings = kept<{ type: RoadType; style: BridgeStyle; clearance: number }>(
  "bridge",
  {
    type: "street",
    style: "arch",
    clearance: 4,
  },
);
