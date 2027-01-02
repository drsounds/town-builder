import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from "lucide-react";
import { sunAt, writeTime } from "@/core/sky/calendar";
import { clock } from "@/core/sky/clock";
import { weatherAt } from "@/core/sky/weather";
import { town, ui, useStore } from "@/core/store";

const ICONS = {
  clear: Sun,
  fair: CloudSun,
  cloudy: Cloud,
  rain: CloudRain,
  storm: CloudLightning,
  snow: CloudSnow,
  fog: CloudFog,
};
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The town's clock, as in soarfulness: press it to change the time and the weather. */
export const ClockPill = ({ className = "" }: { className?: string }) => {
  const now = useStore(clock.minute);
  const choice = useStore(town, (d) => d.settings.weather);
  const open = useStore(ui, (u) => u.panel === "weather");
  const kind = weatherAt(choice, now);
  const dark = sunAt(now).height < -2;
  const Icon = dark && kind === "clear" ? Moon : dark && kind === "fair" ? CloudMoon : ICONS[kind];
  return (
    <button
      type="button"
      aria-label="Time and weather"
      aria-expanded={open}
      onClick={() => ui.patch({ panel: open ? null : "weather", selection: null })}
      className={`ui-surface-strong ui-line-2 ui-ink pointer-events-auto flex h-11 items-center gap-2 self-start rounded-full border px-3.5 text-[16px] tabular-nums backdrop-blur-md ${className}`}
    >
      <Icon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
      {writeTime(now).slice(11, 16)}
      <span className="ui-ink-muted text-[14px]">{date.format(now)}</span>
    </button>
  );
};
