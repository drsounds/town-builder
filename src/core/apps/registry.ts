import type { AppDefinition } from "./types";

const ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Holds every app, checks the manifests and lists the apps in toolbar order. */
export class AppRegistry {
  private readonly apps: AppDefinition[];

  constructor(apps: Iterable<AppDefinition>) {
    this.apps = [...apps].sort((a, b) => a.manifest.order - b.manifest.order);
    const problems = this.validate();
    if (problems.length) throw new Error(`Invalid apps:\n  - ${problems.join("\n  - ")}`);
  }

  validate(): string[] {
    const problems: string[] = [];
    const ids = new Set<string>();
    const keys = new Map<string, string>();
    for (const { manifest: m, createTool } of this.apps) {
      if (!ID.test(m.id)) problems.push(`${m.id}: id must be kebab-case`);
      if (ids.has(m.id)) problems.push(`duplicate app id "${m.id}"`);
      ids.add(m.id);
      if (!/^\d+\.\d+\.\d+$/.test(m.version)) problems.push(`${m.id}: version must be x.y.z`);
      if (!m.name || !m.description) problems.push(`${m.id}: name and description are required`);
      if (m.kind === "tool" && !createTool) problems.push(`${m.id}: a tool needs createTool`);
      if (m.kind === "tool" && !m.action) problems.push(`${m.id}: a tool needs an action`);
      if (m.shortcut) {
        const other = keys.get(m.shortcut);
        if (other) problems.push(`${m.id}: shortcut ${m.shortcut} is taken by ${other}`);
        keys.set(m.shortcut, m.id);
      }
    }
    return problems;
  }

  list = () => this.apps;
  get = (id: string) => this.apps.find((a) => a.manifest.id === id);
  byKind = (kind: AppDefinition["manifest"]["kind"]) =>
    this.apps.filter((a) => a.manifest.kind === kind);
}
