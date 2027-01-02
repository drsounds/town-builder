import { expect, test } from "bun:test";
import {
  BUILDING_FORMS,
  BUILDING_STYLES,
  IDENTITY,
  ROOF_TYPES,
  type Building,
  type ShapeKind,
} from "../doc/types";
import { buildingMesh, FLOOR_H, rectFootprint } from "./buildings";
import { carMesh, SCENERY, sceneryMesh, shapeMesh, SHAPES } from "./objects";
import type { MeshBuilder } from "./MeshBuilder";

const finite = (m: MeshBuilder) => {
  let n = 0;
  for (const p of m.parts.values()) {
    expect(p.positions.every(Number.isFinite)).toBe(true);
    n += p.positions.length / 9;
  }
  return n;
};

test("every scenery kind, shape and car has geometry", () => {
  for (const k of Object.keys(SCENERY)) expect(finite(sceneryMesh(k))).toBeGreaterThan(10);
  for (const s of Object.keys(SHAPES)) expect(finite(shapeMesh(s as ShapeKind))).toBeGreaterThan(7);
  expect(finite(carMesh("#ff0000"))).toBeGreaterThan(50);
});

const base: Building = {
  ...IDENTITY,
  id: "b",
  name: "",
  props: {},
  type: "building",
  style: "brick",
  form: "block",
  floors: 4,
  roof: "flat",
  shop: true,
  color: "#aa5544",
  roofColor: "#444444",
  accent: "#ff2fa0",
  footprint: rectFootprint(20, 12),
};
const OUTLINES: Building["footprint"][] = [
  rectFootprint(20, 12),
  [
    [0, 0],
    [10, 0],
    [14, 8],
    [4, 12],
    [-3, 6],
  ],
  // An L, drawn the other way around.
  [
    [0, 0],
    [0, 20],
    [8, 20],
    [8, 8],
    [20, 8],
    [20, 0],
  ],
];

test("buildings close with any form, roof and outline", () => {
  for (const form of BUILDING_FORMS)
    for (const roof of ROOF_TYPES)
      for (const footprint of OUTLINES)
        for (const floors of [1, 2, 9, 60])
          for (const shop of [true, false]) {
            const m = buildingMesh({
              ...base,
              style: "cyberpunk",
              form,
              roof,
              footprint,
              floors,
              shop,
            });
            const n = finite(m);
            expect(n).toBeGreaterThan(20);
            expect(n).toBeLessThan(9000);
          }
});

test("every style has walls as high as its floors, in every form", () => {
  for (const style of BUILDING_STYLES)
    for (const form of BUILDING_FORMS) {
      const m = buildingMesh({ ...base, style, form, floors: 9 });
      expect(m.parts.has(`facade-${style}`)).toBe(true);
      let top = 0;
      for (const p of m.parts.values()) {
        expect(p.uvs.length / 2).toBe(p.positions.length / 3);
        expect(p.colors.length).toBe(p.positions.length);
        for (let i = 1; i < p.positions.length; i += 3) top = Math.max(top, p.positions[i]);
      }
      expect(top).toBeGreaterThanOrEqual(FLOOR_H[style] * 9 - 0.01);
    }
});

test("a high saucer leaves room to walk under it", () => {
  const m = buildingMesh({ ...base, style: "spaceage", form: "saucer", floors: 6, shop: false });
  for (const p of m.parts.values())
    for (let i = 0; i < p.positions.length; i += 3) {
      const [x, y, z] = p.positions.slice(i, i + 3);
      if (y > 0 && y < 2.2) expect(Math.hypot(x / 20, z / 12)).toBeLessThan(0.25);
    }
});

test("neon is chosen for each building: none, more, or what comes with it", () => {
  const count = (b: Partial<Building>, key = "neon") =>
    (buildingMesh({ ...base, floors: 12, ...b }).parts.get(key)?.positions.length ?? 0) / 9;
  for (const style of BUILDING_STYLES)
    for (const form of BUILDING_FORMS) {
      for (const key of ["neon", "neon-sign", "glow"])
        expect(count({ style, form, neon: "none" }, key)).toBe(0);
      expect(count({ style, form, neon: "full" })).toBeGreaterThan(count({ style, form }) - 1);
    }
  expect(count({ style: "brick" })).toBe(0);
  expect(count({ style: "brick", neon: "arches" })).toBeGreaterThan(100);
  expect(count({ style: "brick", neon: "rings" })).toBeGreaterThan(20);
  expect(count({ style: "neonoir", form: "capsule" })).toBeGreaterThan(300);
});

test("a skybridge leaves the street under it free", () => {
  const m = buildingMesh({
    ...base,
    style: "neonoir",
    form: "skybridge",
    floors: 5,
    footprint: rectFootprint(40, 5),
  });
  for (const p of m.parts.values())
    for (let i = 0; i < p.positions.length; i += 3) {
      const [x, y] = p.positions.slice(i, i + 2);
      if (y < 5) expect(Math.abs(x)).toBeGreaterThan(17);
    }
});
