import { expect, test } from "bun:test";
import { AppRegistry } from "@/core/apps/registry";
import type { AppDefinition } from "@/core/apps/types";
import { readSession, type Session } from "./session";

const app = (id: string, kind: "tool" | "mode", scope?: "inside") =>
  ({
    manifest: {
      id,
      name: id,
      version: "1.0.0",
      description: id,
      kind,
      scope,
      action: id,
      order: 1,
    },
    icon: () => null,
    createTool: () => ({}),
  }) as AppDefinition;
const registry = new AppRegistry([
  app("street", "tool"),
  app("room", "tool", "inside"),
  app("walk", "mode"),
]);
const at = { x: 1, y: 0, z: 2, yaw: 0 };
const session: Session = {
  v: 1,
  work: {
    tool: "street",
    selection: null,
    panel: null,
    inside: null,
    lowWalls: false,
    level: 0,
    underground: false,
  },
  camera: { x: 1, y: 0, z: 2, distance: 50, azimuth: 1, tilt: 1, outside: { d: 130, tilt: 0.85 } },
  play: {
    mode: "walk",
    foot: "walk",
    player: at,
    car: { ...at, color: "#ffffff" },
    driving: false,
    near: false,
    look: { ...at, tilt: 0 },
    lifts: [2],
    rides: -1,
  },
  time: 0,
};
const read = (s: unknown) => readSession(JSON.parse(JSON.stringify(s)), registry);

test("reads what was saved", () => expect(read(session)).toEqual(session));

test("drops what it can't go back to", () => {
  expect(read(null)).toBeNull();
  expect(read({ ...session, v: 2 })).toBeNull();
  expect(read({ ...session, camera: { ...session.camera, x: NaN } })).toBeNull();
  const work = (part: object) => read({ ...session, work: { ...session.work, ...part } });
  expect(work({ tool: "gone" })).toBeNull();
  expect(work({ tool: "room" })).toBeNull();
  expect(work({ tool: "room", inside: { id: "b", level: 0 } })).not.toBeNull();
  const lost = { ...session.play, player: { ...at, y: Infinity } };
  expect(read({ ...session, play: lost })).toEqual({ ...session, play: null });
});
