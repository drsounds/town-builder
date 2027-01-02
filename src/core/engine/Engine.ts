import * as THREE from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import type { AppRegistry } from "../apps/registry";
import type { Tool, ToolPointer } from "../apps/types";
import { isTouch } from "../play/Input";
import { playHud, PlaySession, type KeptPlay, type LiftAction } from "../play/PlayMode";
import {
  isDrawing,
  leaveInside,
  toast,
  town,
  ui,
  type PlayMode,
  type Selection,
  type Ui,
} from "../store";
import type { TownDoc, V2 } from "../doc/types";
import { clock } from "../sky/clock";
import { weatherAt } from "../sky/weather";
import { CameraRig } from "./CameraRig";
import { Overlay } from "./Overlay";
import { pickAt } from "./selection";
import { Sky } from "./Sky";
import { snapPoint, type Snap, type SnapTo } from "./Snapper";
import { InsideSpace } from "./Inside";
import { clamp } from "../geometry/poly";
import { floorsOf, levelsOf } from "../geometry/buildings";
import { TownView } from "./TownView";
import { indoors } from "./indoors";
import { playAir, playThunder, type Air } from "../audio/ambience";
import { sounds } from "../audio/sounds";
import { weathering } from "./weathering";

type Finger = { x: number; y: number; id: number };

/** Where the build camera is, to come back to it another day. */
export type KeptCamera = {
  x: number;
  y: number;
  z: number;
  distance: number;
  azimuth: number;
  tilt: number;
  /** How the town was seen before a building was opened. */
  outside: { d: number; tilt: number };
};

/** Owns the canvas: draws the town, routes pointers to the active tool and runs the test modes. */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.3, 3000);
  readonly rig = new CameraRig(this.camera);
  readonly view = new TownView();
  readonly overlay = new Overlay();
  readonly gizmo: TransformControls;
  private readonly sky = new Sky(this.scene);
  private readonly ray = new THREE.Raycaster();
  private readonly tools = new Map<string, Tool>();
  private active: Tool | null = null;
  private play: PlaySession | null = null;
  private readonly fingers = new Map<number, Finger>();
  private gesture: { d: number; a: number; x: number; y: number } | null = null;
  private drag: {
    id: number;
    kind: "tool" | "orbit" | "pan" | "zoom" | "look";
    x: number;
    y: number;
    /** Still a tap on the view, not a drag. */
    tap?: boolean;
  } | null = null;
  private space = false;
  /** The town before the drawing under way. */
  private before: TownDoc | null = null;
  private stop = false;
  private last = 0;
  private readonly unsubscribe: (() => void)[] = [];
  private readonly resize: ResizeObserver;
  private shown: TownDoc | null = null;
  private buildCamera: { p: THREE.Vector3; d: number } | null = null;

  constructor(
    readonly container: HTMLElement,
    private readonly registry: AppRegistry,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className =
      "block h-full w-full cursor-grab touch-none active:cursor-grabbing";
    container.appendChild(this.renderer.domElement);
    this.scene.add(this.view.root, this.overlay.root);
    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.scene.add(this.gizmo.getHelper());
    for (const app of registry.list())
      if (app.createTool) this.tools.set(app.manifest.id, app.createTool(this));

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    const el = this.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(
      t: HTMLElement | Window,
      k: K,
      f: (e: HTMLElementEventMap[K]) => void,
      o?: AddEventListenerOptions,
    ) => {
      t.addEventListener(k, f as EventListener, o);
      this.unsubscribe.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(el, "pointerdown", this.down);
    on(el, "pointermove", this.move);
    on(el, "pointerup", this.up);
    on(el, "pointercancel", this.cancel);
    on(el, "pointerleave", () => {
      this.overlay.marker(null);
      this.mouse = null;
    });
    on(el, "wheel", this.wheel, { passive: false });
    on(el, "contextmenu", (e) => e.preventDefault());
    // The middle button would start the browser's own scrolling.
    on(el, "mousedown", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    on(el, "mousedown", (e) => {
      if (e.button === 2) this.play?.holdJump(true);
    });
    on(window, "mouseup", (e) => {
      if (e.button === 2) this.play?.holdJump(false);
    });
    const lock = () => this.lookChanged();
    const refused = () => this.lookRefused();
    document.addEventListener("pointerlockchange", lock);
    document.addEventListener("pointerlockerror", refused);
    this.unsubscribe.push(() => {
      document.removeEventListener("pointerlockchange", lock);
      document.removeEventListener("pointerlockerror", refused);
    });
    on(window, "keydown", this.key);
    on(window, "keyup", (e) => {
      if (e.code === "Space") this.space = false;
      if (e.key === "Shift") this.unshift();
    });
    const release = () => {
      this.space = false;
      this.unshift();
    };
    document.addEventListener("visibilitychange", this.keepTime);
    this.unsubscribe.push(() => document.removeEventListener("visibilitychange", this.keepTime));
    window.addEventListener("blur", release);
    this.unsubscribe.push(() => window.removeEventListener("blur", release));
    this.unsubscribe.push(town.subscribe(this.sync), ui.subscribe(this.sync));
    this.unsubscribe.push(sounds.listen());
    this.sky.onFlash = () => playThunder(this.play ? 1 : 0.5);
    this.fit();
    this.sync();
    requestAnimationFrame(this.frame);
  }

  // ---------- state ----------

  private state = {
    tool: "",
    drawing: false,
    mode: "build" as PlayMode,
    underground: false,
    retro: false,
    shadows: true,
    inside: null as Ui["inside"],
    lowWalls: false,
  };
  private floorSpace: InsideSpace | null = null;

  /** The floor that is being modelled, if any. */
  get inside(): InsideSpace | null {
    const { inside, mode } = ui.get();
    if (!inside || mode !== "build") return null;
    const b = town.get().objects.find((o) => o.id === inside.id);
    if (b?.type !== "building" || !floorsOf(b)[inside.level]) return null;
    const old = this.floorSpace;
    if (old?.b === b && old.level === inside.level) return old;
    return (this.floorSpace = new InsideSpace(this.view, b, inside.level));
  }

  /** Opens and closes buildings, and moves the camera to the floor that shows. */
  private syncInside(now: Ui): boolean {
    const s = this.state;
    if (now.inside) {
      // The building may be gone or lower after an undo.
      const { id, level } = now.inside;
      const b = town.get().objects.find((o) => o.id === id);
      const levels = b?.type === "building" ? levelsOf(b) : [];
      const fixed = levels.length
        ? { id, level: clamp(level, levels[0], levels[levels.length - 1]) }
        : null;
      if (fixed?.level !== level) {
        // That runs this again with the right state.
        ui.patch({ inside: fixed, selection: null, ...(fixed ? {} : { tool: "select" }) });
        return true;
      }
    }
    if (now.inside === s.inside && now.lowWalls === s.lowWalls) return false;
    const was = s.inside;
    s.inside = now.inside;
    s.lowWalls = now.lowWalls;
    this.view.setInside(now.inside && { ...now.inside, low: now.lowWalls });
    this.rig.nearest = now.inside ? 2.5 : 8;
    const space = this.inside;
    if (space) {
      this.rig.target.y = space.world([0, 0])[1];
      if (was?.id !== now.inside?.id) {
        const box = new THREE.Box3().setFromPoints(
          space.storey.ring.map((p) => new THREE.Vector3(...space.world(p))),
        );
        box.getCenter(this.rig.target);
        const size = box.getSize(new THREE.Vector3());
        if (!was) this.outside = { d: this.rig.distance, tilt: this.rig.tilt };
        const aspect = Math.min(1, this.camera.aspect);
        this.rig.distance = THREE.MathUtils.clamp(
          (Math.hypot(size.x, size.z) * 1.35) / aspect,
          9,
          200,
        );
        this.rig.tilt = 0.75;
      }
    } else if (was && !now.inside) {
      this.rig.target.y = 0;
      this.rig.distance = Math.max(this.rig.distance, Math.min(this.outside.d, 160));
      this.rig.tilt = this.outside.tilt;
    }
    return false;
  }
  private outside = { d: 130, tilt: 0.85 };

  private sync = () => {
    const doc = town.get();
    const now = ui.get();
    if (doc !== this.shown) {
      const old = this.shown;
      this.shown = doc;
      this.view.update(doc);
      if (!old || old.settings !== doc.settings) {
        this.play?.setTraffic(doc.settings.traffic);
      }
    }
    if (this.syncInside(now)) return;
    const s = this.state;
    if (now.retro !== s.retro || now.shadows !== s.shadows) {
      s.retro = now.retro;
      s.shadows = now.shadows;
      this.renderer.shadowMap.enabled = now.shadows;
      this.sky.sun.castShadow = now.shadows;
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) m.needsUpdate = true;
      });
      this.fit();
    }
    this.sky.sun.castShadow = now.shadows;
    indoors.uSunIn.value = now.shadows ? 1 : 0;
    const under = now.underground && now.mode === "build";
    if (under !== s.underground) {
      s.underground = under;
      this.view.materials.setSeeThrough(under);
    }
    if (now.mode !== s.mode) {
      const was = s.mode;
      s.mode = now.mode;
      this.before = null;
      this.switchMode(was, now.mode);
      ui.patch({ armed: "off", shift: false });
    }
    if (now.tool !== s.tool) {
      // Leaving a tool may change the state again, so the switch is noted first.
      const left = this.active;
      s.tool = now.tool;
      this.active = null;
      left?.deactivate?.();
      this.active = this.tools.get(now.tool) ?? null;
      this.overlay.clear();
      this.before = null;
      ui.patch({ hint: "", armed: "off" });
      this.active?.activate?.();
    }
    const drawing = isDrawing(ui.get()) && ui.get().mode === "build";
    if (drawing !== s.drawing) {
      s.drawing = drawing;
      this.renderer.domElement.style.cursor = drawing ? "crosshair" : "";
      if (!drawing && this.drag?.kind !== "tool") this.rest();
    }
    this.active?.refresh?.();
  };

  private unshift() {
    const { shift, armed } = ui.get();
    if (!shift) return;
    // A drawing of several taps that is halfway may still be finished.
    ui.patch({ shift: false, armed: this.active?.busy && armed === "off" ? "once" : armed });
  }

  /** Clears what the tool was showing once drags move the view again. */
  private rest() {
    this.active?.reset?.();
    this.overlay.clear();
    ui.patch({ hint: "" });
    // Select shows what is picked again.
    this.active?.refresh?.();
  }

  /** When a drawing has changed the town and is complete, a tool armed for one rests again. */
  private settle() {
    if (!this.before || this.drag?.kind === "tool" || this.active?.busy) return;
    const changed = this.before !== town.get();
    if (changed) sounds.play(ui.get().tool === "erase" ? "remove" : "build");
    this.before = null;
    if (changed && ui.get().armed === "once") ui.patch({ armed: "off" });
    if (!isDrawing(ui.get())) this.rest();
  }

  private switchMode(was: PlayMode, mode: PlayMode) {
    if (mode === "build") {
      const at = this.play?.focus.clone();
      this.play?.dispose();
      this.play = null;
      this.view.showHelpers = true;
      this.view.update(town.get(), true);
      this.overlay.root.visible = true;
      this.camera.fov = 50;
      if (at) {
        this.rig.target.set(at.x, this.inside?.world([0, 0])[1] ?? 0, at.z);
        this.rig.distance = Math.min(this.buildCamera?.d ?? 120, 120);
        // After a walk in town, look at the open building again.
        if (this.inside && this.buildCamera) this.rig.target.copy(this.buildCamera.p);
      }
      this.rig.jump();
      this.active?.activate?.();
    } else if (this.play) {
      this.play.setMode(mode);
    } else {
      const { inside } = ui.get();
      this.active?.deactivate?.();
      this.gizmo.detach();
      ui.patch({ selection: null });
      this.buildCamera = { p: this.rig.target.clone(), d: this.rig.distance };
      this.view.showHelpers = false;
      this.view.update(town.get(), true);
      this.overlay.root.visible = false;
      this.camera.fov = 62;
      // From inside a building, a walk starts on that floor.
      const start =
        inside && (mode === "walk" || mode === "fps")
          ? this.view.startInside(inside.id, inside.level, this.rig.target)
          : null;
      this.play = new PlaySession(
        this.scene,
        this.camera,
        this.view,
        mode,
        this.rig.target,
        start,
        this.resumed,
      );
    }
    void was;
    this.camera.updateProjectionMatrix();
    // A car that was entered in first person keeps the mouse.
    // Browsers only hide it after a click, so a walk that goes on waits for one.
    if (mode === "fps" && this.resumed) this.freeMouse();
    else if (mode === "fps") this.lockMouse();
    else if (mode !== "drive" || was !== "fps") this.freeMouse();
  }

  /** Where the camera is, and the player if the town is being tried out. */
  get whereabouts(): { camera: KeptCamera; play: KeptPlay | null } {
    const { target, distance, azimuth, tilt } = this.rig;
    const { x, y, z } = target;
    return {
      camera: { x, y, z, distance, azimuth, tilt, outside: this.outside },
      play: this.play?.whereabouts ?? null,
    };
  }
  /** Puts the build camera back. */
  returnTo({ x, y, z, distance, azimuth, tilt, outside }: KeptCamera) {
    this.rig.target.set(x, y, z);
    Object.assign(this.rig, { distance, azimuth, tilt });
    this.outside = { d: outside.d, tilt: outside.tilt };
    this.rig.jump();
  }
  /** Goes on with a walk, drive or flight where it was left. */
  resume(play: KeptPlay) {
    this.resumed = play;
    ui.patch({ mode: play.mode });
    this.resumed = null;
  }
  private resumed: KeptPlay | null = null;

  useCar = () => this.play?.useCar();
  ride = (stop: number) => this.play?.ride(stop);
  liftDo = (what: LiftAction) => this.play?.liftDo(what);

  // ---------- the mouse in first person ----------

  /** The page may not hide the mouse, as in some frames: then it looks around where it is. */
  private unlockable = false;
  /** When the mouse was let go, since the same Escape shouldn't also leave the town. */
  private freed = 0;
  /** Where the visible mouse is on the canvas, from -1 to 1. */
  private mouse: number | null = null;

  private get locked() {
    return document.pointerLockElement === this.renderer.domElement;
  }
  /** Hides the mouse and lets it look around, as in a shooter. */
  private lockMouse() {
    if (isTouch() || this.locked) return;
    const el = this.renderer.domElement;
    if (!el.requestPointerLock) return this.lookRefused();
    try {
      // Older browsers return nothing and tell with an event.
      const asked = el.requestPointerLock() as Promise<void> | undefined;
      asked?.catch(() => {});
    } catch {
      this.lookRefused();
    }
  }
  private freeMouse() {
    playHud.patch({ looking: false });
    if (this.locked) document.exitPointerLock();
  }
  private everLocked = false;
  private lookChanged() {
    if (this.locked) {
      this.everLocked = true;
      this.unlockable = false;
    } else this.freed = performance.now();
    playHud.patch({ looking: this.locked });
  }
  private lookRefused() {
    // Right after Escape, browsers refuse for a moment. That isn't for good.
    if (this.everLocked || this.play?.mode !== "fps") return;
    this.unlockable = true;
    playHud.patch({ looking: true });
  }
  /** With a visible mouse, the edges of the picture keep the view turning. */
  private edgeTurn(dt: number) {
    if (!this.unlockable || this.mouse === null || this.play?.mode !== "fps") return;
    const over = Math.max(0, Math.abs(this.mouse) - 0.7) / 0.3;
    this.play.look(Math.sign(this.mouse) * over * 550 * dt, 0);
  }

  /** Moves the build camera to show the whole town. */
  frameTown() {
    const nodes = Object.values(town.get().nodes);
    const { land, objects } = town.get();
    const coast = (land ?? []).flatMap((poly) => poly[0].map(([x, z]) => ({ x, z })));
    const pts = [...nodes, ...objects, ...coast];
    if (!pts.length) {
      this.rig.target.set(0, 0, 0);
      this.rig.distance = land ? 260 : 130;
      return;
    }
    const box = new THREE.Box3().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)));
    box.getCenter(this.rig.target);
    const size = box.getSize(new THREE.Vector3());
    const aspect = Math.min(1, this.camera.aspect);
    this.rig.distance = THREE.MathUtils.clamp((Math.max(size.x, size.z) * 0.85) / aspect, 90, 800);
  }

  // ---------- drawing ----------

  private fit() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    // The retro look: about 400 lines, scaled up without smoothing.
    const ratio = ui.get().retro
      ? Math.min(1, 400 / Math.min(w, h))
      : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.imageRendering = ui.get().retro ? "pixelated" : "";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Seconds since the clock was written into the town. */
  private unsaved = 0;
  private readonly keepTime = () => {
    if (document.visibilityState === "hidden") clock.commit();
  };

  /** Lets time pass, and the sky and the town's surfaces follow. */
  private weather(seconds: number) {
    const { sky, view } = this;
    clock.tick(seconds);
    this.unsaved += seconds;
    // Not in the middle of a drawing, and seldom, since it saves the town.
    if (this.unsaved > 30 && !this.drag) {
      this.unsaved = 0;
      clock.commit();
    }
    sky.update(seconds, clock.now, weatherAt(town.get().settings.weather, clock.now));
    if (Math.abs(view.materials.night - sky.night) > 0.002) view.materials.setNight(sky.night);
    view.nightLights.visible = sky.night > 0.05;
    view.nightLights.material.opacity = sky.night;
    view.materials.setGrass(sky.nature.grass);
    view.setBare(sky.nature.bare);
    weathering.uSnow.value = sky.settled;
    weathering.uWet.value = sky.wet;
    weathering.uShade.value = sky.shade;
    weathering.uDrift.value.copy(sky.drift);
    weathering.uFresh.value = sky.nature.fresh;
    weathering.uTurned.value = sky.nature.turned;
  }

  /** What the air sounds like. */
  private get air(): Air {
    const { edges, settings } = town.get();
    const roads = Math.min(1, Object.keys(edges).length / 25);
    return {
      weather: this.sky.weather,
      nature: this.sky.nature,
      night: this.sky.night,
      traffic: roads * Math.min(1, settings.traffic / 12),
    };
  }

  private frame = (now: number) => {
    if (this.stop) return;
    requestAnimationFrame(this.frame);
    const passed = Math.min(1, Math.max(0, now - this.last) / 1000);
    const dt = Math.min(0.05, passed);
    this.last = now;
    this.weather(passed);
    this.view.materials.flow(now / 1000);
    if (this.play) {
      this.edgeTurn(dt);
      this.play.update(dt, this.air, this.sky.settled);
      this.sky.follow(this.camera, this.play.focus, 90, dt, false);
    } else {
      if (this.active?.tick) this.active.tick(dt);
      this.settle();
      this.rig.update(dt);
      this.sky.follow(this.camera, this.rig.target, this.rig.distance, dt, true);
      this.overlay.update(this.camera, this.container.clientHeight);
      // From up here the town is heard from a distance.
      const near = THREE.MathUtils.clamp(70 / this.rig.distance, 0.25, 1) * 0.6;
      playAir(this.air, { volume: near, cover: this.inside ? 0.4 : 0 });
      sounds.frame(this.camera, !!this.inside);
    }
    // Looking into an open building, rain would fall on its floor.
    if (this.inside) this.sky.precipitation.hide();
    this.sky.precipitation.shelter(
      this.renderer,
      this.scene,
      this.camera,
      [...this.sky.above, this.view.nightLights, this.overlay.root],
      dt,
      !!this.play,
    );
    this.renderer.render(this.scene, this.camera);
  };

  // ---------- pointers ----------

  /** World size of one CSS pixel at a point. */
  pixel(at: THREE.Vector3) {
    return (
      (2 * at.distanceTo(this.camera.position) * Math.tan((this.camera.fov * Math.PI) / 360)) /
      this.container.clientHeight
    );
  }

  aim(x: number, y: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(
      new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2),
      this.camera,
    );
    return this.ray;
  }

  private ground(x: number, y: number): THREE.Vector3 {
    const ray = this.aim(x, y);
    if (this.inside) return this.inside.onFloor(ray.ray) ?? this.rig.target.clone();
    const hit = ray.intersectObjects(
      this.view.land.children.filter((m) => m.name !== "town-bed"),
      false,
    )[0];
    if (hit) return hit.point;
    return this.onPlane(0) ?? this.rig.target.clone();
  }

  /** Where the last aimed ray meets a height. */
  onPlane(y: number): THREE.Vector3 | null {
    const p = this.ray.ray.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -y),
      new THREE.Vector3(),
    );
    return p && p.distanceTo(this.camera.position) < 2500 ? p : null;
  }

  private pointer(e: PointerEvent): ToolPointer {
    const point = this.ground(e.clientX, e.clientY);
    const touch = e.pointerType !== "mouse";
    return {
      point,
      ray: this.ray,
      screen: [e.clientX, e.clientY],
      shift: e.shiftKey,
      alt: e.altKey,
      touch,
      reach: Math.max(1.2, this.pixel(point) * (touch ? 26 : 14)),
    };
  }

  snap(p: THREE.Vector3, reach: number, to: SnapTo): Snap {
    const on = ui.get().snap;
    return snapPoint(
      this.view.town,
      [p.x, p.z] as V2,
      p.y,
      reach,
      on ? to : { nodes: to.nodes, centres: to.centres },
    );
  }

  select = (selection: Selection) => ui.patch({ selection });

  private down = (e: PointerEvent) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, id: e.pointerId });
    // The gizmo takes the left button only, so the view can still turn from on top of it.
    if (this.gizmo.dragging || (e.button === 0 && this.gizmo.object && this.gizmo.axis)) return;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers can't be captured.
    }
    if (this.play) {
      this.drag = { id: e.pointerId, kind: "look", x: e.clientX, y: e.clientY };
      if (e.pointerType === "mouse" && this.play.mode === "fps") this.lockMouse();
      return;
    }
    if (this.fingers.size === 2) {
      // A second finger turns the stroke into a camera move.
      if (this.drag?.kind === "tool") this.active?.cancel?.();
      this.drag = null;
      this.gesture = null;
      return;
    }
    if (this.fingers.size > 1) return;
    this.settle();
    const draws = e.button === 0 && !this.space && isDrawing(ui.get());
    const kind = e.button === 0 ? (draws ? "tool" : "pan") : this.viewDrag(e);
    const tap = e.button === 0 && !draws && !this.space;
    this.drag = { id: e.pointerId, kind, x: e.clientX, y: e.clientY, tap };
    if (!draws) return;
    this.before ??= town.get();
    if (this.active?.down?.(this.pointer(e)) === "pan") this.drag.kind = "pan";
  };

  /** As in Blender: the middle button turns the view, with Shift moves it, with Ctrl zooms. */
  private viewDrag(e: PointerEvent) {
    if (e.button !== 1) return "orbit";
    return e.ctrlKey ? "zoom" : e.shiftKey ? "pan" : "orbit";
  }

  private move = (e: PointerEvent) => {
    const finger = this.fingers.get(e.pointerId);
    const dx = finger ? e.clientX - finger.x : 0;
    const dy = finger ? e.clientY - finger.y : 0;
    if (finger) {
      finger.x = e.clientX;
      finger.y = e.clientY;
    }
    if (this.play) {
      const first = this.play.mode === "fps";
      if (this.locked) {
        // Some browsers report a wild jump now and then.
        if (Math.hypot(e.movementX, e.movementY) < 400)
          this.play.look(e.movementX * 0.55, e.movementY * 0.55);
      } else if (first && this.unlockable && e.pointerType === "mouse") {
        const r = this.renderer.domElement.getBoundingClientRect();
        this.mouse = ((e.clientX - r.left) / r.width) * 2 - 1;
        this.play.look(e.movementX * 0.8, e.movementY * 0.8);
      } else if (this.drag?.id === e.pointerId) this.play.look(dx * (first ? 1.3 : 1), dy);
      return;
    }
    if (this.gizmo.dragging) return;
    if (this.fingers.size >= 2) return this.pinch(dx, dy);
    if (!this.drag) {
      if (e.pointerType === "mouse" && isDrawing(ui.get())) this.active?.hover?.(this.pointer(e));
      return;
    }
    if (this.drag.id !== e.pointerId) return;
    const { x, y } = this.drag;
    if (Math.hypot(e.clientX - x, e.clientY - y) > (e.pointerType === "mouse" ? 5 : 12))
      this.drag.tap = false;
    if (this.drag.kind === "orbit") this.rig.orbit(dx, dy);
    else if (this.drag.kind === "pan") this.rig.pan(dx, dy, this.container.clientHeight);
    else if (this.drag.kind === "zoom") this.rig.zoom(Math.exp(dy * 0.006));
    else this.active?.move?.(this.pointer(e));
  };

  private pinch(dx: number, dy: number) {
    const [a, b] = [...this.fingers.values()];
    if (this.fingers.size >= 3) {
      this.rig.orbit(dx / 2, dy / 2);
      this.gesture = null;
      return;
    }
    const now = {
      d: Math.hypot(a.x - b.x, a.y - b.y),
      a: Math.atan2(b.y - a.y, b.x - a.x),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
    const was = this.gesture;
    this.gesture = now;
    if (!was) return;
    this.rig.zoom(was.d / Math.max(1, now.d));
    const turn = now.a - was.a;
    this.rig.twist(Math.atan2(Math.sin(turn), Math.cos(turn)));
    this.rig.pan(now.x - was.x, now.y - was.y, this.container.clientHeight);
  }

  private up = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId);
    this.gesture = null;
    if (this.drag?.id !== e.pointerId) return;
    const { kind, tap } = this.drag;
    this.drag = null;
    if (kind === "tool") this.active?.up?.(this.pointer(e));
    else if (tap && !this.play) this.tapped(e);
  };

  /** A tap while drags move the view picks what is under it, whichever tool was on. */
  private tapped(e: PointerEvent) {
    const { inside } = this;
    if (inside) {
      const id = inside.pick(this.pointer(e).ray);
      if (id)
        return ui.patch({ tool: "inside-select", selection: { kind: "inside", id }, panel: null });
      if (ui.get().selection || ui.get().tool === "inside-select")
        return ui.patch({ selection: null });
      return this.remind();
    }
    const selection = pickAt(this, this.pointer(e));
    if (selection) return ui.patch({ tool: "select", selection, panel: null });
    if (ui.get().selection || ui.get().tool === "select") return ui.patch({ selection: null });
    this.remind();
  }
  private remind() {
    const action = this.registry.get(ui.get().tool)?.manifest.action;
    if (action) toast(`Press “${action}” first.`);
  }

  private cancel = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId);
    this.gesture = null;
    if (this.drag?.id === e.pointerId) {
      if (this.drag.kind === "tool") this.active?.cancel?.();
      this.drag = null;
    }
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.play) return this.play.wheel(-e.deltaY);
    // With Shift held, which keeps a tool on, browsers turn the wheel sideways.
    const delta = e.deltaY || (e.shiftKey ? e.deltaX : 0);
    this.rig.zoom(
      Math.exp(THREE.MathUtils.clamp(delta, -120, 120) * 0.0016),
      this.ground(e.clientX, e.clientY),
    );
  };

  private key = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
    if (e.code === "Escape" && this.play) {
      if (this.locked || performance.now() - this.freed < 300) return;
      return ui.patch({ mode: "build" });
    }
    if (this.play) return;
    if (e.key === "Shift") {
      ui.patch({ shift: true });
      return;
    }
    // Alone, Alt would open the browser's menu. Here it straightens lines.
    if (e.key === "Alt" && isDrawing(ui.get())) return e.preventDefault();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === "KeyZ") {
      e.preventDefault();
      if (e.shiftKey) town.redo();
      else town.undo();
    } else if (mod && e.code === "KeyY") {
      e.preventDefault();
      town.redo();
    } else if (e.code === "Space") {
      e.preventDefault();
      this.space = true;
    } else if (this.active?.key?.(e)) e.preventDefault();
    else if (e.code === "KeyF" && !mod && !e.repeat)
      ui.patch({ armed: ui.get().armed === "off" ? "once" : "off" });
    else if (e.code === "Escape" && ui.get().armed !== "off") ui.patch({ armed: "off" });
    else if (e.code === "Escape" && ui.get().inside) leaveInside();
    else if (this.inside && /^Page(Up|Down)$/.test(e.code)) {
      const { id, level } = ui.get().inside!;
      const to = level + (e.code === "PageUp" ? 1 : -1);
      if (floorsOf(this.inside.b)[to]) ui.patch({ inside: { id, level: to }, selection: null });
    } else if (!mod) {
      const step = 30;
      const h = this.container.clientHeight;
      const pan: Record<string, [number, number]> = {
        KeyW: [0, step],
        ArrowUp: [0, step],
        KeyS: [0, -step],
        ArrowDown: [0, -step],
        KeyA: [step, 0],
        ArrowLeft: [step, 0],
        KeyD: [-step, 0],
        ArrowRight: [-step, 0],
      };
      if (pan[e.code]) this.rig.pan(...pan[e.code], h);
      else if (e.code === "KeyQ") this.rig.twist(-0.12);
      else if (e.code === "KeyE") this.rig.twist(0.12);
    }
  };

  tool<T extends Tool>(id: string) {
    return this.tools.get(id) as T | undefined;
  }

  dispose() {
    this.stop = true;
    this.freeMouse();
    this.play?.dispose();
    this.resize.disconnect();
    for (const u of this.unsubscribe) u();
    this.gizmo.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
