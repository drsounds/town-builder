import { expect, test } from "bun:test";
import * as THREE from "three";
import { addPart } from "../doc/insideOps";
import { readTown } from "../doc/townFile";
import { emptyTown, IDENTITY, STAIR_KINDS, type Building, type V2 } from "../doc/types";
import type { Materials } from "../engine/materials";
import { swimmingIn } from "../engine/swimming";
import type { TownView } from "../engine/TownView";
import { buildTown } from "../geometry/buildTown";
import { floorsOf, levelsOf, outset, rectFootprint, storeysOf } from "../geometry/buildings";
import { cutPits } from "../geometry/pits";
import { poolLadders, poolOutline } from "../geometry/pool";
import { add } from "../geometry/poly";
import { starterInterior } from "../doc/layouts";
import {
  emptyInterior,
  floorOf,
  fromPart,
  opensFor,
  poolLevels,
  LIFT_SIZE,
  liftTurn,
  stairSize,
  wholeBuilding,
} from "../geometry/interior";
import { Lift } from "./Lift";
import type { LiftWreck } from "./LiftWreck";
import { Player, type FirstPerson } from "./Player";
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
  const land = cutPits(town.mesh, [{ y: 0, ring: outset(floorsOf(b)[0]!.ring, -0.04) }]);
  const meshes = (parts: Map<string, { positions: number[] }>) =>
    [...parts]
      .filter(([key]) => key !== "door" && key !== "pool-water")
      .map(([, part]) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(part.positions, 3));
        return new THREE.Mesh(g);
      });
  const solids = () => [...meshes(land.parts), ...meshes(wholeBuilding(b, false).parts)];
  const floors = Object.fromEntries(levelsOf(b).map((l) => [l, floorOf(floorsOf(b)[l]!)]));
  const world = new World({
    town,
    solids,
    swimming: () => swimmingIn([{ b, matrix: new THREE.Matrix4() }]),
  } as unknown as TownView);
  const stops = storeysOf(b).map(floorOf);
  world.lifts = b.interior!.lifts.map(
    (l) =>
      new Lift(
        {
          matrix: new THREE.Matrix4().makeRotationY(l.ry).setPosition(l.x, 0, l.z),
          color: l.color,
          from: l.from,
          stops: levelsOf(b)
            .filter((k) => k >= l.from && k <= l.to)
            .map((k) => floors[k]),
        },
        () => new THREE.MeshBasicMaterial(),
      ),
  );
  const player = new Player({
    get: () => new THREE.MeshBasicMaterial(),
  } as unknown as Materials);
  player.place(new THREE.Vector3(start[0], y, start[1]), 0);
  const go = (to: V2, seconds: number, first?: FirstPerson) => {
    for (let i = 0; i < seconds * 60; i++) {
      world.runLifts(1 / 60, player.position);
      const [x, z] = [to[0] - player.position.x, to[1] - player.position.z];
      const d = Math.hypot(x, z);
      const k = d < 0.15 ? 0 : 1 / d;
      player.step(1 / 60, x * k, z * k, false, false, world, [], first);
    }
  };
  return { player, world, go, stops, floors };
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
  for (const first of [undefined, { yaw: 0, slow: true, crouch: false }])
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
      for (const p of route) go(p, kind === "spiral" ? 1.2 : 3, first);
      expect(player.position.y, `${kind} up`).toBeCloseTo(stops[1], 1);
      for (const p of route.reverse()) go(p, kind === "spiral" ? 1.2 : 3, first);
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
  lift.goTo(2);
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

const looking = (yaw = 0, more: Partial<FirstPerson> = {}): FirstPerson => ({
  yaw,
  slow: false,
  crouch: false,
  ...more,
});

test("an elevator takes its rider along, and its doors don't shut on anyone", () => {
  const b = house();
  addPart(b.interior!, "lifts", { from: 0, to: 3, x: 0, z: 0, ry: 0, color: "#aa8855" });
  const { player, world, go, stops } = visit(b, [0, 0], 0.1);
  const [lift] = world.lifts;
  // In the doorway: it waits.
  player.place(new THREE.Vector3(0.9, stops[0], 0), 0);
  lift.goTo(3);
  go([0.9, 0], 2, looking());
  expect(lift.y).toBe(stops[0]);
  go([0, 0], 12, looking());
  expect(lift.y).toBe(stops[3]);
  expect(player.position.y).toBeCloseTo(stops[3], 1);
  expect(lift.passable(3)).toBe(true);
  // A jump on the way down stays under the cabin's ceiling.
  lift.goTo(0);
  let most = 0;
  for (let i = 0; i < 600; i++) {
    world.runLifts(1 / 60, player.position);
    player.step(1 / 60, 0, 0, false, true, world, [], looking());
    most = Math.max(most, player.position.y - lift.y);
  }
  expect(lift.y).toBe(stops[0]);
  expect(most).toBeGreaterThan(0.2);
  expect(most).toBeLessThan(0.5);
  expect(lift.holds(player.position)).toBe(true);
});

const tower = (at: V2 = [0, 0]) => {
  const b = { ...house(), floors: 8 };
  addPart(b.interior!, "lifts", { from: 0, to: 7, x: 0, z: 0, ry: 0, color: "#aa8855" });
  const seen: string[] = [];
  const all = visit(b, at, 0.1);
  const [lift] = all.world.lifts;
  lift.onEvent = (event) => void seen.push(event);
  return { ...all, lift, seen };
};

test("an elevator gets stuck between floors, holds its rider, and runs again", () => {
  const { lift, player, go, stops, seen } = tower();
  lift.jam();
  lift.goTo(5);
  go([0, 0], 5);
  expect(lift.state).toBe("stuck");
  expect(lift.y).toBeGreaterThan(stops[0] + 0.5);
  expect(lift.y).toBeLessThan(stops[1] - 0.5);
  const { y } = lift;
  lift.goTo(3);
  go([4, 0], 3);
  expect(lift.y).toBe(y);
  expect(lift.holds(player.position)).toBe(true);
  lift.reset();
  lift.goTo(3);
  go([0, 0], 8);
  expect(player.position.y).toBeCloseTo(stops[3], 1);
  // On its way it stops where it is.
  lift.goTo(6);
  go([0, 0], 2.5);
  lift.jam();
  go([0, 0], 0.1);
  expect(seen).toEqual(["jam", "restart", "jam"]);
  expect(lift.y).toBeLessThan(stops[6]);
});

test("a plunge from the ground goes up first, shatters the cabin, and a reset restores it", () => {
  const { lift, player, world, go, stops, seen } = tower();
  lift.plunge();
  let [most, apart] = [0, 0];
  for (let i = 0; i < 60 * 25 && lift.state !== "wreck"; i++) {
    go([0, 0], 1 / 60, looking());
    most = Math.max(most, lift.y);
    apart = Math.max(apart, Math.abs(player.position.y - lift.y));
  }
  expect(seen).toEqual(["snap", "crash"]);
  expect(most).toBeGreaterThan(stops[6]);
  // The rider falls with the cabin.
  expect(apart).toBeLessThan(0.3);
  expect(lift.y).toBe(stops[0]);
  // Out over the pieces, which lie still on the floor by then.
  go([4, 0], 4);
  expect(player.position.x).toBeGreaterThan(3);
  expect(player.position.y).toBeCloseTo(stops[0], 1);
  const wreck = (lift as unknown as { wreck: LiftWreck }).wreck;
  expect(wreck.height).toBeLessThan(1);
  lift.goTo(3);
  go([1.5, 0], 2);
  expect(lift.y).toBe(stops[0]);
  expect(world.brokenLiftBy(player.position)).toBe(lift);
  lift.reset();
  go([0, 0], 3);
  expect(lift.state).toBe("ok");
  expect(world.brokenLiftBy(player.position)).toBeUndefined();
  lift.goTo(2);
  go([0, 0], 8);
  expect(player.position.y).toBeCloseTo(stops[2], 1);
  // From up here the cable breaks at once.
  lift.plunge();
  go([0, 0], 4);
  expect(lift.state).toBe("wreck");
});

test("an elevator breaks down for someone who only stands at its door", () => {
  const { lift, player, world, go, stops, seen } = tower([3, 0]);
  go([2, 0], 1);
  expect(world.liftAtDoor(player.position)).toBe(lift);
  lift.jam();
  go([2, 0], 5);
  expect(lift.state).toBe("stuck");
  lift.reset();
  // It comes back to whoever waits, and then falls without them.
  go([2, 0], 6);
  expect(lift.y).toBe(stops[0]);
  // In the doorway you hold the doors.
  go([1.1, 0], 1);
  lift.plunge();
  go([1.1, 0], 3);
  expect(lift.blocked).toBe(true);
  expect(lift.y).toBe(stops[0]);
  go([2.2, 0], 15);
  expect(seen).toEqual(["jam", "restart", "snap", "crash"]);
  expect(player.position.y).toBeCloseTo(stops[0], 1);
  go([8, 4], 4);
  expect(world.liftAtDoor(player.position)).toBeUndefined();
});

test("elevators turn their doors away from walls, also in saved towns", () => {
  const b = house();
  const at = { from: 0, to: 3, x: 8.6, z: 0, color: "#aa8855" };
  // At the right wall, doors to the right would open into it.
  const ry = liftTurn(b, { ...at, ry: 0 });
  expect(Math.cos(ry)).toBeCloseTo(-1);
  expect(liftTurn(b, { ...at, x: 0, ry: 0 })).toBe(0);
  addPart(b.interior!, "lifts", { ...at, ry: 0 });
  const saved = JSON.parse(JSON.stringify({ ...emptyTown(), objects: [b] }));
  const back = readTown(saved).doc.objects[0] as Building;
  expect(back.interior!.lifts[0].ry).toBe(ry);
  const { player, world, go, stops } = visit(back, [4, 0], 0.1);
  go([8.6, 0], 4, looking());
  expect(world.lifts[0].holds(player.position)).toBe(true);
  world.lifts[0].goTo(1);
  go([8.6, 0], 6, looking());
  expect(player.position.y).toBeCloseTo(stops[1], 1);
});

test("in first person you gain speed, glide to a stop, jump and crouch", () => {
  const { player, world } = visit(house(), [-30, 30], 0.1);
  const run = (n: number, dx: number, jump = false, first = looking()) => {
    const from = player.position.x;
    for (let i = 0; i < n; i++) player.step(1 / 60, dx, 0, false, jump, world, [], first);
    return ((player.position.x - from) / n) * 60;
  };
  run(20, 0);
  expect(run(1, 1)).toBeLessThan(2);
  run(40, 1);
  expect(run(10, 1)).toBeCloseTo(5.8, 0);
  const ground = player.position.y;
  // The jump keeps its speed, and lands again.
  run(1, 0, true);
  expect(run(15, 0)).toBeGreaterThan(5);
  expect(player.position.y - ground).toBeGreaterThan(0.6);
  run(60, 0);
  expect(player.position.y).toBeCloseTo(ground, 1);
  expect(run(10, 0)).toBeCloseTo(0, 1);
  run(30, 1, false, looking(0, { slow: true }));
  expect(run(10, 1, false, looking(0, { slow: true }))).toBeCloseTo(2.8, 0);
  run(30, 1, false, looking(0, { crouch: true }));
  expect(run(10, 1, false, looking(0, { crouch: true }))).toBeCloseTo(2, 0);
  expect(player.crouched).toBe(true);
  run(1, 0);
  expect(player.crouched).toBe(false);
});

/** Up two flights of stairs, from the landing in front to the landing above. */
const flight = (b: Building, level: number): V2[] => {
  const o = b.interior!.stairs.find((s) => s.level === level)!;
  const [l, w] = stairSize("turn", floorsOf(b)[level]!.h);
  return (
    [
      [-l / 2 - 0.7, -w / 4],
      [l / 2 - 0.5, -w / 4],
      [l / 2 - 0.5, w / 4],
      [-l / 2 - 0.7, w / 4],
    ] as V2[]
  ).map((p) => fromPart(o, p));
};

test("a shared stairwell leads from the street to both sides, the basement and the top", () => {
  for (const style of ["office", "plaster"] as const) {
    const b = { ...house(), style };
    b.interior = starterInterior(b, [0, 1]);
    const { player, go, floors } = visit(b, [0, 9]);
    const at = (level: number, what: string) =>
      expect(player.position.y, `${style} ${what}`).toBeCloseTo(floors[level], 1);
    const landing = flight(b, 0)[0];
    const home = [
      [0, landing[1]],
      [0, landing[1] + 0.2],
    ] as V2[];
    for (const p of home) go(p, 7);
    expect(player.position.z, style).toBeLessThan(landing[1] + 0.5);
    at(0, "lobby");
    const sides = (level: number) => {
      for (const x of [-3.2, 3.2]) {
        go([x, landing[1]], 2);
        expect(player.position.x, `${style} side ${level}`).toBeCloseTo(x, 0);
        go([0, landing[1]], 2);
        at(level, `side ${level}`);
      }
    };
    sides(0);
    const [down, up] = [flight(b, -1).reverse(), flight(b, 0)];
    for (const p of down) go(p, 3);
    at(-1, "basement");
    sides(-1);
    for (const p of down.reverse()) go(p, 3);
    at(0, "up again");
    for (let level = 0; level < 3; level++) for (const p of level ? flight(b, level) : up) go(p, 3);
    at(3, "top");
    sides(3);
    expect(b.interior.lifts.map((l) => [l.from, l.to])).toEqual([[-1, 3]]);
  }
});

test("an elevator goes down to the basement", () => {
  const b = house();
  addPart(b.interior!, "lifts", { from: -1, to: 2, x: 0, z: 0, ry: 0, color: "#888888" });
  const { player, world, go, floors } = visit(b, [3, 0], 0.1);
  go([1.6, 0], 4);
  go([0, 0], 3);
  world.lifts[0].goTo(0);
  go([0, 0], 8);
  expect(player.position.y).toBeCloseTo(floors[-1], 1);
  go([3, 0], 3);
  expect(player.position.x).toBeCloseTo(3, 0);
});

test("pools in a basement and on a floor hold water to swim in, and ladders lead out", () => {
  for (const level of [-1, 0, 1]) {
    const b = house();
    const points = poolOutline("rect", [-4, -2], [4, 2]);
    addPart(b.interior!, "pools", { level, points, depth: 2, color: "#ffffff" });
    const h = poolLevels(b, b.interior!.pools[0]);
    const { player, world, go, floors } = visit(b, [0, 0], h.top + 0.5);
    go([0.5, 0], 3);
    expect(player.position.y, `in ${level}`).toBeLessThan(h.water);
    expect(player.position.y, `in ${level}`).toBeGreaterThan(h.bed - 0.1);
    expect(world.waterAt(player.position), `wet ${level}`).not.toBeNull();
    const { p, out } = poolLadders(points)[0];
    go(add(p, out, 0.6), 3);
    go(add(p, out, -1.5), 6);
    expect(player.position.y, `out ${level}`).toBeCloseTo(floors[level], 1);
  }
});

test("a ten meter tower in the basement opens the floors above, for a dive", () => {
  const b = house();
  addPart(b.interior!, "pools", {
    level: -1,
    points: poolOutline("rect", [-2, -2], [7, 2]),
    depth: 5,
    color: "#ffffff",
  });
  addPart(b.interior!, "items", {
    level: -1,
    kind: "tower10",
    x: -2,
    y: 0,
    z: 0,
    ry: 0,
    color: "#ffffff",
  });
  expect(opensFor(b, -1, 10)).toBeGreaterThan(1);
  expect(opensFor({ ...b, floors: 2 }, -1, 10)).toBeNull();
  const tower = b.interior!.items[0];
  const at = (x: number, z: number) => fromPart(tower, [x, z]);
  const { player, go, floors } = visit(b, at(-4, -0.6), floorOf(floorsOf(b)[-1]!) + 0.1);
  go(at(-2, -0.6), 5);
  expect(player.position.y).toBeCloseTo(floors[-1] + 5, 0);
  go(at(-2, 0.6), 1);
  go(at(0, 0.6), 5);
  expect(player.position.y).toBeCloseTo(floors[-1] + 10, 0);
  go(at(5, 0.3), 6);
  expect(player.position.y).toBeLessThan(floors[-1]);
});

test("basements, pools and halls come back from a file", () => {
  const b = { ...house(), basements: 2 };
  const points = poolOutline("kidney", [-4, -2], [4, 2]);
  addPart(b.interior!, "pools", { level: -2, points, depth: 2, color: "#ffffff" });
  addPart(b.interior!, "halls", { level: -2, points, floors: 1 });
  b.interior!.base[-2] = {
    floor: "tiles",
    floorColor: "#ffffff",
    paper: "plain",
    paperColor: "#ffffff",
  };
  const back = readTown(JSON.parse(JSON.stringify({ ...emptyTown(), objects: [b] })));
  const k = back.doc.objects[0] as Building;
  expect(k.basements).toBe(2);
  expect(k.interior!.pools[0].points.length).toBe(28);
  expect(k.interior!.halls[0]).toMatchObject({ level: -2, floors: 1 });
  expect(k.interior!.base[-2]?.floor).toBe("tiles");
});
