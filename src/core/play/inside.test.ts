import { expect, test } from "bun:test";
import * as THREE from "three";
import { addPart } from "../doc/insideOps";
import { emptyTown, IDENTITY, STAIR_KINDS, type Building, type V2 } from "../doc/types";
import type { Materials } from "../engine/materials";
import type { TownView } from "../engine/TownView";
import { buildTown } from "../geometry/buildTown";
import { rectFootprint, storeysOf } from "../geometry/buildings";
import { emptyInterior, floorOf, LIFT_SIZE, stairSize, wholeBuilding } from "../geometry/interior";
import { Lift } from "./Lift";
import { Player } from "./Player";
import { World } from "./World";

const house = (): Building => ({
  ...IDENTITY,
  id: "b",
  name: "",
  props: {},
  type: "building",
  style: "office",
  form: "block",
  floors: 4,
  roof: "flat",
  shop: false,
  color: "#aa5544",
  roofColor: "#444444",
  accent: "#ff2fa0",
  footprint: rectFootprint(20, 12),
  interior: emptyInterior(),
});

/** The building on a lawn, and someone who walks in it. */
const visit = (b: Building, start: V2, y = 0) => {
  const town = buildTown(emptyTown());
  const meshes = (parts: Map<string, { positions: number[] }>) =>
    [...parts]
      .filter(([key]) => key !== "door")
      .map(([, part]) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(part.positions, 3));
        return new THREE.Mesh(g);
      });
  const solids = () => [...meshes(town.mesh.parts), ...meshes(wholeBuilding(b, false).parts)];
  const world = new World({ town, solids } as unknown as TownView);
  const stops = storeysOf(b).map(floorOf);
  world.lifts = b.interior!.lifts.map(
    (l) =>
      new Lift(
        {
          matrix: new THREE.Matrix4().makeRotationY(l.ry).setPosition(l.x, 0, l.z),
          color: l.color,
          stops: stops.slice(l.from, l.to + 1),
        },
        new THREE.MeshBasicMaterial(),
      ),
  );
  const player = new Player({
    get: () => new THREE.MeshBasicMaterial(),
  } as unknown as Materials);
  player.place(new THREE.Vector3(start[0], y, start[1]), 0);
  const go = (to: V2, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      for (const l of world.lifts) l.step(1 / 60, player.position);
      const [x, z] = [to[0] - player.position.x, to[1] - player.position.z];
      const d = Math.hypot(x, z);
      const k = d < 0.15 ? 0 : 1 / d;
      player.step(1 / 60, x * k, z * k, false, false, world, []);
    }
  };
  return { player, world, go, stops };
};

test("a front door lets you in, and the wall beside it doesn't", () => {
  const b = house();
  addPart(b.interior!, "openings", {
    level: 0,
    x: 0,
    z: 5.875,
    ry: -Math.PI / 2,
    kind: "door",
    width: 0.95,
    color: "#ffffff",
  });
  const { player, go, stops } = visit(b, [0, 9]);
  go([0, 2], 4);
  expect(player.position.z).toBeCloseTo(2, 0);
  expect(player.position.y).toBeCloseTo(stops[0], 1);
  const beside = visit(b, [4, 9]);
  beside.go([4, 2], 4);
  expect(beside.player.position.z).toBeGreaterThan(6);
});

test("every kind of stairs leads to the next floor and back", () => {
  for (const kind of STAIR_KINDS) {
    const b = house();
    for (const level of [0, 1])
      addPart(b.interior!, "stairs", { level, x: 0, z: 0, ry: 0, kind, color: "#aa8855" });
    const { player, go, stops } = visit(b, [-5, 0], 0.1);
    const [l, w] = stairSize(kind, storeysOf(b)[0].h);
    const route: V2[] =
      kind === "straight"
        ? [
            [-l / 2 - 0.5, 0],
            [l / 2 + 0.6, 0],
          ]
        : kind === "turn"
          ? [
              [-l / 2 - 0.6, -w / 4],
              [l / 2 - 0.5, -w / 4],
              [l / 2 - 0.5, w / 4],
              [-l / 2 - 0.6, w / 4],
            ]
          : [
              [-1.7, -0.5],
              ...Array.from({ length: 15 }, (_, i): V2 => {
                const t = Math.PI + 0.25 + (i / 14) * (Math.PI * 2 - 0.45);
                return [Math.cos(t) * 0.7, Math.sin(t) * 0.7];
              }),
              [-1.8, 0.35],
            ];
    for (const p of route) go(p, kind === "spiral" ? 1.2 : 3);
    expect(player.position.y, `${kind} up`).toBeCloseTo(stops[1], 1);
    for (const p of route.reverse()) go(p, kind === "spiral" ? 1.2 : 3);
    expect(player.position.y, `${kind} down`).toBeCloseTo(stops[0], 1);
  }
});

test("an elevator comes, carries you, and keeps its doors shut elsewhere", () => {
  const b = house();
  addPart(b.interior!, "lifts", { from: 0, to: 3, x: 0, z: 0, ry: 0, color: "#aa8855" });
  const { player, world, go, stops } = visit(b, [4, 0], 0.1);
  const [lift] = world.lifts;
  go([0, 0], 4);
  expect(lift.holds(player.position)).toBe(true);
  lift.go(1);
  lift.go(1);
  go([0, 0], 6);
  expect(player.position.y).toBeCloseTo(stops[2], 1);
  go([4, 0], 3);
  expect(player.position.x).toBeGreaterThan(3);
  expect(player.position.y).toBeCloseTo(stops[2], 1);

  // Someone below finds the doors closed until the cabin is there.
  const from = new THREE.Vector3(3, stops[0] + 1, 0);
  const at = world.cast(from, new THREE.Vector3(-1, 0, 0), 5);
  expect(at!.point.x).toBeCloseTo(LIFT_SIZE / 2, 1);
});
