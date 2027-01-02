import type { Tool, ToolPointer } from "@/core/apps/types";
import { editInside, findPart, movePart } from "@/core/doc/insideOps";
import type {
  Building,
  Item,
  Lift,
  Opening,
  PartList,
  PartOf,
  Poster,
  Room,
  Stairs,
  V2,
} from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import type { InsideSpace } from "@/core/engine/Inside";
import { PlaceTool } from "@/core/engine/PlaceTool";
import { removeSelection } from "@/core/engine/remove";
import { LIFT_SIZE, liftTurn, partRing, stairSize } from "@/core/geometry/interior";
import { dist } from "@/core/geometry/poly";
import { town, ui } from "@/core/store";
import { duplicatePart, turnPart } from "./actions";

const building = (id: string | undefined) =>
  town.get().objects.find((o): o is Building => o.id === id && o.type === "building");

/** Picks and moves what is inside a building. */
export class InsideSelectTool implements Tool {
  private moving: { id: string; off: V2; screen: [number, number]; started: boolean } | null = null;
  constructor(private readonly engine: Engine) {}

  deactivate() {
    this.moving = null;
    if (ui.get().selection?.kind === "inside") ui.patch({ selection: null });
  }

  refresh() {
    const { overlay, inside } = this.engine;
    const s = ui.get().selection;
    overlay.clearOutline();
    if (!inside || s?.kind !== "inside") return;
    const found = findPart(inside.b, s.id);
    if (!found) return;
    const ring = partRing(inside.b, found.list, found.part);
    const h = found.list === "posters" ? (found.part as Poster).y : 0.06;
    overlay.line(
      [...ring, ring[0]].map((p) => inside.world(p, h)),
      "#ffd23f",
      true,
    );
  }

  down(p: ToolPointer): void | "pan" {
    const { inside } = this.engine;
    const id = inside?.pick(p.ray);
    if (!inside || !id) {
      if (ui.get().selection) ui.patch({ selection: null });
      return "pan";
    }
    ui.patch({ selection: { kind: "inside", id } });
    const { part } = findPart(inside.b, id)!;
    const at = inside.local(p.point);
    const from: V2 = "points" in part ? part.points[0] : [part.x, part.z];
    this.moving = { id, off: [from[0] - at[0], from[1] - at[1]], screen: p.screen, started: false };
  }

  move(p: ToolPointer) {
    const m = this.moving;
    const { inside } = this.engine;
    if (!m || !inside) return;
    if (!m.started) {
      if (dist(p.screen, m.screen) < (p.touch ? 12 : 5)) return;
      m.started = true;
      town.beginStroke();
    }
    const found = findPart(inside.b, m.id);
    if (!found) return;
    const spot = this.spot(inside, found.list, found.part, p, m.off);
    if (!spot) return;
    town.edit((d) =>
      editInside(d, inside.b.id, (i) => {
        const part = i[found.list].find((k) => k.id === m.id);
        if (!part) return;
        if ("points" in part && Array.isArray(spot)) movePart(found.list, part, ...spot);
        else Object.assign(part, spot);
      }),
    );
  }

  /** Where a part goes: a new place, or how far its corners move. */
  private spot(
    space: InsideSpace,
    list: PartList,
    part: PartOf[PartList],
    p: ToolPointer,
    off: V2,
  ) {
    const at = space.local(p.point);
    const to: V2 = [at[0] + off[0], at[1] + off[1]];
    switch (list) {
      case "rooms":
      case "pools":
      case "halls":
      case "walls": {
        const [a] = (part as Room).points;
        const q = ui.get().snap ? to.map((v, i) => a[i] + Math.round((v - a[i]) * 4) / 4) : to;
        return [q[0] - a[0], q[1] - a[1]] as V2;
      }
      case "openings": {
        const o = part as Opening;
        return space.opening(PlaceTool.aim(this.engine, space, p)[0], o.width, o.ry);
      }
      case "posters": {
        const o = part as Poster;
        const outside = isOutside(space, o);
        const [q, height] = PlaceTool.aim(this.engine, space, p);
        return space.poster(q, outside ? o.y : (height ?? o.y), o.w, o.h, outside);
      }
      case "items": {
        const o = part as Item;
        return space.item(o.kind, to, 0, o.ry);
      }
      case "stairs": {
        const o = part as Stairs;
        return space.block(to, stairSize(o.kind, space.storey.h), o.ry);
      }
      case "lifts": {
        const o = {
          ...(part as Lift),
          ...space.block(to, [LIFT_SIZE, LIFT_SIZE], (part as Lift).ry),
        };
        return { x: o.x, z: o.z, ry: liftTurn(space.b, o) };
      }
    }
  }

  up() {
    if (this.moving?.started) town.endStroke();
    this.moving = null;
  }
  cancel() {
    if (this.moving?.started) town.cancelStroke();
    this.moving = null;
  }

  key(e: KeyboardEvent) {
    const s = ui.get().selection;
    if (s?.kind !== "inside" || !building(ui.get().inside?.id)) return false;
    if (e.code === "Delete" || e.code === "Backspace") removeSelection(s);
    else if (e.code === "Escape") ui.patch({ selection: null });
    else if (e.code === "KeyD" && (e.ctrlKey || e.metaKey)) duplicatePart(s.id);
    else if (e.code === "KeyR") turnPart(s.id);
    else return false;
    return true;
  }
}

const isOutside = (space: InsideSpace, p: Poster) => {
  const spot = space.poster([p.x, p.z], p.y, p.w, p.h, true);
  return !!spot && Math.hypot(spot.x - p.x, spot.z - p.z) < 0.4 && Math.cos(spot.ry - p.ry) > 0.5;
};
