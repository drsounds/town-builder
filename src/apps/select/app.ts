import { MousePointer2 } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { SelectPanel } from "./SelectPanel";
import { SelectTool } from "./SelectTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: MousePointer2,
  createTool: (engine) => new SelectTool(engine),
  Panel: SelectPanel,
});
