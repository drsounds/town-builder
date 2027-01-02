import { expect, test } from "bun:test";
import { buildTown } from "../geometry/buildTown";
import { rectFootprint } from "../geometry/buildings";
import { sampleTown } from "./sample";
import { addRoad } from "./roadOps";
import { autoBuild } from "./objectOps";
import { sculpt } from "./terrainOps";
import { fromBase64, readTown, toBase64, townInGlb } from "./townFile";
import { emptyTown, waterTown } from "./types";

test("the sample town builds, and survives a save and load unchanged", () => {
  const d = sampleTown();
  const t = buildTown(d);
  const levels = new Set([...t.network.strips.values()].map((s) => s.level));
  expect([...levels].sort()).toEqual(["cutting", "ground", "sky", "tunnel"]);
  expect(d.objects.filter((o) => o.type === "building").length).toBeGreaterThan(40);
  for (const p of t.mesh.parts.values()) expect(p.positions.every(Number.isFinite)).toBe(true);
  expect(readTown(JSON.parse(JSON.stringify(d))).doc).toEqual(d);
});

test("drawn land survives a save and load, damaged land is dropped", () => {
  const d = waterTown();
  expect(readTown(JSON.parse(JSON.stringify(d))).doc).toEqual(d);
  const ring = [
    [0, 0],
    [9, 0],
    [9, 9],
  ];
  expect(readTown({ ...d, land: [[ring, [[1, 1]]], 7, [], [3]] }).doc.land as unknown).toEqual([
    [ring],
  ]);
});

test("bad files are refused, bad parts are dropped", () => {
  expect(() => readTown({})).toThrow("isn't a Town Builder");
  expect(() => readTown({ format: "town-builder", version: 9 })).toThrow("newer");
  const { doc } = readTown({
    format: "town-builder",
    version: 1,
    nodes: { a: { id: "a", x: 1, z: NaN }, bad: 3 },
    edges: { e: { id: "e", a: "a", b: "missing" } },
    objects: [
      { id: "o", type: "scenery", kind: "tree", x: "no" },
      { id: "p", type: "nonsense" },
    ],
  });
  expect(doc.nodes.a.z).toBe(0);
  expect(Object.keys(doc.edges)).toEqual([]);
  expect(doc.objects.length).toBe(1);
});

test("buildings saved before there were forms open as straight ones", () => {
  const { doc } = readTown({
    format: "town-builder",
    version: 1,
    objects: [
      { id: "b", type: "building", style: "glass", floors: 9, footprint: rectFootprint(9, 9) },
      {
        id: "c",
        type: "building",
        style: "spaceage",
        form: "saucer",
        footprint: [
          [0, 0],
          [9, 0],
          [0, 9],
        ],
      },
    ],
  });
  expect(doc.objects[0]).toMatchObject({ style: "glass", form: "block", accent: "#35e0ff" });
  expect(doc.objects[1]).toMatchObject({ style: "spaceage", form: "saucer" });
  expect(doc.objects[0]).not.toHaveProperty("neon");
});

test("the neon of buildings and models is read back, and nonsense isn't", () => {
  const b = { type: "building", footprint: rectFootprint(9, 9) };
  const m = { type: "model", asset: "a" };
  const { doc } = readTown({
    format: "town-builder",
    version: 1,
    objects: [
      { ...b, id: "1", neon: "arches", accent2: "#123456" },
      { ...b, id: "2", neon: "disco", accent2: "url(x)" },
      { ...m, id: "3", neon: "#00ff00" },
      { ...m, id: "4" },
    ],
  });
  expect(doc.objects[0]).toMatchObject({ neon: "arches", accent2: "#123456" });
  expect(doc.objects[1]).toMatchObject({ neon: "usual", accent2: "#ff2fa0" });
  expect(doc.objects[2]).toMatchObject({ neon: "#00ff00" });
  expect(doc.objects[3]).not.toHaveProperty("neon");
});

test("raising the ground takes the streets along", () => {
  const d = emptyTown();
  const P = (x: number, z: number) => ({ x, z, y: 0, g: 0 });
  addRoad(d, [P(0, 0), P(60, 0), P(60, 60), P(0, 60), P(0, 0)], "street");
  const t = buildTown(d);
  sculpt(
    d,
    { x: 30, z: 30, radius: 80, hardness: 0.8 },
    "raise",
    5,
    (x, z) => t.ground.at(x, z) ?? 0,
  );
  expect(Object.values(d.nodes).every((n) => n.y > 4 && n.y === n.g)).toBe(true);
  expect(buildTown(d).surface.at(30, 30)!).toBeGreaterThan(4.5);
});

test("auto build stays inside its block", () => {
  const d = emptyTown();
  const P = (x: number, z: number) => ({ x, z, y: 0, g: 0 });
  addRoad(d, [P(0, 0), P(90, 0), P(90, 70), P(0, 70), P(0, 0)], "street");
  const r = buildTown(d).regions.find((k) => k.loop)!;
  expect(autoBuild(d, r, "old-town", () => 0.5)).toBeGreaterThan(8);
  for (const o of d.objects) expect(o.x > 6 && o.x < 84 && o.z > 6 && o.z < 64).toBe(true);
});

test("base64 and .glb extras round trip", () => {
  const bytes = new Uint8Array(70000).map((_, i) => i * 7);
  expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  const json = new TextEncoder().encode(
    JSON.stringify({ scenes: [{ extras: { townBuilder: '{"a":1}' } }] }),
  );
  const glb = new Uint8Array(20 + json.length);
  const v = new DataView(glb.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(12, json.length, true);
  v.setUint32(16, 0x4e4f534a, true);
  glb.set(json, 20);
  expect(townInGlb(glb)).toEqual({ a: 1 });
  expect(townInGlb(new Uint8Array(4))).toBeNull();
});
