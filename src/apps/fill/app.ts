import { PaintBucket } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { FillPanel } from "./FillPanel";
import { FillTool } from "./FillTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: PaintBucket,
  createTool: (engine) => new FillTool(engine),
  Panel: FillPanel,
});
