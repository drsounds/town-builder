import { describe, expect, test } from "bun:test";
import { emptyTown, SEA_LEVEL, waterTown, type TownDoc } from "../doc/types";
import { addBridge, addRoad, removeEdge } from "../doc/roadOps";
import { buildTown } from "./buildTown";
import { brushArea, drawLand } from "../doc/landOps";
import { area, clipToBox, subtract } from "./poly";

const P = (x: number, z: number, y = 0, g = 0) => ({ x, z, y, g });
const block = (doc: TownDoc, size = 60, y = 0) =>
  addRoad(
    doc,
    [P(0, 0, y, y), P(size, 0, y, y), P(size, size, y, y), P(0, size, y, y), P(0, 0, y, y)],
    "street",
  );
const edges = (d: TownDoc) => Object.values(d.edges);

describe("road graph", () => {
  test("streets that cross at the same height share a crossing", () => {
    const d = emptyTown();
    addRoad(d, [P(-40, 0), P(40, 0)], "street");
    addRoad(d, [P(0, -40), P(0, 40)], "street");
    expect(edges(d).length).toBe(4);
    expect(Object.keys(d.nodes).length).toBe(5);
  });
  test("a skyroad passes over without one", () => {
    const d = emptyTown();
    addRoad(d, [P(-40, 0), P(40, 0)], "street");
    addRoad(d, [P(0, -40, 7), P(0, 40, 7)], "street");
    expect(edges(d).length).toBe(2);
  });
  test("a street that dives gets a tunnel mouth", () => {
    const d = emptyTown();
    addRoad(d, [P(0, 0), P(50, 0, -7), P(100, 0, -7)], "street");
    expect(Object.values(d.nodes).some((n) => Math.abs(n.y - n.g + 5.2) < 0.01)).toBe(true);
    const t = buildTown(d);
    expect([...t.network.strips.values()].map((s) => s.level).sort()).toEqual([
      "cutting",
      "tunnel",
      "tunnel",
    ]);
    expect(t.surface.at(20, 20)).toBe(0);
  });
  test("erasing a side street straightens the through street again", () => {
    const d = emptyTown();
    addRoad(d, [P(-40, 0), P(40, 0)], "street");
    addRoad(d, [P(0, 0), P(0, 40)], "street");
    expect(edges(d).length).toBe(3);
    removeEdge(d, edges(d).find((e) => d.nodes[e.a].z === 40 || d.nodes[e.b].z === 40)!.id);
    expect(edges(d).length).toBe(1);
  });
  test("a bridge climbs to its clearance", () => {
    const d = emptyTown();
    addBridge(d, P(0, 0), P(120, 0), 6, "street", "arch");
    expect(edges(d).filter((e) => e.bridge === "arch").length).toBe(1);
    expect(Math.max(...Object.values(d.nodes).map((n) => n.y))).toBe(6);
  });
});

describe("enclosures", () => {
  test("a closed circuit is filled with grass up to the sidewalk", () => {
    const d = emptyTown();
    block(d);
    const t = buildTown(d);
    const inside = t.regions.filter((r) => r.loop);
    expect(inside.length).toBe(1);
    expect(inside[0].surface).toBe("grass");
    expect(area(inside[0].loop!.ring)).toBeCloseTo((60 - 2 * 6.2) ** 2, 0);
    expect(t.surface.at(30, 30)).toBeCloseTo(0.18, 3);
    expect(t.surface.at(30, 0)).toBeCloseTo(0, 3);
    expect(t.surface.at(30, 5)).toBeCloseTo(0.18, 3);
    expect(t.mesh.parts.has("grass")).toBe(true);
  });
  test("an open street encloses nothing", () => {
    const d = emptyTown();
    addRoad(d, [P(0, 0), P(60, 0), P(60, 60)], "street");
    expect(buildTown(d).regions.length).toBe(1);
  });
  test("a cross street makes two", () => {
    const d = emptyTown();
    block(d);
    addRoad(d, [P(30, 0), P(30, 60)], "alley");
    expect(buildTown(d).regions.filter((r) => r.loop).length).toBe(2);
  });
  test("grass follows sloped streets and covers the whole block", () => {
    const d = emptyTown();
    addRoad(d, [P(0, 0), P(60, 0, 6, 6), P(60, 60, 6, 6), P(0, 60), P(0, 0)], "street");
    const t = buildTown(d);
    expect(t.surface.at(30, 30)!).toBeGreaterThan(2);
    for (let x = -4; x <= 64; x += 1.7)
      for (let z = -4; z <= 64; z += 1.7) expect(t.surface.at(x, z)).not.toBeNull();
  });
  test("no gaps in the ground around tight and acute corners", () => {
    const d = emptyTown();
    block(d, 80);
    addRoad(d, [P(0, 0), P(80, 80)], "avenue");
    addRoad(d, [P(-50, 30), P(130, 47)], "road");
    addRoad(d, [P(20, -40), P(25, 120)], "alley");
    const t = buildTown(d);
    let gaps = 0;
    for (let x = -60; x <= 140; x += 2.3)
      for (let z = -50; z <= 130; z += 2.3) if (t.surface.at(x, z) === null) gaps++;
    expect(gaps).toBeLessThan(4);
  });
});

describe("water", () => {
  test("a river cuts the ground and turns the street over it into a bridge", () => {
    const d = emptyTown();
    addRoad(d, [P(-60, 0), P(60, 0)], "street");
    d.waters.push({
      id: "w",
      kind: "river",
      points: [
        [0, -60],
        [0, 60],
      ],
      width: 16,
      drop: 0.6,
    });
    const t = buildTown(d);
    expect(t.waters.length).toBe(1);
    expect(Math.abs(t.waters[0].y + 0.5)).toBeLessThan(0.15);
    expect(t.mesh.parts.has("water")).toBe(true);
    expect(t.mesh.parts.has("concrete")).toBe(true);
  });
  test("every coordinate is finite", () => {
    const d = emptyTown();
    block(d);
    d.walks.push({
      id: "k",
      points: [
        [10, 10],
        [50, 50],
      ],
      width: 2,
      surface: "paving",
    });
    d.waters.push({
      id: "w",
      kind: "area",
      points: [
        [20, 30],
        [40, 30],
        [40, 45],
        [20, 45],
      ],
      width: 0,
      drop: 0.5,
    });
    d.fills.push({ id: "f", x: 30, z: 30, surface: "paving", lift: 2 });
    for (const part of buildTown(d).mesh.parts.values())
      expect(part.positions.every(Number.isFinite) && part.uvs.every(Number.isFinite)).toBe(true);
  });
});

describe("water towns", () => {
  const island = (d: TownDoc, x = 0) =>
    (d.land = drawLand(
      d.land!,
      brushArea(
        [
          [x - 40, 0],
          [x + 40, 0],
        ],
        80,
      ),
      "land",
    ));
  const wet = (d: TownDoc, x: number, z: number) => {
    const part = buildTown(d).mesh.parts.get("land");
    for (let i = 0; part && i < part.positions.length; i += 9) {
      const t = [0, 3, 6].map((k) => [part.positions[i + k], part.positions[i + k + 2]] as const);
      const s = t.map(([ax, az], k) => {
        const [bx, bz] = t[(k + 1) % 3];
        return (bx - ax) * (z - az) - (bz - az) * (x - ax);
      });
      if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return false;
    }
    return true;
  };
  test("an empty one is all water", () => {
    const t = buildTown(waterTown());
    expect(t.waters.length).toBe(1);
    expect(t.waters[0].y).toBe(SEA_LEVEL);
    expect(t.mesh.parts.has("land")).toBe(false);
    expect(t.mesh.parts.has("bank")).toBe(false);
  });
  test("drawn land stands in it, and can be turned back into water", () => {
    const d = waterTown();
    island(d);
    expect(wet(d, 0, 0)).toBe(false);
    expect(wet(d, 0, 60)).toBe(true);
    d.land = drawLand(d.land!, brushArea([[0, 0]], 20), "water");
    expect(wet(d, 0, 0)).toBe(true);
    expect(wet(d, 20, 0)).toBe(false);
    // The lake is as high as the open water.
    expect(buildTown(d).waters.map((w) => w.y)).toEqual([SEA_LEVEL, SEA_LEVEL]);
  });
  test("pieces that touch grow together", () => {
    const d = waterTown();
    island(d);
    island(d, 300);
    expect(d.land!.length).toBe(2);
    island(d, 150);
    expect(d.land!.length).toBe(1);
  });
  test("a street between two islands is a bridge", () => {
    const d = waterTown();
    island(d);
    island(d, 300);
    addRoad(d, [P(0, 0), P(300, 0)], "street");
    expect(buildTown(d).mesh.parts.has("concrete")).toBe(true);
  });
  test("clipping to a box leaves the same cut", () => {
    const [poly] = drawLand(
      brushArea(
        [
          [0, 0],
          [90, 40],
        ],
        60,
      ),
      brushArea([[30, 15]], 20),
      "water",
    );
    for (let x = -60; x < 140; x += 17) {
      const tri: [number, number][] = [
        [x, -20],
        [x + 16, 5],
        [x, 30],
      ];
      const size = (m: ReturnType<typeof subtract>) => m.flat().reduce((s, r) => s + area(r), 0);
      const near = clipToBox(poly, { x0: x, z0: -20, x1: x + 16, z1: 30 });
      expect(size(subtract([[tri]], near ? [near] : []))).toBeCloseTo(
        size(subtract([[tri]], [poly])),
        0,
      );
    }
  });
});

describe("slopes", () => {
  test("the ground follows the sidewalks where a slope meets a flat corner", () => {
    const d = emptyTown();
    block(d);
    // Lift one corner of the block, like the elevate brush does.
    const n = Object.values(d.nodes).find((m) => m.x === 60 && m.z === 60)!;
    n.y = n.g = 9;
    const t = buildTown(d);
    for (const loop of t.network.loops)
      loop.points.forEach((a, i) => {
        const b = loop.points[(i + 1) % loop.points.length];
        for (const u of [0.1, 0.5, 0.9]) {
          const [x, z] = [a.p[0] + (b.p[0] - a.p[0]) * u, a.p[1] + (b.p[1] - a.p[1]) * u];
          const y = a.y + (b.y - a.y) * u;
          expect(Math.abs((t.ground.at(x, z) ?? Infinity) - y)).toBeLessThan(0.02);
        }
      });
  });
});
