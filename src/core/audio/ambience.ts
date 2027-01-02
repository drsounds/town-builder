import type { Weather } from "../sky/weather";
import type { Nature } from "../sky/calendar";
import { sounds } from "./sounds";

/** What decides how the air sounds. */
export type Air = {
  weather: Weather;
  nature: Nature;
  /** 0 by day, 1 in the dark. */
  night: number;
  /** How much traffic there is in the town, from 0 to 1. */
  traffic: number;
};

/** How loud everything in the air is, from 0 to 1. */
export const airLevels = ({ weather: w, nature, night, traffic }: Air) => {
  const dry = Math.max(0, 1 - w.rain * 1.5) * (1 - w.snow) * (1 - w.wind * 0.6);
  const dark = Math.max(0, night * 2 - 1);
  const warm = nature.bare ? 0 : 1 - nature.turned;
  return {
    rain: w.rain * 0.75,
    // Gusts grow faster than the wind.
    wind: 0.04 + w.wind ** 1.6 * 0.6,
    birds: dry * (1 - night) * (nature.bare ? 0.08 : 0.4) * (1 - w.fog * 0.5),
    crickets: dry * dark * warm * 0.6,
    city: traffic * (0.28 - night * 0.14),
  };
};

/** Plays the weather, the birds and the town's hum. Goes on for as long as it is called. */
export const playAir = (
  air: Air,
  /** `cover` is a roof close by that the rain falls on, `above` how high up in the air you are. */
  { volume = 1, cover = false, above = 0 } = {},
) => {
  const level = airLevels(air);
  const high = Math.min(1, above / 120);
  const low = 1 - high * 0.8;
  sounds.hold("rain", "air", undefined, { volume: level.rain * volume * (cover ? 0.5 : 1) });
  if (cover) sounds.hold("rain-roof", "air", undefined, { volume: level.rain * volume });
  sounds.hold("wind", "air", undefined, {
    volume: (level.wind + high * 0.25) * volume,
    rate: 0.9 + air.weather.wind * 0.25,
  });
  sounds.hold("birds", "air", undefined, { volume: level.birds * volume * low });
  sounds.hold("crickets", "air", undefined, { volume: level.crickets * volume * low });
  sounds.hold("city", "air", undefined, { volume: level.city * volume * low });
};

/** Lightning strikes: the closer it is, the sooner and the louder it is heard. */
export const playThunder = (volume = 1) => {
  const away = Math.random();
  sounds.play("thunder", undefined, {
    volume: volume * (1 - away * 0.6),
    rate: 1 - away * 0.2,
    delay: 0.2 + away * 3,
  });
};
