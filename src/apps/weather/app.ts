import { CloudSun } from "lucide-react";
import { defineApp, type AppManifest } from "@/core/apps/types";
import manifest from "./manifest.json";
import { WeatherPanel } from "./WeatherPanel";

export default defineApp({
  manifest: manifest as AppManifest,
  icon: CloudSun,
  Panel: WeatherPanel,
});
