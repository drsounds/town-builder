import { Armchair } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { FurniturePanel } from "./FurniturePanel";
import { FurnitureTool } from "./FurnitureTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Armchair,
  createTool: (engine) => new FurnitureTool(engine),
  Panel: FurniturePanel,
});
