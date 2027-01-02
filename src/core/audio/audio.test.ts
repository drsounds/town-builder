import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { natureOf, parseTime } from "../sky/calendar";
import { WEATHERS, type WeatherKind } from "../sky/weather";
import { airLevels } from "./ambience";
import { sounds, SOUNDS } from "./sounds";
import { engineRate, stepOn } from "./Soundscape";

const files = readdirSync(join(import.meta.dir, "files")).map((f) => f.replace(".mp3", ""));

test("every sound has its file, and every file is used and listed with its source", () => {
  const used = Object.entries(SOUNDS).flatMap(([name, s]) => [
    name === "thunder" ? "thunder-1" : name,
    ...("also" in s ? s.also : []),
  ]);
  expect(files.sort()).toEqual(used.sort());
  const list = readFileSync(join(import.meta.dir, "../../../docs/sounds.md"), "utf8");
  for (const f of files)
    expect(list).toMatch(new RegExp(`\`${f}\` +\\| \\[.+\\]\\(https://freesound\\.org/`));
});

test("without audio, sounds do nothing", () => {
  sounds.listen()();
  sounds.play("lift-crash");
  sounds.hold("rain", "air");
});

test("the air follows the weather, the hour and the season", () => {
  const air = (day: string, weather: WeatherKind, night: number) =>
    airLevels({
      weather: WEATHERS[weather],
      nature: natureOf(parseTime(`${day}T12:00:00`)!),
      night,
      traffic: 1,
    });
  const noon = air("2026-06-20", "clear", 0);
  expect(noon.birds).toBeGreaterThan(0.2);
  expect(noon.crickets).toBe(0);
  expect(noon.rain).toBe(0);
  const night = air("2026-07-20", "clear", 1);
  expect(night.crickets).toBeGreaterThan(0.2);
  expect(night.birds).toBe(0);
  const storm = air("2026-06-20", "storm", 0);
  expect(storm.rain).toBeGreaterThan(0.5);
  expect(storm.wind).toBeGreaterThan(noon.wind * 3);
  expect(storm.birds).toBe(0);
  expect(air("2026-01-15", "clear", 1).crickets).toBe(0);
});

test("steps sound like what they are on", () => {
  expect(stepOn("grass", false)).toBe("step-grass");
  expect(stepOn("sidewalk", false)).toBe("step-stone");
  expect(stepOn("planks", false)).toBe("step-wood");
  expect(stepOn("floor-parquet", false)).toBe("step-wood");
  expect(stepOn("grass", true)).toBe("step-snow");
  expect(stepOn(undefined, false)).toBe("step-stone");
});

test("an engine changes gear as the car speeds up", () => {
  expect(engineRate(6.9)).toBeGreaterThan(engineRate(1));
  expect(engineRate(7.1)).toBeLessThan(engineRate(6.9));
  for (let v = -9; v < 45; v++) {
    expect(engineRate(v, 1)).toBeGreaterThan(0.6);
    expect(engineRate(v, 1)).toBeLessThan(1.6);
  }
});
