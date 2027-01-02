// The town's date and clock, after the time travel in drsounds/soarfulness.
// Times are milliseconds as if the town's wall clock were UTC, so that a town
// looks the same wherever it is opened.

/** About as far north as Stockholm, as in soarfulness: light nights in June, short days in December. */
export const LATITUDE = 59.33;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Where a town's clock stands until it is set: a summer afternoon. */
export const DEFAULT_TIME = "2027-06-21T14:00:00";
const FIRST = Date.UTC(1900, 0, 1);
const LAST = Date.UTC(2999, 11, 31);

/** Reads "2027-06-21T14:00:00". null if it isn't a real date. */
export const parseTime = (s: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) return null;
  const ms = Date.parse(`${s}Z`);
  return Number.isFinite(ms) && writeTime(ms) === s && ms >= FIRST && ms < LAST + DAY ? ms : null;
};
export const writeTime = (ms: number) => new Date(ms).toISOString().slice(0, 19);

/** This moment on the clock of the device. */
export const deviceTime = (d = new Date()) =>
  Date.UTC(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    d.getHours(),
    d.getMinutes(),
    d.getSeconds(),
  );

/** Hour of the day, 0..24. */
export const hourOf = (ms: number) => (((ms % DAY) + DAY) % DAY) / HOUR;
export const startOfDay = (ms: number) => ms - hourOf(ms) * HOUR;

/** 0 on the first of January, in days. */
export const dayOfYear = (ms: number) => (ms - Date.UTC(new Date(ms).getUTCFullYear(), 0, 1)) / DAY;

const lastSunday = (year: number, month: number) => {
  const end = new Date(Date.UTC(year, month + 1, 0));
  return end.getTime() - end.getUTCDay() * DAY;
};
/** Clocks are an hour ahead from the last Sunday of March to that of October. */
const summerTime = (ms: number) => {
  const year = new Date(ms).getUTCFullYear();
  return ms >= lastSunday(year, 2) + 2 * HOUR && ms < lastSunday(year, 9) + 3 * HOUR;
};

const RAD = Math.PI / 180;
const PHI = LATITUDE * RAD;
const tilt = (ms: number) =>
  23.44 * RAD * Math.sin((2 * Math.PI * (285 + Math.floor(dayOfYear(ms)))) / 365);
const noonOf = (ms: number) => (summerTime(ms) ? 13 : 12);

/** Where the sun stands: degrees above the horizon, and its direction (x east, y up, z south). */
export const sunAt = (ms: number) => {
  const d = tilt(ms);
  const h = ((hourOf(ms) - noonOf(ms)) / 12) * Math.PI;
  const up = Math.sin(PHI) * Math.sin(d) + Math.cos(PHI) * Math.cos(d) * Math.cos(h);
  const west = Math.cos(d) * Math.sin(h);
  const south = Math.sin(PHI) * Math.cos(d) * Math.cos(h) - Math.cos(PHI) * Math.sin(d);
  return { height: Math.asin(up) / RAD, dir: [-west, up, south] as [number, number, number] };
};

/** Sunrise and sunset of a day, as times. */
export const sunTimes = (ms: number) => {
  const noon = startOfDay(ms) + 12 * HOUR;
  const half = (Math.acos(-Math.tan(PHI) * Math.tan(tilt(noon))) / Math.PI) * 12 * HOUR;
  const mid = startOfDay(ms) + noonOf(noon) * HOUR;
  return { sunrise: mid - half, sunset: mid + half };
};

/** 0 new moon, 0.5 full moon. */
export const moonPhase = (ms: number) => {
  const age = (ms - Date.UTC(2000, 0, 6, 18, 14)) / (29.530588 * DAY);
  return age - Math.floor(age);
};

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const seasonOf = (ms: number): Season => {
  const month = new Date(ms).getUTCMonth();
  return SEASONS[Math.floor(((month + 10) % 12) / 3)];
};

/** The middle of a season in the same year, at the same hour. */
export const toSeason = (ms: number, season: Season) => {
  const [month, day] = { spring: [4, 10], summer: [6, 10], autumn: [9, 8], winter: [0, 20] }[
    season
  ];
  return Date.UTC(new Date(ms).getUTCFullYear(), month, day) + hourOf(ms) * HOUR;
};

/** How nature looks on a day. */
export type Nature = {
  /** Multiplies the colour of grass and bare land. */
  grass: [number, number, number];
  /** How far leaves have turned from summer's green: fresh in spring, yellow and red in autumn. */
  fresh: number;
  turned: number;
  /** Trees that drop their leaves stand bare. */
  bare: boolean;
  /** Snow on the ground, 0..1. */
  snow: number;
};

type Stop = [day: number, ...values: number[]];
// Day of the year, then grass (r, g, b), fresh, turned and snow.
const YEAR: Stop[] = [
  [0, 1.12, 0.92, 0.85, 0, 1, 1],
  [58, 1.15, 0.92, 0.82, 0, 1, 0.9],
  [82, 1.18, 0.95, 0.75, 1, 0, 0],
  [115, 1.08, 1.04, 0.85, 1, 0, 0],
  [145, 1, 1.08, 0.9, 0.7, 0, 0],
  [172, 1, 1, 1, 0, 0, 0],
  [235, 1.06, 1, 0.92, 0, 0, 0],
  [262, 1.14, 0.98, 0.84, 0, 0.35, 0],
  [285, 1.22, 0.95, 0.78, 0, 1, 0],
  [318, 1.2, 0.9, 0.78, 0, 1, 0],
  [335, 1.14, 0.9, 0.82, 0, 1, 0.15],
  [352, 1.12, 0.92, 0.85, 0, 1, 1],
  [366, 1.12, 0.92, 0.85, 0, 1, 1],
];
const LEAVES_OUT = 110;
const LEAVES_GONE = 314;

export const natureOf = (ms: number): Nature => {
  const day = dayOfYear(ms);
  const i = Math.max(
    1,
    YEAR.findIndex((s) => s[0] >= day),
  );
  const [a, b] = [YEAR[i - 1], YEAR[i]];
  const t = (day - a[0]) / (b[0] - a[0]);
  const [, r, g, bl, fresh, turned, snow] = a.map((v, k) => v + (b[k] - v) * t);
  return { grass: [r, g, bl], fresh, turned, snow, bare: day < LEAVES_OUT || day > LEAVES_GONE };
};
