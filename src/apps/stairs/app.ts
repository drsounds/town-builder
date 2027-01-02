import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { StairsPanel } from "./StairsPanel";
import { StairsTool } from "./StairsTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: ChartNoAxesColumnIncreasing,
  createTool: (engine) => new StairsTool(engine),
  Panel: StairsPanel,
});
