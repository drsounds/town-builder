import { TreePine } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { SceneryPanel } from "./SceneryPanel";
import { SceneryTool } from "./SceneryTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: TreePine,
  createTool: (engine) => new SceneryTool(engine),
  Panel: SceneryPanel,
});
