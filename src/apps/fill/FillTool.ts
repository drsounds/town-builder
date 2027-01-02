import type { Tool, ToolPointer } from "@/core/apps/types";
import { autoBuild } from "@/core/doc/objectOps";
import { newId } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import type { Region } from "@/core/geometry/ground";
import type { P3 } from "@/core/geometry/MeshBuilder";
import { inMulti, inRing } from "@/core/geometry/poly";
import { toast, town } from "@/core/store";
import { fillSettings } from "./settings";

export class FillTool implements Tool {
  private shown: Region | null = null;
  private start: [number, number] = [0, 0];
  constructor(private readonly engine: Engine) {}

  private regionAt(p: ToolPointer): Region | null {
    const { regions } = this.engine.view.town;
    return regions.find((r) => r.loop && inMulti([p.point.x, p.point.z], r.poly)) ?? null;
  }

  hover(p: ToolPointer) {
    const r = this.regionAt(p);
    if (r === this.shown) return;
    this.shown = r;
    const o = this.engine.overlay;
    o.clearPreview();
    if (!r) return;
    const y = (h: number) => h + r.lift + 0.2;
    o.polygon(
      r.tris.flatMap((t): P3[] => [
        [t.a[0], y(t.ya), t.a[1]],
        [t.b[0], y(t.yb), t.b[1]],
        [t.c[0], y(t.yc), t.c[1]],
      ]),
      "#ffffff",
      0.3,
    );
  }

  down(p: ToolPointer) {
    this.start = p.screen;
    this.hover(p);
  }

  up(p: ToolPointer) {
    if (p.touch) this.engine.overlay.clearPreview();
    this.shown = null;
    if (Math.hypot(p.screen[0] - this.start[0], p.screen[1] - this.start[1]) > 12) return;
    const r = this.regionAt(p);
    if (!r?.loop) return toast("Tap the inside of a block closed in by streets.");
    const { what, surface, lift, mix, yard } = fillSettings.get();
    const { centres } = r.loop;
    if (what === "buildings") {
      let count = 0;
      town.edit((d) => void (count = autoBuild(d, r, mix, Math.random, yard)));
      return toast(count ? `${count} buildings added` : "No room for more buildings here.");
    }
    town.edit((d) => {
      const old = d.fills.find(
        (f) =>
          inMulti([f.x, f.z], r.poly) ||
          (inRing([f.x, f.z], centres) && !this.inSmaller(f.x, f.z, r)),
      );
      if (old) Object.assign(old, { surface, lift });
      else d.fills.push({ id: newId("f"), x: p.point.x, z: p.point.z, surface, lift });
    });
  }

  private inSmaller(x: number, z: number, r: Region) {
    return this.engine.view.town.regions.some((o) => o !== r && o.loop && inMulti([x, z], o.poly));
  }

  cancel() {
    this.engine.overlay.clearPreview();
    this.shown = null;
  }
  refresh() {
    this.shown = null;
  }
}
