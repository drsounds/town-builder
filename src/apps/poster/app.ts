import { Image } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { PosterPanel } from "./PosterPanel";
import { PosterTool } from "./PosterTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Image,
  createTool: (engine) => new PosterTool(engine),
  Panel: PosterPanel,
});
