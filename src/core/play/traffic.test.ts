import { expect, test } from "bun:test";
import { addRoad } from "../doc/roadOps";
import { emptyTown } from "../doc/types";
import { buildNetwork } from "../geometry/network";
import { Traffic } from "./Traffic";

const seeded = () => {
  let s = 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

const grid = () => {
  const d = emptyTown();
  const P = (x: number, z: number) => ({ x, z, y: 0, g: 0 });
  for (const k of [0, 70, 140]) {
    addRoad(d, [P(0, k), P(140, k)], "street");
    addRoad(d, [P(k, 0), P(k, 140)], "street");
  }
  addRoad(d, [P(140, 70), P(200, 70)], "alley");
  return d;
};

test("cars keep moving for two minutes without driving through each other", () => {
  const d = grid();
  const t = new Traffic(buildNetwork(d), d.settings, seeded());
  t.populate(14);
  expect(t.cars.length).toBe(14);
  const went = new Map(t.cars.map((c) => [c.id, 0]));
  let crashes = 0;
  for (let i = 0; i < 120 * 30; i++) {
    t.step(1 / 30, []);
    for (const c of t.cars) went.set(c.id, went.get(c.id)! + c.speed / 30);
    for (let a = 0; a < t.cars.length; a++)
      for (let b = a + 1; b < t.cars.length; b++)
        if (Math.hypot(t.cars[a].x - t.cars[b].x, t.cars[a].z - t.cars[b].z) < 1.7) crashes++;
  }
  expect(Math.min(...went.values())).toBeGreaterThan(150);
  expect(crashes).toBeLessThan(40);
  for (const c of t.cars) expect([c.x, c.y, c.z, c.yaw].every(Number.isFinite)).toBe(true);
});

test("cars drive on the chosen side and stop for someone in the road", () => {
  const d = emptyTown();
  addRoad(
    d,
    [
      { x: 0, z: 0, y: 0, g: 0 },
      { x: 300, z: 0, y: 0, g: 0 },
    ],
    "street",
  );
  const t = new Traffic(buildNetwork(d), d.settings, seeded());
  t.populate(1);
  const c = t.cars[0];
  // Seen from above with x right and z down, a car heading right keeps to larger z.
  expect(c.z * Math.cos(c.yaw)).toBeGreaterThan(0);
  const ahead = Math.cos(c.yaw) * 20;
  const walker = { x: c.x + ahead, y: 0, z: c.z, radius: 0.5 };
  for (let i = 0; i < 300; i++) t.step(1 / 30, [walker]);
  expect(c.speed).toBeLessThan(0.1);
  expect(Math.abs(c.x - walker.x)).toBeGreaterThan(2);
});
