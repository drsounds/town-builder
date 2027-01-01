import { Waves } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { WaterPanel } from "./WaterPanel";
import { WaterTool } from "./WaterTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Waves,
  createTool: (engine) => new WaterTool(engine),
  Panel: WaterPanel,
});
