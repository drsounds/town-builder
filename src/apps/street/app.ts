import { Route } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { StreetPanel } from "./StreetPanel";
import { StreetTool } from "./StreetTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: Route,
  createTool: (engine) => new StreetTool(engine),
  Panel: StreetPanel,
});
