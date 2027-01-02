import { SquareDashed } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { RoomPanel } from "./RoomPanel";
import { RoomTool } from "./RoomTool";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: SquareDashed,
  createTool: (engine) => new RoomTool(engine),
  Panel: RoomPanel,
});
