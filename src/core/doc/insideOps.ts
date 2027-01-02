import {
  innerRing,
  INNER,
  LIFT_SIZE,
  OPENINGS,
  isOuter,
  OUTER,
  stairSize,
  emptyInterior,
} from "../geometry/interior";
import { storeysOf, type Storey } from "../geometry/buildings";
import { FURNITURE } from "../geometry/furniture";
import { add, dist, dot, intersect, norm, sub, type Ring } from "../geometry/poly";
import { yawOf } from "../engine/Snapper";
import {
  newId,
  PART_LISTS,
  type Building,
  type BuildingStyle,
  type Finish,
  type Interior,
  type OpeningKind,
  type PartList,
  type PartOf,
  type TownDoc,
  type V2,
} from "./types";

/** Changes the inside of a building, and gives it one if it has none. */
export const editInside = (doc: TownDoc, id: string, change: (i: Interior) => void) => {
  const b = doc.objects.find((o) => o.id === id);
  if (b?.type !== "building") return;
  b.interior ??= emptyInterior();
  change(b.interior);
};

export const addPart = <K extends PartList>(i: Interior, list: K, part: Omit<PartOf[K], "id">) => {
  const id = newId("i");
  (i[list] as { id: string }[]).push({ ...part, id });
  return id;
};

/** A part and the list it is in. */
export const findPart = (b: Building | undefined, id: string) => {
  for (const list of PART_LISTS) {
    const part = b?.interior?.[list].find((p) => p.id === id);
    if (part) return { list, part };
  }
  return null;
};

export const movePart = (list: PartList, p: PartOf[PartList], dx: number, dz: number) => {
  if (list === "rooms" || list === "walls") {
    for (const q of (p as { points: V2[] }).points) {
      q[0] += dx;
      q[1] += dz;
    }
  } else {
    (p as { x: number }).x += dx;
    (p as { z: number }).z += dz;
  }
};

/** What is drawn of a room: the part inside the outer walls. */
export const fitRoom = (s: Storey, ring: Ring): Ring | null =>
  intersect([[ring]], [[innerRing(s)]])[0]?.[0] ?? null;

/** Puts a copy of a floor on another one. Stairs and elevators stay as they are. */
export const copyLevel = (b: Building, from: number, to: number) => {
  const i = b.interior;
  if (!i || from === to) return;
  const s = storeysOf(b)[from];
  for (const list of ["rooms", "walls", "openings", "items", "posters"] as const) {
    const parts = i[list] as { id: string; level: number }[];
    const copies = parts
      .filter((p) => p.level === from)
      .map((p) => {
        // Plain copies: the originals may be drafts.
        const copy = { ...JSON.parse(JSON.stringify(p)), id: newId("i"), level: to };
        // Street doors would open into the air, so they become windows.
        if (
          list === "openings" &&
          to > 0 &&
          s &&
          isOuter(s, copy) &&
          !OPENINGS[copy.kind as OpeningKind].sill
        )
          copy.kind = copy.width > 2 ? "wide" : "window";
        return copy as { id: string; level: number };
      });
    (i[list] as { id: string; level: number }[]) = [
      ...parts.filter((p) => p.level !== to),
      ...copies,
    ];
  }
  if (i.base[from]) i.base[to] = { ...i.base[from] };
};

// ---------- a layout to start from ----------

type Use = "living" | "kitchen" | "bedroom" | "bath" | "office" | "meeting" | "shop" | "cafe";
const FINISH: Record<Use, Finish> = {
  living: { floor: "parquet", floorColor: "#b98a5a", paper: "panel", paperColor: "#e9dfc8" },
  kitchen: { floor: "checker", floorColor: "#dfe6e0", paper: "tiles", paperColor: "#dcebe4" },
  bedroom: { floor: "carpet", floorColor: "#9fb0c4", paper: "stripes", paperColor: "#dfe5ee" },
  bath: { floor: "tiles", floorColor: "#cfe0e4", paper: "tiles", paperColor: "#e8f2f4" },
  office: { floor: "carpet", floorColor: "#8f9aa3", paper: "plain", paperColor: "#eef0ee" },
  meeting: { floor: "boards", floorColor: "#a5794e", paper: "wood", paperColor: "#c9a77a" },
  shop: { floor: "tiles", floorColor: "#e4ddcd", paper: "plain", paperColor: "#f4efe4" },
  cafe: { floor: "boards", floorColor: "#9a6a42", paper: "bricks", paperColor: "#c98a6a" },
};
/** Along the back wall, along the left wall, and in the middle. */
const SETS: Record<Use, [string[], string[], string[]]> = {
  living: [["sofa", "floorlamp"], ["tv", "bookcase"], ["rug"]],
  kitchen: [["fridge", "counter", "sink", "stove"], ["plant"], ["table"]],
  bedroom: [["nightstand", "bed", "nightstand"], ["wardrobe", "dresser"], []],
  bath: [["toilet", "basin", "shower"], ["bath"], []],
  office: [["desk", "desk", "desk"], ["filing", "bookcase"], []],
  meeting: [["plant"], ["tv"], ["meeting"]],
  shop: [["goods", "goods", "goods", "goods"], ["goods", "goods"], ["checkout"]],
  cafe: [["fridge", "counter", "sink", "stove"], ["cafe"], ["cafe"]],
};
const HOME: BuildingStyle[] = ["house", "plaster", "brick", "spaceage", "cyberpunk"];

/**
 * A first layout: a front door towards the street, stairs on every floor, an
 * elevator in taller buildings, and furnished rooms with doors and windows.
 * `street` points from the building to its street, in the building's space.
 */
export const starterInterior = (b: Building, street: V2): Interior => {
  const i = emptyInterior();
  const storeys = storeysOf(b);
  storeys.forEach((s, level) => {
    const ring = innerRing(s);
    // The front is the longest of the sides that face the street.
    const fronts = ring
      .map((p, k): [V2, V2] => [p, ring[(k + 1) % ring.length]])
      .map(([p, q]) => ({ p, q, d: norm(sub(q, p)), l: dist(p, q) }))
      .map((f) => ({ ...f, out: [f.d[1], -f.d[0]] as V2 }))
      .sort((f, g) => dot(g.out, street) * g.l - dot(f.out, street) * f.l);
    const f = fronts[0];
    const into: V2 = [-f.out[0], -f.out[1]];
    const depth = Math.max(...ring.map((p) => dot(sub(p, f.p), into)));
    const W = f.l;
    const at = (u: number, v: number): V2 => add(add(f.p, f.d, u), into, v);
    const yaw = {
      front: yawOf(f.out),
      back: yawOf(into),
      right: yawOf(f.d),
      left: yawOf([-f.d[0], -f.d[1]]),
    };
    const inside = (r: Ring) => {
      const k = intersect([[r]], [[ring]])[0]?.[0];
      return !!k && Math.abs(size(k) - size(r)) < 0.05;
    };
    const put = (list: PartList, p: object) => void addPart(i, list, { level, ...p } as never);

    const home = HOME.includes(b.style) && !(level === 0 && b.shop);
    const main: Use =
      level === 0 && b.shop
        ? b.style === "office" || b.style === "glass"
          ? "cafe"
          : "shop"
        : home
          ? "living"
          : "office";
    i.base[level] = FINISH[main];

    // Openings in the middle of the outer wall.
    const opening = (kind: keyof typeof OPENINGS, u: number, v: number, ry: number) => {
      const [x, z] = at(u, v);
      put("openings", { x, z, ry, kind, width: OPENINGS[kind].width, color: "#f2efe6" });
    };
    const wall = OUTER / 2;
    const door = level === 0 && s.y < 0.5 ? (b.shop ? "glassdoor" : "door") : null;
    const u0 = Math.min(W * 0.3, W / 2);
    const clear = s.h > 2.6;
    if (door && W > OPENINGS[door].width + 0.3) opening(door, u0, -wall, yaw.front);
    else if (!door && clear && W > 3) opening("window", u0, -wall, yaw.front);

    // Stairs in the back corner, the elevator next to them.
    const [sl, sw] = stairSize("turn", s.h);
    const stairs = { u: sl / 2 + 0.05, v: depth - sw / 2 - 0.05 };
    const box = (u: number, v: number, du: number, dv: number): Ring => [
      at(u - du / 2, v - dv / 2),
      at(u + du / 2, v - dv / 2),
      at(u + du / 2, v + dv / 2),
      at(u - du / 2, v + dv / 2),
    ];
    const above = storeys[level + 1];
    const fitsStairs =
      storeys.length > 1 && depth > sw + 1.3 && inside(box(stairs.u, stairs.v, sl, sw));
    let used = 0;
    if (fitsStairs) {
      used = sl + 1.15;
      const [x, z] = at(stairs.u, stairs.v);
      // They start and end on the side away from the corner.
      if (above) put("stairs", { x, z, ry: yaw.left, kind: "turn", color: "#a87b4f" });
    }
    const liftU = used + LIFT_SIZE / 2 + 0.05;
    const liftV = depth - LIFT_SIZE / 2 + INNER / 2;
    if (storeys.length > 3 && inside(box(liftU, liftV - 0.1, LIFT_SIZE, LIFT_SIZE - 0.25))) {
      if (level === 0) {
        const [x, z] = at(liftU, liftV);
        i.lifts.push({
          id: newId("i"),
          from: 0,
          to: storeys.length - 1,
          x,
          z,
          ry: yaw.front,
          color: "#b98a54",
        });
      }
      used = liftU + LIFT_SIZE / 2 + 0.2;
    }

    /** Places furniture along two walls of a box that starts at (u, v). */
    const furnish = (use: Use, u: number, v: number, w: number, d: number, sideDoor = -9) => {
      const [back, side, middle] = SETS[use];
      const item = (kind: string, p: V2, ry: number) => {
        put("items", { kind, x: p[0], y: 0, z: p[1], ry, color: FURNITURE[kind].color });
      };
      let run = u + 0.25;
      for (const kind of back) {
        const [dd, ww] = FURNITURE[kind].size;
        if (run + ww > u + w - 0.1 || dd > d * 0.62) continue;
        item(kind, at(run + ww / 2, v + d - dd / 2 - 0.08), yaw.front);
        run += ww + (kind === "desk" ? 0.7 : 0.06);
      }
      let down = v + d - Math.max(0, ...back.map((k) => FURNITURE[k].size[0])) - 0.5;
      for (const kind of side) {
        const [dd, ww] = FURNITURE[kind].size;
        // Not in front of a door in that wall.
        if (down > sideDoor - 0.7 && down - ww < sideDoor + 0.7) down = sideDoor - 0.7;
        if (down - ww < v + 0.9 || dd > w * 0.4) continue;
        item(kind, at(u + w - dd / 2 - 0.08, down - ww / 2), yaw.left);
        down -= ww + 0.1;
      }
      for (const kind of middle) {
        const [dd, ww] = FURNITURE[kind].size;
        if (w > ww + 1.6 && d > dd + 2.4) item(kind, at(u + w / 2, v + d * 0.42), yaw.front);
      }
      item(
        use === "office" || use === "shop" ? "striplight" : "pendant",
        at(u + w / 2, v + d / 2),
        yaw.front,
      );
    };
    const room = (use: Use, u: number, v: number, w: number, d: number) =>
      put("rooms", { points: box(u + w / 2, v + d / 2, w, d), ...FINISH[use] });

    const square = Math.abs(size(ring) - W * depth) < 0.5;
    if (!square) {
      const c = at(W / 2, depth / 2);
      put("items", {
        kind: "pendant",
        x: c[0],
        y: 0,
        z: c[1],
        ry: 0,
        color: FURNITURE.pendant.color,
      });
      return;
    }
    const split = depth * 0.52;
    const backW = W - used;
    const uses: [Use, Use] = home
      ? level
        ? ["bedroom", "bath"]
        : ["kitchen", "bath"]
      : level === 0 && b.shop
        ? ["office", "bath"]
        : ["meeting", "office"];
    const back = backW > 2.6 && depth > 6;
    if (back) {
      room(uses[0], used, split, backW, depth - split);
      opening("door", used + Math.min(0.9, backW / 2), split, yaw.front);
      furnish(uses[0], used, split, backW, depth - split);
      if (clear) opening("window", used + backW / 2, depth + wall, yaw.back);
    }
    let front = W;
    if (W > 11 && depth > 6) {
      const w = uses[1] === "bath" ? 2.8 : 4;
      front = W - w;
      room(uses[1], front, 0, w, split);
      opening("door", front, split / 2, yaw.left);
      furnish(uses[1], front, 0, w, split);
    }
    // The open room keeps the way from the front door to the stairs and the other doors free.
    const from = Math.max(u0 + 0.9, used && used + (back ? 1.5 : 0));
    const deep = back ? split - INNER : depth;
    furnish(main, from, 0.2, front - from, deep - 0.2, front < W ? split / 2 : undefined);
    if (clear && front - u0 > 4.5)
      opening(door && b.shop ? "tall" : "wide", (u0 + front) / 2 + 1, -wall, yaw.front);
  });
  return i;
};

const size = (r: Ring) => {
  let s = 0;
  for (let k = 0; k < r.length; k++) {
    const [p, q] = [r[k], r[(k + 1) % r.length]];
    s += p[0] * q[1] - p[1] * q[0];
  }
  return Math.abs(s / 2);
};
