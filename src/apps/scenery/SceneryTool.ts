import * as THREE from "three";
import type { Tool, ToolPointer } from "@/core/apps/types";
import { addObject } from "@/core/doc/objectOps";
import { IDENTITY, type V2 } from "@/core/doc/types";
import type { Engine } from "@/core/engine/Engine";
import { yawOf, type Snap } from "@/core/engine/Snapper";
import { SCENERY } from "@/core/geometry/objects";
import { lerp2 } from "@/core/geometry/poly";
import { town, ui } from "@/core/store";
import { scenerySettings } from "./settings";

type Spot = { x: number; z: number; ry: number; y: number };

export class SceneryTool implements Tool {
  private from: (Snap & { y: number }) | null = null;
  private readonly ghost = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.6,
  });
  constructor(private readonly engine: Engine) {}

  private aim(p: ToolPointer): Snap & { y: number } {
    const def = SCENERY[scenerySettings.get().kind];
    const s = this.engine.snap(p.point, p.reach, {
      curbs: def.curb,
      grid: def.curb || def.group !== "Nature" ? ui.get().grid / 4 : 0,
    });
    return { ...s, y: p.point.y };
  }

  private yaw(s: Snap) {
    const { kind, turn } = scenerySettings.get();
    // Cars park along the street, everything else faces it.
    const base =
      s.yaw === undefined ? 0 : SCENERY[kind].group === "Vehicles" ? s.yaw + Math.PI / 2 : s.yaw;
    return base + (turn * Math.PI) / 180;
  }

  private spots(to: Snap & { y: number }): Spot[] {
    const { kind, row } = scenerySettings.get();
    const f = this.from;
    if (!row || !f) return [{ x: to.x, z: to.z, y: to.y, ry: this.yaw(to) }];
    const a: V2 = [f.x, f.z];
    const b: V2 = [to.x, to.z];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const def = SCENERY[kind];
    // Fences and hedges join up, so their pieces run along the line.
    const linear = def.gap <= 2.4;
    const n = Math.max(1, Math.round(length / def.gap));
    const along = yawOf([b[0] - a[0], b[1] - a[1]]);
    const turn = (scenerySettings.get().turn * Math.PI) / 180;
    return Array.from({ length: linear ? n : n + 1 }, (_, i) => {
      const [x, z] = lerp2(a, b, linear ? (i + 0.5) / n : i / n);
      return {
        x,
        z,
        y: to.y,
        ry: f.yaw !== undefined ? this.yaw(f) : linear ? along + turn : along - Math.PI / 2 + turn,
      };
    }).slice(0, 200);
  }

  /** Height above the ground below, for things put on roofs and bridges. */
  private above(s: Spot) {
    const d = s.y - this.engine.view.groundAt(s.x, s.z);
    return Math.abs(d) > 0.6 && !scenerySettings.get().row ? d : 0;
  }

  private show(s: Snap & { y: number }) {
    const o = this.engine.overlay;
    o.marker(s);
    o.clearPreview();
    const geometry = this.engine.view.kit(scenerySettings.get().kind);
    for (const k of this.spots(s)) {
      // A clone, because the overlay throws its geometry away.
      const m = new THREE.Mesh(geometry.clone(), this.ghost);
      m.position.set(k.x, this.engine.view.groundAt(k.x, k.z) + this.above(k), k.z);
      m.rotation.y = k.ry;
      o.add(m);
    }
  }

  hover = (p: ToolPointer) => this.show(this.aim(p));
  down(p: ToolPointer) {
    this.from = this.aim(p);
    this.show(this.from);
  }
  move = (p: ToolPointer) => this.show(this.aim(p));
  up(p: ToolPointer) {
    const to = this.aim(p);
    const spots = this.spots(to);
    const { kind } = scenerySettings.get();
    const wild = SCENERY[kind].group === "Nature" && SCENERY[kind].gap > 2.4;
    town.edit((d) => {
      for (const s of spots) {
        const size = wild ? 0.8 + Math.random() * 0.45 : 1;
        addObject(d, {
          ...IDENTITY,
          type: "scenery",
          kind,
          name: "",
          props: {},
          x: s.x,
          z: s.z,
          y: this.above(s),
          ry: wild ? Math.random() * 6.28 : s.ry,
          sx: size,
          sy: size,
          sz: size,
        });
      }
    });
    this.cancel();
  }
  cancel() {
    this.from = null;
    this.engine.overlay.clearPreview();
  }
  key(e: KeyboardEvent) {
    if (e.code !== "KeyR") return false;
    scenerySettings.patch({ turn: (scenerySettings.get().turn + 45) % 360 });
    return true;
  }
}
