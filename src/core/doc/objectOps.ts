import type { Region } from "../geometry/ground";
import { area, dist, inMulti, intersect, project, subtract, type Ring } from "../geometry/poly";
import { edgeLevel, nodePos } from "../geometry/network";
import { sidewalkLines, STREET_GAP } from "../geometry/sidewalks";
import { rectFootprint } from "../geometry/buildings";
import { yawOf } from "../engine/Snapper";
import {
  IDENTITY,
  newId,
  ROAD_TYPES,
  type Building,
  type BuildingForm,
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
  | "style"
  | "form"
  | "floors"
  | "roof"
  | "shop"
  | "color"
  | "roofColor"
  | "accent"
  | "accent2"
  | "neon"
  | "basements"
>;

export const PALETTES: Record<
  BuildingStyle,
  {
    walls: string[];
    roofs: string[];
    floors: [number, number];
    roof: RoofType[];
    /** Neon and trim. Only the styles of the future have them. */
    accents?: string[];
    /** Shapes that "Vary" and "Fill" pick from; straight walls if left out. */
    forms?: BuildingForm[];
  }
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
  futuristic: {
    walls: ["#eef3f6", "#c9d6df", "#dfe6e2", "#8fa6b8"],
    roofs: ["#5d6f7d", "#39464f", "#b9c6ce"],
    floors: [9, 20],
    roof: ["flat", "spire", "dome"],
    accents: ["#35e0ff", "#7dffcf", "#8f9bff", "#ffffff"],
    forms: ["twist", "taper", "steps", "dome", "capsule", "lookout"],
  },
  retrofuture: {
    walls: ["#c9a46a", "#5fa39a", "#b9c0c4", "#b5533f", "#d8cfae"],
    roofs: ["#a8402f", "#2f6f73", "#8d6a34", "#70787e"],
    floors: [5, 12],
    roof: ["spire", "dome"],
    accents: ["#ffb02e", "#ff5a36", "#6dff9a", "#4fd1ff"],
    forms: ["rocket", "steps", "lookout", "saucer", "capsule", "discs"],
  },
  cyberpunk: {
    walls: ["#6d7590", "#5f747e", "#7d6a84", "#7b7f85"],
    roofs: ["#2b2f3a", "#3a3436"],
    floors: [8, 20],
    roof: ["flat", "flat", "spire"],
    accents: ["#ff2fa0", "#19e6ff", "#b04bff", "#ffe23a", "#3dff8b"],
    forms: ["block", "steps", "pods", "pods", "taper", "discs"],
  },
  spaceage: {
    walls: ["#f4efe2", "#f0d9b0", "#e9eef0", "#e8b9a0"],
    roofs: ["#e4672e", "#2aa198", "#e0a92e", "#f4efe2", "#c9453a"],
    floors: [2, 6],
    roof: ["flat", "dome", "spire"],
    accents: ["#ff7a2e", "#2fd0c0", "#ffc93c", "#ff5d73"],
    forms: ["saucer", "dome", "block", "saucer", "steps"],
  },
  neonoir: {
    walls: ["#8b929a", "#757c86", "#948f8a", "#69737d"],
    roofs: ["#5f6871", "#4d545d", "#747b82"],
    floors: [10, 22],
    roof: ["dome", "flat", "spire"],
    accents: ["#b56bff", "#3fd6ff", "#ffa63d", "#ff4fb8", "#4dffc3"],
    forms: ["capsule", "discs", "lookout", "capsule", "discs", "steps"],
  },
};

export type Mix =
  "downtown" | "old-town" | "houses" | "industry" | "cyberpunk" | "future" | "neonoir";
export const MIXES: Record<
  Mix,
  {
    label: string;
    styles: BuildingStyle[];
    width: [number, number];
    depth: [number, number];
    gap: [number, number];
  }
> = {
  downtown: {
    label: "Downtown",
    styles: ["office", "glass", "brick", "office"],
    width: [14, 24],
    depth: [13, 18],
    gap: [0, 3],
  },
  "old-town": {
    label: "Old town",
    styles: ["brick", "plaster", "plaster"],
    width: [10, 17],
    depth: [10, 13],
    gap: [0, 0],
  },
  houses: {
    label: "Houses",
    styles: ["house"],
    width: [8, 12],
    depth: [8, 10],
    gap: [5, 10],
  },
  industry: {
    label: "Industry",
    styles: ["warehouse", "warehouse", "brick"],
    width: [18, 32],
    depth: [15, 22],
    gap: [4, 9],
  },
  cyberpunk: {
    label: "Cyberpunk",
    styles: ["cyberpunk", "cyberpunk", "cyberpunk", "futuristic"],
    width: [13, 22],
    depth: [12, 17],
    gap: [0, 2],
  },
  future: {
    label: "Space age",
    styles: ["spaceage", "retrofuture", "futuristic"],
    width: [14, 20],
    depth: [14, 18],
    gap: [3, 8],
  },
  neonoir: {
    label: "Neon noir",
    styles: ["neonoir", "neonoir", "neonoir", "cyberpunk"],
    width: [17, 25],
    depth: [16, 21],
    gap: [1, 5],
  },
};

const between = (r: [number, number], rnd: () => number) => r[0] + (r[1] - r[0]) * rnd();
const pick = <T>(list: T[], rnd: () => number) => list[Math.floor(rnd() * list.length)];

export const randomLook = (style: BuildingStyle, rnd: () => number): BuildingLook => {
  const p = PALETTES[style];
  return {
    style,
    form: p.forms ? pick(p.forms, rnd) : "block",
    floors: Math.round(between(p.floors, rnd)),
    roof: pick(p.roof, rnd),
    shop: style !== "house" && style !== "warehouse" && rnd() > 0.4,
    color: pick(p.walls, rnd),
    roofColor: pick(p.roofs, rnd),
    accent: p.accents ? pick(p.accents, rnd) : "#35e0ff",
  };
};

/** Light colours to choose from where the style has none of its own. */
export const NEON_COLORS = ["#ff2bd6", "#35e0ff", "#b56bff", "#ffa63d", "#3dff8b"];

/** Lines an enclosure's streets with buildings. Returns how many fitted. */
export const autoBuild = (
  doc: TownDoc,
  region: Region,
  mix: Mix,
  rnd: () => number = Math.random,
  /** Meters from the sidewalk to the front walls, the same for every building. */
  yard = 0,
): number => {
  if (!region.loop) return 0;
  const spec = MIXES[mix];
  const front = STREET_GAP + yard;
  const sides = sidewalkLines([region.loop])
    .filter((l) => l.length > spec.width[0])
    .sort((s, t) => t.length - s.length);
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
  for (const { a, dir, into, length } of sides) {
    // At a corner the side wall stands as far from its street as the front does.
    for (let s = front; s < length - front - spec.width[0];) {
      const w = Math.min(between(spec.width, rnd), length - s - front);
      let ok = false;
      for (const depth of [between(spec.depth, rnd), spec.depth[0] * 0.8]) {
        const look = randomLook(pick(spec.styles, rnd), rnd);
        const at: V2 = [
          a[0] + dir[0] * (s + w / 2) + into[0] * (front + depth / 2),
          a[1] + dir[1] * (s + w / 2) + into[1] * (front + depth / 2),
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
