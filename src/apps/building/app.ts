import { Building2 } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { BuildingPanel } from "./BuildingPanel";
import { BuildingTool } from "./BuildingTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Building2,
  createTool: (engine) => new BuildingTool(engine),
  Panel: BuildingPanel,
});
