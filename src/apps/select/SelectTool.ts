import * as THREE from "three";
import type { Tool, ToolPointer } from "@/core/apps/types";
import type { Engine } from "@/core/engine/Engine";
import { removeSelection } from "@/core/engine/remove";
import { highlight, pickAt } from "@/core/engine/selection";
import { placeObject } from "@/core/engine/TownView";
import { townSidewalks } from "@/core/geometry/sidewalks";
import { town, ui, type Selection } from "@/core/store";
import { alignBuilding, nextTo } from "@/core/doc/alignOps";
import { addObject } from "@/core/doc/objectOps";
import { groundHeight } from "@/apps/street/roadPoint";
import { gizmoMode } from "./settings";

const same = (a: Selection, b: Selection) => a?.kind === b?.kind && a?.id === b?.id;

export class SelectTool implements Tool {
  private moving: {
    s: NonNullable<Selection>;
    off: THREE.Vector3;
    screen: [number, number];
    started: boolean;
  } | null = null;
  private readonly proxy = new THREE.Object3D();
  private live = false;

  constructor(private readonly engine: Engine) {
    const g = engine.gizmo;
    g.addEventListener("dragging-changed", (e) => {
      this.live = !!e.value;
      if (e.value) town.beginStroke();
      else town.endStroke();
    });
    g.addEventListener("objectChange", () => this.fromGizmo());
    gizmoMode.subscribe(() => this.live || this.refresh());
  }

  activate() {
    this.engine.scene.add(this.proxy);
    this.refresh();
  }
  deactivate() {
    this.engine.gizmo.detach();
    this.engine.scene.remove(this.proxy);
    this.moving = null;
    ui.patch({ selection: null });
  }

  refresh() {
    const s = ui.get().selection;
    if (ui.get().mode !== "build") return;
    highlight(this.engine, s);
    const o = s?.kind === "object" ? town.get().objects.find((k) => k.id === s.id) : undefined;
    const mode = gizmoMode.get();
    if (!o || mode === "drag" || ui.get().tool !== "select") {
      this.engine.gizmo.detach();
      return;
    }
    if (this.live) return;
    placeObject(this.proxy, o, this.engine.view.groundAt(o.x, o.z));
    this.engine.gizmo.setMode(mode);
    this.engine.gizmo.setTranslationSnap(ui.get().snap ? ui.get().grid / 4 || null : null);
    this.engine.gizmo.setRotationSnap(ui.get().snap ? Math.PI / 12 : null);
    this.engine.gizmo.attach(this.proxy);
  }

  private fromGizmo() {
    const s = ui.get().selection;
    if (s?.kind !== "object") return;
    const { position: p, scale: k } = this.proxy;
    const r = this.proxy.rotation;
    const y = p.y - this.engine.view.groundAt(p.x, p.z);
    town.edit((d) => {
      const o = d.objects.find((q) => q.id === s.id);
      const size = (v: number) => Math.max(0.01, Math.abs(v));
      if (o)
        Object.assign(o, {
          x: p.x,
          y,
          z: p.z,
          rx: r.x,
          ry: r.y,
          rz: r.z,
          sx: size(k.x),
          sy: size(k.y),
          sz: size(k.z),
        });
    });
  }

  down(p: ToolPointer): void | "pan" {
    const s = pickAt(this.engine, p);
    const now = ui.get().selection;
    if (!s) {
      if (now) ui.patch({ selection: null });
      return "pan";
    }
    // Objects and corners move on the first drag; big things only once selected.
    const big = s.kind === "edge" || s.kind === "water" || s.kind === "walk" || s.kind === "jetty";
    if (!same(s, now)) ui.patch({ selection: s });
    if (big) return same(s, now) && s.kind !== "edge" ? this.begin(s, p) : "pan";
    this.begin(s, p);
  }

  private begin(s: NonNullable<Selection>, p: ToolPointer) {
    const d = town.get();
    const o =
      s.kind === "object"
        ? d.objects.find((k) => k.id === s.id)
        : s.kind === "node"
          ? d.nodes[s.id]
          : null;
    const off = o ? new THREE.Vector3(o.x - p.point.x, 0, o.z - p.point.z) : p.point.clone();
    this.moving = { s, off, screen: p.screen, started: false };
  }

  move(p: ToolPointer) {
    const m = this.moving;
    if (!m) return;
    if (!m.started) {
      if (Math.hypot(p.screen[0] - m.screen[0], p.screen[1] - m.screen[1]) < (p.touch ? 12 : 5))
        return;
      m.started = true;
      town.beginStroke();
    }
    const { s, off } = m;
    const grid = ui.get().grid;
    if (s.kind === "walk" || s.kind === "water" || s.kind === "jetty") {
      const [dx, dz] = [p.point.x - off.x, p.point.z - off.z];
      off.copy(p.point);
      town.edit((d) => {
        const all = { walk: d.walks, water: d.waters, jetty: d.jetties }[s.kind];
        const w = all.find((k) => k.id === s.id);
        for (const q of w?.points ?? []) {
          q[0] += dx;
          q[1] += dz;
        }
      });
      return;
    }
    const at = p.point.clone().add(off);
    if (s.kind === "node") {
      const n = town.get().nodes[s.id];
      if (!n) return;
      const snap = this.engine.snap(at, p.reach, { grid });
      const g = groundHeight(this.engine, snap.x, snap.z);
      const level = n.y - n.g;
      void g;
      town.edit((d) => Object.assign(d.nodes[s.id], { x: snap.x, z: snap.z, y: n.g + level }));
      return;
    }
    const o = town.get().objects.find((k) => k.id === s.id);
    if (!o) return;
    const building = o.type === "building";
    const snap = this.engine.snap(at, p.reach, {
      nodes: !building,
      borders: !building,
      curbs: !building,
      grid: building ? grid / 2 : grid / 4,
    });
    const aligned =
      o.type === "building" && ui.get().snap
        ? alignBuilding({ ...o, x: at.x, z: at.z }, townSidewalks(town.get()), {
            reach: 3,
            others: town.get().objects,
          })
        : null;
    const to = aligned ?? { x: snap.x, z: snap.z };
    this.engine.overlay.marker({ ...snap, ...to, y: p.point.y });
    town.edit((d) => {
      const k = d.objects.find((q) => q.id === s.id);
      if (k) Object.assign(k, to);
    });
  }

  up() {
    if (this.moving?.started) town.endStroke();
    this.moving = null;
    this.engine.overlay.marker(null);
  }
  cancel() {
    if (this.moving?.started) town.cancelStroke();
    this.moving = null;
  }

  key(e: KeyboardEvent) {
    const s = ui.get().selection;
    if (!s) return false;
    if (e.code === "Delete" || e.code === "Backspace") removeSelection(s);
    else if (e.code === "Escape") ui.patch({ selection: null });
    else if (e.code === "KeyD" && (e.ctrlKey || e.metaKey)) duplicate(s);
    else if (e.code === "KeyR" && s.kind === "object")
      town.edit((d) => {
        const o = d.objects.find((k) => k.id === s.id);
        if (o) o.ry += Math.PI / 12;
      });
    else return false;
    return true;
  }
}

export const duplicate = (s: Selection) => {
  const o = s?.kind === "object" && town.get().objects.find((k) => k.id === s.id);
  if (!o) return;
  let id = "";
  const beside = o.type === "building" && nextTo(o, townSidewalks(town.get()), town.get().objects);
  const to = beside || { x: o.x + 4, z: o.z + 4 };
  town.edit((d) => {
    const { id: _, ...rest } = structuredClone(o);
    void _;
    const base = o.name.replace(/(-copy\d*)?(-spawn|-water)?$/, "");
    const tail = /-(spawn|water)$/.exec(o.name)?.[0] ?? "";
    const taken = new Set(d.objects.map((k) => k.name));
    let name = o.name && `${base}-copy${tail}`;
    for (let i = 2; name && taken.has(name); i++) name = `${base}-copy${i}${tail}`;
    id = addObject(d, { ...rest, name, ...to });
  });
  ui.patch({ selection: { kind: "object", id } });
};
