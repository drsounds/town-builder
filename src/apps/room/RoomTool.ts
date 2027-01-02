import type { Tool, ToolPointer } from "@/core/apps/types";
import { addPart, editInside, fitRoom } from "@/core/doc/insideOps";
import type { V2 } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import { area, dist } from "@/core/geometry/poly";
import { toast, town, ui } from "@/core/store";
import { roomSettings } from "./settings";

/** Rooms from corner to corner, and single walls. */
export class RoomTool implements Tool {
  private from: V2 | null = null;
  constructor(private readonly engine: Engine) {}

  private aim(p: ToolPointer): V2 | null {
    const space = this.engine.inside;
    if (!space) return null;
    const q = space.snap(space.local(p.point), p.reach * 0.6);
    const f = this.from;
    if (f && roomSettings.get().shape === "wall") {
      // Nearly straight walls become straight.
      const [dx, dz] = [Math.abs(q[0] - f[0]), Math.abs(q[1] - f[1])];
      if (dx < dz * 0.12) q[0] = f[0];
      else if (dz < dx * 0.12) q[1] = f[1];
    }
    const [x, y, z] = space.world(q);
    this.engine.overlay.marker({ x, y, z, kind: "corner" });
    return q;
  }

  private ring(to: V2): V2[] {
    const [a, b] = [this.from!, to];
    return [a, [b[0], a[1]], b, [a[0], b[1]]];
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
    const { overlay } = this.engine;
    overlay.clearPreview();
    const wall = roomSettings.get().shape === "wall";
    const pts = wall ? [this.from, to] : [...this.ring(to), this.from];
    for (const h of [0.05, space.height]) overlay.line(pts.map((q) => space.world(q, h)));
    for (const q of pts) overlay.line([space.world(q, 0.05), space.world(q, space.height)]);
    const [w, d] = [Math.abs(to[0] - this.from[0]), Math.abs(to[1] - this.from[1])];
    ui.patch({
      hint: wall
        ? `${dist(this.from, to).toFixed(2)} m`
        : `${w.toFixed(2)} × ${d.toFixed(2)} m · ${(w * d).toFixed(1)} m²`,
    });
  }
  up(p: ToolPointer) {
    const space = this.engine.inside;
    const to = this.aim(p);
    const { from } = this;
    const ring = from && to ? this.ring(to) : null;
    this.cancel();
    if (!space || !from || !to || !ring) return;
    const { shape, ...finish } = roomSettings.get();
    const { level, b } = space;
    if (shape === "wall") {
      if (dist(from, to) < 0.3) return;
      town.edit((d) =>
        editInside(d, b.id, (i) => void addPart(i, "walls", { level, points: [from, [...to]] })),
      );
      return;
    }
    if (Math.abs(area(ring)) < 0.8) return;
    const points = fitRoom(space.storey, ring);
    if (!points || Math.abs(area(points)) < 0.8) return toast("Draw the room inside the building.");
    town.edit((d) =>
      editInside(d, b.id, (i) => void addPart(i, "rooms", { level, points, ...finish })),
    );
  }
  cancel() {
    this.from = null;
    this.engine.overlay.clearPreview();
    ui.patch({ hint: "" });
  }
  reset = () => this.cancel();
  deactivate() {
    this.cancel();
  }
}
