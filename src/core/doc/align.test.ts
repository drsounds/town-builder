import { expect, test } from "bun:test";
import { buildTown } from "../geometry/buildTown";
import { rectFootprint } from "../geometry/buildings";
import { dot, sub } from "../geometry/poly";
import { STREET_GAP, townSidewalks } from "../geometry/sidewalks";
import { alignBuilding, alignBuildings, besideStreet, nextTo } from "./alignOps";
import { addObject, autoBuild, footprintWorld, MIXES, randomLook, type Mix } from "./objectOps";
import { addRoad } from "./roadOps";
import { sampleTown } from "./sample";
import { emptyTown, IDENTITY, type Building, type RoadType, type TownDoc, type V2 } from "./types";

const P = (x: number, z: number) => ({ x, z, y: 0, g: 0 });
/** A 90 × 70 block, with a side street ending at the far side of its first street. */
const block = (type: RoadType = "street") => {
  const d = emptyTown();
  addRoad(d, [P(0, 0), P(90, 0), P(90, 70), P(0, 70), P(0, 0)], type);
  addRoad(d, [P(45, 0), P(45, -60)], "street");
  return d;
};
const put = (d: TownDoc, x: number, z: number, ry = 0, w = 12, deep = 10) => {
  const id = addObject(d, {
    ...IDENTITY,
    ...randomLook("brick", () => 0.5),
    type: "building",
    name: "",
    props: {},
    x,
    z,
    ry,
    footprint: rectFootprint(w, deep),
  });
  return d.objects.find((o) => o.id === id) as Building;
};
/** From the nearest sidewalk to the nearest wall. */
const gaps = (d: TownDoc) =>
  d.objects
    .filter((o): o is Building => o.type === "building")
    .map((b) => {
      const ring = footprintWorld(b);
      return Math.min(
        ...townSidewalks(d)
          .filter((l) => {
            const s = dot(sub([b.x, b.z], l.a), l.dir);
            return s > 0 && s < l.length && dot(sub([b.x, b.z], l.a), l.into) > 0;
          })
          .map((l) => Math.min(...ring.map((p) => dot(sub(p, l.a), l.into)))),
      );
    });

test("a street's far side stays one line past a crossing", () => {
  const long = townSidewalks(block()).filter((l) => l.into[1] > 0.9 && l.a[1] > 0);
  const inner = long.find((l) => l.length > 70 && l.a[1] < 10)!;
  expect(inner.length).toBeCloseTo(90 - 12.4, 3);
  expect(inner.closed).toEqual([true, true]);
});

test("every kind of fill stands at the sidewalk", () => {
  for (const mix of Object.keys(MIXES) as Mix[]) {
    const d = block();
    const r = buildTown(d).regions.find((k) => k.loop?.enclosure)!;
    expect(autoBuild(d, r, mix)).toBeGreaterThan(4);
    for (const g of gaps(d)) expect(g).toBeCloseTo(STREET_GAP, 3);
    const yard = block();
    autoBuild(yard, r, mix, Math.random, 4);
    for (const g of gaps(yard)) expect(g).toBeCloseTo(STREET_GAP + 4, 3);
  }
});

test("a building of any size near a street lands on the same line, straight", () => {
  for (const type of ["street", "avenue", "alley"] as const) {
    const d = block(type);
    const fronts = [
      [8, 9, 0.1],
      [14, 12, -0.2],
      [22, 16, Math.PI / 2 + 0.1],
    ].map(([w, deep, ry]) => {
      const b = put(d, 45, 20, ry, w, deep);
      Object.assign(b, alignBuilding(b, townSidewalks(d), { reach: 12 }));
      return Math.min(...footprintWorld(b).map((p) => p[1]));
    });
    for (const z of fronts) expect(z).toBeCloseTo(fronts[0], 6);
  }
});

test("too far from any sidewalk, a building stays put", () => {
  const d = block();
  expect(alignBuilding(put(d, 45, 35), townSidewalks(d), { reach: 3 })).toBeNull();
});

test("buildings meet their neighbours and stop at corners", () => {
  const d = block();
  const lines = townSidewalks(d);
  const a = put(d, 11, 11);
  Object.assign(a, alignBuilding(a, lines, { reach: 3 }));
  expect(Math.min(...footprintWorld(a).map((p) => p[0]))).toBeCloseTo(6.2 + STREET_GAP, 3);
  const b = put(d, a.x + 13, 12);
  Object.assign(b, alignBuilding(b, lines, { reach: 3, others: d.objects }));
  expect(b.x - a.x).toBeCloseTo(12.02, 3);
  expect(b.z).toBeCloseTo(a.z, 6);
  const c = nextTo(b, lines, d.objects)!;
  expect([c.x, c.z]).toEqual([expect.closeTo(b.x + 12.02, 3), expect.closeTo(b.z, 3)]);
});

test("a tap on the sidewalk or behind it gives the same front", () => {
  const lines = townSidewalks(block());
  const at = (p: V2) => besideStreet(p, lines, 14, 12)!;
  expect(at([45, 5]).z).toBeCloseTo(at([45, 15]).z, 6);
  expect(besideStreet([45, 35], lines, 14, 12)).toBeNull();
});

test("aligning a whole town repeats to nothing and overlaps nothing", () => {
  const d = sampleTown();
  let i = 0;
  for (const o of d.objects)
    if (o.type === "building") {
      o.ry += i % 2 ? 0.04 : 0;
      const l = (i++ % 4) * 0.5;
      o.x += Math.sin(o.ry) * l;
    }
  const lines = townSidewalks(d);
  expect(alignBuildings(d, lines)).toBeGreaterThan(10);
  expect(alignBuildings(d, lines)).toBeLessThan(3);
});
