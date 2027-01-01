import type { BridgeStyle, RoadType } from "@/core/doc/types";
import { Store } from "@/core/store";

export const bridgeSettings = new Store<{ type: RoadType; style: BridgeStyle; clearance: number }>({
  type: "street",
  style: "arch",
  clearance: 4,
});
