import { expect, test } from "bun:test";
import { IDENTITY, type Building, type ShapeKind } from "../doc/types";
import {
  buildingMesh,
  carMesh,
  rectFootprint,
  SCENERY,
  sceneryMesh,
  shapeMesh,
  SHAPES,
} from "./objects";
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

test("buildings close with any roof and outline", () => {
  const base: Building = {
    ...IDENTITY,
    id: "b",
    name: "",
    props: {},
    type: "building",
    style: "brick",
    floors: 4,
    roof: "flat",
    shop: true,
    color: "#aa5544",
    roofColor: "#444444",
    footprint: rectFootprint(20, 12),
  };
  for (const roof of ["flat", "gable", "hip"] as const)
    for (const footprint of [
      rectFootprint(20, 12),
      [
        [0, 0],
        [10, 0],
        [14, 8],
        [4, 12],
        [-3, 6],
      ] as Building["footprint"],
    ])
      expect(finite(buildingMesh({ ...base, roof, footprint }))).toBeGreaterThan(20);
});
