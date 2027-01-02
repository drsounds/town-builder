import type { Region } from "../geometry/ground";
import {
  area,
  dist,
  inMulti,
  intersect,
  norm,
  perp,
  project,
  sub,
  subtract,
  type Ring,
} from "../geometry/poly";
import { edgeLevel, nodePos } from "../geometry/network";
import { rectFootprint } from "../geometry/objects";
import { yawOf } from "../engine/Snapper";
import {
  IDENTITY,
  newId,
  ROAD_TYPES,
  type Building,
  type BuildingStyle,
  type NewObject,
  type RoofType,
  type TownDoc,
  type TownObject,
  type V2,
} from "./types";

export const addObject = (doc: TownDoc, o: NewObject): string => {
  const id = newId("o");
  doc.objects.push({ ...o, id } as TownObject);
  return id;
};

/** First free name like "node-3". */
export const freeName = (doc: TownDoc, base: string) => {
  const taken = new Set(doc.objects.map((o) => o.name));
  for (let i = 1; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
};

/** A building's outline on the map. */
export const footprintWorld = (b: Building): Ring => {
  const [c, s] = [Math.cos(b.ry), Math.sin(b.ry)];
  return b.footprint.map(([x, z]): V2 => [
    b.x + x * b.sx * c + z * b.sz * s,
    b.z - x * b.sx * s + z * b.sz * c,
  ]);
};

export type BuildingLook = Pick<
  Building,
  "style" | "floors" | "roof" | "shop" | "color" | "roofColor"
>;

export const PALETTES: Record<
  BuildingStyle,
  { walls: string[]; roofs: string[]; floors: [number, number]; roof: RoofType[] }
> = {
  brick: {
    walls: ["#b5654a", "#a65440", "#c98a62", "#8f4f42"],
    roofs: ["#5b5550", "#6e4a3e"],
    floors: [3, 6],
    roof: ["flat", "gable"],
  },
  plaster: {
    walls: ["#e3c98f", "#d9a77b", "#e8ddc4", "#b9c7b2", "#d99c8c"],
    roofs: ["#9a4f3a", "#57504a"],
    floors: [3, 6],
    roof: ["hip", "gable"],
  },
  office: {
    walls: ["#cfcac0", "#a9b3b8", "#d8cdb9"],
    roofs: ["#70736f"],
    floors: [5, 11],
    roof: ["flat"],
  },
  glass: {
    walls: ["#9cc3d8", "#a8ccc8", "#8fa9c9"],
    roofs: ["#5c6468"],
    floors: [8, 16],
    roof: ["flat"],
  },
  warehouse: {
    walls: ["#b9bdb8", "#8fa3a8", "#c2a984"],
    roofs: ["#7d8082"],
    floors: [1, 2],
    roof: ["flat", "gable"],
  },
  house: {
    walls: ["#e7e0cf", "#c9544a", "#e0b95a", "#8fb0b8", "#dfe6e0"],
    roofs: ["#7a4435", "#4f4b49", "#8a5a42"],
    floors: [1, 2],
    roof: ["gable", "hip"],
  },
};

export type Mix = "downtown" | "old-town" | "houses" | "industry";
export const MIXES: Record<
  Mix,
  {
    label: string;
    styles: BuildingStyle[];
    width: [number, number];
    depth: [number, number];
    gap: [number, number];
    setback: number;
  }
> = {
  downtown: {
    label: "Downtown",
    styles: ["office", "glass", "brick", "office"],
    width: [14, 24],
    depth: [13, 18],
    gap: [0, 3],
    setback: 0.6,
  },
  "old-town": {
    label: "Old town",
    styles: ["brick", "plaster", "plaster"],
    width: [10, 17],
    depth: [10, 13],
    gap: [0, 0],
    setback: 0.4,
  },
  houses: {
    label: "Houses",
    styles: ["house"],
    width: [8, 12],
    depth: [8, 10],
    gap: [5, 10],
    setback: 5,
  },
  industry: {
    label: "Industry",
    styles: ["warehouse", "warehouse", "brick"],
    width: [18, 32],
    depth: [15, 22],
    gap: [4, 9],
    setback: 3,
  },
};

const between = (r: [number, number], rnd: () => number) => r[0] + (r[1] - r[0]) * rnd();
const pick = <T>(list: T[], rnd: () => number) => list[Math.floor(rnd() * list.length)];

export const randomLook = (style: BuildingStyle, rnd: () => number): BuildingLook => {
  const p = PALETTES[style];
  return {
    style,
    floors: Math.round(between(p.floors, rnd)),
    roof: pick(p.roof, rnd),
    shop: style !== "house" && style !== "warehouse" && rnd() > 0.4,
    color: pick(p.walls, rnd),
    roofColor: pick(p.roofs, rnd),
  };
};

/** Lines an enclosure's streets with buildings. Returns how many fitted. */
export const autoBuild = (
  doc: TownDoc,
  region: Region,
  mix: Mix,
  rnd: () => number = Math.random,
): number => {
  if (!region.loop) return 0;
  const spec = MIXES[mix];
  const ring = region.loop.ring;
  const sides = ring
    .map((p, i) => [p, ring[(i + 1) % ring.length]] as const)
    .filter(([a, b]) => dist(a, b) > spec.width[0])
    .sort((s, t) => dist(...t) - dist(...s));
  const placed = doc.objects
    .filter((o): o is Building => o.type === "building")
    .map(footprintWorld);
  // Nothing may stand through a skyroad, or in a cutting. Above a tunnel is fine.
  const spans = Object.values(doc.edges).flatMap((e) => {
    const [m, n] = [doc.nodes[e.a], doc.nodes[e.b]];
    const level = edgeLevel(m, n);
    const { half, sidewalk } = ROAD_TYPES[e.type];
    return level === "sky" || level === "cutting"
      ? [{ a: nodePos(m), b: nodePos(n), reach: half + sidewalk + 1 }]
      : [];
  });
  let count = 0;
  const fits = (r: Ring, toWalk: number) =>
    r.every((p) => inMulti(p, region.poly)) &&
    !placed.some(
      (q) => intersect([[r]], [[q]]).reduce((s, p) => s + Math.abs(area(p[0])), 0) > 0.5,
    ) &&
    !spans.some((e) => crosses(r, e.a, e.b, e.reach)) &&
    !doc.walks.some((w) =>
      w.points.some((p, i) => i > 0 && crosses(r, w.points[i - 1], p, toWalk + w.width / 2)),
    ) &&
    (!doc.land || !subtract([[r]], doc.land).length) &&
    !doc.waters.some((w) =>
      w.kind === "area"
        ? intersect([[r]], [[w.points]]).length > 0
        : w.points.some((p, i) => i > 0 && crosses(r, w.points[i - 1], p, w.width / 2 + 1)),
    );
  for (const [a, b] of sides) {
    const dir = norm(sub(b, a));
    const into = perp(dir);
    const length = dist(a, b);
    for (let s = spec.setback + 0.3; s < length - spec.width[0];) {
      const w = Math.min(between(spec.width, rnd), length - s - spec.setback);
      let ok = false;
      for (const depth of [between(spec.depth, rnd), spec.depth[0] * 0.8]) {
        const look = randomLook(pick(spec.styles, rnd), rnd);
        const at: V2 = [
          a[0] + dir[0] * (s + w / 2) + into[0] * (spec.setback + depth / 2),
          a[1] + dir[1] * (s + w / 2) + into[1] * (spec.setback + depth / 2),
        ];
        const o: NewObject = {
          ...IDENTITY,
          ...look,
          type: "building",
          name: "",
          props: {},
          x: at[0],
          z: at[1],
          ry: yawOf(dir),
          footprint: rectFootprint(w - 0.02, depth),
        };
        const r = footprintWorld(o as Building);
        if (!fits(r, 0.5)) continue;
        placed.push(r);
        addObject(doc, o);
        count++;
        ok = true;
        break;
      }
      s += ok ? w + between(spec.gap, rnd) : 4;
    }
  }
  return count;
};

const crosses = (r: Ring, a: V2, b: V2, reach: number) => {
  const n = Math.max(1, Math.ceil(dist(a, b) / 2));
  for (let i = 0; i <= n; i++) {
    const p: V2 = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
    if (inMulti(p, [[r]]) || r.some((q, k) => project(p, q, r[(k + 1) % r.length]).d < reach))
      return true;
  }
  return false;
};
