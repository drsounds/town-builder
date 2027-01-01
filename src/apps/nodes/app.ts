import { Shapes } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { NodesPanel } from "./NodesPanel";
import { NodesTool } from "./NodesTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Shapes,
  createTool: (engine) => new NodesTool(engine),
  Panel: NodesPanel,
});
