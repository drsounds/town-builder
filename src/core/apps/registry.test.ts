import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AppRegistry } from "./registry";
import type { AppDefinition, AppManifest } from "./types";

const dir = join(import.meta.dir, "../../apps");

test("every app folder has a valid manifest with its own id", () => {
  const apps = readdirSync(dir).map((folder): AppDefinition => {
    const manifest: AppManifest = JSON.parse(
      readFileSync(join(dir, folder, "manifest.json"), "utf8"),
    );
    expect(manifest.id).toBe(folder);
    return { manifest, icon: () => null, createTool: () => ({}) };
  });
  expect(apps.length).toBeGreaterThan(10);
  expect(new AppRegistry(apps).list().length).toBe(apps.length);
});

test("clashing shortcuts and ids are refused", () => {
  const app = (id: string, shortcut: string): AppDefinition => ({
    manifest: {
      id,
      name: id,
      version: "1.0.0",
      description: "x",
      kind: "mode",
      order: 1,
      shortcut,
    },
    icon: () => null,
  });
  expect(() => new AppRegistry([app("a", "KeyA"), app("b", "KeyA")])).toThrow("taken");
  expect(() => new AppRegistry([app("a", "KeyA"), app("a", "KeyB")])).toThrow("duplicate");
});
