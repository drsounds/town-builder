import { FolderOpen } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { TownPanel } from "./TownPanel";

export default defineApp({ manifest: manifest as AppManifest, icon: FolderOpen, Panel: TownPanel });
