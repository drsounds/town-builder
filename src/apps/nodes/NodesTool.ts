import type { Tool, ToolPointer } from "@/core/apps/types";
import { addObject, freeName } from "@/core/doc/objectOps";
import { IDENTITY, type NewObject, type ShapeKind } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import { yawOf, type Snap } from "@/core/engine/Snapper";
import { SHAPES } from "@/core/geometry/objects";
import { town, ui } from "@/core/store";
import { nodeSettings } from "./settings";

/** "player-spawn", then "player-2-spawn": the suffix always stays last. */
const spawnId = (base: string) => {
  const taken = new Set(town.get().objects.map((o) => o.name));
  if (!taken.has(`${base}-spawn`)) return `${base}-spawn`;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}-spawn`)) return `${base}-${i}-spawn`;
};

export class NodesTool implements Tool {
  constructor(private readonly engine: Engine) {}

  private aim(p: ToolPointer): Snap & { y: number } {
    const s = this.engine.snap(p.point, p.reach, {
      nodes: true,
      centres: true,
      borders: true,
      curbs: true,
      grid: ui.get().grid / 4,
    });
    return { ...s, y: p.point.y };
  }
  hover = (p: ToolPointer) => this.engine.overlay.marker(this.aim(p));
  down = (p: ToolPointer) => this.engine.overlay.marker(this.aim(p));
  move = (p: ToolPointer) => this.engine.overlay.marker(this.aim(p));

  up(p: ToolPointer) {
    const s = this.aim(p);
    const { kind, color } = nodeSettings.get();
    const above = p.point.y - this.engine.view.groundAt(s.x, s.z);
    const base = {
      ...IDENTITY,
      props: {},
      x: s.x,
      z: s.z,
      y: Math.abs(above) > 0.6 ? Math.round(above * 100) / 100 : 0,
      ry: s.yaw ?? (s.dir ? yawOf(s.dir) : 0),
    };
    let o: NewObject;
    if (kind === "empty") o = { ...base, type: "empty", name: freeName(town.get(), "node") };
    else if (kind === "player-spawn" || kind === "car-spawn") {
      const spawn = kind === "car-spawn" ? "car" : "player";
      o = { ...base, type: "spawn", spawn, name: spawnId(spawn) };
    } else {
      const [sx, sy, sz] = SHAPES[kind as ShapeKind].size;
      o = {
        ...base,
        type: "shape",
        shape: kind as ShapeKind,
        color,
        name: freeName(town.get(), kind),
        sx,
        sy,
        sz,
      };
    }
    let id = "";
    town.edit((d) => void (id = addObject(d, o)));
    this.engine.select({ kind: "object", id });
  }
}
