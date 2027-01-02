import { WavesLadder } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { JettyPanel } from "./JettyPanel";
import { JettyTool } from "./JettyTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: WavesLadder,
  createTool: (engine) => new JettyTool(engine),
  Panel: JettyPanel,
});
