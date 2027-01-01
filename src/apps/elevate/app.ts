import { Mountain } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { ElevatePanel } from "./ElevatePanel";
import { ElevateTool } from "./ElevateTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Mountain,
  createTool: (engine) => new ElevateTool(engine),
  Panel: ElevatePanel,
});
