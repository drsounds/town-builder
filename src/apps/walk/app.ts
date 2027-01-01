import { PersonStanding } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";

export default defineApp({ manifest: manifest as AppManifest, icon: PersonStanding });
