import { WavesLadder } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { PoolPanel } from "./PoolPanel";
import { PoolTool } from "./PoolTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: WavesLadder,
  createTool: (engine) => new PoolTool(engine),
  Panel: PoolPanel,
});
