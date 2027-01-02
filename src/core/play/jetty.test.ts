import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { readTown } from "../doc/townFile";
import { emptyTown, type Jetty, type TownDoc, type V2 } from "../doc/types";
import type { Materials } from "../engine/materials";
import type { TownView } from "../engine/TownView";
import { buildTown } from "../geometry/buildTown";
import { Player } from "./Player";
import { World } from "./World";

/** Land to the west, a lake from x = 0. */
const lake = (jetty: Partial<Jetty> = {}, drop = 1): TownDoc => {
  const d = emptyTown();
  d.waters.push({
    id: "w",
    kind: "area",
    points: [
      [0, -40],
      [60, -40],
      [60, 40],
      [0, 40],
    ],
    width: 0,
    drop,
  });
  d.jetties.push({
    id: "j",
    points: [
      [-4, 0],
      [20, 0],
    ],
    width: 2.4,
    height: 0.6,
    ladders: 2,
    stairs: "none",
    ...jetty,
  });
  return d;
};

const walker = (doc: TownDoc) => {
  const town = buildTown(doc);
  const solids = () =>
    [...town.mesh.parts]
      .filter(([key]) => key !== "water")
      .map(([, part]) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(part.positions, 3));
        return new THREE.Mesh(g);
      });
  const world = new World({
    town,
    solids,
    swimming: () => ({ waters: [], ladders: [] }),
  } as unknown as TownView);
  const player = new Player({
    get: () => new THREE.MeshBasicMaterial(),
  } as unknown as Materials);
  const go = (to: V2, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      const [x, z] = [to[0] - player.position.x, to[1] - player.position.z];
      const l = Math.hypot(x, z);
      if (l < 0.2) return;
      player.step(1 / 60, x / l, z / l, false, false, world, []);
    }
  };
  return { town, player, go };
};

describe("jetties", () => {
  test("the deck starts level with the bank and ends at its height over the water", () => {
    for (const drop of [0.2, 1, 3]) {
      const t = buildTown(lake({}, drop));
      const { y } = t.waters[0];
      expect(Math.abs(t.decks.at(-3, 0)! - t.ground.at(-3, 0)!)).toBeLessThan(0.1);
      expect(t.decks.at(19, 0)!).toBeCloseTo(y + 0.6, 2);
    }
  });
  test("drawn from the water to the shore it is the same", () => {
    const points: V2[] = [
      [20, 0],
      [-4, 0],
    ];
    const t = buildTown(lake({ points, ladders: 1 }));
    expect(t.ladders.length).toBe(1);
    expect(t.ladders[0].p[0]).toBeCloseTo(20, 3);
  });
  test("ladders stand in the water, as many as asked for", () => {
    for (const stairs of ["none", "end", "left", "right"] as const)
      for (const ladders of [0, 1, 4]) {
        const t = buildTown(lake({ stairs, ladders }));
        expect(t.ladders.length).toBe(ladders);
        for (const l of t.ladders) {
          expect(l.p[0]).toBeGreaterThan(0);
          expect(l.bottom).toBeLessThan(t.waters[0].y - 1);
          expect(l.top).toBeGreaterThan(t.waters[0].y);
        }
      }
  });
  test("no ladder opens onto another jetty", () => {
    const d = lake({ ladders: 1 });
    const points: V2[] = [
      [20, -6],
      [20, 6],
    ];
    d.jetties.push({ ...d.jetties[0], id: "k", points, ladders: 0 });
    const { ladders } = buildTown(d);
    // It moves to the side instead.
    expect(ladders.length).toBe(1);
    expect(ladders[0].p[0]).toBeLessThan(18.5);
  });
  test("corners and dry land make no broken geometry", () => {
    for (const points of [
      [
        [-4, 0],
        [12, 0],
        [12, 10],
        [4, 10],
      ],
      [
        [-30, 0],
        [-10, 0],
      ],
      [
        [10, 0],
        [14, 0],
      ],
      [
        [10, 0],
        [14, 0],
        [10, 0.1],
      ],
    ] as V2[][])
      for (const part of buildTown(lake({ points, stairs: "left" })).mesh.parts.values())
        expect(part.positions.every(Number.isFinite)).toBe(true);
  });
  test("a swimmer gets up the ladder, and a walker off the end swims", () => {
    const { town, player, go } = walker(lake({ ladders: 1 }));
    const { y } = town.waters[0];
    player.place(new THREE.Vector3(-3, 0.1, 0), 0);
    go([26, 0], 12);
    expect(player.position.x).toBeGreaterThan(22);
    expect(player.position.y).toBeLessThan(y - 0.9);
    go([16, 0], 8);
    expect(player.position.x).toBeLessThan(17);
    expect(player.position.y).toBeCloseTo(y + 0.6, 1);
  });
  test("the stairs lead down into the water and back up", () => {
    for (const [stairs, out] of [
      ["end", [28, 0]],
      ["right", [18.6, 8]],
      ["left", [18.6, -8]],
    ] as [Jetty["stairs"], V2][]) {
      const { town, player, go } = walker(lake({ ladders: 0, stairs }));
      const { y } = town.waters[0];
      player.place(new THREE.Vector3(18.6, y + 0.6, 0), 0);
      go(out, 10);
      // Swimming, not walking on the bed.
      expect(player.position.y).toBeLessThan(y - 0.9);
      expect(player.position.y).toBeGreaterThan(y - 1.5);
      go([18.6, 0], 10);
      expect(Math.hypot(player.position.x - 18.6, player.position.z)).toBeLessThan(0.3);
      expect(player.position.y).toBeCloseTo(y + 0.6, 1);
    }
  });
  test("files keep their jetties, and older files open without any", () => {
    const d = lake();
    expect(readTown(JSON.parse(JSON.stringify(d))).doc.jetties).toEqual(d.jetties);
    const { jetties: _, ...old } = d;
    void _;
    expect(readTown(old).doc.jetties).toEqual([]);
  });
});
