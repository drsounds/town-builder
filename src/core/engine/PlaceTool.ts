import * as THREE from "three";
import type { Tool, ToolPointer } from "../apps/types";
import { addPart, editInside } from "../doc/insideOps";
import type { Interior, PartList, PartOf, V2 } from "../doc/types";
import { partMesh, partRing } from "../geometry/interior";
import { toast, town, ui } from "../store";
import type { Engine } from "./Engine";
import type { InsideSpace } from "./Inside";
import { toGeometry } from "./materials";

type Plan = { [K in PartList]: { list: K; part: Omit<PartOf[K], "id"> } }[PartList];

/** Several parts at once: their outline, and what adds them. */
type Group = { ring: V2[]; add: (i: Interior) => void };

/** Tap to put something inside a building, with a preview of where it lands. */
export abstract class PlaceTool implements Tool {
  constructor(protected readonly engine: Engine) {}

  /**
   * What a tap here would place, or why it can't. `at` is on the floor, or on
   * the wall that was hit.
   */
  protected abstract plan(space: InsideSpace, at: V2, height: number | null): Plan | Group | string;

  /** The pointer on the floor, or on the face of a wall. */
  static aim(engine: Engine, space: InsideSpace, p: ToolPointer): [V2, number | null] {
    const hit = engine.view.pickInside(p.ray);
    if (hit?.upright) return [[hit.point.x, hit.point.z], hit.point.y - space.floor];
    return [space.local(p.point), null];
  }

  private show(p: ToolPointer): { space: InsideSpace; plan: Plan | Group | string } | null {
    const { inside: space, overlay, view } = this.engine;
    overlay.clearPreview();
    if (!space) return null;
    const plan = this.plan(space, ...PlaceTool.aim(this.engine, space, p));
    if (typeof plan === "string") return { space, plan };
    if ("add" in plan) {
      const ring = [...plan.ring, plan.ring[0]];
      for (const h of [0.03, space.height]) overlay.line(ring.map((q) => space.world(q, h)));
      return { space, plan };
    }
    const part = { ...plan.part, id: "ghost" } as PartOf[PartList];
    const group = new THREE.Group();
    for (const [key, k] of partMesh(space.b, plan.list, part, true, space.level).parts)
      group.add(new THREE.Mesh(toGeometry(k), view.materials.get(key)));
    space.matrix.decompose(group.position, group.quaternion, group.scale);
    overlay.add(group);
    const ring = partRing(space.b, plan.list, part);
    overlay.line([...ring, ring[0]].map((q) => space.world(q, 0.03)));
    return { space, plan };
  }

  hover = (p: ToolPointer) => void this.show(p);
  down = (p: ToolPointer) => void this.show(p);
  move = (p: ToolPointer) => void this.show(p);
  up(p: ToolPointer) {
    const shown = this.show(p);
    this.cancel();
    if (!shown) return;
    const { space, plan } = shown;
    if (typeof plan === "string") return toast(plan);
    town.edit((d) =>
      editInside(d, space.b.id, (i) =>
        "add" in plan ? plan.add(i) : void addPart(i, plan.list, plan.part),
      ),
    );
  }
  cancel() {
    this.engine.overlay.clearPreview();
    ui.patch({ hint: "" });
  }
  reset = () => this.cancel();
  deactivate() {
    this.cancel();
  }
}
