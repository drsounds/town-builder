import { HOUR, seasonOf, type Season } from "./calendar";

/** What a kind of weather does to the sky and the town. All from 0 to 1. */
export type Weather = {
  /** How many clouds there are. */
  clouds: number;
  /** How much they close the sky and hide the sun. */
  cover: number;
  rain: number;
  snow: number;
  fog: number;
  wind: number;
  /** Lightning. */
  storm: number;
};

const calm: Weather = { clouds: 0, cover: 0, rain: 0, snow: 0, fog: 0, wind: 0.15, storm: 0 };

export const WEATHERS = {
  clear: calm,
  fair: { ...calm, clouds: 0.3, cover: 0.08, wind: 0.25 },
  cloudy: { ...calm, clouds: 0.85, cover: 0.65, wind: 0.35 },
  rain: { ...calm, clouds: 1, cover: 0.9, rain: 0.55, fog: 0.15, wind: 0.4 },
  storm: { ...calm, clouds: 1, cover: 1, rain: 1, fog: 0.25, wind: 1, storm: 1 },
  snow: { ...calm, clouds: 0.9, cover: 0.8, snow: 0.7, fog: 0.25, wind: 0.3 },
  fog: { ...calm, clouds: 0.4, cover: 0.75, fog: 1, wind: 0.08 },
} satisfies Record<string, Weather>;

export type WeatherKind = keyof typeof WEATHERS;
/** "auto" changes through the day and suits the season. */
export type WeatherChoice = WeatherKind | "auto";
export const WEATHER_CHOICES: [WeatherChoice, string][] = [
  ["auto", "Changing"],
  ["clear", "Clear"],
  ["fair", "Fair"],
  ["cloudy", "Cloudy"],
  ["rain", "Rain"],
  ["storm", "Storm"],
  ["snow", "Snow"],
  ["fog", "Fog"],
];

// Out of 20.
const ODDS: Record<Season, [WeatherKind, number][]> = {
  spring: [
    ["clear", 5],
    ["fair", 7],
    ["cloudy", 4],
    ["rain", 3],
    ["fog", 1],
  ],
  summer: [
    ["clear", 7],
    ["fair", 7],
    ["cloudy", 2],
    ["rain", 2],
    ["storm", 2],
  ],
  autumn: [
    ["clear", 3],
    ["fair", 4],
    ["cloudy", 5],
    ["rain", 5],
    ["storm", 1],
    ["fog", 2],
  ],
  winter: [
    ["clear", 5],
    ["fair", 3],
    ["cloudy", 5],
    ["snow", 6],
    ["fog", 1],
  ],
};
const SPELL = 4 * HOUR;

/** The changing weather at a time. The same date always has the same weather. */
export const forecast = (ms: number): WeatherKind => {
  let h = Math.imul(Math.floor(ms / SPELL) ^ 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  let pick = ((h ^ (h >>> 13)) >>> 0) % 20;
  for (const [kind, odds] of ODDS[seasonOf(ms)]) if ((pick -= odds) < 0) return kind;
  return "fair";
};

export const weatherAt = (choice: WeatherChoice, ms: number): WeatherKind =>
  choice === "auto" ? forecast(ms) : choice;
