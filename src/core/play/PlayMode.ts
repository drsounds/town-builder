import * as THREE from "three";
import type { TownView } from "../engine/TownView";
import { toGeometry } from "../engine/materials";
import { CAR_COLORS, carMesh } from "../geometry/objects";
import { dryPoint } from "../doc/landOps";
import { Store, town, ui, type PlayMode as Mode } from "../store";
import { Input, touchPad } from "./Input";
import { Lift, type LiftEvent, type LiftState } from "./Lift";
import { Player } from "./Player";
import { laneStart, Traffic, type Obstacle, type TrafficCar } from "./Traffic";
import { Vehicle } from "./Vehicle";
import { World } from "./World";
import type { Air } from "../audio/ambience";
import { Soundscape } from "../audio/Soundscape";

export type LiftHud = {
  /** The level of its lowest floor, negative for a basement. */
  from: number;
  floors: number;
  at: number;
  pick: number;
  state: LiftState;
  /** Something is about to go wrong, so the buttons don't answer. */
  doomed: boolean;
  /** The player stands in the doorway, so the doors can't shut. */
  blocked: boolean;
  /** Whether the player is in the cabin, not at a door outside. */
  inside: boolean;
  /** Whether the reset button is in reach: for a wreck, only at the bottom. */
  reset: boolean;
};
/** What someone can do to an elevator besides choosing a floor. */
export type LiftAction = "jam" | "plunge" | "reset";

/** What the on-screen controls show. */
export const playHud = new Store<{
  speed: number;
  canEnter: boolean;
  driving: boolean;
  /** In an elevator: its floors (from `from` up), where it is, and where E sends it. */
  lift: LiftHud | null;
  /** First person: whether the mouse looks around without a button. */
  looking: boolean;
}>({ speed: 0, canEnter: false, driving: false, lift: null, looking: false });

type Place = { x: number; y: number; z: number; yaw: number };
/** Where someone was in the town, to go on from there another day. */
export type KeptPlay = {
  mode: Exclude<Mode, "build">;
  foot: "walk" | "fps";
  player: Place;
  /** The car they drove last, and whether they sit in it. */
  car: Place & { color: string };
  driving: boolean;
  /** The driver's view. */
  near: boolean;
  /** The camera: how it is turned, and where it is in a flight. */
  look: { x: number; y: number; z: number; yaw: number; tilt: number };
  /** The stop each elevator is at, and the one the player stands in, or -1. */
  lifts: number[];
  rides: number;
};

/** Eyes above the feet. */
const EYES = { stand: 1.62, crouch: 1 };
const NEAR = { usual: 0.3, first: 0.1 };

/** Runs the town: on foot, behind the wheel, or flying through walls. */
export class PlaySession {
  private readonly root = new THREE.Group();
  private readonly world: World;
  private readonly input = new Input();
  private readonly player: Player;
  private readonly traffic: Traffic;
  private readonly sound = new Soundscape();
  /** AI cars and the 3D car each one drives. */
  private readonly driven = new Map<TrafficCar, Vehicle>();
  /** Cars without a driver, the player's own among them. */
  private readonly parked = new Set<Vehicle>();
  private readonly carGeometry = new Map<string, THREE.BufferGeometry>();
  private car: Vehicle | null = null;
  mode: Exclude<Mode, "build">;
  private camYaw = 0;
  private camTilt = 0.28;
  private idleLook = 0;
  private near = false;
  /** How you walk when you aren't in a car. */
  private foot: "walk" | "fps" = "walk";
  private eyes = EYES.stand;
  /** The stop chosen with the wheel, until the elevator leaves. */
  private picked: number | null = null;
  private readonly eye = new THREE.Vector3();
  private fresh = true;
  /** How hard the camera shakes, from 0 to 1. */
  private jolt = 0;
  private readonly calm =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Shines on the player in a lit room. Rooms have their own light, see engine/indoors.ts. */
  private readonly lamp = new THREE.PointLight("#ffffff", 0, 2.6, 1);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly view: TownView,
    mode: Exclude<Mode, "build">,
    focus: THREE.Vector3,
    /** Where to start on foot, such as inside a building. */
    start: THREE.Vector3 | null = null,
    /** Goes on from here instead. */
    kept: KeptPlay | null = null,
  ) {
    this.mode = mode;
    if (mode === "fps") this.foot = "fps";
    const doc = town.get();
    this.world = new World(view);
    this.world.lifts = view.lifts().map((l) => new Lift(l, (key) => view.materials.get(key)));
    for (const l of this.world.lifts) {
      this.root.add(l.mesh);
      l.onEvent = this.liftEvent;
    }
    this.player = new Player(view.materials);
    this.traffic = new Traffic(view.town.network, doc.settings);
    this.root.add(this.player.mesh);
    this.root.add(this.lamp);
    scene.add(this.root);

    // The player's car: at the nearest car spawn, or in the nearest lane.
    const spawns = doc.objects.filter((o) => o.type === "spawn");
    const closest = (kind: string) =>
      spawns
        .filter((s) => s.spawn === kind)
        .sort(
          (a, b) =>
            Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z),
        )[0];
    const carSpawn = closest("car");
    const lane = laneStart(view.town.network, [focus.x, focus.z], doc.settings.driveSide);
    const own = this.makeCar(
      kept && CAR_COLORS.includes(kept.car.color) ? kept.car.color : CAR_COLORS[0],
    );
    if (carSpawn)
      own.place(
        carSpawn.x,
        view.groundAt(carSpawn.x, carSpawn.z) + carSpawn.y + 0.3,
        carSpawn.z,
        carSpawn.ry,
      );
    else if (lane) own.place(lane.p[0], lane.p[1] + 0.1, lane.p[2], lane.yaw);
    else {
      const [x, z] = dryPoint(doc.land, [focus.x, focus.z]);
      own.place(x, view.groundAt(x, z) + 0.3, z, 0);
    }
    this.parked.add(own);

    const foot = closest("player");
    if (start) this.player.place(start, 0);
    else if (foot)
      this.player.place(
        new THREE.Vector3(foot.x, view.groundAt(foot.x, foot.z) + foot.y, foot.z),
        foot.ry,
      );
    else this.stepOut(own);
    if (mode === "drive") this.enter(own);
    this.camYaw = (this.car ?? this.player).yaw;
    if (mode === "fly") {
      this.eye.copy(camera.position);
      const look = camera.getWorldDirection(new THREE.Vector3());
      this.camYaw = -Math.atan2(look.z, look.x);
      this.camTilt = -Math.asin(look.y);
    }
    if (mode === "fps") this.camTilt = 0;
    if (kept) this.goOn(kept, own);
    this.setTraffic(doc.settings.traffic);
    this.input.onKey = (code) => {
      if (code === "KeyE") this.use();
      const { lift } = this;
      if (lift && code === "KeyQ") this.ride(lift.stop - 1);
      const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code);
      if (lift && digit) this.ride(+digit[1] - 1 - lift.spec.from);
      if (code === "KeyJ") this.liftDo("jam");
      if (code === "KeyP") this.liftDo("plunge");
      if (code === "KeyR" && !this.car) this.liftDo("reset");
      if (code === "KeyV") {
        if (this.car) this.near = !this.near;
        else if (this.mode !== "fly") this.setMode(this.mode === "fps" ? "walk" : "fps");
      }
      if (code === "KeyR") this.car?.rescue();
      if (code === "KeyF")
        this.setMode(this.mode === "fly" ? (this.car ? "drive" : this.foot) : "fly");
    };
  }

  get whereabouts(): KeptPlay {
    const place = ({ position: p, yaw }: Player | Vehicle) => ({ x: p.x, y: p.y, z: p.z, yaw });
    // Whoever gets out of a car parks it last.
    const car = this.car ?? [...this.parked].at(-1)!;
    const { lifts } = this.world;
    const { x, y, z } = this.mode === "fly" ? this.eye : this.camera.position;
    return {
      mode: this.mode,
      foot: this.foot,
      player: place(this.player),
      car: { ...place(car), color: car.mesh.userData.color as string },
      driving: !!this.car,
      near: this.near,
      look: { x, y, z, yaw: this.camYaw, tilt: this.camTilt },
      lifts: lifts.map((l) => l.at),
      rides: this.car ? -1 : lifts.findIndex((l) => l.holds(this.player.position)),
    };
  }

  /** Puts the player, their car and the elevators back where they were. */
  private goOn({ player: p, car: c, look, ...kept }: KeptPlay, own: Vehicle) {
    own.place(c.x, c.y, c.z, c.yaw);
    this.player.place(new THREE.Vector3(p.x, p.y, p.z), p.yaw);
    this.world.lifts.forEach((l, i) => l.standAt(kept.lifts[i] ?? 0));
    // The cabin may have been between two floors.
    const cab = this.world.lifts[kept.rides];
    if (cab) this.player.place(new THREE.Vector3(p.x, cab.middle.y - 1, p.z), p.yaw);
    if (kept.driving && !this.car) this.enter(own);
    this.foot = kept.foot;
    this.near = kept.near;
    this.camYaw = look.yaw;
    this.camTilt = look.tilt;
    this.eye.set(look.x, look.y, look.z);
  }

  private makeCar(color: string) {
    let g = this.carGeometry.get(color);
    if (!g) this.carGeometry.set(color, (g = toGeometry(carMesh(color).parts.get("kit")!)));
    const mesh = new THREE.Mesh(g, this.view.materials.get("kit"));
    mesh.castShadow = true;
    mesh.userData.color = color;
    this.root.add(mesh);
    return new Vehicle(mesh);
  }

  setTraffic(count: number) {
    this.traffic.populate(count, this.obstacles());
    for (const [ai, v] of this.driven)
      if (!this.traffic.cars.includes(ai)) {
        this.root.remove(v.mesh);
        this.driven.delete(ai);
      }
    for (const ai of this.traffic.cars)
      if (!this.driven.has(ai))
        this.driven.set(ai, this.makeCar(CAR_COLORS[1 + (ai.id % (CAR_COLORS.length - 1))]));
  }

  setMode(mode: Exclude<Mode, "build">) {
    if (mode === this.mode) return;
    if (mode === "fly") {
      this.eye.copy(this.camera.position);
    } else if (this.mode === "fly") {
      // Landing from a flight: put the player down where the camera looks.
      if (!this.car) {
        const floor =
          this.world.floor(this.eye.x, this.eye.y, this.eye.z) ??
          this.world.floor(this.eye.x, 300, this.eye.z);
        if (floor) this.player.place(floor.point, this.camYaw);
      }
      this.camTilt = 0.28;
      this.fresh = true;
    }
    if (mode === "walk" || mode === "fps") {
      if (this.car) this.leave();
      if (mode !== this.foot || mode === "fps") this.camTilt = mode === "fps" ? 0 : 0.28;
      this.foot = mode;
      this.fresh = true;
    }
    if (mode === "drive" && !this.car) {
      const own = [...this.parked][0];
      if (own) this.enter(own);
    }
    this.mode = mode;
    ui.patch({ mode });
  }

  /** Gets in the nearest car, whoever drives it, or out of the current one. */
  useCar = () => {
    if (this.car) {
      if (Math.abs(this.car.speed) > 6) return;
      this.leave();
      this.mode = this.foot;
      if (this.foot === "fps") this.camTilt = 0;
    } else {
      const v = this.reachable();
      if (!v) return;
      this.enter(v);
      this.mode = "drive";
    }
    ui.patch({ mode: this.mode });
  };

  /** The elevator the player stands in. */
  private get lift(): Lift | undefined {
    if (this.car || this.mode === "fly") return undefined;
    const l = this.world.liftWith(this.player.position);
    return l && l.spec.stops.length > 1 ? l : undefined;
  }
  /** Sends the elevator to one of its stops. */
  ride = (stop: number) => {
    this.picked = null;
    const { lift } = this;
    if (lift?.spec.stops[stop] === undefined) return;
    this.sound.button();
    lift.goTo(stop);
  };
  /** An elevator out of order, around the player or behind the door in front of them. */
  private get broken(): Lift | undefined {
    if (this.car || this.mode === "fly") return undefined;
    return this.world.brokenLiftBy(this.player.position);
  }
  /** The elevator whose door the player stands at. */
  private get atDoor(): Lift | undefined {
    if (this.car || this.mode === "fly") return undefined;
    return this.world.liftAtDoor(this.player.position);
  }
  /** A wreck is put right at the bottom, a stuck cabin from any door. */
  private resets(l: Lift) {
    if (l.state === "stuck") return true;
    const p = this.player.position;
    return l.state === "wreck" && (l.holds(p) || l.doorWith(p) === 0);
  }
  /** Breaks the elevator the player stands in or in front of, or gets a broken one going again. */
  liftDo = (what: LiftAction) => {
    const { broken } = this;
    const near = this.lift ?? this.atDoor;
    if (broken || near) this.sound.button();
    if (what !== "reset") near?.[what]();
    else if (broken && this.resets(broken)) broken.reset();
  };
  private liftEvent = (event: LiftEvent, l: Lift) => {
    this.sound.lift(event, l);
    const rides = l.holds(this.player.position);
    const force = { jam: 0.5, snap: 0.45, crash: 1, restart: 0.15, mend: 0, mended: 0 }[event];
    const far = l.middle.distanceTo(this.player.position);
    this.jolt = Math.max(this.jolt, force * (rides ? 1 : Math.max(0, 0.6 - far / 25)));
    if (event === "crash" && rides) this.player.knockDown();
  };
  /** Where E sends the elevator: the chosen floor, else the next one up, and down again at the top. */
  private pick(l: Lift) {
    return this.picked ?? (l.stop + 1 < l.spec.stops.length ? l.stop + 1 : 0);
  }
  /** The wheel chooses a floor in an elevator. */
  wheel(by: number) {
    const { lift } = this;
    if (lift && by && lift.state === "ok")
      this.picked = THREE.MathUtils.clamp(
        (this.picked ?? lift.stop) + Math.sign(by),
        0,
        lift.spec.stops.length - 1,
      );
  }

  /** E: the elevator you stand in or a broken one at hand, else the car next to you. */
  use = () => {
    const { lift, broken } = this;
    if (broken) this.liftDo("reset");
    else if (lift) this.ride(this.pick(lift));
    else if (this.mode !== "fly") this.useCar();
  };
  holdJump(on: boolean) {
    this.input.mouseJump = on && this.mode === "fps";
  }

  private reachable(): Vehicle | null {
    let best: Vehicle | null = null;
    let d = 4;
    for (const v of [...this.parked, ...this.driven.values()]) {
      const k = v.position.distanceTo(this.player.position);
      if (k < d) {
        d = k;
        best = v;
      }
    }
    return best;
  }

  private enter(v: Vehicle) {
    for (const [ai, car] of this.driven)
      if (car === v) {
        this.driven.delete(ai);
        this.traffic.remove(ai);
        v.place(ai.x, ai.y, ai.z, ai.yaw);
      }
    this.parked.delete(v);
    this.car = v;
    this.player.mesh.visible = false;
    this.sound.door(v.position, true);
  }

  private leave() {
    const v = this.car;
    if (!v) return;
    this.car = null;
    v.speed = 0;
    this.sound.door(v.position, false);
    this.parked.add(v);
    this.stepOut(v);
    this.player.mesh.visible = true;
  }

  /** Puts the player next to a car, on whichever side has room. */
  private stepOut(v: Vehicle) {
    const side = new THREE.Vector3(v.dirZ, 0, -v.dirX);
    const from = v.position.clone().setY(v.position.y + 0.9);
    if (this.world.cast(from, side, 1.9)) side.negate();
    const p = v.position.clone().addScaledVector(side, 1.6);
    const floor = this.world.floor(p.x, p.y + 1.2, p.z, 6);
    this.player.place(floor ? floor.point.clone() : p, v.yaw);
  }

  private obstacles(): Obstacle[] {
    const out: Obstacle[] = [];
    for (const v of this.car ? [...this.parked, this.car] : this.parked)
      out.push({ x: v.position.x, y: v.position.y, z: v.position.z, radius: 1.7 });
    if (!this.car) {
      const p = this.player.position;
      out.push({ x: p.x, y: p.y, z: p.z, radius: 0.5 });
    }
    return out;
  }

  look(dx: number, dy: number) {
    this.input.look(dx, dy);
  }

  /** `snow` is how deep it lies, from 0 to 1. */
  update(dt: number, air: Air, snow: number) {
    const [lx, ly] = this.input.takeLook();
    if (lx || ly) this.idleLook = 1.6;
    else this.idleLook = Math.max(0, this.idleLook - dt);
    this.camYaw -= lx * 0.0045;
    const fly = this.mode === "fly";
    const first = this.mode === "fps";
    this.camTilt = THREE.MathUtils.clamp(
      this.camTilt + ly * 0.004,
      first ? -1.5 : fly || this.near ? -1.45 : -0.35,
      first ? 1.5 : 1.35,
    );

    this.traffic.step(dt, this.obstacles());
    for (const [ai, v] of this.driven) {
      v.position.set(ai.x, ai.y, ai.z);
      v.yaw = ai.yaw;
      v.speed = ai.speed;
      v.tilt(ai.pitch);
      v.sync();
    }
    const cars = [...this.parked, ...this.driven.values()];
    const { x, y } = this.input;
    if (fly) this.fly(dt, x, y);
    else if (this.car) {
      this.car.step(dt, { throttle: y, steer: x, brake: this.input.brake }, this.world, cars);
      // The camera swings in behind the car once you stop looking around.
      if (!this.idleLook && Math.abs(this.car.speed) > 1) {
        const turn = this.car.yaw - this.camYaw + (this.car.speed < -1 && y < 0 ? 0 : 0);
        this.camYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 3.5));
      }
    } else {
      const [c, s] = [Math.cos(this.camYaw), Math.sin(this.camYaw)];
      const { y: feet } = this.player.position;
      this.world.runLifts(dt, this.player.position);
      // The camera comes along, or a fall would leave it above the cabin.
      if (!first) this.camera.position.y += this.player.position.y - feet;
      // Forward is (c, -s) on the ground, right is (s, c).
      this.player.step(
        dt,
        c * y + s * x,
        -s * y + c * x,
        this.input.run,
        this.input.jump,
        this.world,
        cars,
        first ? { yaw: this.camYaw, slow: this.input.slow, crouch: this.input.crouch } : undefined,
      );
    }
    this.follow(dt);
    this.shake(dt);
    const indoors = this.shine();
    this.sound.update(dt, {
      world: this.world,
      player: this.player,
      car: this.car,
      throttle: y,
      brake: this.input.brake,
      traffic: this.driven,
      flying: fly,
      indoors: !fly && (indoors || !!this.lift),
      focus: this.focus,
      camera: this.camera,
      air,
      snow,
    });
    const speed = Math.round(Math.abs(this.car?.speed ?? 0) * 3.6);
    const canEnter = !fly && !this.car && !!this.reachable();
    const ridden = this.lift;
    const cab = ridden ?? this.broken ?? this.atDoor;
    if (!ridden) this.picked = null;
    const lift: LiftHud | null = cab
      ? {
          from: cab.spec.from,
          floors: cab.spec.stops.length,
          at: cab.at,
          pick: this.pick(cab),
          state: cab.state,
          doomed: cab.doomed,
          blocked: cab.blocked,
          inside: !!ridden,
          reset: this.resets(cab),
        }
      : null;
    const was = playHud.get().lift;
    const still =
      lift && was && (Object.keys(lift) as (keyof LiftHud)[]).every((k) => lift[k] === was[k]);
    playHud.patch({ speed, canEnter, driving: !!this.car, lift: still ? was : lift });
  }

  /** Shakes the camera after a blow, and more and more in a falling elevator. */
  private shake(dt: number) {
    const cab = this.lift;
    const rush = cab?.state === "falling" ? Math.min(0.35, 0.06 + cab.pace * 0.014) : 0;
    this.jolt *= Math.exp(-dt * 3.2);
    const k = Math.max(this.jolt, rush);
    if (this.calm || k < 0.01 || this.mode === "fly") return;
    const wave = () => (Math.random() - 0.5) * k;
    this.camera.position.y += wave() * 0.14;
    this.camera.rotateX(wave() * 0.09);
    this.camera.rotateZ(wave() * 0.12);
  }

  /** Lights the player in a room. Returns whether there is one. */
  private shine() {
    const p = this.player.position;
    const lit = this.car ? null : this.view.lampsAt(this.lamp.position.copy(p).setY(p.y + 1));
    this.lamp.intensity = lit ? 2.5 * this.view.materials.night : 0;
    if (!lit) return false;
    this.lamp.color.setRGB(lit[0] + 0.12, lit[1] + 0.12, lit[2] + 0.12);
    // Above the player, on the side that shows.
    this.lamp.position.subVectors(this.camera.position, p).setY(0).clampLength(0, 1).add(p);
    this.lamp.position.y += 2.1;
    return true;
  }

  private fly(dt: number, x: number, y: number) {
    const speed = (this.input.has("ShiftLeft", "ShiftRight") ? 70 : 24) * dt;
    const c = Math.cos(this.camTilt);
    const dir = new THREE.Vector3(
      Math.cos(this.camYaw) * c,
      -Math.sin(this.camTilt),
      -Math.sin(this.camYaw) * c,
    );
    this.eye.addScaledVector(dir, y * speed);
    this.eye.x += Math.sin(this.camYaw) * x * speed;
    this.eye.z += Math.cos(this.camYaw) * x * speed;
    this.eye.y += this.input.lift * speed * 0.7;
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.eye.x + dir.x, this.eye.y + dir.y, this.eye.z + dir.z);
  }

  /** The camera's lens: wide and close in first person. */
  private lens() {
    const { camera } = this;
    const first = this.mode === "fps";
    const near = first ? NEAR.first : NEAR.usual;
    // Upright phones see more up and down, or the sides would be too tight.
    const fov = !first ? 62 : camera.aspect < 1 ? 86 : 72;
    if (camera.near === near && camera.fov === fov) return;
    camera.near = near;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  private follow(dt: number) {
    this.lens();
    if (this.mode === "fly") return;
    const body = this.car ? this.car.position : this.player.position;
    const first = this.mode === "fps";
    const eyes = this.player.crouched ? EYES.crouch : EYES.stand;
    this.eyes += (eyes - this.eyes) * (1 - Math.exp(-dt * 14));
    const low = 1 - this.player.down * 0.78;
    const up = this.car ? 1.5 : first ? this.eyes * low : 1.55;
    const head = new THREE.Vector3(body.x, body.y + up, body.z);
    const c = Math.cos(this.camTilt);
    const dir = new THREE.Vector3(
      Math.cos(this.camYaw) * c,
      -Math.sin(this.camTilt),
      -Math.sin(this.camYaw) * c,
    );
    this.player.mesh.visible = !this.car && !first;
    if (first || (this.car && this.near)) {
      if (this.car) head.y -= 0.1;
      this.camera.position.copy(head);
      this.camera.lookAt(head.clone().add(dir));
      this.fresh = true;
      return;
    }
    let back = this.car ? 7.5 + Math.abs(this.car.speed) * 0.08 : 4.6;
    const away = dir.clone().negate();
    const wall = this.world.cast(head, away, back + 0.3);
    if (wall) back = Math.max(0.8, wall.distance - 0.3);
    const goal = head.clone().addScaledVector(away, back);
    if (this.fresh) this.camera.position.copy(goal);
    else this.camera.position.lerp(goal, 1 - Math.exp(-dt * 18));
    this.fresh = false;
    this.camera.lookAt(head);
  }

  get focus() {
    return this.mode === "fly" ? this.eye : this.car ? this.car.position : this.player.position;
  }

  dispose() {
    this.scene.remove(this.root);
    this.input.dispose();
    this.camera.near = NEAR.usual;
    for (const l of this.world.lifts) l.dispose();
    this.world.dispose();
    for (const g of this.carGeometry.values()) g.dispose();
    this.player.mesh.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    playHud.set({ speed: 0, canEnter: false, driving: false, lift: null, looking: false });
    touchPad.set({ x: 0, y: 0, jump: false, brake: false, crouch: false });
  }
}
