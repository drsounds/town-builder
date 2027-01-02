import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { kept, mergeKept } from "./kept";

const before = globalThis.localStorage;
const disk = new Map<string, string>();
const fake = {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => void disk.set(k, v),
} as Storage;
const use = (value: unknown) =>
  Object.defineProperty(globalThis, "localStorage", { value, configurable: true, writable: true });
beforeEach(() => {
  disk.clear();
  use(fake);
});
afterAll(() => use(before));

describe("kept settings", () => {
  test("come back the next time", () => {
    kept("a", { width: 2, shape: "curve" }).patch({ width: 5 });
    expect(kept("a", { width: 2, shape: "curve" }).get()).toEqual({ width: 5, shape: "curve" });
    kept("b", false).set(true);
    expect(kept("b", false).get()).toBe(true);
  });

  test("survive a new version of the app", () => {
    const usual = { width: 2, fresh: "x" };
    expect(mergeKept(usual, { width: "wide", gone: 1 })).toEqual(usual);
    for (const broken of [null, [], "text", 3]) expect(mergeKept(usual, broken)).toEqual(usual);
    disk.set("town-builder:a", "{not json");
    expect(kept("a", usual).get()).toEqual(usual);
  });

  test("work without storage", () => {
    use(undefined);
    const s = kept("a", { width: 2 });
    s.patch({ width: 3 });
    expect(s.get().width).toBe(3);
  });
});
