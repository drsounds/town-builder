import * as THREE from "three";
import type { Lift, LiftEvent, LiftState } from "../play/Lift";
import type { Player } from "../play/Player";
import type { TrafficCar } from "../play/Traffic";
import type { Vehicle } from "../play/Vehicle";
import type { World } from "../play/World";
import { playAir, type Air } from "./ambience";
import { sounds, type SoundName } from "./sounds";

/** How fast an engine turns, as a rate for its recording, through four gears. */
export const engineRate = (speed: number, throttle = 0) => {
  const v = Math.abs(speed);
  const top = [7, 14, 23, 40].find((t) => v < t) ?? 40;
  return 0.65 + 0.8 * Math.min(1, v / top) + 0.08 * Math.abs(throttle);
};

/** What feet sound like on a material, by its key (see engine/materials.ts). */
export const stepOn = (material: string | undefined, snowy: boolean): SoundName => {
  if (/^(planks|floor-(boards|parquet|carpet))/.test(material ?? "")) return "step-wood";
  if (snowy) return "step-snow";
  return /^(grass|land|sand|bed)/.test(material ?? "") ? "step-grass" : "step-stone";
};

/** Meters per step, at a walk and at a run. */
const pace = (speed: number) => (speed < 3 ? 1.1 : speed < 5 ? 1.5 : 2.2);
/** AI drivers lose their patience with someone in the way. */
const PATIENCE = 2.5;
const ENGINES = 6;

/** What is going on in the town this moment. */
export type Scene = {
  world: World;
  player: Player;
  car: Vehicle | null;
  throttle: number;
  brake: boolean;
  traffic: Map<TrafficCar, Vehicle>;
  flying: boolean;
  /** Whether the player is in a building. */
  indoors: boolean;
  focus: THREE.Vector3;
  camera: THREE.Camera;
  air: Air;
  /** How deep the snow lies, from 0 to 1. */
  snow: number;
};

/** Plays what happens in Walk, FPS, Drive and Fly by watching it. */
export class Soundscape {
  private readonly was = new THREE.Vector3(Infinity, 0, 0);
  private fell = 0;
  private aloft = 0;
  private way = 0;
  private swam = false;
  private climbed = 0;
  private wet = false;
  private hush = 0;
  private skid = 0;
  private readonly horn = new WeakMap<TrafficCar, number>();
  private readonly lifts = new Map<
    Lift,
    { y: number; open: number; ran: boolean; state: LiftState }
  >();
  /** Looked up a few times a second only: what is overhead, and how near water is. */
  private look = 0;
  private cover = false;
  private shore = 0;

  /** Gets in a car or out of it. */
  door(at: THREE.Vector3, starts: boolean) {
    sounds.play("car-door", at);
    if (starts) sounds.play("car-start", at, { delay: 0.35 });
  }

  /** A button in an elevator. */
  button() {
    sounds.play("lift-button");
  }

  /** What goes wrong with an elevator, and what puts it right. */
  lift(event: LiftEvent, l: Lift) {
    const at = l.middle;
    if (event === "jam") sounds.play("lift-jolt", at);
    else if (event === "snap") sounds.play("lift-snap", at);
    else if (event === "mend") sounds.play("lift-reset", at);
    else if (event === "restart" || event === "mended") sounds.play("lift-bell", at);
    else {
      sounds.play("lift-crash", at);
      sounds.play("lift-debris", at, { delay: 0.7 });
    }
  }

  update(dt: number, s: Scene) {
    this.surroundings(dt, s);
    if (!s.flying) {
      if (s.car) this.drive(dt, s, s.car);
      else this.walk(dt, s);
      for (const l of s.world.lifts) this.elevator(dt, l);
    }
    this.cars(dt, s);
    sounds.frame(s.camera, s.indoors);
  }

  private surroundings(dt: number, { world, focus, indoors, car, flying, air }: Scene) {
    if ((this.look -= dt) < 0) {
      this.look = 0.3;
      const { x, y, z } = focus;
      this.cover = !flying && world.ceiling(x, y + 2, z, 60) !== null;
      this.shore = 0;
      for (const r of [0, 5, 12, 22])
        for (let k = 0; k < (r ? 8 : 1) && !this.shore; k++) {
          const a = (k * Math.PI) / 4;
          const w = world.waterAt(x + Math.cos(a) * r, y - 1, z + Math.sin(a) * r);
          if (w && Math.abs(w.y - y) < 12) this.shore = 1 - r / 30;
        }
    }
    const floor = flying ? Math.max(0, focus.y) : 0;
    // In a car, rain drums right overhead. Inside a building it is further off.
    const cover = flying ? 0 : car ? 1 : indoors ? 0.4 : this.cover ? 0.7 : 0;
    playAir(air, { cover, above: floor });
    sounds.hold("waves", "air", undefined, {
      volume: this.shore * (0.35 + air.weather.wind * 0.4),
    });
  }

  private walk(dt: number, { world, player, indoors, snow }: Scene) {
    const p = player.position;
    const far = Math.hypot(p.x - this.was.x, p.z - this.was.z);
    const rise = p.y - this.was.y;
    this.was.copy(p);
    if (!(far < 1) || dt <= 0) return;
    const step = (volume: number) => {
      const on = world.under(p.x, p.y + 0.5, p.z);
      sounds.play(stepOn(on, snow > 0.35 && !indoors && !this.cover), undefined, { volume });
    };
    if (player.swimming !== this.swam) {
      this.swam = player.swimming;
      if (this.swam)
        sounds.play("splash", undefined, { volume: Math.min(1, 0.35 + this.fell * 0.08) });
      this.fell = 0;
    }
    if (player.climbing) {
      this.climbed += Math.abs(rise);
      if (this.climbed > 0.55) {
        this.climbed = 0;
        sounds.play("step-ladder");
      }
      this.aloft = 0;
      return;
    }
    if (player.grounded) {
      // Steps and curbs take the feet off the ground for a moment. That is no landing.
      if (this.aloft > 0.25) {
        sounds.play("land", undefined, { volume: Math.min(1, this.fell * 0.09) });
        step(Math.min(1.4, 0.4 + this.fell * 0.1));
        this.way = 0;
      }
      this.aloft = this.fell = 0;
    } else if (!this.swam) {
      this.aloft += dt;
      this.fell = Math.max(this.fell * 0.9, -rise / dt);
    }
    if (!player.grounded && !this.swam) return;
    const speed = far / dt;
    if (speed < 0.4) {
      // The first step comes soon after setting off.
      this.way = 0.9;
      return;
    }
    this.way += far / (this.swam ? 1.6 : pace(speed));
    if (this.way < 1) return;
    this.way %= 1;
    if (this.swam) sounds.play("swim");
    else step(player.crouched ? 0.35 : Math.min(1.2, 0.45 + speed * 0.1));
  }

  private drive(dt: number, { throttle, brake }: Scene, car: Vehicle) {
    this.was.setX(Infinity);
    sounds.hold("car-engine", car, car.position, {
      volume: 0.55 + Math.abs(throttle) * 0.35,
      rate: engineRate(car.speed, throttle),
    });
    this.hush -= dt;
    if (car.hit > 1.5 && this.hush < 0) {
      this.hush = 0.35;
      const hard = car.hit > 8;
      sounds.play(hard ? "car-crash" : "car-bump", car.position, {
        volume: Math.min(1, hard ? car.hit / 16 : 0.25 + car.hit / 10),
      });
    }
    this.skid -= dt;
    if (car.grounded && (car.slip > 4.5 || (brake && Math.abs(car.speed) > 7)) && this.skid < 0) {
      this.skid = 0.9;
      sounds.play("car-skid", car.position, { volume: Math.min(1, Math.abs(car.speed) / 18) });
    }
    if (car.wet > 0 !== this.wet) {
      this.wet = car.wet > 0;
      if (this.wet) sounds.play("splash", car.position, { volume: 1.3, rate: 0.75 });
    }
  }

  private cars(dt: number, { traffic, focus, flying, car }: Scene) {
    const near = [...traffic]
      .map(([ai, v]) => ({ ai, v, d: v.position.distanceTo(focus) }))
      .filter(({ d }) => d < 70)
      .sort((a, b) => a.d - b.d);
    for (const { ai, v } of near.slice(0, ENGINES))
      sounds.hold("car-engine", ai, v.position, {
        volume: 0.45 + Math.min(0.3, ai.speed / 40),
        rate: engineRate(ai.speed) * (0.9 + (ai.id % 5) * 0.05),
      });
    if (flying) return;
    for (const { ai, v, d } of near) {
      const ahead = (focus.x - v.position.x) * v.dirX + (focus.z - v.position.z) * v.dirZ;
      if (ai.stuck < PATIENCE || d > (car ? 9 : 7) || ahead < d * 0.8) {
        this.horn.set(ai, 0);
        continue;
      }
      const wait = (this.horn.get(ai) ?? 0) - dt;
      if (wait < 0) sounds.play("car-horn", v.position);
      this.horn.set(ai, wait < 0 ? 4 + Math.random() * 5 : wait);
    }
  }

  private elevator(dt: number, l: Lift) {
    const now = { y: l.y, open: l.opened, ran: false, state: l.state };
    const was = this.lifts.get(l) ?? now;
    this.lifts.set(l, now);
    const at = l.middle;
    if (l.state === "stuck") {
      sounds.hold("lift-alarm", l, at);
      sounds.hold("lift-creak", l, at, { volume: 0.8 });
    }
    if (l.state === "falling") {
      const v = Math.min(1, l.pace / 15);
      // It hangs by the last strands first.
      if (v < 0.15) sounds.hold("lift-creak", l, at, { rate: 1.3 });
      sounds.hold("lift-fall", l, at, { volume: v * 1.2, rate: 0.7 + v * 0.7 });
    }
    // Doors that burst open in a crash don't sound like doors.
    if (l.state !== "ok" || was.state !== "ok") return;
    const speed = dt > 0 ? Math.abs(now.y - was.y) / dt : 0;
    const runs = speed > 0.05;
    if (runs)
      sounds.hold("lift-motor", l, at, {
        volume: 0.5 + speed * 0.1,
        rate: 0.75 + speed * 0.07,
      });
    now.ran = was.ran || runs;
    if (now.open < was.open && was.open === 1) sounds.play("lift-door", at, { rate: 1.5 });
    if (now.open > was.open && was.open === 0) {
      if (was.ran) sounds.play("lift-bell", at);
      sounds.play("lift-door", at, { rate: 1.7 });
      now.ran = false;
    }
  }
}
