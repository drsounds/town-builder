import type { TownSettings, V2 } from "../doc/types";
import { ROAD_TYPES } from "../doc/types";
import type { Network, Strip } from "../geometry/network";
import { stripPoint } from "../geometry/network";
import type { P3 } from "../geometry/MeshBuilder";
import { cross } from "../geometry/poly";

// AI drivers. Pure logic on the street network, so it can be tested without a
// browser: cars follow lanes, take turns through crossings and keep their
// distance.

type Lane = {
  strip: Strip;
  start: boolean;
  index: number;
  from: P3;
  to: P3;
  length: number;
  speed: number;
};
/** Something in the way: other cars, parked ones, the player. */
export type Obstacle = { x: number; y: number; z: number; radius: number };

const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len3 = (a: P3) => Math.hypot(...a);

export class TrafficCar {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  speed = 0;
  s = 0;
  stuck = 0;
  /** Through a crossing: a curve from one lane to the next. */
  turn: { p: [P3, P3, P3]; length: number; to: Lane; node: string } | null = null;
  next: Lane | null = null;
  constructor(
    readonly id: number,
    public lane: Lane,
  ) {}
}

export class Traffic {
  readonly cars: TrafficCar[] = [];
  private readonly lanes: Lane[] = [];
  private readonly leaving = new Map<string, Lane[]>();
  /** Crossings in use: who is in there and from which lane they came. */
  private readonly held = new Map<string, { from: Lane; cars: Set<TrafficCar> }>();
  private ids = 0;

  constructor(
    private readonly net: Network,
    settings: TownSettings,
    private readonly rnd: () => number = Math.random,
  ) {
    const side = settings.driveSide === "right" ? 1 : -1;
    for (const strip of net.strips.values()) {
      const spec = ROAD_TYPES[strip.edge.type];
      const width = spec.half / spec.lanes;
      for (const start of [true, false])
        for (let index = 0; index < spec.lanes; index++) {
          // `stripPoint` counts sideways to the left of a → b, which seen from
          // above (z towards you) is the right-hand side.
          const offset = (index + 0.5) * width * side * (start ? 1 : -1);
          const a = stripPoint(strip, 0, offset);
          const b = stripPoint(strip, 1, offset);
          const [from, to] = start ? [a, b] : [b, a];
          const lane = {
            strip,
            start,
            index,
            from,
            to,
            length: Math.max(0.1, len3(sub3(to, from))),
            speed: spec.speed,
          };
          this.lanes.push(lane);
          const node = start ? strip.edge.a : strip.edge.b;
          const list = this.leaving.get(node);
          if (list) list.push(lane);
          else this.leaving.set(node, [lane]);
        }
    }
  }

  get drivable() {
    return this.lanes.length > 0;
  }

  /** Brings the number of cars to `count`, spread out over the streets. */
  populate(count: number, avoid: Obstacle[] = []) {
    while (this.cars.length > count) this.remove(this.cars[this.cars.length - 1]);
    const total = this.lanes.reduce((s, l) => s + l.length, 0);
    for (let tries = 0; this.cars.length < count && tries < count * 20 && total > 0; tries++) {
      let at = this.rnd() * total;
      const lane = this.lanes.find((l) => (at -= l.length) <= 0) ?? this.lanes[0];
      const car = new TrafficCar(this.ids++, lane);
      car.s = this.rnd() * lane.length * 0.9;
      this.pose(car);
      const clear = [...avoid, ...this.cars.map((c) => ({ ...c, radius: 2 }))].every(
        (o) => Math.hypot(o.x - car.x, o.z - car.z) > 9 || Math.abs(o.y - car.y) > 3,
      );
      if (clear) this.cars.push(car);
    }
  }

  remove(car: TrafficCar) {
    const i = this.cars.indexOf(car);
    if (i >= 0) this.cars.splice(i, 1);
    for (const h of this.held.values()) h.cars.delete(car);
  }

  step(dt: number, obstacles: Obstacle[]) {
    for (const car of this.cars) {
      let want = car.turn ? Math.min(7, car.lane.speed) : car.lane.speed;
      if (!car.turn) {
        car.next ??= this.choose(car.lane);
        const left = car.lane.length - car.s;
        if (car.next && left < 4 + (car.speed * car.speed) / 8) {
          want = Math.min(want, this.turnSpeed(car.lane, car.next));
          if (!this.enter(car)) want = Math.min(want, Math.max(0, (left - 1.5) * 1.2));
        }
      }
      const gap = this.ahead(car, obstacles);
      want = Math.min(want, Math.max(0, (gap - 2.2) * 1.1));
      car.stuck = car.speed < 0.3 ? car.stuck + dt : 0;
      const change = want > car.speed ? 3.2 * dt : 11 * dt;
      car.speed += Math.max(-change, Math.min(change, want - car.speed));
      car.s += car.speed * dt;
      this.advance(car);
      this.pose(car);
    }
  }

  private nodeAfter = (l: Lane) => (l.start ? l.strip.edge.b : l.strip.edge.a);

  private choose(lane: Lane): Lane | null {
    const all = this.leaving.get(this.nodeAfter(lane)) ?? [];
    const onward = all.filter((l) => l.strip !== lane.strip);
    const pool = onward.length ? onward : all;
    // Keep to the same lane where there is one.
    const same = pool.filter(
      (l) => l.index === Math.min(lane.index, ROAD_TYPES[l.strip.edge.type].lanes - 1),
    );
    return same[Math.floor(this.rnd() * same.length)] ?? pool[0] ?? null;
  }

  private heading(l: Lane): V2 {
    const d = sub3(l.to, l.from);
    return [d[0] / l.length, d[2] / l.length];
  }

  private turnSpeed(a: Lane, b: Lane) {
    const [u, v] = [this.heading(a), this.heading(b)];
    const straight = u[0] * v[0] + u[1] * v[1];
    return straight > 0.9 ? Math.min(a.speed, b.speed) : straight > 0.5 ? 7 : 4.5;
  }

  /** Crossings let in cars from one street at a time. */
  private enter(car: TrafficCar) {
    const node = this.nodeAfter(car.lane);
    if ((this.net.junctions.get(node)?.arms.length ?? 0) < 3) return true;
    const held = this.held.get(node);
    if (!held || held.cars.size === 0) {
      // Don't block the crossing when there is no room behind it.
      const exit = car.next!;
      const full = this.cars.some(
        (c) => c !== car && !c.turn && c.lane === exit && c.s < 7 && c.speed < 1,
      );
      if (full && car.stuck < 8) return false;
      this.held.set(node, { from: car.lane, cars: new Set([car]) });
      return true;
    }
    if (held.cars.has(car)) return true;
    if (held.from === car.lane && held.cars.size < 3) {
      held.cars.add(car);
      return true;
    }
    return false;
  }

  private advance(car: TrafficCar) {
    for (let guard = 0; guard < 8; guard++) {
      if (car.turn) {
        if (car.s < car.turn.length) return;
        car.s -= car.turn.length;
        this.held.get(car.turn.node)?.cars.delete(car);
        car.lane = car.turn.to;
        car.turn = null;
        car.next = this.choose(car.lane);
      } else {
        if (car.s < car.lane.length) return;
        const to = car.next ?? this.choose(car.lane);
        if (!to) {
          car.s = car.lane.length;
          car.speed = 0;
          return;
        }
        car.s -= car.lane.length;
        car.turn = this.curve(car.lane, to);
        car.next = null;
      }
    }
  }

  private curve(a: Lane, b: Lane): NonNullable<TrafficCar["turn"]> {
    const p = a.to;
    const q = b.from;
    const [u, v] = [this.heading(a), this.heading(b)];
    const k = cross(u, v);
    const gap = Math.hypot(q[0] - p[0], q[2] - p[2]);
    let mid: P3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    if (Math.abs(k) > 0.15) {
      const t = cross([q[0] - p[0], q[2] - p[2]], v) / k;
      if (t > 0 && t < gap * 2) mid = [p[0] + u[0] * t, mid[1], p[2] + u[1] * t];
    } else if (u[0] * v[0] + u[1] * v[1] < 0) {
      // Dead end: swing around.
      mid = [mid[0] + u[0] * 6, mid[1], mid[2] + u[1] * 6];
    }
    const length = (len3(sub3(mid, p)) + len3(sub3(q, mid)) + gap) / 2;
    return { p: [p, mid, q], length: Math.max(0.05, length), to: b, node: this.nodeAfter(a) };
  }

  private pose(car: TrafficCar) {
    let p: P3;
    let d: P3;
    if (car.turn) {
      const [a, b, c] = car.turn.p;
      const t = Math.min(1, car.s / car.turn.length);
      const m = 1 - t;
      p = [0, 1, 2].map((i) => m * m * a[i] + 2 * m * t * b[i] + t * t * c[i]) as P3;
      d = [0, 1, 2].map((i) => m * (b[i] - a[i]) + t * (c[i] - b[i])) as P3;
    } else {
      const { from, to, length } = car.lane;
      const t = Math.min(1, car.s / length);
      d = sub3(to, from);
      p = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    }
    [car.x, car.y, car.z] = p;
    const flat = Math.hypot(d[0], d[2]);
    if (flat > 1e-4) {
      car.yaw = -Math.atan2(d[2], d[0]);
      car.pitch = Math.atan2(d[1], flat);
    }
  }

  /** Free distance in front of a car. */
  private ahead(car: TrafficCar, obstacles: Obstacle[]) {
    const [fx, fz] = [Math.cos(car.yaw), -Math.sin(car.yaw)];
    let gap = Infinity;
    const check = (o: Obstacle, slack: number) => {
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      const along = dx * fx + dz * fz;
      if (along < 0.5 || along > 26 || Math.abs(o.y - car.y) > 2.5) return;
      if (Math.abs(dx * fz - dz * fx) > o.radius + slack) return;
      gap = Math.min(gap, along - 2.1 - o.radius);
    };
    for (const o of obstacles) check(o, 1.1);
    for (const c of this.cars) {
      if (c === car) continue;
      // Oncoming cars are in their own lane. After a long wait, drivers squeeze past.
      const same = Math.cos(c.yaw - car.yaw);
      if (same < -0.3 || (car.stuck > 9 && same < 0.9)) continue;
      check({ x: c.x, y: c.y, z: c.z, radius: 2.1 }, same > 0.8 ? -0.6 : 0);
    }
    return gap;
  }
}

/** A spot in the lane nearest to a point; used to start the player on a street. */
export const laneStart = (
  net: Network,
  near: V2,
  driveSide: TownSettings["driveSide"],
): { p: P3; yaw: number } | null => {
  let best: { p: P3; yaw: number } | null = null;
  let d = Infinity;
  for (const s of net.strips.values()) {
    if (s.length < 4) continue;
    const spec = ROAD_TYPES[s.edge.type];
    const offset = (spec.half / spec.lanes) * (spec.lanes - 0.5) * (driveSide === "right" ? 1 : -1);
    for (const t of [0.25, 0.5, 0.75]) {
      const p = stripPoint(s, t, offset);
      const k = Math.hypot(p[0] - near[0], p[2] - near[1]) + (s.level === "tunnel" ? 50 : 0);
      if (k < d) {
        d = k;
        best = { p, yaw: -Math.atan2(s.dir[1], s.dir[0]) };
      }
    }
  }
  return best;
};
