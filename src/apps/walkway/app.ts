import { Footprints } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { WalkwayPanel } from "./WalkwayPanel";
import { WalkwayTool } from "./WalkwayTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Footprints,
  createTool: (engine) => new WalkwayTool(engine),
  Panel: WalkwayPanel,
});
