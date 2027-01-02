import { MousePointer2 } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { InsideSelectPanel } from "./InsideSelectPanel";
import { InsideSelectTool } from "./InsideSelectTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: MousePointer2,
  createTool: (engine) => new InsideSelectTool(engine),
  Panel: InsideSelectPanel,
});
