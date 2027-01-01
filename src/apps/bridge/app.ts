import { Waypoints } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { BridgePanel } from "./BridgePanel";
import { BridgeTool } from "./BridgeTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Waypoints,
  createTool: (engine) => new BridgeTool(engine),
  Panel: BridgePanel,
});
