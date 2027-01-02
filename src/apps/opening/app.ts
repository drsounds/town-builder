import { DoorOpen } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { OpeningPanel } from "./OpeningPanel";
import { OpeningTool } from "./OpeningTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: DoorOpen,
  createTool: (engine) => new OpeningTool(engine),
  Panel: OpeningPanel,
});
