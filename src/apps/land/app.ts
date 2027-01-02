import { LandPlot } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { LandPanel } from "./LandPanel";
import { LandTool } from "./LandTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: LandPlot,
  createTool: (engine) => new LandTool(engine),
  Panel: LandPanel,
});
