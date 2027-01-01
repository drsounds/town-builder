import type { ToolPointer } from "@/core/apps/types";
import type { Engine } from "@/core/engine/Engine";
import type { StrokePoint } from "@/core/engine/StrokeTool";
import { ui } from "@/core/store";

/** Street height that puts its sidewalk level with the ground, in quarter meters. */
export const roadHeight = (ground: number) => Math.round((ground - 0.1) / 0.25) * 0.25 + 0;

export const groundHeight = (engine: Engine, x: number, z: number) => {
  const { ground, surface } = engine.view.town;
  return roadHeight(ground.at(x, z) ?? surface.at(x, z) ?? 0);
};

/** Where a street drawn at `level` above the ground goes under the pointer. */
export const roadPoint = (engine: Engine, p: ToolPointer, level = ui.get().level): StrokePoint => {
  const { nodes } = engine.view.town.network.junctions.size ? { nodes: true } : { nodes: false };
  const grid = ui.get().grid;
  const finish = (s: ReturnType<Engine["snap"]>): StrokePoint => {
    const g = groundHeight(engine, s.x, s.z);
    return s.y === undefined ? { ...s, y: g + level, g } : { ...s, y: s.y, g: s.y };
  };
  if (!level) return finish(engine.snap(p.point, p.reach, { nodes, centres: true, grid }));
  // Off the ground: streets on that level first, then corners on the ground to ramp up from.
  const plane = engine.onPlane(groundHeight(engine, p.point.x, p.point.z) + level) ?? p.point;
  const there = engine.snap(plane, p.reach, { nodes, centres: true, grid });
  if (there.y !== undefined) return finish(there);
  const below = engine.snap(p.point, p.reach, { nodes, grid });
  return finish(below.kind === "node" ? below : there);
};
