import { AppRegistry } from "./registry";
import type { AppDefinition } from "./types";

/** Every src/apps/<id>/app.ts, picked up by its place in the tree. */
const modules = import.meta.glob<{ default: AppDefinition }>("../../apps/*/app.ts", {
  eager: true,
});

export const registry = new AppRegistry(Object.values(modules).map((m) => m.default));
