import { SlidersHorizontal } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { ViewPanel } from "./ViewPanel";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: SlidersHorizontal,
  Panel: ViewPanel,
});
