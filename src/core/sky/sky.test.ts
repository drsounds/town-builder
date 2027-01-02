import { expect, test } from "bun:test";
import { readTown } from "../doc/townFile";
import { emptyTown } from "../doc/types";
import { TownStore } from "../store";
import {
  DAY,
  DEFAULT_TIME,
  HOUR,
  hourOf,
  moonPhase,
  natureOf,
  parseTime,
  seasonOf,
  SEASONS,
  sunAt,
  sunTimes,
  toSeason,
  writeTime,
} from "./calendar";
import { TownClock } from "./clock";
import { forecast, WEATHERS } from "./weather";

const at = (s: string) => parseTime(`${s}:00`)!;

test("reads and writes times, and turns down impossible ones", () => {
  expect(writeTime(at("2027-02-28T07:05"))).toBe("2027-02-28T07:05:00");
  for (const s of ["2027-02-30T12:00:00", "2027-06-21", "x", "0001-01-01T00:00:00"])
    expect(parseTime(s)).toBeNull();
});

test("the sun follows the seasons of the north", () => {
  const june = sunTimes(at("2027-06-21T12:00"));
  const december = sunTimes(at("2027-12-21T12:00"));
  // Stockholm: about 3:30 to 22:10, and 8:45 to 14:50.
  expect(Math.abs(hourOf(june.sunrise) - 3.8)).toBeLessThan(0.5);
  expect(Math.abs(hourOf(june.sunset) - 22.1)).toBeLessThan(0.5);
  expect(Math.abs(hourOf(december.sunrise) - 9)).toBeLessThan(0.5);
  expect(Math.abs(hourOf(december.sunset) - 15)).toBeLessThan(0.5);
  for (const s of [june.sunrise, june.sunset, december.sunset])
    expect(Math.abs(sunAt(s).height)).toBeLessThan(0.5);
  expect(sunAt(at("2027-06-21T13:00")).height).toBeCloseTo(54.1, 0);
  // Up in the east, high in the south, down in the west.
  expect(sunAt(at("2027-03-20T07:00")).dir[0]).toBeGreaterThan(0.9);
  expect(sunAt(at("2027-03-20T12:00")).dir[2]).toBeGreaterThan(0.8);
  expect(sunAt(at("2027-03-20T17:00")).dir[0]).toBeLessThan(-0.9);
  expect(moonPhase(at("2027-01-22T12:00"))).toBeCloseTo(0.5, 1);
});

test("nature turns with the year", () => {
  for (const s of SEASONS) {
    const t = toSeason(at("2027-06-21T14:30"), s);
    expect(seasonOf(t)).toBe(s);
    expect(hourOf(t)).toBe(14.5);
  }
  const on = (s: string) => natureOf(at(`${s}T12:00`));
  expect(on("2027-01-20")).toMatchObject({ bare: true });
  expect(on("2027-01-20").snow).toBeGreaterThan(0.9);
  expect(on("2027-07-10")).toMatchObject({ bare: false, snow: 0, turned: 0 });
  expect(on("2027-10-08").turned).toBeGreaterThan(0.8);
  // No leap from one day to the next, also over New Year.
  for (let d = 0; d < 800; d++) {
    const [a, b] = [
      natureOf(at("2027-01-01T12:00") + d * DAY),
      natureOf(at("2027-01-02T12:00") + d * DAY),
    ];
    expect(Math.abs(a.snow - b.snow)).toBeLessThan(0.06);
  }
});

test("changing weather suits the season", () => {
  const seen = { summer: new Set<string>(), winter: new Set<string>() };
  for (let d = 0; d < 400; d++) {
    const t = at("2027-01-01T00:00") + d * 7 * HOUR * 3;
    const s = seasonOf(t);
    const kind = forecast(t);
    expect(kind in WEATHERS).toBe(true);
    expect(forecast(t)).toBe(kind);
    if (s === "summer" || s === "winter") seen[s].add(kind);
  }
  expect(seen.summer.has("snow")).toBe(false);
  expect(seen.winter.has("snow")).toBe(true);
  expect(seen.winter.has("rain")).toBe(false);
  expect(seen.summer.size).toBeGreaterThan(3);
});

test("the clock runs at its speed, and is written back to the town", () => {
  const store = new TownStore();
  store.init(emptyTown());
  const clock = new TownClock(store);
  clock.tick(10);
  expect(writeTime(clock.now)).toBe(DEFAULT_TIME);
  store.tweak((d) => void (d.settings.clockSpeed = 60));
  clock.tick(0.5);
  clock.tick(0.5);
  expect(writeTime(clock.now)).toBe("2027-06-21T14:01:00");
  expect(store.get().settings.time).toBe(DEFAULT_TIME);
  clock.commit();
  expect(store.get().settings.time).toBe("2027-06-21T14:01:00");
  store.tweak((d) => void (d.settings.time = "2030-01-01T08:00:00"));
  clock.tick(0);
  expect(writeTime(clock.now)).toBe("2030-01-01T08:00:00");
});

test("undo leaves time and weather alone, and opening a town brings its own", () => {
  const store = new TownStore();
  store.init(emptyTown("A"));
  store.edit((d) => void (d.name = "A2"));
  store.tweak((d) => void (d.settings.weather = "storm"));
  store.undo();
  expect(store.get().name).toBe("A");
  expect(store.get().settings.weather).toBe("storm");
  store.redo();
  expect(store.get()).toMatchObject({ name: "A2", settings: { weather: "storm" } });
  store.open(emptyTown("B"));
  expect(store.get().settings.weather).toBe("fair");
  store.undo();
  expect(store.get()).toMatchObject({ name: "A2", settings: { weather: "storm" } });
  store.redo();
  expect(store.get()).toMatchObject({ name: "B", settings: { weather: "fair" } });
});

test("reads the settings of older and broken files", () => {
  const read = (settings: object) => readTown({ ...emptyTown(), settings }).doc.settings;
  expect(read({ timeOfDay: 21.5 }).time).toBe("2027-06-21T21:30:00");
  expect(read({ timeOfDay: 24 }).time).toBe("2027-06-21T23:59:00");
  expect(read({}).time).toBe(DEFAULT_TIME);
  expect(read({ time: "soon", weather: "hail", clockSpeed: -4 })).toMatchObject({
    time: DEFAULT_TIME,
    weather: "fair",
    clockSpeed: 0,
  });
});
