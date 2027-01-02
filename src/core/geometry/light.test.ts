import { expect, test } from "bun:test";
import type { Building, Interior, V2 } from "../doc/types";
import { emptyInterior, floorOf, wholeBuilding } from "./interior";
import { floorsOf, levelsOf } from "./buildings";
import { floorLight, lightAt, lightPlaces } from "./light";

const house = (change: (i: Interior) => void): Building => {
  const interior = emptyInterior();
  change(interior);
  return {
    id: "b",
    name: "",
    type: "building",
    x: 0,
    y: 0,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
    props: {},
    style: "house",
    form: "straight",
    floors: 2,
    roof: "flat",
    shop: false,
    color: "#ffffff",
    roofColor: "#555555",
    accent: "#ffffff",
    footprint: [
      [-6, -4],
      [6, -4],
      [6, 4],
      [-6, 4],
    ],
    interior,
  } as Building;
};
const wall = { id: "w", level: 0, points: [[0, -4] as V2, [0, 4] as V2] };
const lamp = { id: "l", level: 0, kind: "pendant", x: -3, y: 0, z: 0, ry: 0, color: "#ffffff" };
const lamps = (b: Building, p: V2, level = 0) => lightAt(floorLight(b, level)!, p)[0];
const day = (b: Building, p: V2) => lightAt(floorLight(b, 0)!, p)[3];

test("a lamp lights its own room, and not the next one or the floor above", () => {
  const b = house((i) => {
    i.items.push(lamp);
    i.walls.push(wall);
  });
  expect(lamps(b, [-3, 1])).toBeGreaterThan(0.5);
  expect(lamps(b, [-5.5, 3.5])).toBeGreaterThan(0.1);
  expect(lamps(b, [3, 1])).toBe(0);
  expect(lamps(b, [-3, 1], 1)).toBe(0);
});

test("light goes through a door in the wall", () => {
  const b = house((i) => {
    i.items.push(lamp);
    i.walls.push(wall);
    i.openings.push({
      id: "d",
      level: 0,
      kind: "door",
      x: 0,
      z: 0,
      ry: 0,
      width: 0.95,
      color: "#ffffff",
    });
  });
  expect(lamps(b, [1, 0])).toBeGreaterThan(0.05);
  expect(lamps(b, [1, 0])).toBeLessThan(lamps(b, [-1, 0]));
});

test("daylight comes in at a window and fades into the room", () => {
  const open = { id: "o", level: 0, kind: "wide" as const, x: 5.875, z: 0, ry: 0 };
  const b = house((i) => void i.openings.push({ ...open, width: 2.6, color: "#ffffff" }));
  expect(day(b, [5, 0])).toBeGreaterThan(0.4);
  expect(day(b, [5, 0])).toBeGreaterThan(2 * day(b, [-5, 0]));
  expect(day(b, [-5, 0])).toBeGreaterThan(0);
  expect(
    day(
      house(() => {}),
      [5, 0],
    ),
  ).toBe(0);
});

test("only what is inside gets a place in the light", () => {
  const b = house((i) => void i.items.push(lamp));
  const floor = [...wholeBuilding(b).parts].find(([key]) => key.startsWith("floor-"))![1];
  const at = lightPlaces(b, floor.positions);
  for (let i = 0; i < floor.positions.length; i += 9)
    expect(floor.positions[i + 1]).toBeCloseTo(floorOf(floorsOf(b)[at[i + 2]]!), 2);
  expect(levelsOf(b)).toEqual([-1, 0, 1]);
  const outside = [7, 0, 0, 7, 0, 1, 7, 1, 1];
  expect([...lightPlaces(b, outside)].filter((_, i) => i % 3 === 2).every(Number.isNaN)).toBe(true);
});
