import { yawOf } from "../engine/Snapper";
import { floorsOf, levelsOf, storeysOf, type Storey } from "../geometry/buildings";
import { FURNITURE } from "../geometry/furniture";
import {
  emptyInterior,
  fromPart,
  innerRing,
  INNER,
  LIFT_SIZE,
  OPENINGS,
  OUTER,
  stairSize,
} from "../geometry/interior";
import {
  add,
  area,
  clamp,
  dist,
  dot,
  inRing,
  intersect,
  norm,
  sub,
  type Ring,
} from "../geometry/poly";
import { addPart } from "./insideOps";
import type { Building, BuildingStyle, Finish, Interior, PartList, V2 } from "./types";

// Furnished layouts to start from. Apartment and office buildings get shared
// stairwells, each with stairs and an elevator from the basement to the top,
// and an apartment or office at either side of it on every floor.

type Use =
  | "living"
  | "flat"
  | "kitchen"
  | "bedroom"
  | "bath"
  | "wc"
  | "office"
  | "meeting"
  | "shop"
  | "cafe"
  | "storage"
  | "laundry";
const CELLAR: Finish = {
  floor: "concrete",
  floorColor: "#a9a59c",
  paper: "plain",
  paperColor: "#dedad0",
};
const FINISH: Record<Use, Finish> = {
  living: { floor: "parquet", floorColor: "#b98a5a", paper: "panel", paperColor: "#e9dfc8" },
  flat: { floor: "parquet", floorColor: "#b98a5a", paper: "plain", paperColor: "#efe8d8" },
  kitchen: { floor: "checker", floorColor: "#dfe6e0", paper: "tiles", paperColor: "#dcebe4" },
  bedroom: { floor: "carpet", floorColor: "#9fb0c4", paper: "stripes", paperColor: "#dfe5ee" },
  bath: { floor: "tiles", floorColor: "#cfe0e4", paper: "tiles", paperColor: "#e8f2f4" },
  wc: { floor: "tiles", floorColor: "#cfe0e4", paper: "tiles", paperColor: "#e8f2f4" },
  office: { floor: "carpet", floorColor: "#8f9aa3", paper: "plain", paperColor: "#eef0ee" },
  meeting: { floor: "boards", floorColor: "#a5794e", paper: "wood", paperColor: "#c9a77a" },
  shop: { floor: "tiles", floorColor: "#e4ddcd", paper: "plain", paperColor: "#f4efe4" },
  cafe: { floor: "boards", floorColor: "#9a6a42", paper: "bricks", paperColor: "#c98a6a" },
  storage: CELLAR,
  laundry: { floor: "tiles", floorColor: "#c3cdd0", paper: "tiles", paperColor: "#e8f2f4" },
};
const STAIRWELL: Finish = {
  floor: "marble",
  floorColor: "#cfc8b8",
  paper: "panel",
  paperColor: "#dfe3d6",
};
/** Along the back wall, along the far side wall, and in the middle. */
const SETS: Record<Use, [string[], string[], string[]]> = {
  living: [["sofa", "floorlamp"], ["tv", "bookcase"], ["rug"]],
  flat: [["fridge", "counter", "sink", "stove"], ["sofa", "tv", "bookcase"], ["table"]],
  kitchen: [["fridge", "counter", "sink", "stove"], ["plant"], ["table"]],
  bedroom: [["nightstand", "bed", "nightstand"], ["wardrobe", "dresser"], []],
  bath: [["toilet", "basin", "shower"], ["bath"], []],
  wc: [["toilet", "basin"], [], []],
  office: [["desk", "desk", "desk"], ["filing", "bookcase"], []],
  meeting: [["plant"], ["tv"], ["meeting"]],
  shop: [["goods", "goods", "goods", "goods"], ["goods", "goods"], ["checkout"]],
  cafe: [["fridge", "counter", "sink", "stove"], ["cafe"], ["cafe"]],
  storage: [["filing", "bookcase", "bookcase", "wardrobe"], ["wardrobe", "filing"], []],
  laundry: [["washer", "washer", "sink", "counter"], [], []],
};
const HOME: BuildingStyle[] = ["house", "plaster", "brick", "spaceage", "cyberpunk"];

const size = (r: Ring) => Math.abs(area(r));

/** A floor seen from the street: u runs along the front, v into the building. */
type Plan = {
  ring: Ring;
  W: number;
  depth: number;
  at: (u: number, v: number) => V2;
  yaw: Record<"front" | "back" | "left" | "right", number>;
};
const planOf = (s: Storey, street: V2): Plan => {
  const ring = innerRing(s);
  // The front is the longest of the sides that face the street.
  const [f] = ring
    .map((p, k): [V2, V2] => [p, ring[(k + 1) % ring.length]])
    .map(([p, q]) => ({ p, d: norm(sub(q, p)), l: dist(p, q) }))
    .map((e) => ({ ...e, out: [e.d[1], -e.d[0]] as V2 }))
    .sort((e, g) => dot(g.out, street) * g.l - dot(e.out, street) * e.l);
  const into: V2 = [-f.out[0], -f.out[1]];
  return {
    ring,
    W: f.l,
    depth: Math.max(...ring.map((p) => dot(sub(p, f.p), into))),
    at: (u, v) => add(add(f.p, f.d, u), into, v),
    yaw: {
      front: yawOf(f.out),
      back: yawOf(into),
      right: yawOf(f.d),
      left: yawOf([-f.d[0], -f.d[1]]),
    },
  };
};

/** Puts things on one floor. `at` and `side` may be a mirrored copy of the floor's own. */
class Floor {
  constructor(
    private readonly i: Interior,
    readonly level: number,
    readonly at: Plan["at"],
    private readonly yaw: Plan["yaw"],
    /** The way things at the far side wall face. */
    private readonly side: number,
  ) {}

  put(list: PartList, p: object) {
    addPart(this.i, list, { level: this.level, ...p } as never);
  }
  box(u: number, v: number, w: number, d: number): Ring {
    return [this.at(u, v), this.at(u + w, v), this.at(u + w, v + d), this.at(u, v + d)];
  }
  room(finish: Finish, points: Ring) {
    this.put("rooms", { points, ...finish });
  }
  opening(kind: keyof typeof OPENINGS, u: number, v: number, ry: number, color = "#f2efe6") {
    const [x, z] = this.at(u, v);
    this.put("openings", { x, z, ry, kind, width: OPENINGS[kind].width, color });
  }
  item(kind: string, u: number, v: number, ry = this.yaw.front) {
    const [x, z] = this.at(u, v);
    this.put("items", { kind, x, y: 0, z, ry, color: FURNITURE[kind].color });
  }
  /** Furniture along two walls of a box that starts at (u, v). */
  furnish(use: Use, u: number, v: number, w: number, d: number, sideDoor = -9) {
    const [back, side, middle] = SETS[use];
    let run = u + 0.25;
    for (const kind of back) {
      const [dd, ww] = FURNITURE[kind].size;
      if (run + ww > u + w - 0.1 || dd > d * 0.62) continue;
      this.item(kind, run + ww / 2, v + d - dd / 2 - 0.08);
      run += ww + (kind === "desk" ? 0.7 : 0.06);
    }
    let down = v + d - Math.max(0, ...back.map((k) => FURNITURE[k].size[0])) - 0.5;
    for (const kind of side) {
      const [dd, ww] = FURNITURE[kind].size;
      // Not in front of a door in that wall.
      if (down > sideDoor - 0.7 && down - ww < sideDoor + 0.7) down = sideDoor - 0.7;
      if (down - ww < v + 0.9 || dd > w * 0.4) continue;
      this.item(kind, u + w - dd / 2 - 0.08, down - ww / 2, this.side);
      down -= ww + 0.1;
    }
    for (const kind of middle) {
      const [dd, ww] = FURNITURE[kind].size;
      if (w > ww + 1.6 && d > dd + 2.4) this.item(kind, u + w / 2, v + d * 0.42);
    }
    const strip = ["office", "shop", "storage", "laundry"].includes(use);
    this.item(strip ? "striplight" : "pendant", u + w / 2, v + d / 2);
  }
}

// ---------- shared stairwells ----------

/** Width of a stairwell, and of the landing in front of its stairs. */
const WELL = 4.4;
const LANDING = 1.7;
/** An apartment or office beside it is at least this wide. */
const UNIT = 3;
/** One stairwell for about this much of the front. */
const SECTION = 15;
const LOBBY = 2.3;
/** Buildings with more floors than this share stairs and elevators. */
const SHARED = 3;

const flights = (b: Building) =>
  Math.max(...levelsOf(b).map((l) => stairSize("turn", floorsOf(b)[l]!.h)[0])) + 0.05;
/** Width and depth of a stairwell in this building. */
export const wellSize = (b: Building): V2 => [WELL, flights(b) + LANDING];

/** Stairs and an elevator through every floor. The middle of the well's front is at (u, v). */
const addWell = (b: Building, i: Interior, at: Plan["at"], yaw: Plan["yaw"], color: string) => {
  const levels = levelsOf(b);
  const deep = flights(b) + LANDING;
  for (const level of levels) {
    const f = new Floor(i, level, at, yaw, yaw.left);
    f.room(STAIRWELL, f.box(-WELL / 2, 0, WELL, deep));
    const s = floorsOf(b)[level]!;
    if (floorsOf(b)[level + 1]) {
      const [l, w] = stairSize("turn", s.h);
      const [x, z] = at(-WELL / 2 + 0.08 + w / 2, LANDING + l / 2);
      f.put("stairs", { x, z, ry: yaw.back, kind: "turn", color: "#cfc9bd" });
    }
    f.item("striplight", 0, LANDING / 2, yaw.front);
  }
  const [x, z] = at(WELL / 2 - LIFT_SIZE / 2, deep - LIFT_SIZE / 2 + INNER / 2);
  const [from, to] = [levels[0], levels[levels.length - 1]];
  addPart(i, "lifts", { from, to, x, z, ry: yaw.front, color });
};

/** Puts a stairwell with a door on every floor at a place. `ry` turns its front, which is at +x. */
export const addStairwell = (b: Building, i: Interior, o: { x: number; z: number; ry: number }) => {
  const [, deep] = wellSize(b);
  const at = (u: number, v: number) => fromPart(o, [deep / 2 - v, -u]);
  const turn = (k: number) => o.ry + (k * Math.PI) / 2;
  const yaw = { front: turn(0), back: turn(2), left: turn(3), right: turn(1) };
  addWell(b, i, at, yaw, "#b98a54");
  for (const level of levelsOf(b))
    new Floor(i, level, at, yaw, yaw.left).opening("double", 0, 0, yaw.front);
};
/** Whether a stairwell there is inside the building on all floors, and clear of pools. */
export const wellFits = (b: Building, ring: Ring) =>
  levelsOf(b).every((l) => {
    const room = innerRing(floorsOf(b)[l]!);
    const cut = intersect([[ring]], [[room]])[0]?.[0];
    const wet = b.interior?.pools.some(
      (p) => (p.level === l || p.level === l + 1) && intersect([[ring]], [[p.points]]).length,
    );
    return !wet && !!cut && Math.abs(size(cut) - size(ring)) < 0.3;
  });

/** Homes and workplaces in layers, which share their way up. */
export const sharesStairs = (b: Building) =>
  b.style !== "warehouse" && storeysOf(b).length >= SHARED && !!sections(b, [0, 1]);

/** Where the stairwells go, if the building is a box that has room for them. */
const sections = (b: Building, street: V2) => {
  const storeys = storeysOf(b);
  if (!storeys.length || storeys[0].y > 0.5) return null;
  const plan = planOf(storeys[0], street);
  const same = storeys.every(
    (s) =>
      s.ring.length === storeys[0].ring.length &&
      s.ring.every((p, k) => dist(p, storeys[0].ring[k]) < 0.05),
  );
  const deep = flights(b) + LANDING;
  const { W, depth, ring } = plan;
  if (!same || Math.abs(size(ring) - W * depth) > 0.5) return null;
  if (depth < deep + 1.4 || W < WELL + UNIT) return null;
  return { plan, deep, n: clamp(Math.floor(W / SECTION), 1, 8) };
};

const sharedLayout = (b: Building, street: V2): Interior | null => {
  const found = sharesStairs(b) && sections(b, street);
  if (!found) return null;
  const { plan, deep, n } = found;
  const { at, yaw, W, depth } = plan;
  const i = emptyInterior();
  const home = HOME.includes(b.style);
  const wide = W / n;
  const two = (wide - WELL) / 2 >= UNIT;
  const S = two ? (wide - WELL) / 2 : wide - WELL;
  /** How deep the rooms in front of the stairwells are, and where the back rooms begin. */
  const F = depth - deep;
  const T = F + LANDING;
  for (let k = 0; k < n; k++) {
    const c0 = k * wide + (two ? S : 0);
    const c1 = c0 + WELL;
    const middle = (c0 + c1) / 2;
    addWell(b, i, (u, v) => at(middle + u, F + v), yaw, home ? "#b98a54" : "#8f9ba3");
    const l0 = two ? middle - LOBBY / 2 : c0;
    for (const level of levelsOf(b)) {
      const s = floorsOf(b)[level]!;
      const street = level === 0;
      if (street) {
        const f = new Floor(i, level, at, yaw, yaw.left);
        f.room(STAIRWELL, f.box(l0, 0, LOBBY, F));
        f.opening(home ? "double" : "glassdoor", l0 + LOBBY / 2, -OUTER / 2, yaw.front);
        f.opening("arch", l0 + LOBBY / 2, F, yaw.front);
        f.item("striplight", l0 + LOBBY / 2, F / 2, yaw.right);
      }
      for (const sign of two ? [-1, 1] : [1]) {
        // From the stairwell outwards, so that both sides are each other's mirror image.
        const f = new Floor(
          i,
          level,
          (u, v) => (sign > 0 ? at(c1 + u, v) : at(c0 - u, v)),
          yaw,
          sign > 0 ? yaw.left : yaw.right,
        );
        /** How far the unit reaches in front of the stairwell. */
        const nib = street ? (sign > 0 ? c1 - l0 - LOBBY : l0 - c0) : two ? WELL / 2 : WELL;
        const shop = street && b.shop;
        const main: Use =
          level < 0
            ? sign > 0
              ? "storage"
              : "laundry"
            : shop
              ? b.style === "office" || b.style === "glass"
                ? "cafe"
                : "shop"
              : home
                ? "flat"
                : "office";
        const end = level < 0 ? depth : T;
        const ring: Ring = [f.at(-nib, 0), f.at(S, 0), f.at(S, end), f.at(0, end)];
        if (nib > 0.05) ring.push(f.at(0, F), f.at(-nib, F));
        else ring[0] = f.at(0, 0);
        f.room(FINISH[main], ring);
        f.opening("door", 0, F + LANDING / 2, yaw.right, level < 0 ? "#8b9196" : "#8a5a3a");

        let doors = 0.3;
        if (level >= 0) {
          const bath = S >= 4.6 ? 2.1 : 0;
          const rear: Use = home && !shop ? "bedroom" : shop ? "office" : "meeting";
          if (bath) {
            const use: Use = home && !shop ? "bath" : "wc";
            f.room(FINISH[use], f.box(0, T, bath, depth - T));
            f.opening("door", bath - 0.75, T, yaw.front);
            f.furnish(use, 0, T, bath, depth - T);
          }
          f.room(FINISH[rear], f.box(bath, T, S - bath, depth - T));
          f.opening("door", bath + 0.75, T, yaw.front);
          f.furnish(rear, bath, T, S - bath, depth - T);
          if (s.h > 2.6) f.opening("window", (bath + S) / 2, depth + OUTER / 2, yaw.back);
          doors = bath + 1.4;
        }
        f.furnish(main, doors, 0.2, S - doors, end - 0.2 - INNER / 2);
        if (level < 0 || s.h <= 2.6) continue;
        // Windows along the front, and a shop's own door.
        const from = shop ? 2.3 - Math.min(nib, 1) : -nib;
        if (shop && S + nib > 2.4) f.opening("glassdoor", from - 1.1, -OUTER / 2, yaw.front);
        const gap = S - from;
        const many = Math.max(1, Math.floor(gap / 3.1));
        for (let w = 0; w < many; w++) {
          const kind = gap / many < 3 ? "window" : shop ? "tall" : "wide";
          if (gap / many > OPENINGS[kind].width + 0.2)
            f.opening(kind, from + ((w + 0.5) * gap) / many, -OUTER / 2, yaw.front);
        }
      }
    }
  }
  return i;
};

// ---------- one household ----------

const simpleLayout = (b: Building, street: V2): Interior => {
  const i = emptyInterior();
  const levels = levelsOf(b);
  const count = storeysOf(b).length;
  for (const level of levels) {
    const s = floorsOf(b)[level]!;
    const { ring, W, depth, at, yaw } = planOf(s, street);
    const inside = (r: Ring) => {
      const k = intersect([[r]], [[ring]])[0]?.[0];
      return !!k && Math.abs(size(k) - size(r)) < 0.05;
    };
    const f = new Floor(i, level, at, yaw, yaw.left);

    const home = HOME.includes(b.style) && !(level === 0 && b.shop);
    const main: Use =
      level < 0
        ? "storage"
        : level === 0 && b.shop
          ? b.style === "office" || b.style === "glass"
            ? "cafe"
            : "shop"
          : home
            ? "living"
            : "office";
    i.base[level] = FINISH[main];

    // Openings in the middle of the outer wall.
    const wall = OUTER / 2;
    const door = level === 0 && s.y < 0.5 ? (b.shop ? "glassdoor" : "door") : null;
    const u0 = Math.min(W * 0.3, W / 2);
    const clear = level >= 0 && s.h > 2.6;
    if (door && W > OPENINGS[door].width + 0.3) f.opening(door, u0, -wall, yaw.front);
    else if (!door && clear && W > 3) f.opening("window", u0, -wall, yaw.front);

    // Stairs in the back corner, the elevator next to them.
    const [sl, sw] = stairSize("turn", s.h);
    const stairs = { u: sl / 2 + 0.05, v: depth - sw / 2 - 0.05 };
    const box = (u: number, v: number, du: number, dv: number) =>
      f.box(u - du / 2, v - dv / 2, du, dv);
    const fitsStairs =
      levels.length > 1 && depth > sw + 1.3 && inside(box(stairs.u, stairs.v, sl, sw));
    let used = 0;
    if (fitsStairs) {
      used = sl + 1.15;
      const [x, z] = at(stairs.u, stairs.v);
      // They start and end on the side away from the corner.
      if (floorsOf(b)[level + 1])
        f.put("stairs", { x, z, ry: yaw.left, kind: "turn", color: "#a87b4f" });
    }
    const liftU = used + LIFT_SIZE / 2 + 0.05;
    const liftV = depth - LIFT_SIZE / 2 + INNER / 2;
    if (count > 3 && inside(box(liftU, liftV - 0.1, LIFT_SIZE, LIFT_SIZE - 0.25))) {
      if (level === levels[0]) {
        const [x, z] = at(liftU, liftV);
        const to = levels[levels.length - 1];
        addPart(i, "lifts", { from: level, to, x, z, ry: yaw.front, color: "#b98a54" });
      }
      used = liftU + LIFT_SIZE / 2 + 0.2;
    }

    if (Math.abs(size(ring) - W * depth) >= 0.5) {
      const middle = at(W / 2, depth / 2);
      if (inRing(middle, ring)) f.item("pendant", W / 2, depth / 2, 0);
      continue;
    }
    const split = depth * 0.52;
    const backW = W - used;
    const uses: [Use, Use] =
      level < 0
        ? ["laundry", "storage"]
        : home
          ? level
            ? ["bedroom", "bath"]
            : ["kitchen", "bath"]
          : level === 0 && b.shop
            ? ["office", "bath"]
            : ["meeting", "office"];
    const back = backW > 2.6 && depth > 6;
    if (back) {
      f.room(FINISH[uses[0]], f.box(used, split, backW, depth - split));
      f.opening("door", used + Math.min(0.9, backW / 2), split, yaw.front);
      f.furnish(uses[0], used, split, backW, depth - split);
      if (clear) f.opening("window", used + backW / 2, depth + wall, yaw.back);
    }
    let front = W;
    if (W > 11 && depth > 6) {
      const w = uses[1] === "bath" ? 2.8 : 4;
      front = W - w;
      f.room(FINISH[uses[1]], f.box(front, 0, w, split));
      f.opening("door", front, split / 2, yaw.left);
      f.furnish(uses[1], front, 0, w, split);
    }
    // The open room keeps the way from the front door to the stairs and the other doors free.
    const from = Math.max(u0 + 0.9, used && used + (back ? 1.5 : 0));
    const deep = back ? split - INNER : depth;
    f.furnish(main, from, 0.2, front - from, deep - 0.2, front < W ? split / 2 : undefined);
    if (clear && front - u0 > 4.5)
      f.opening(door && b.shop ? "tall" : "wide", (u0 + front) / 2 + 1, -wall, yaw.front);
  }
  return i;
};

/**
 * A first layout with doors, windows, stairs and furniture, from the basement
 * to the top. `street` points from the building to its street, in the
 * building's space.
 */
export const starterInterior = (b: Building, street: V2): Interior =>
  sharedLayout(b, street) ?? simpleLayout(b, street);
