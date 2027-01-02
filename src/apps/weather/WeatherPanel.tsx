import { Clock } from "lucide-react";
import { Button, Choice, Row, Slider } from "@/components/controls";
import {
  deviceTime,
  HOUR,
  hourOf,
  parseTime,
  seasonOf,
  startOfDay,
  sunTimes,
  toSeason,
  writeTime,
  type Season,
} from "@/core/sky/calendar";
import { clock } from "@/core/sky/clock";
import { weatherAt, WEATHER_CHOICES } from "@/core/sky/weather";
import { town, useStore } from "@/core/store";

const SPEEDS: [string, string][] = [
  ["0", "Stopped"],
  ["1", "Real time"],
  ["60", "Day in 24 min"],
  ["600", "Day in 2 min"],
];
const shown = (ms: number) => writeTime(ms).slice(11, 16);

export const WeatherPanel = () => {
  const s = useStore(town, (d) => d.settings);
  const now = useStore(clock.minute);
  const { sunrise, sunset } = sunTimes(now);
  const weather = weatherAt(s.weather, now);
  return (
    <>
      <Row label="Time">
        <Slider
          value={hourOf(now)}
          min={0}
          max={23.75}
          step={0.25}
          format={() => shown(now)}
          onChange={(h) => clock.go(startOfDay(now) + h * HOUR)}
        />
      </Row>
      <Row label="Date">
        <input
          type="date"
          aria-label="Date"
          min="1900-01-01"
          max="2999-12-31"
          value={writeTime(now).slice(0, 10)}
          onChange={(e) => {
            const day = parseTime(`${e.target.value}T00:00:00`);
            if (day !== null) clock.go(day + hourOf(now) * HOUR);
          }}
          className="ui-tint-1 ui-ink h-10 rounded-lg border px-2.5 text-[16px] [color-scheme:dark] outline-none"
        />
      </Row>
      <p className="ui-ink-muted pt-2 text-[14px]">
        Sunrise {shown(sunrise)}, sunset {shown(sunset)}
      </p>
      <Row label="Season" stack>
        <Choice<Season>
          value={seasonOf(now)}
          options={[
            ["spring", "Spring"],
            ["summer", "Summer"],
            ["autumn", "Autumn"],
            ["winter", "Winter"],
          ]}
          onChange={(season) => clock.go(toSeason(now, season))}
        />
      </Row>
      <Row
        label={`Weather${s.weather === "auto" ? `: ${NAMES[weather].toLowerCase()} now` : ""}`}
        stack
      >
        <Choice
          value={s.weather}
          options={WEATHER_CHOICES}
          onChange={(v) => town.tweak((d) => void (d.settings.weather = v))}
        />
      </Row>
      <Row label="Clock" stack>
        <Choice
          value={String(s.clockSpeed)}
          options={SPEEDS}
          onChange={(v) => {
            clock.commit();
            town.tweak((d) => void (d.settings.clockSpeed = Number(v)));
          }}
        />
      </Row>
      <div className="pt-2">
        <Button
          icon={Clock}
          onClick={() => {
            town.tweak((d) => void (d.settings.clockSpeed = 1));
            clock.go(deviceTime());
          }}
        >
          Set to now
        </Button>
      </div>
    </>
  );
};

const NAMES = Object.fromEntries(WEATHER_CHOICES);
