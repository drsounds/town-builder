import { planItem } from "@/apps/furniture/FurnitureTool";
import type { Tool, ToolPointer } from "@/core/apps/types";
import { addPart, editInside, fitRoom } from "@/core/doc/insideOps";
import type { V2 } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { floorsOf } from "@/core/geometry/buildings";
import { fitPool, poolLevels } from "@/core/geometry/interior";
import { poolOutline } from "@/core/geometry/pool";
import { area } from "@/core/geometry/poly";
import { toast, town, ui } from "@/core/store";
import { poolSettings } from "./settings";

/** Diving boards and towers: a tap at the edge of a pool. */
class BoardTool extends PlaceTool {
  protected plan = (space: InsideSpace, at: V2) => planItem(space, poolSettings.get().board, at);
}

/** Pools and high halls, from corner to corner. */
class BasinTool implements Tool {
  private from: V2 | null = null;
  constructor(private readonly engine: Engine) {}

  private aim(p: ToolPointer): V2 | null {
    const space = this.engine.inside;
    if (!space) return null;
    const q = space.snap(space.local(p.point), p.reach * 0.6);
    const [x, y, z] = space.world(q);
    this.engine.overlay.marker({ x, y, z, kind: "corner" });
    return q;
  }
  private outline(to: V2): V2[] {
    const { draw, shape } = poolSettings.get();
    return poolOutline(draw === "hall" ? "rect" : shape, this.from!, to);
  }

  hover = (p: ToolPointer) => void this.aim(p);
  down(p: ToolPointer) {
    this.from = null;
    const q = this.aim(p);
    this.from = q && [...q];
  }
  move(p: ToolPointer) {
    const space = this.engine.inside;
    const to = this.aim(p);
    if (!space || !to || !this.from) return;
    const { draw, depth, color } = poolSettings.get();
    const { overlay } = this.engine;
    overlay.clearPreview();
    const ring = this.outline(to);
    const pool = { id: "", level: space.level, points: ring, depth, color };
    const { top, bed } = poolLevels(space.b, pool);
    const deep = top - bed;
    for (const h of draw === "pool" ? [0.05, -deep] : [0.05, space.height])
      overlay.line([...ring, ring[0]].map((q) => space.world(q, h)));
    const [w, d] = [0, 1].map((i) => Math.abs(to[i] - this.from![i]));
    ui.patch({
      hint: `${w.toFixed(1)} × ${d.toFixed(1)} m${draw === "pool" ? ` · ${deep.toFixed(1)} m deep` : ""}`,
    });
  }
  up(p: ToolPointer) {
    const space = this.engine.inside;
    const to = this.aim(p);
    const ring = this.from && to ? this.outline(to) : null;
    this.cancel();
    if (!space || !ring || Math.abs(area(ring)) < 1) return;
    const { draw, depth, color, floors } = poolSettings.get();
    const { level, b } = space;
    if (draw === "hall") {
      if (!floorsOf(b)[level + 1]) return toast("There is no floor above to open up.");
      const points = fitRoom(space.storey, ring);
      if (!points || Math.abs(area(points)) < 1) return toast("Draw the hall inside the building.");
      let up = 1;
      while (up < floors && floorsOf(b)[level + up + 1]) up++;
      town.edit((d) =>
        editInside(d, b.id, (i) => void addPart(i, "halls", { level, points, floors: up })),
      );
      return toast(`Open ${up === 1 ? "one floor" : `${up} floors`} up. Go up a floor to see it.`);
    }
    const points = fitPool(b, level, ring);
    if (typeof points === "string") return toast(points);
    town.edit((d) =>
      editInside(d, b.id, (i) => void addPart(i, "pools", { level, points, depth, color })),
    );
  }
  cancel() {
    this.from = null;
    this.engine.overlay.clearPreview();
    ui.patch({ hint: "" });
  }
  deactivate() {
    this.cancel();
  }
}

/** Swimming pools, what people dive from, and halls that are several floors high. */
export class PoolTool implements Tool {
  private readonly basin: BasinTool;
  private readonly board: BoardTool;
  constructor(engine: Engine) {
    this.basin = new BasinTool(engine);
    this.board = new BoardTool(engine);
  }
  private get tool() {
    return poolSettings.get().draw === "board" ? this.board : this.basin;
  }
  hover = (p: ToolPointer) => this.tool.hover(p);
  down = (p: ToolPointer) => this.tool.down(p);
  move = (p: ToolPointer) => this.tool.move(p);
  up = (p: ToolPointer) => this.tool.up(p);
  cancel = () => this.tool.cancel();
  reset = () => this.tool.cancel();
  deactivate() {
    this.basin.cancel();
    this.board.cancel();
  }
}
