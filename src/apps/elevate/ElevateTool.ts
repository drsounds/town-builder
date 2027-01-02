import type { Tool, ToolPointer } from "@/core/apps/types";
import { sculpt } from "@/core/doc/terrainOps";
import type { Engine } from "@/core/engine/Engine";
import type { P3 } from "@/core/geometry/MeshBuilder";
import { inMulti } from "@/core/geometry/poly";
import { toast, town, ui } from "@/core/store";
import { elevateSettings } from "./settings";

const STEP = 0.12;
const RING = Array.from({ length: 12 }, (_, i) => [
  Math.cos((i / 6) * Math.PI),
  Math.sin((i / 6) * Math.PI),
]);

export class ElevateTool implements Tool {
  private at: ToolPointer | null = null;
  private level = 0;
  private wait = 0;
  constructor(private readonly engine: Engine) {}

  private height = (x: number, z: number) => {
    const { ground, surface } = this.engine.view.town;
    return ground.at(x, z) ?? surface.at(x, z) ?? 0;
  };

  private ring(p: ToolPointer) {
    const { radius } = elevateSettings.get();
    const o = this.engine.overlay;
    o.clearPreview();
    const circle = (r: number): P3[] =>
      Array.from({ length: 41 }, (_, i) => {
        const a = (i / 20) * Math.PI;
        const [x, z] = [p.point.x + Math.cos(a) * r, p.point.z + Math.sin(a) * r];
        return [x, this.height(x, z) + 0.4, z];
      });
    o.line(circle(radius), "#ffffff");
    o.line(circle(radius * Math.max(0.05, elevateSettings.get().hardness)), "#ffd23f");
    ui.patch({ hint: `Ground ${this.height(p.point.x, p.point.z).toFixed(1)} m` });
  }

  hover = (p: ToolPointer) => this.ring(p);
  down(p: ToolPointer) {
    const { land } = town.get();
    const { radius } = elevateSettings.get();
    const at = (x: number, z: number) => inMulti([p.point.x + x, p.point.z + z], land ?? []);
    if (land && ![0, 0.5, 1].some((k) => RING.some(([x, z]) => at(x * radius * k, z * radius * k))))
      return toast("Only water here. Draw land first.");
    this.at = p;
    this.level = this.height(p.point.x, p.point.z);
    this.wait = 0;
    town.beginStroke();
    this.ring(p);
  }
  move(p: ToolPointer) {
    if (this.at) this.at = p;
    this.ring(p);
  }
  tick(dt: number) {
    if (!this.at) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = STEP;
    const { shape, radius, speed, hardness } = elevateSettings.get();
    const { x, z } = this.at.point;
    town.edit((d) =>
      sculpt(d, { x, z, radius, hardness }, shape, speed * STEP, this.height, this.level),
    );
    this.ring(this.at);
  }
  up() {
    this.at = null;
    town.endStroke();
    this.engine.overlay.clearPreview();
  }
  cancel() {
    if (!this.at) return;
    this.at = null;
    town.cancelStroke();
  }
  deactivate() {
    if (this.at) this.up();
  }
}
