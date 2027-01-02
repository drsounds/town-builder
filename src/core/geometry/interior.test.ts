import { describe, expect, test } from "bun:test";
import { addPart, copyLevel, findPart } from "../doc/insideOps";
import { starterInterior } from "../doc/layouts";
import { readTown } from "../doc/townFile";
import {
  BUILDING_FORMS,
  BUILDING_STYLES,
  emptyTown,
  IDENTITY,
  type Building,
  type V2,
} from "../doc/types";
import { rectFootprint, storeysOf } from "./buildings";
import { FURNITURE, furnitureMesh } from "./furniture";
import { emptyInterior, facadeMesh, isOuter, levelMesh, wholeBuilding } from "./interior";
import { cutBoxes, MeshBuilder } from "./MeshBuilder";
import { area } from "./poly";

const base: Building = {
  ...IDENTITY,
  id: "b",
  name: "",
  props: {},
  type: "building",
  style: "office",
  form: "block",
  floors: 4,
  roof: "flat",
  shop: true,
  color: "#aa5544",
  roofColor: "#444444",
  accent: "#ff2fa0",
  footprint: rectFootprint(20, 12),
};

const size = (m: MeshBuilder, keys = /./) => {
  let sum = 0;
  for (const [key, { positions: p }] of m.parts) {
    expect(p.every(Number.isFinite)).toBe(true);
    if (!keys.test(key)) continue;
    for (let i = 0; i < p.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((j) => p.slice(i + j, i + j + 3));
      const [u, v] = [b, c].map((q) => q.map((k, j) => k - a[j]));
      sum +=
        Math.hypot(
          u[1] * v[2] - u[2] * v[1],
          u[2] * v[0] - u[0] * v[2],
          u[0] * v[1] - u[1] * v[0],
        ) / 2;
    }
  }
  return sum;
};

describe("storeys", () => {
  test("lie on top of each other, inside the outline, in every form and style", () => {
    for (const style of BUILDING_STYLES)
      for (const form of BUILDING_FORMS)
        for (const floors of [1, 4, 15])
          for (const shop of [true, false]) {
            const s = storeysOf({ ...base, style, form, floors, shop });
            // A low flying saucer or lookout is too thin to stand in.
            if ((form !== "saucer" && form !== "lookout") || floors > 1)
              expect(s.length).toBeGreaterThan(0);
            if (form === "block") expect(s.length).toBeGreaterThanOrEqual(floors - 1);
            s.forEach((t, i) => {
              if (i) expect(t.y).toBeGreaterThanOrEqual(s[i - 1].y + s[i - 1].h - 0.01);
              expect(Math.abs(area(t.ring))).toBeLessThanOrEqual(240.01);
            });
          }
  });
});

test("cutting a box out of a wall removes exactly its opening", () => {
  const m = new MeshBuilder();
  m.wall("w", [0, 0], [10, 0], 0, 0, 3, 3, [0, 1]);
  const cut = cutBoxes(m, [{ x: 5, z: 0, ry: 0, hx: 0.5, hz: 0.3, y0: 0, y1: 2 }]);
  expect(size(cut)).toBeCloseTo(28, 3);
  // A box beside it changes nothing.
  const beside = cutBoxes(m, [{ x: 5, z: 2, ry: 0.4, hx: 0.5, hz: 0.3, y0: 0, y1: 2 }]);
  expect(size(beside)).toBeCloseTo(30, 3);
});

test("rooms bring walls, and doors open them", () => {
  const inside = emptyInterior();
  const b = { ...base, shop: false, interior: inside };
  const walls = () => size(levelMesh(b, 1, { tops: false, low: false }).shell, /^paper/);
  const bare = walls();
  const ring: V2[] = [
    [-4, -2],
    [1, -2],
    [1, 3],
    [-4, 3],
  ];
  const finish = {
    floor: "parquet",
    floorColor: "#aa8855",
    paper: "stripes",
    paperColor: "#ffffff",
  } as const;
  addPart(inside, "rooms", { level: 1, points: ring, ...finish });
  const high = storeysOf(b)[1].h - 0.3;
  // Both sides of 20 meters of wall.
  expect(walls() - bare).toBeCloseTo(40 * high, 0);
  const closed = walls();
  addPart(inside, "openings", {
    level: 1,
    x: 1,
    z: 0,
    ry: 0,
    kind: "arch",
    width: 1.4,
    color: "#ffffff",
  });
  expect(walls()).toBeLessThan(closed - 5);
  const floor = levelMesh(b, 1, { tops: false, low: false }).shell;
  expect(size(floor, /^floor-parquet/)).toBeCloseTo(25, 1);
});

test("a door in the facade cuts a hole in the outside", () => {
  const b: Building = { ...base, shop: false, interior: emptyInterior() };
  const closed = size(facadeMesh(b), /^facade/);
  const door = { level: 0, x: 3, z: 5.875, ry: -Math.PI / 2, kind: "door", width: 1 } as const;
  expect(isOuter(storeysOf(b)[0], door)).toBe(true);
  addPart(b.interior!, "openings", { ...door, color: "#ffffff" });
  expect(closed - size(facadeMesh(b), /^facade/)).toBeCloseTo(2.15, 1);
});

test("the starter layout works for any building", () => {
  for (const style of BUILDING_STYLES)
    for (const form of BUILDING_FORMS)
      for (const floors of [1, 3, 9]) {
        const b = { ...base, style, form, floors };
        const interior = starterInterior(b, [0, 1]);
        expect(size(wholeBuilding({ ...b, interior }))).toBeGreaterThan(0);
        if (form !== "block") continue;
        expect(interior.openings.length).toBeGreaterThan(0);
        expect(interior.items.length).toBeGreaterThan(3);
        const s = storeysOf(b);
        // Down to the basement as well.
        expect(interior.stairs.length).toBe(s.length);
        const shared = floors > 1 && style !== "warehouse";
        expect(interior.lifts.length).toBe(shared || s.length > 3 ? 1 : 0);
        for (const l of interior.lifts) expect(l.from).toBe(-1);
      }
}, 20_000);

test("a copied floor has no street doors, and parts can be found by id", () => {
  const b: Building = { ...base };
  b.interior = starterInterior(b, [0, 1]);
  copyLevel(b, 0, 2);
  const at = (level: number) => b.interior!.items.filter((i) => i.level === level);
  expect(at(2).length).toBe(at(0).length);
  const s = storeysOf(b)[2];
  const doors = b.interior.openings.filter((o) => o.level === 2 && isOuter(s, o));
  expect(doors.every((o) => ["window", "wide", "tall"].includes(o.kind))).toBe(true);
  expect(findPart(b, at(2)[0].id)?.list).toBe("items");
});

test("an interior survives a file, and nonsense in it doesn't", () => {
  const b: Building = { ...base };
  b.interior = starterInterior(b, [0, 1]);
  const doc = { ...emptyTown(), objects: [b] };
  const back = readTown(JSON.parse(JSON.stringify(doc))).doc.objects[0] as Building;
  expect(back.interior).toEqual(b.interior);
  const bad = JSON.parse(JSON.stringify(doc));
  bad.objects[0].interior.items = [{ id: "__proto__" }, { id: "ok", kind: 4, x: "a" }];
  bad.objects[0].interior.posters = [{ id: "p", image: "https://example.com/x.png" }];
  const read = (readTown(bad).doc.objects[0] as Building).interior!;
  expect(read.items.length).toBe(1);
  expect(read.posters[0].image).toBeUndefined();
  expect(size(wholeBuilding({ ...b, interior: read }))).toBeGreaterThan(0);
});

test("all furniture has geometry that fits its size", () => {
  for (const [kind, f] of Object.entries(FURNITURE)) {
    const p = furnitureMesh(kind, f.color).parts.get("kit")!.positions;
    for (let i = 0; i < p.length; i += 3) {
      expect(Math.abs(p[i])).toBeLessThan(f.size[0] / 2 + 0.16);
      expect(Math.abs(p[i + 2])).toBeLessThan(f.size[1] / 2 + 0.16);
    }
  }
});
