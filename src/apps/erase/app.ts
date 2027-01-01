import { Eraser } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { ErasePanel } from "./ErasePanel";
import { EraseTool } from "./EraseTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Eraser,
  createTool: (engine) => new EraseTool(engine),
  Panel: ErasePanel,
});
